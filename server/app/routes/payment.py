"""
Payments route — Razorpay online payments + COD, hardened for production:

  - Idempotency: repeated create-order calls with the same idempotency_key
    return the same Razorpay order instead of creating duplicates.
  - Duplicate payment prevention: a razorpay_payment_id can never be
    attached to more than one app order (checked before creating the order
    in /verify).
  - Razorpay webhook endpoint: reconciles payment status server-to-server
    even if the browser-side /verify call is dropped (tab closed, network
    drop, etc). Verifies the X-Razorpay-Signature header.
  - Payment audit log: every event (order created, verify attempt, webhook
    received, signature mismatch, captured, failed) is written to
    `payment_logs`, independent of the mutable `payments` collection.
  - Stock validation: COD orders are rejected before creation if any item
    is out of stock; online orders reduce stock on successful verification
    (payment already captured by then, so we complete the order and flag
    any shortfall for admin attention rather than refusing a paid order).
  - Coupon usage is recorded once an order is actually placed.
  - Order confirmation / payment success / payment failure notifications
    are sent (email + WhatsApp) via NotificationService.
"""

import hashlib
import hmac
import random
import string
from datetime import datetime, timezone
from typing import Optional

from app.config import razorpay_key_id, razorpay_key_secret, razorpay_webhook_secret
from app.database import get_database
from app.database.schemas.notification import NotificationEvent
from app.utils.timezone import now_utc
from app.security import (
    create_access_token,
    get_current_user,
    get_optional_current_user,
    require_admin,
)
from app.services.coupon_service import CouponService
from app.services.inventory_service import (
    InsufficientStockError,
    InventoryService,
    StockLineItem,
)
from app.services.notification_service import NotificationService
from app.utils.variant_pricing import resolve_variant_snapshot
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request

try:
    import razorpay as _razorpay_lib

    RAZORPAY_AVAILABLE = True
except ImportError:
    RAZORPAY_AVAILABLE = False

router = APIRouter(prefix="/payments", tags=["Payments"])


def _rz_client():
    if not RAZORPAY_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="razorpay package not installed. Run: pip install razorpay",
        )
    if not razorpay_key_id or not razorpay_key_secret:
        raise HTTPException(
            status_code=503,
            detail="Razorpay credentials missing. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
        )
    return _razorpay_lib.Client(auth=(razorpay_key_id, razorpay_key_secret))


def _gen_order_number() -> str:
    ts = now_utc().strftime("%Y%m%d")
    rand = "".join(random.choices(string.digits, k=4))
    return f"ORD-{ts}-{rand}"


def _log_payment_event(
    db,
    event_type: str,
    razorpay_order_id: Optional[str] = None,
    razorpay_payment_id: Optional[str] = None,
    status: Optional[str] = None,
    amount: Optional[float] = None,
    raw_payload: Optional[dict] = None,
    error: Optional[str] = None,
    payment_id: Optional[str] = None,
) -> None:
    """Append-only audit trail — never mutated, unlike the `payments`
    collection which tracks current state. Lets you reconstruct exactly
    what happened to a payment even after multiple retries/webhooks."""
    db["payment_logs"].insert_one(
        {
            "payment_id": payment_id,
            "razorpay_order_id": razorpay_order_id,
            "razorpay_payment_id": razorpay_payment_id,
            "event_type": event_type,
            "status": status,
            "amount": amount,
            "raw_payload": raw_payload,
            "error": error,
            "created_at": now_utc(),
        }
    )


def _stock_items_from_order_data(order_data: dict) -> list[StockLineItem]:
    items = order_data.get("items", []) or []
    result = []
    for item in items:
        pid = item.get("product_id")
        qty = int(item.get("quantity") or 1)
        sz = item.get("size")
        col = item.get("color")
        vid = item.get("variant_id")
        if pid:
            result.append(
                StockLineItem(
                    product_id=str(pid),
                    quantity=qty,
                    size=str(sz) if sz else None,
                    color=str(col) if col else None,
                    variant_id=str(vid) if vid else None,
                )
            )
    return result


def _sanitize_for_json(data):
    if isinstance(data, dict):
        res = {}
        for k, v in data.items():
            if k == "_id":
                continue
            res[k] = _sanitize_for_json(v)
        return res
    elif isinstance(data, list):
        return [_sanitize_for_json(v) for v in data]
    elif isinstance(data, ObjectId):
        return str(data)
    elif isinstance(data, datetime):
        return data.isoformat()
    return data


def _resolve_or_create_checkout_user(db, current_user: Optional[dict], order_data: dict) -> tuple[Optional[dict], Optional[str]]:
    """
    Resolves existing authenticated user, or provisions a seamless user profile
    for guest checkouts based on name, phone, and email from the order.
    Returns (user_dict, access_token).
    """
    if current_user and (current_user.get("id") or current_user.get("_id")):
        uid = str(current_user.get("id") or current_user.get("_id"))
        clean_user = dict(current_user)
        clean_user["id"] = uid
        clean_user.pop("_id", None)
        return _sanitize_for_json(clean_user), None

    shipping_addr = order_data.get("shipping_address") or {}
    full_name = (shipping_addr.get("full_name") or order_data.get("customer_name") or "Guest Customer").strip()
    raw_phone = shipping_addr.get("phone") or order_data.get("customer_phone") or ""
    clean_phone = "".join(filter(str.isdigit, str(raw_phone)))
    if len(clean_phone) == 12 and clean_phone.startswith("91"):
        clean_phone = clean_phone[2:]
    elif len(clean_phone) == 11 and clean_phone.startswith("0"):
        clean_phone = clean_phone[1:]

    email = (order_data.get("customer_email") or shipping_addr.get("email") or "").strip().lower()

    # Look up existing customer by phone or email
    query_conditions = []
    if clean_phone:
        query_conditions.extend([
            {"phone": clean_phone},
            {"phone": f"+91{clean_phone}"},
            {"phone": f"91{clean_phone}"}
        ])
    if email:
        query_conditions.append({"email": email})

    existing_user = None
    if query_conditions:
        existing_user = db["users"].find_one({"$or": query_conditions})

    if existing_user:
        user_id = str(existing_user["_id"])
        user_dict = {
            "id": user_id,
            "name": existing_user.get("name") or full_name,
            "phone": existing_user.get("phone") or clean_phone,
            "email": existing_user.get("email") or email,
            "role": existing_user.get("role", "customer")
        }
        # Security: Never mint an access_token for an existing user during unauthenticated guest checkout
        return _sanitize_for_json(user_dict), None

    # If no existing user, automatically create a customer record
    new_user_doc = {
        "name": full_name or "Valued Customer",
        "phone": clean_phone,
        "email": email,
        "role": "customer",
        "is_active": True,
        "source": "guest_checkout",
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc),
        "token_version": 1,
        "orders_count": 0
    }
    insert_res = db["users"].insert_one(new_user_doc)
    user_id = str(insert_res.inserted_id)
    new_user_doc["id"] = user_id
    new_user_doc.pop("_id", None)

    token = create_access_token({
        "sub": user_id,
        "id": user_id,
        "phone": clean_phone,
        "email": email,
        "role": "customer"
    })
    return _sanitize_for_json(new_user_doc), token


def _enrich_order_items_with_seller(order_data: dict, db):
    """
    Ensure every line item in order_data['items'] has seller_id, seller_name,
    and pickup_location explicitly stamped from the product catalog.
    Also auto-resolves order_data['pickup_location'] for Shiprocket fulfillment.
    """
    items = order_data.get("items", []) or []
    first_seller_pickup = None
    for it in items:
        pid = it.get("product_id") or it.get("id") or it.get("_id")
        if not pid:
            continue
        try:
            prod = None
            if ObjectId.is_valid(str(pid)):
                prod = db["products"].find_one({"_id": ObjectId(str(pid))})
            if not prod:
                prod = db["products"].find_one({"_id": str(pid)})
            if prod:
                sid = prod.get("seller_id")
                if sid:
                    it["seller_id"] = str(sid)
                    if prod.get("seller_name"):
                        it["seller_name"] = prod.get("seller_name")
                    pickup = prod.get("pickup_location")
                    if not pickup:
                        seller = db["sellers"].find_one({"_id": ObjectId(str(sid))}) if ObjectId.is_valid(str(sid)) else None
                        if seller:
                            pickup = seller.get("pickup_location")
                    if pickup:
                        it["pickup_location"] = str(pickup).strip()
                        if not first_seller_pickup:
                            first_seller_pickup = str(pickup).strip()
                elif not it.get("seller_id"):
                    it["seller_id"] = "owner"
        except Exception:
            pass
    if first_seller_pickup:
        order_data["pickup_location"] = first_seller_pickup


def _validate_shipping_address(order_data: dict) -> None:
    """Validate required shipping address fields, 10-digit mobile, and 6-digit Indian pincode."""
    import re
    addr = order_data.get("shipping_address")
    if not isinstance(addr, dict):
        raise HTTPException(status_code=400, detail="Shipping address is required.")

    full_name = str(addr.get("full_name") or addr.get("name") or order_data.get("customer_name") or "").strip()
    if len(full_name) < 2:
        raise HTTPException(status_code=400, detail="Recipient full name is required.")

    raw_phone = str(addr.get("phone") or order_data.get("customer_phone") or "").strip()
    digits = "".join(filter(str.isdigit, raw_phone))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] not in "6789":
        raise HTTPException(status_code=400, detail="Please provide a valid 10-digit Indian mobile number.")

    pincode = str(addr.get("pincode") or addr.get("postal_code") or "").strip()
    if not re.match(r"^[1-9][0-9]{5}$", pincode):
        raise HTTPException(status_code=400, detail="Please provide a valid 6-digit Indian PIN code.")
    addr["pincode"] = pincode
    addr["postal_code"] = pincode

    line1 = str(addr.get("address_line1") or addr.get("street") or addr.get("address") or "").strip()
    city = str(addr.get("city") or "").strip()
    state = str(addr.get("state") or "").strip()
    if len(line1) < 3 or len(city) < 2 or len(state) < 2:
        raise HTTPException(status_code=400, detail="Complete street address, city, and state are required.")


def _resolve_db_unit_price(prod: dict, size: Optional[str], color: Optional[str], variant_id: Optional[str] = None) -> float:
    """Resolve authoritative unit price from product variants/size_pricing or base price."""
    snap = resolve_variant_snapshot(prod, size=size, color=color, variant_id=variant_id)
    return float(snap.get("unit_price") or 0.0)


def _validate_and_recalculate_order_pricing(order_data: dict, db, user_id: Optional[str] = None, is_authenticated_user: bool = True) -> dict:
    """
    Server-side price verification and integrity enforcement.
    Prevents malicious client modification of item prices, discount amounts, coins, or totals.
    """
    _validate_shipping_address(order_data)

    items = order_data.get("items", []) or []
    if not items:
        raise HTTPException(status_code=400, detail="Order must contain at least one item.")

    computed_subtotal = 0.0
    bogo_qualifying_prices = []

    for item in items:
        pid = item.get("product_id") or item.get("id") or item.get("_id")
        prod = None
        try:
            if pid:
                if ObjectId.is_valid(str(pid)):
                    prod = db["products"].find_one({"_id": ObjectId(str(pid))})
                if not prod:
                    prod = db["products"].find_one({"_id": str(pid)})
        except Exception:
            pass

        if not prod or prod.get("is_deleted"):
            raise HTTPException(status_code=400, detail=f"Product '{item.get('product_name') or pid}' is no longer available.")
        if prod.get("is_active") is False or (prod.get("seller_id") and prod.get("approval_status") == "rejected"):
            raise HTTPException(status_code=400, detail=f"Product '{prod.get('name')}' is currently unavailable.")

        qty = max(1, int(item.get("quantity", 1)))
        item["quantity"] = qty

        snap = resolve_variant_snapshot(prod, size=item.get("size"), color=item.get("color"), variant_id=item.get("variant_id"))
        if snap.get("is_active") is False:
            raise HTTPException(status_code=400, detail=f"Selected variant for '{prod.get('name')}' is currently unavailable.")

        db_price = float(snap.get("unit_price") or 0.0)
        if db_price <= 0:
            raise HTTPException(status_code=400, detail=f"Invalid catalog pricing for '{prod.get('name')}'.")

        item["variant_id"] = snap.get("variant_id")
        item["sku"] = item.get("sku") or snap.get("sku")
        item["regular_price"] = round(float(snap.get("regular_price") or db_price), 2)
        item["sale_price"] = round(db_price, 2)
        item["unit_price"] = round(db_price, 2)
        item["price"] = round(db_price, 2)
        item["total"] = round(db_price * qty, 2)
        item["product_name"] = item.get("product_name") or prod.get("name")
        item["product_image"] = item.get("product_image") or prod.get("image") or ""

        # Check BOGO strictly from DB product (including schedule & visibility)
        from app.routes.product import _auto_expire_product_deals, _parse_iso_datetime
        _auto_expire_product_deals(db)
        is_bogo_type = (
            str(prod.get("deal_type") or "").lower() == "bogo"
            or "bogo" in str(prod.get("deal_text") or "").lower()
        )
        now_dt = datetime.now(timezone.utc)
        start_dt = _parse_iso_datetime(prod.get("bogo_start_date"))
        end_dt = _parse_iso_datetime(prod.get("bogo_end_date"))
        within_schedule = (not start_dt or now_dt >= start_dt) and (not end_dt or now_dt <= end_dt)
        is_visible = prod.get("offer_visibility") is not False
        is_bogo = is_bogo_type and within_schedule and is_visible
        if is_bogo:
            for _ in range(qty):
                bogo_qualifying_prices.append(db_price)

        computed_subtotal += db_price * qty

    # Calculate BOGO discount (every 2nd item free, lowest first)
    computed_bogo_discount = 0.0
    if len(bogo_qualifying_prices) >= 2:
        bogo_qualifying_prices.sort()
        free_count = len(bogo_qualifying_prices) // 2
        computed_bogo_discount = sum(bogo_qualifying_prices[:free_count])

    subtotal_after_bogo = max(0.0, computed_subtotal - computed_bogo_discount)

    # Validate Coupon
    coupon_code = (order_data.get("coupon_code") or "").strip().upper()
    computed_coupon_discount = 0.0
    free_shipping_from_coupon = False

    if coupon_code:
        try:
            coupon_res = CouponService(db).validate(coupon_code, subtotal_after_bogo, user_id=user_id)
            if coupon_res.get("valid"):
                computed_coupon_discount = float(coupon_res.get("discount_amount") or 0.0)
                free_shipping_from_coupon = bool(coupon_res.get("free_shipping", False))
            else:
                order_data["coupon_code"] = None
        except Exception as c_err:
            print(f"[CouponService] Validation note: {c_err}")

    # Server-side Coin discount verification (10 Coins = ₹1, max 50% of payable subtotal)
    coins_requested = max(0, int(order_data.get("coins_used") or 0))
    coin_discount = 0.0
    if coins_requested > 0 and user_id and ObjectId.is_valid(str(user_id)):
        u_doc = db["users"].find_one({"_id": ObjectId(str(user_id))}, {"coins_balance": 1})
        u_balance = max(0, int((u_doc or {}).get("coins_balance") or 0))
        usable_coins = min(coins_requested, u_balance)
        max_coin_rupees = max(0.0, (subtotal_after_bogo - computed_coupon_discount) * 0.5)
        coin_rupees = min(usable_coins / 10.0, max_coin_rupees)
        actual_coins_used = int(round(coin_rupees * 10))
        coin_discount = round(actual_coins_used / 10.0, 2)
        order_data["coins_used"] = actual_coins_used
    else:
        order_data["coins_used"] = 0
    order_data["coin_discount"] = round(coin_discount, 2)

    # Shipping rules aligned with storefront Cart / Buy Now (free first N orders for logged-in users, or >= 799)
    rules_doc = db["settings"].find_one({"_id": "delivery_rules"}) or {}
    free_order_limit = int(rules_doc.get("free_delivery_order_count", 3))
    default_ship_fee = float(rules_doc.get("default_delivery_charge", 99.0))
    is_free_first_order = False
    if is_authenticated_user and user_id and free_order_limit > 0:
        user_order_count = db["orders"].count_documents({"user_id": str(user_id), "status": {"$nin": ["cancelled", "failed"]}})
        if user_order_count < free_order_limit:
            is_free_first_order = True

    if free_shipping_from_coupon or is_free_first_order or subtotal_after_bogo >= 799:
        computed_shipping = 0.0
    else:
        computed_shipping = default_ship_fee

    computed_total = max(0.0, subtotal_after_bogo - computed_coupon_discount - coin_discount + computed_shipping)

    # Sync verified calculations into order_data
    order_data["subtotal"] = round(computed_subtotal, 2)
    order_data["bogo_discount"] = round(computed_bogo_discount, 2)
    order_data["coupon_discount"] = round(computed_coupon_discount, 2)
    order_data["discount_amount"] = round(computed_bogo_discount + computed_coupon_discount, 2)
    order_data["shipping_fee"] = round(computed_shipping, 2)
    order_data["total_amount"] = round(computed_total, 2)

    return order_data


def _trigger_shiprocket(order_id: str, order_data: dict, db):
    """
    Fire off the full Shiprocket fulfilment pipeline (create order -> assign
    AWB/courier -> schedule pickup) in the background so the payment/COD
    response returns immediately to the customer. Runs in a separate thread
    with its own event loop since this route is still sync (pymongo-based);
    failures are logged but never block order confirmation.
    """
    import asyncio
    import threading

    def _run():
        async def _do_fulfill():
            from app.database.repositories.shipping_repository import ShippingRepository
            from app.services.shiprocket_service import ShiprocketAPIError, get_shiprocket_service
            sr = get_shiprocket_service()
            repo = ShippingRepository(db)

            # Auto-resolve & verify pickup_location from item's seller/warehouse database
            items = order_data.get("items", []) or []
            seller_pickup_resolved = None

            for item in items:
                pid = item.get("product_id") or item.get("id") or item.get("_id")
                if pid:
                    try:
                        from bson import ObjectId
                        prod = db["products"].find_one({"_id": ObjectId(str(pid))}) if ObjectId.is_valid(str(pid)) else db["products"].find_one({"_id": str(pid)})
                        if prod:
                            # 1. Check if product belongs to a seller
                            seller_id = prod.get("seller_id")
                            if seller_id and str(seller_id).lower() not in ("owner", "admin"):
                                try:
                                    seller = db["sellers"].find_one({"_id": ObjectId(str(seller_id))}) if ObjectId.is_valid(str(seller_id)) else db["sellers"].find_one({"_id": str(seller_id)})
                                    if seller:
                                        s_pickup = seller.get("pickup_location") or (seller.get("warehouse") or {}).get("pickup_location")
                                        if s_pickup:
                                            seller_pickup_resolved = str(s_pickup).strip()
                                            order_data["pickup_location"] = seller_pickup_resolved
                                            
                                            # Guarantee auto-sync seller warehouse with Shiprocket if not yet verified
                                            wh_data = seller.get("warehouse")
                                            if wh_data and not wh_data.get("is_synced_shiprocket"):
                                                try:
                                                    sr_res = await sr.add_pickup_location(wh_data)
                                                    if sr_res.get("success"):
                                                        db["sellers"].update_one(
                                                            {"_id": seller["_id"]},
                                                            {"$set": {
                                                                "warehouse.is_synced_shiprocket": True,
                                                                "warehouse.shiprocket_synced_at": datetime.now(timezone.utc),
                                                                "warehouse.shiprocket_response": sr_res
                                                            }}
                                                        )
                                                        print(f"[Shiprocket] Auto-synced seller warehouse '{seller_pickup_resolved}' on order {order_id}")
                                                except Exception as sync_err:
                                                    print(f"[Shiprocket] Auto-sync seller warehouse error: {sync_err}")
                                            break
                                except Exception as s_err:
                                    print(f"[Shiprocket] Seller resolution error: {s_err}")

                            # 2. Check product's explicit pickup_location
                            if not seller_pickup_resolved and prod.get("pickup_location"):
                                seller_pickup_resolved = str(prod["pickup_location"]).strip()
                                order_data["pickup_location"] = seller_pickup_resolved
                                break

                            # 3. Fallback to in-house store warehouse resolution (Sultanpur primary hub)
                            if not seller_pickup_resolved and not order_data.get("pickup_location"):
                                order_data["pickup_location"] = "Home"
                                break
                    except Exception:
                        pass

            # Persist the resolved pickup_location to the order document in DB
            if order_data.get("pickup_location"):
                try:
                    from bson import ObjectId
                    if ObjectId.is_valid(str(order_id)):
                        db["orders"].update_one(
                            {"_id": ObjectId(str(order_id))},
                            {"$set": {"pickup_location": order_data["pickup_location"]}}
                        )
                except Exception:
                    pass

            try:
                await sr.fulfill_order(order_id, order_data, repo)
                print(f"[Shiprocket] Fulfilment pipeline completed for order {order_id} (location={order_data.get('pickup_location')})")
            except ShiprocketAPIError as exc:
                print(f"[Shiprocket] Fulfilment pipeline failed for order {order_id}: {exc}")
            except Exception as exc:
                print(f"[Shiprocket] Unexpected fulfilment error for order {order_id}: {exc}")

        asyncio.run(_do_fulfill())

    threading.Thread(target=_run, daemon=True).start()


def _send_order_notifications(
    db, event: NotificationEvent, order_data: dict, order_number: str, user_id: str
):
    """Fire order-lifecycle notifications in the background thread pattern
    already used for Shiprocket, so email/WhatsApp sending never adds
    latency to the checkout response."""
    import threading

    def _run():
        try:
            notif = NotificationService(db)
            addr = order_data.get("shipping_address", {}) or {}
            notif.notify(
                event,
                {
                    "customer_name": addr.get("full_name") or "Customer",
                    "order_number": order_number,
                    "amount": f"{float(order_data.get('total_amount', 0)):,.2f}",
                },
                to_email=order_data.get("customer_email") or addr.get("email"),
                to_phone=addr.get("phone"),
                user_id=user_id,
                order_id=order_data.get("_order_id_for_notify"),
            )
        except Exception as exc:
            print(f"[Notification] failed to send {event}: {exc}")

    threading.Thread(target=_run, daemon=True).start()


def _record_initial_order_log(db, order_id: str, status: str, reason: str) -> None:
    db["order_logs"].insert_one(
        {
            "order_id": order_id,
            "from_status": None,
            "to_status": status,
            "changed_by": "system",
            "changed_by_role": "system",
            "reason": reason,
            "created_at": now_utc(),
        }
    )


def _track_capi_purchase(order_data: dict, order_id: str, db, request: Optional[Request] = None):
    """Background Meta Conversions API (CAPI) Purchase event tracking"""
    import threading

    def _run():
        try:
            from app.services.meta_capi_service import send_meta_capi_event
            items = order_data.get("items", []) or []
            content_ids = []
            for it in items:
                raw_id = it.get("meta_catalog_id") or it.get("sku") or it.get("product_id") or it.get("id") or it.get("_id")
                if not raw_id and it.get("name"):
                    p = db["products"].find_one({"name": it["name"]})
                    if p:
                        raw_id = p.get("meta_catalog_id") or p.get("sku") or str(p["_id"])
                if raw_id:
                    clean_id = str(raw_id).strip()
                    if clean_id and clean_id not in ["undefined", "null"]:
                        content_ids.append(clean_id)

            content_ids = list(dict.fromkeys(content_ids))
            total_val = float(order_data.get("total_amount") or order_data.get("total") or 0.0)
            shipping_addr = order_data.get("shipping_address", {}) or {}
            user_email = order_data.get("customer_email") or shipping_addr.get("email")
            user_phone = order_data.get("customer_phone") or shipping_addr.get("phone")
            
            client_ip = None
            user_agent = None
            if request:
                client_ip = request.client.host if request.client else None
                user_agent = request.headers.get("user-agent")

            send_meta_capi_event(
                event_name="Purchase",
                custom_data={
                    "content_ids": content_ids,
                    "value": total_val,
                    "currency": "INR",
                    "num_items": len(items),
                },
                user_email=user_email,
                user_phone=user_phone,
                client_ip=client_ip,
                user_agent=user_agent,
                event_id=order_id,
            )
        except Exception as exc:
            print(f"[Meta CAPI] Purchase event logging exception: {exc}")

    threading.Thread(target=_run, daemon=True).start()


# ── 1. Create Razorpay order ─────────────────────────────────────────────────


@router.post("/razorpay/create-order")
async def create_razorpay_order(data: dict, current_user: Optional[dict] = Depends(get_optional_current_user)):
    """
    Step 1 of online checkout. Supports authenticated users and guest checkouts.
    Client sends { amount, currency?, idempotency_key?, items?, user_id?, customer_email? }.
    Returns razorpay_order_id + key_id for the Razorpay checkout widget.

    idempotency_key (optional, backward compatible): if the same key is
    sent again within a short window (e.g. the customer double-clicks "Pay
    Now" or the request is retried after a network blip), the SAME
    Razorpay order is returned instead of creating a second one.

    items (optional, backward compatible): if provided, stock is
    pre-validated before the Razorpay order is created, so customers never
    get to the payment screen for something that's already out of stock.
    """
    db = get_database()
    client = _rz_client()

    amount = float(data.get("amount", 0))
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid amount")

    user_id = str(current_user.get("id") or current_user.get("_id")) if current_user else (data.get("user_id") or "guest")
    user_email = (current_user.get("email") if current_user else (data.get("customer_email") or data.get("email") or "")) or ""

    idempotency_key = data.get("idempotency_key")
    if idempotency_key:
        existing = db["payments"].find_one(
            {
                "idempotency_key": idempotency_key,
                "user_id": user_id,
                "status": {"$in": ["created", "captured"]},
            }
        )
        if existing:
            return {
                "razorpay_order_id": existing["razorpay_order_id"],
                "amount": existing["amount"],
                "currency": existing.get("currency", "INR"),
                "key_id": razorpay_key_id,
                "idempotent_replay": True,
            }

    items = data.get("items")
    if items:
        inventory = InventoryService(db)
        stock_items = [
            StockLineItem(
                product_id=str(i.get("product_id")),
                quantity=int(i.get("quantity", 1)),
                size=str(i.get("size")) if i.get("size") else None,
                color=str(i.get("color")) if i.get("color") else None,
                variant_id=str(i.get("variant_id")) if i.get("variant_id") else None,
            )
            for i in items
            if i.get("product_id")
        ]
        errors = inventory.check_availability(stock_items)
        if errors:
            raise HTTPException(status_code=409, detail="; ".join(errors))

    # Revalidate Shiprocket serviceability for prepaid checkout when shipping address is provided
    shipping_addr = data.get("shipping_address")
    if isinstance(shipping_addr, dict) and str(
        shipping_addr.get("pincode") or shipping_addr.get("postal_code") or shipping_addr.get("zip") or ""
    ).strip():
        await _revalidate_checkout_serviceability(data, db, is_cod=False)

    try:
        rz_order = client.order.create(
            {
                "amount": int(amount * 100),  # paise
                "currency": data.get("currency", "INR"),
                "receipt": f"rcpt_{''.join(random.choices(string.digits, k=8))}",
                "notes": {
                    "user_id": str(user_id or "guest"),
                    "email": user_email,
                },
            }
        )

        # Persist pending payment record
        db["payments"].insert_one(
            {
                "razorpay_order_id": rz_order["id"],
                "amount": amount,
                "currency": data.get("currency", "INR"),
                "status": "created",
                "user_id": user_id,
                "customer_email": user_email,
                "idempotency_key": idempotency_key,
                "created_at": now_utc(),
                "updated_at": now_utc(),
            }
        )
        _log_payment_event(
            db,
            "order_created",
            razorpay_order_id=rz_order["id"],
            status="created",
            amount=amount,
        )

        return {
            "razorpay_order_id": rz_order["id"],
            "amount": amount,
            "currency": rz_order["currency"],
            "key_id": razorpay_key_id,
        }
    except HTTPException:
        raise
    except Exception as e:
        _log_payment_event(db, "order_creation_failed", error=str(e), amount=amount)
        raise HTTPException(
            status_code=500, detail=f"Razorpay order creation failed: {e}"
        )


# ── 2. Verify payment + create app order + Shiprocket ──────────────────────


@router.post("/razorpay/verify")
def verify_razorpay_payment(data: dict, current_user: Optional[dict] = Depends(get_optional_current_user)):
    """
    Step 2 of online checkout. Supports authenticated users and guest checkouts.
    Verifies HMAC signature, records payment, creates order, reduces
    inventory, records coupon usage, sends notifications, triggers
    Shiprocket.

    Retry-safe: if this is called twice for the same razorpay_payment_id
    (e.g. the frontend retried after a slow response), the SECOND call
    detects the payment is already attached to an order and returns that
    same order instead of creating a duplicate.
    """
    db = get_database()

    rz_order_id = data.get("razorpay_order_id", "")
    rz_payment_id = data.get("razorpay_payment_id", "")
    rz_signature = data.get("razorpay_signature", "")
    order_data = data.get("order_data", {})

    if not all([rz_order_id, rz_payment_id, rz_signature]):
        raise HTTPException(status_code=400, detail="Missing payment fields")

    _log_payment_event(
        db, "verify_attempt", razorpay_order_id=rz_order_id, razorpay_payment_id=rz_payment_id
    )

    # ── Duplicate payment prevention ─────────────────────────────────────
    # If this exact razorpay_payment_id is already attached to an order,
    # this is a retry of a call that actually succeeded before — return
    # the existing order rather than creating a second one.
    existing_payment = db["payments"].find_one(
        {"razorpay_payment_id": rz_payment_id, "order_id": {"$exists": True}}
    )
    if existing_payment:
        _log_payment_event(
            db,
            "duplicate_verify_detected",
            razorpay_order_id=rz_order_id,
            razorpay_payment_id=rz_payment_id,
            status="captured",
        )
        return {
            "success": True,
            "order_id": existing_payment["order_id"],
            "order_number": existing_payment.get("order_number"),
            "message": "Payment already verified and order already created",
            "idempotent_replay": True,
        }

    # ── HMAC verification ─────────────────────────────────────────────────
    try:
        msg = f"{rz_order_id}|{rz_payment_id}"
        expected = hmac.new(
            razorpay_key_secret.encode("utf-8"), msg.encode("utf-8"), hashlib.sha256
        ).hexdigest()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Signature computation error: {e}")

    if not hmac.compare_digest(expected, rz_signature):
        db["payments"].update_one(
            {"razorpay_order_id": rz_order_id},
            {"$set": {"status": "failed", "updated_at": now_utc()}},
        )
        _log_payment_event(
            db,
            "signature_mismatch",
            razorpay_order_id=rz_order_id,
            razorpay_payment_id=rz_payment_id,
            status="failed",
            error="HMAC signature did not match",
        )
        raise HTTPException(
            status_code=400, detail="Payment verification failed: signature mismatch"
        )

    # ── Atomic duplicate-verify lock on payment record ────────────────────
    payment_record = db["payments"].find_one_and_update(
        {
            "razorpay_order_id": rz_order_id,
            "order_id": {"$exists": False},
            "verifying_lock": {"$ne": True},
        },
        {"$set": {"verifying_lock": True, "updated_at": now_utc()}},
    )
    if not payment_record:
        existing_by_order = db["payments"].find_one(
            {"razorpay_order_id": rz_order_id, "order_id": {"$exists": True}}
        )
        if existing_by_order:
            return {
                "success": True,
                "order_id": existing_by_order["order_id"],
                "order_number": existing_by_order.get("order_number"),
                "message": "Payment already verified and order already created",
                "idempotent_replay": True,
            }
        # If payment record doesn't exist in DB at all (e.g. external/test), allow once via upsert check
        any_payment = db["payments"].find_one({"razorpay_order_id": rz_order_id})
        if any_payment and any_payment.get("verifying_lock"):
            raise HTTPException(status_code=409, detail="Payment verification already in progress.")

    try:
        # ── Resolve or Provision User for Guest Checkout ──────────────────
        resolved_user, access_token = _resolve_or_create_checkout_user(db, current_user, order_data)
        user_id = resolved_user.get("id") if resolved_user else None

        # Server-side price calculation and tamper integrity verification
        _validate_and_recalculate_order_pricing(order_data, db, user_id=user_id, is_authenticated_user=bool(current_user))

        # Verify paid Razorpay amount matches server-recalculated total within ₹2 tolerance
        if payment_record and payment_record.get("amount") is not None:
            paid_amt = float(payment_record["amount"])
            expected_amt = float(order_data["total_amount"])
            if abs(expected_amt - paid_amt) > 2.0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Payment amount mismatch (paid ₹{paid_amt:.2f}, expected ₹{expected_amt:.2f}).",
                )
    except Exception:
        if payment_record:
            db["payments"].update_one(
                {"razorpay_order_id": rz_order_id, "order_id": {"$exists": False}},
                {"$unset": {"verifying_lock": ""}},
            )
        raise

    # ── Create order ──────────────────────────────────────────────────────
    try:
        order_num = _gen_order_number()
        _enrich_order_items_with_seller(order_data, db)
        order_data.update(
            {
                "user_id": user_id,
                "order_number": order_num,
                "status": "confirmed",
                "payment_status": "captured",
                "payment_method": "Razorpay",
                "razorpay_order_id": rz_order_id,
                "razorpay_payment_id": rz_payment_id,
                "created_at": now_utc(),
                "updated_at": now_utc(),
            }
        )
        result = db["orders"].insert_one(order_data)
        order_id = str(result.inserted_id)
        order_data["id"] = order_id
        order_data.pop("_id", None)
    except Exception as e:
        _log_payment_event(
            db,
            "order_creation_failed",
            razorpay_order_id=rz_order_id,
            razorpay_payment_id=rz_payment_id,
            error=str(e),
        )
        raise HTTPException(status_code=500, detail=f"Order creation failed: {e}")

    _record_initial_order_log(db, order_id, "confirmed", "Razorpay payment captured")

    # Influencer collaboration referral attribution
    collab_ref = order_data.get("collab_ref") or order_data.get("coupon_code")
    if collab_ref:
        try:
            from app.services.collaboration_service import CollaborationService
            CollaborationService(db).attribute_order_if_eligible(order_id, collab_ref, order_data)
        except Exception as collab_err:
            print(f"[Collab] Razorpay order attribution note: {collab_err}")

    # ── Inventory: reduce stock now that payment has captured ────────────
    # Payment already happened at this point (Razorpay widget completed),
    # so we can't cleanly refuse the order over a stock race. We still try
    # to deduct stock and flag the order for admin attention if it fails,
    # rather than silently overselling or blocking an already-paid order.
    stock_items = _stock_items_from_order_data(order_data)
    if stock_items:
        try:
            InventoryService(db).reduce_stock_for_order(stock_items, order_id)
        except InsufficientStockError as exc:
            db["orders"].update_one(
                {"_id": ObjectId(order_id)},
                {"$set": {"inventory_issue": str(exc), "updated_at": now_utc()}},
            )
            print(f"[Inventory] WARNING: order {order_id} has a stock shortfall: {exc}")

    # ── Coupon usage ───────────────────────────────────────────────────────
    coupon_code = order_data.get("coupon_code")
    if coupon_code:
        try:
            CouponService(db).record_usage(coupon_code)
        except Exception as exc:
            print(f"[Coupon] failed to record usage for {coupon_code}: {exc}")

    # ── Update payment record ─────────────────────────────────────────────
    shipping_addr = order_data.get("shipping_address", {})
    gw_meta = _fetch_razorpay_payment_metadata(rz_payment_id)
    db["payments"].update_one(
        {"razorpay_order_id": rz_order_id},
        {
            "$set": {
                "razorpay_payment_id": rz_payment_id,
                "transaction_id": rz_payment_id,
                "razorpay_signature": rz_signature,
                "status": "captured",
                "order_id": order_id,
                "order_number": order_num,
                "user_id": user_id,
                "customer_name": shipping_addr.get("full_name", ""),
                "customer_phone": shipping_addr.get("phone", ""),
                "customer_email": shipping_addr.get("email") or order_data.get("customer_email") or "",
                "payment_method": "Razorpay",
                **gw_meta,
                "updated_at": now_utc(),
            },
            "$unset": {"verifying_lock": ""},
        },
        upsert=True,
    )
    _log_payment_event(
        db,
        "captured",
        razorpay_order_id=rz_order_id,
        razorpay_payment_id=rz_payment_id,
        status="captured",
        amount=order_data.get("total_amount"),
    )

    if user_id:
        try:
            db["users"].update_one(
                {"_id": ObjectId(user_id)},
                {"$inc": {"orders_count": 1}}
            )
        except Exception as exc:
            print(f"[User] Failed to increment orders_count: {exc}")

    # ── Process Reward Coins (Debit redeemed + Credit earned) ─────────────
    coins_res = {"coins_used": 0, "coin_discount": 0.0, "coins_earned": 0}
    try:
        from app.services.reward_coin_service import RewardCoinService
        coin_service = RewardCoinService(db)
        coins_to_redeem = int(order_data.get("coins_used") or 0)
        subtotal = float(order_data.get("subtotal") or order_data.get("total_amount") or 0)
        coins_res = coin_service.process_order_placement(
            user_id=user_id,
            order_id=order_id,
            order_number=order_num,
            items=order_data.get("items", []),
            coins_to_redeem=coins_to_redeem,
            subtotal=subtotal,
            is_prepaid=True
        )
        order_data["coins_used"] = coins_res["coins_used"]
        order_data["coin_discount"] = coins_res["coin_discount"]
        order_data["coins_earned"] = coins_res["coins_earned"]
        order_data["coins_awarded"] = coins_res.get("coins_awarded", True)
        db["orders"].update_one(
            {"_id": ObjectId(order_id)},
            {"$set": {
                "coins_used": coins_res["coins_used"],
                "coin_discount": coins_res["coin_discount"],
                "coins_earned": coins_res["coins_earned"],
                "coins_awarded": coins_res.get("coins_awarded", True)
            }}
        )
    except Exception as coin_err:
        print(f"[Coins] Error processing coins for order {order_id}: {coin_err}")

    # ── Notifications (order confirmed + payment success) ────────────────
    notify_ctx = {**order_data, "_order_id_for_notify": order_id}
    _send_order_notifications(db, NotificationEvent.ORDER_CONFIRMED, notify_ctx, order_num, user_id)
    _send_order_notifications(db, NotificationEvent.PAYMENT_SUCCESS, notify_ctx, order_num, user_id)

    # ── Shiprocket (non-blocking) ─────────────────────────────────────────
    _trigger_shiprocket(order_id, order_data, db)

    # ── Meta Conversions API (CAPI) Purchase Event ────────────────────────
    _track_capi_purchase(order_data, order_id, db)

    return {
        "success": True,
        "order_id": order_id,
        "order_number": order_num,
        "order": _sanitize_for_json(order_data),
        "access_token": access_token,
        "user": _sanitize_for_json(resolved_user) if resolved_user else None,
        "message": "Payment verified and order created successfully",
    }


# ── 3. Razorpay webhook ──────────────────────────────────────────────────────


def _fetch_razorpay_payment_metadata(rz_payment_id: str) -> dict:
    """Safely fetch payment method, RRN/reference, and gateway details from Razorpay API."""
    if not rz_payment_id or not str(rz_payment_id).startswith("pay_"):
        return {}
    try:
        client = _rz_client()
        rz_pay = client.payment.fetch(rz_payment_id)
        if not isinstance(rz_pay, dict):
            return {}
        acquirer = rz_pay.get("acquirer_data") or {}
        method = rz_pay.get("method") or "online"
        detail = {}
        if method == "upi":
            detail = {"vpa": rz_pay.get("vpa"), "rrn": acquirer.get("rrn"), "upi_transaction_id": acquirer.get("upi_transaction_id")}
        elif method == "card":
            card_obj = rz_pay.get("card") or {}
            detail = {"network": card_obj.get("network"), "last4": card_obj.get("last4"), "type": card_obj.get("type"), "issuer": card_obj.get("issuer")}
        elif method == "netbanking":
            detail = {"bank": rz_pay.get("bank"), "bank_transaction_id": acquirer.get("bank_transaction_id")}
        elif method == "wallet":
            detail = {"wallet": rz_pay.get("wallet")}
        return {
            "payment_method_detail": method,
            "payment_method_info": {k: v for k, v in detail.items() if v},
            "reference_id": acquirer.get("rrn") or acquirer.get("upi_transaction_id") or acquirer.get("bank_transaction_id") or acquirer.get("auth_code"),
            "gateway_response": {
                "status": rz_pay.get("status"),
                "method": method,
                "fee": (rz_pay.get("fee") or 0) / 100.0,
                "tax": (rz_pay.get("tax") or 0) / 100.0,
                "captured": rz_pay.get("captured"),
                "international": rz_pay.get("international"),
                "error_code": rz_pay.get("error_code"),
                "error_description": rz_pay.get("error_description"),
            },
        }
    except Exception:
        return {}


@router.post("/razorpay/webhook")
async def razorpay_webhook(request: Request):
    """
    Server-to-server Razorpay Webhook Handler.
    Handles: payment.authorized, payment.captured, payment.failed, order.paid,
    refund.created, refund.processed, refund.failed idempotently with full audit logging.
    """
    db = get_database()
    raw_body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")
    webhook_event_id = request.headers.get("X-Razorpay-Event-Id", "")

    if not razorpay_webhook_secret:
        _log_payment_event(db, "webhook_rejected", error="RAZORPAY_WEBHOOK_SECRET not configured")
        raise HTTPException(status_code=503, detail="Webhook secret not configured")

    expected_signature = hmac.new(
        razorpay_webhook_secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(expected_signature, signature):
        _log_payment_event(db, "webhook_signature_mismatch", error="Invalid X-Razorpay-Signature")
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    import json
    try:
        payload = json.loads(raw_body)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event = payload.get("event", "")
    pl_obj = payload.get("payload", {}) or {}
    pay_entity = (pl_obj.get("payment") or {}).get("entity") or {}
    ord_entity = (pl_obj.get("order") or {}).get("entity") or {}
    ref_entity = (pl_obj.get("refund") or {}).get("entity") or {}

    rz_payment_id = pay_entity.get("id") or ref_entity.get("payment_id")
    rz_order_id = pay_entity.get("order_id") or ord_entity.get("id")
    rz_refund_id = ref_entity.get("id")
    amount = ((pay_entity.get("amount") or ord_entity.get("amount") or ref_entity.get("amount") or 0)) / 100.0

    dedup_key = webhook_event_id or f"{event}:{rz_refund_id or rz_payment_id or rz_order_id}:{pay_entity.get('status') or ref_entity.get('status') or ord_entity.get('status') or ''}"
    existing_wh = db["webhook_events"].find_one({"dedup_key": dedup_key, "status": "processed"})
    if existing_wh:
        return {"success": True, "event": event, "idempotent_replay": True}

    wh_doc = {
        "dedup_key": dedup_key,
        "webhook_event_id": webhook_event_id or None,
        "event": event,
        "razorpay_order_id": rz_order_id,
        "razorpay_payment_id": rz_payment_id,
        "razorpay_refund_id": rz_refund_id,
        "amount": amount,
        "status": "processing",
        "attempts": 1,
        "raw_payload": payload,
        "created_at": now_utc(),
        "updated_at": now_utc(),
    }
    wh_res = db["webhook_events"].insert_one(wh_doc)
    wh_id = wh_res.inserted_id

    _log_payment_event(
        db,
        f"webhook_received:{event}",
        razorpay_order_id=rz_order_id,
        razorpay_payment_id=rz_payment_id,
        status=pay_entity.get("status") or ref_entity.get("status") or ord_entity.get("status"),
        amount=amount,
        raw_payload=payload,
    )

    try:
        if event == "payment.authorized":
            if rz_order_id:
                db["payments"].update_one(
                    {"razorpay_order_id": rz_order_id, "status": {"$in": ["created", "pending"]}},
                    {"$set": {
                        "status": "authorized",
                        "razorpay_payment_id": rz_payment_id,
                        "payment_method_detail": pay_entity.get("method"),
                        "updated_at": now_utc(),
                    }},
                )

        elif event in ("payment.captured", "order.paid"):
            acquirer = pay_entity.get("acquirer_data") or {}
            ref_id = acquirer.get("rrn") or acquirer.get("upi_transaction_id") or acquirer.get("bank_transaction_id")
            gw_meta = {
                "payment_method_detail": pay_entity.get("method") or "online",
                "reference_id": ref_id,
                "gateway_response": {
                    "status": pay_entity.get("status") or "captured",
                    "method": pay_entity.get("method"),
                    "fee": (pay_entity.get("fee") or 0) / 100.0,
                    "tax": (pay_entity.get("tax") or 0) / 100.0,
                },
            }
            if not pay_entity and rz_payment_id:
                gw_meta = _fetch_razorpay_payment_metadata(rz_payment_id) or gw_meta

            payment_record = db["payments"].find_one({"razorpay_order_id": rz_order_id}) if rz_order_id else None
            if payment_record:
                db["payments"].update_one(
                    {"_id": payment_record["_id"]},
                    {"$set": {
                        "status": "captured",
                        "razorpay_payment_id": rz_payment_id or payment_record.get("razorpay_payment_id"),
                        "transaction_id": rz_payment_id or payment_record.get("transaction_id"),
                        **gw_meta,
                        "reconciled_via_webhook": True,
                        "updated_at": now_utc(),
                    }},
                )
                if payment_record.get("order_id") and ObjectId.is_valid(str(payment_record["order_id"])):
                    db["orders"].update_one(
                        {"_id": ObjectId(str(payment_record["order_id"]))},
                        {"$set": {
                            "payment_status": "captured",
                            "status": "confirmed",
                            "razorpay_payment_id": rz_payment_id,
                            "updated_at": now_utc(),
                        }},
                    )
            else:
                db["payment_logs"].insert_one({
                    "razorpay_order_id": rz_order_id,
                    "razorpay_payment_id": rz_payment_id,
                    "event_type": "webhook_orphaned_payment",
                    "status": "needs_manual_review",
                    "amount": amount,
                    "raw_payload": payload,
                    "created_at": now_utc(),
                })

        elif event == "payment.failed":
            err_desc = pay_entity.get("error_description") or pay_entity.get("error_reason") or "Payment failed at gateway"
            if rz_order_id:
                db["payments"].update_one(
                    {"razorpay_order_id": rz_order_id, "status": {"$ne": "captured"}},
                    {"$set": {
                        "status": "failed",
                        "razorpay_payment_id": rz_payment_id,
                        "failure_reason": err_desc,
                        "gateway_response": {
                            "status": "failed",
                            "error_code": pay_entity.get("error_code"),
                            "error_description": err_desc,
                        },
                        "updated_at": now_utc(),
                    }},
                )
                p_doc = db["payments"].find_one({"razorpay_order_id": rz_order_id})
                if p_doc and p_doc.get("order_id") and ObjectId.is_valid(str(p_doc["order_id"])):
                    db["orders"].update_one(
                        {"_id": ObjectId(str(p_doc["order_id"])), "payment_status": "pending"},
                        {"$set": {"payment_status": "failed", "updated_at": now_utc()}},
                    )

        elif event in ("refund.created", "refund.processed", "refund.failed"):
            ref_amt = (ref_entity.get("amount") or 0) / 100.0
            if event == "refund.created":
                p_status, r_status = "refund_initiated", "processing"
            elif event == "refund.processed":
                p_status, r_status = "refunded", "success"
            else:
                p_status, r_status = None, "failed"

            if rz_payment_id and p_status:
                p_update = {"status": p_status, "refund_status": r_status, "updated_at": now_utc()}
                if event == "refund.processed" and ref_amt > 0:
                    p_update["refund_amount"] = ref_amt
                db["payments"].update_one({"razorpay_payment_id": rz_payment_id}, {"$set": p_update})
                if event == "refund.processed":
                    p_doc = db["payments"].find_one({"razorpay_payment_id": rz_payment_id})
                    if p_doc and p_doc.get("order_id") and ObjectId.is_valid(str(p_doc["order_id"])):
                        db["orders"].update_one(
                            {"_id": ObjectId(str(p_doc["order_id"]))},
                            {"$set": {"payment_status": "refunded", "refund_amount": ref_amt, "updated_at": now_utc()}},
                        )
            elif rz_payment_id and event == "refund.failed":
                db["payments"].update_one(
                    {"razorpay_payment_id": rz_payment_id},
                    {"$set": {"refund_status": "failed", "updated_at": now_utc()}},
                )

            if rz_refund_id:
                db["refunds"].update_one(
                    {"razorpay_refund_id": rz_refund_id},
                    {"$set": {"status": r_status, "updated_at": now_utc()}},
                )

        db["webhook_events"].update_one(
            {"_id": wh_id},
            {"$set": {"status": "processed", "processed_at": now_utc(), "updated_at": now_utc()}},
        )
    except Exception as wh_err:
        db["webhook_events"].update_one(
            {"_id": wh_id},
            {"$set": {"status": "failed", "error": str(wh_err), "updated_at": now_utc()}},
        )
        _log_payment_event(db, "webhook_processing_error", razorpay_order_id=rz_order_id, razorpay_payment_id=rz_payment_id, error=str(wh_err))
        raise HTTPException(status_code=500, detail=f"Webhook processing error: {wh_err}")

    return {"success": True, "event": event}


# ── 4. COD order ─────────────────────────────────────────────────────────────


async def _revalidate_checkout_serviceability(order_data: dict, db, is_cod: bool = False) -> None:
    """Revalidate delivery pincode serviceability via Shiprocket before confirming checkout."""
    addr = order_data.get("shipping_address") or {}
    dest_pin = str(addr.get("pincode") or addr.get("postal_code") or addr.get("zip") or "").strip()
    if not dest_pin:
        return
    try:
        from app.api.shipping import check_pincode_serviceability
        from app.services.shiprocket_service import get_shiprocket_service
        items = order_data.get("items") or []
        first_pid = str(items[0].get("product_id")) if items and items[0].get("product_id") else None
        sr = get_shiprocket_service()
        res = await check_pincode_serviceability(pincode=dest_pin, product_id=first_pid, force_refresh=False, sr=sr)
        if not res.get("serviceable"):
            raise HTTPException(
                status_code=400,
                detail=f"Currently, delivery is not available at pincode {dest_pin}.",
            )
        if is_cod and not res.get("cod_available"):
            raise HTTPException(
                status_code=400,
                detail=f"Cash on Delivery is not available at pincode {dest_pin}. Please choose online payment.",
            )
    except HTTPException:
        raise
    except Exception as sr_err:
        print(f"[Checkout Serviceability] Note for {dest_pin}: {sr_err}")


@router.post("/cod/create-order")
async def create_cod_order(order_data: dict, current_user: Optional[dict] = Depends(get_optional_current_user)):
    """
    Create a Cash-on-Delivery order. Supports authenticated users and guest checkouts.
    Unlike Razorpay orders, no payment has
    happened yet at this point, so stock IS validated before the order is
    created — a customer can never place a COD order for something that's
    already out of stock.
    """
    db = get_database()

    stock_items = _stock_items_from_order_data(order_data)
    if stock_items:
        inventory = InventoryService(db)
        errors = inventory.check_availability(stock_items)
        if errors:
            raise HTTPException(status_code=409, detail="; ".join(errors))

    # ── Resolve or Provision User for Guest Checkout ────────────────────
    resolved_user, access_token = _resolve_or_create_checkout_user(db, current_user, order_data)
    user_id = resolved_user.get("id") if resolved_user else None

    # Server-side price calculation and tamper integrity verification
    _validate_and_recalculate_order_pricing(order_data, db, user_id=user_id, is_authenticated_user=bool(current_user))
    await _revalidate_checkout_serviceability(order_data, db, is_cod=True)

    try:
        order_num = _gen_order_number()
        _enrich_order_items_with_seller(order_data, db)
        order_data.update(
            {
                "user_id": user_id,
                "order_number": order_num,
                "status": "confirmed",
                "payment_status": "pending",
                "payment_method": "COD",
                "created_at": now_utc(),
                "updated_at": now_utc(),
            }
        )
        result = db["orders"].insert_one(order_data)
        order_id = str(result.inserted_id)
        order_data["id"] = order_id
        order_data.pop("_id", None)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"COD order creation failed: {e}")

    _record_initial_order_log(db, order_id, "confirmed", "COD order placed")

    # Influencer collaboration referral attribution
    collab_ref = order_data.get("collab_ref") or order_data.get("coupon_code")
    if collab_ref:
        try:
            from app.services.collaboration_service import CollaborationService
            CollaborationService(db).attribute_order_if_eligible(order_id, collab_ref, order_data)
        except Exception as collab_err:
            print(f"[Collab] COD order attribution note: {collab_err}")

    if stock_items:
        try:
            InventoryService(db).reduce_stock_for_order(stock_items, order_id)
        except InsufficientStockError as exc:
            # Should be rare since we just checked availability above, but
            # a concurrent order could have taken the last unit in between.
            db["orders"].delete_one({"_id": ObjectId(order_id)})
            db["order_logs"].delete_many({"order_id": order_id})
            raise HTTPException(status_code=409, detail=str(exc))

    coupon_code = order_data.get("coupon_code")
    if coupon_code:
        try:
            CouponService(db).record_usage(coupon_code)
        except Exception as exc:
            print(f"[Coupon] failed to record usage for {coupon_code}: {exc}")

    shipping_addr = order_data.get("shipping_address", {})
    # Save payment record
    db["payments"].insert_one(
        {
            "razorpay_order_id": f"cod_{order_id}",
            "amount": order_data.get("total_amount", 0),
            "currency": "INR",
            "status": "cod_pending",
            "payment_method": "COD",
            "order_id": order_id,
            "order_number": order_num,
            "user_id": user_id,
            "customer_email": (resolved_user.get("email") if resolved_user else "") or order_data.get("customer_email", ""),
            "customer_name": shipping_addr.get("full_name", ""),
            "customer_phone": shipping_addr.get("phone", ""),
            "created_at": now_utc(),
            "updated_at": now_utc(),
        }
    )
    _log_payment_event(
        db,
        "cod_order_created",
        status="cod_pending",
        amount=order_data.get("total_amount"),
    )

    if user_id:
        try:
            db["users"].update_one(
                {"_id": ObjectId(user_id)},
                {"$inc": {"orders_count": 1}}
            )
        except Exception as exc:
            print(f"[User] Failed to increment orders_count: {exc}")

    # ── Process Reward Coins (Debit redeemed + Credit earned) ─────────────
    coins_res = {"coins_used": 0, "coin_discount": 0.0, "coins_earned": 0}
    try:
        from app.services.reward_coin_service import RewardCoinService
        coin_service = RewardCoinService(db)
        coins_to_redeem = int(order_data.get("coins_used") or 0)
        subtotal = float(order_data.get("subtotal") or order_data.get("total_amount") or 0)
        coins_res = coin_service.process_order_placement(
            user_id=user_id,
            order_id=order_id,
            order_number=order_num,
            items=order_data.get("items", []),
            coins_to_redeem=coins_to_redeem,
            subtotal=subtotal,
            is_prepaid=False
        )
        order_data["coins_used"] = coins_res["coins_used"]
        order_data["coin_discount"] = coins_res["coin_discount"]
        order_data["coins_earned"] = coins_res["coins_earned"]
        order_data["coins_awarded"] = coins_res.get("coins_awarded", True)
        db["orders"].update_one(
            {"_id": ObjectId(order_id)},
            {"$set": {
                "coins_used": coins_res["coins_used"],
                "coin_discount": coins_res["coin_discount"],
                "coins_earned": coins_res["coins_earned"],
                "coins_awarded": coins_res.get("coins_awarded", True)
            }}
        )
    except Exception as coin_err:
        print(f"[Coins] Error processing coins for order {order_id}: {coin_err}")

    notify_ctx = {**order_data, "_order_id_for_notify": order_id}
    _send_order_notifications(db, NotificationEvent.ORDER_CONFIRMED, notify_ctx, order_num, user_id)

    _trigger_shiprocket(order_id, order_data, db)

    # ── Meta Conversions API (CAPI) Purchase Event ────────────────────────
    _track_capi_purchase(order_data, order_id, db)

    return {
        "success": True,
        "order_id": order_id,
        "order_number": order_num,
        "order": _sanitize_for_json(order_data),
        "access_token": access_token,
        "user": _sanitize_for_json(resolved_user) if resolved_user else None,
        "message": "COD order placed successfully",
    }


# ── 5. Admin: Unified Payment Dashboard, Transactions, COD, Refunds & Reconciliation ──


def _expire_stale_created_payments(db):
    from datetime import timedelta
    cutoff = now_utc() - timedelta(minutes=30)
    db["payments"].update_many(
        {"status": "created", "created_at": {"$lt": cutoff}},
        {"$set": {"status": "failed", "failure_reason": "Payment Incomplete / Abandoned", "updated_at": now_utc()}},
    )


def _enrich_payment_record(p: dict, orders_map: dict, refunds_map: dict) -> dict:
    """Join payment record with order and refund documents for Admin Payment Dashboard."""
    rec = dict(p)
    rec["id"] = str(rec.pop("_id", rec.get("id", "")))
    oid = str(rec.get("order_id") or "")
    order = orders_map.get(oid) or {}
    addr = order.get("shipping_address") or {}
    items = order.get("items") or []

    is_cod = (rec.get("payment_method") or order.get("payment_method") or "").upper() == "COD" or str(rec.get("razorpay_order_id") or "").startswith("cod_")
    gateway = "COD" if is_cod else "Razorpay"

    # Refund aggregation
    order_refunds = refunds_map.get(oid, [])
    successful_refund_amt = sum(float(r.get("amount") or 0) for r in order_refunds if r.get("status") == "success")
    refund_amt = float(rec.get("refund_amount") or successful_refund_amt or 0.0)
    if rec.get("status") == "refunded" and refund_amt <= 0:
        refund_amt = float(rec.get("amount") or 0.0)

    refund_status = rec.get("refund_status")
    if not refund_status:
        if rec.get("status") == "refunded":
            refund_status = "refunded"
        elif rec.get("status") == "refund_initiated":
            refund_status = "processing"
        elif order_refunds:
            refund_status = order_refunds[-1].get("status")
        else:
            refund_status = "none"

    cod_collection_status = rec.get("cod_collection_status") or order.get("cod_collection_status") or (
        "collected" if rec.get("status") == "cod_completed" else ("pending" if is_cod else "n/a")
    )
    payment_received = bool(
        rec.get("status") == "captured"
        or (is_cod and (rec.get("status") == "cod_completed" or cod_collection_status == "collected" or rec.get("payment_received")))
    )

    rec.update({
        "transaction_id": rec.get("transaction_id") or rec.get("razorpay_payment_id") or rec.get("razorpay_order_id") or rec["id"],
        "order_number": rec.get("order_number") or order.get("order_number") or oid[:10],
        "customer_name": rec.get("customer_name") or addr.get("full_name") or addr.get("name") or order.get("customer_name") or "Customer",
        "customer_email": rec.get("customer_email") or addr.get("email") or order.get("customer_email") or "",
        "customer_phone": rec.get("customer_phone") or addr.get("phone") or order.get("customer_phone") or "",
        "payment_gateway": gateway,
        "payment_method": rec.get("payment_method") or ("COD" if is_cod else "Razorpay"),
        "payment_method_detail": rec.get("payment_method_detail") or ("cash_on_delivery" if is_cod else "online"),
        "order_status": order.get("status") or ("confirmed" if rec.get("status") in ("captured", "cod_pending", "cod_completed") else "pending"),
        "delivery_status": order.get("status") or "pending",
        "items": items,
        "product_summary": ", ".join(f"{it.get('product_name') or it.get('name', 'Item')} x{it.get('quantity', 1)}" for it in items) if items else "—",
        "subtotal": float(order.get("subtotal") or rec.get("amount") or 0),
        "discount_amount": float(order.get("discount_amount") or order.get("discount") or 0),
        "coupon_code": order.get("coupon_code"),
        "tax_amount": float(order.get("tax") or order.get("tax_amount") or 0),
        "shipping_fee": float(order.get("shipping_fee") or order.get("shipping_cost") or 0),
        "final_paid_amount": float(rec.get("amount") or order.get("total_amount") or 0),
        "refund_status": refund_status,
        "refund_amount": round(refund_amt, 2),
        "refunds": [
            {
                "id": str(r.get("_id", "")),
                "amount": float(r.get("amount") or 0),
                "status": r.get("status"),
                "reason": r.get("reason"),
                "razorpay_refund_id": r.get("razorpay_refund_id"),
                "created_at": r.get("created_at"),
            }
            for r in order_refunds
        ],
        "cod_collection_status": cod_collection_status,
        "payment_received": payment_received,
        "collection_date": rec.get("collection_date") or order.get("collection_date"),
        "collection_method": rec.get("collection_method") or order.get("collection_method"),
    })
    return _sanitize_for_json(rec)


def _build_payment_query(
    gateway: Optional[str] = None,
    status: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
) -> dict:
    from app.utils.timezone import ist_day_bounds_utc
    clauses = []

    if gateway and gateway.lower() != "all":
        gw = gateway.lower()
        if gw == "cod":
            clauses.append({"$or": [{"payment_method": {"$regex": "^cod$", "$options": "i"}}, {"razorpay_order_id": {"$regex": "^cod_"}}]})
        elif gw == "razorpay":
            clauses.append({"payment_method": {"$not": {"$regex": "^cod$", "$options": "i"}}, "razorpay_order_id": {"$not": {"$regex": "^cod_"}}})

    if status and status.lower() != "all":
        st = status.lower()
        if st in ("successful", "paid"):
            clauses.append({"status": {"$in": ["captured", "cod_completed"]}})
        elif st == "pending":
            clauses.append({"status": {"$in": ["cod_pending", "created", "authorized"]}})
        elif st == "failed":
            clauses.append({"status": "failed"})
        elif st == "refunded":
            clauses.append({"status": {"$in": ["refunded", "refund_initiated"]}})
        else:
            clauses.append({"status": st})

    if start_date or end_date:
        s_utc, e_utc = ist_day_bounds_utc(start_date=start_date, end_date=end_date)
        dt_filter = {}
        if s_utc:
            dt_filter["$gte"] = s_utc
        if e_utc:
            dt_filter["$lte"] = e_utc
        if dt_filter:
            clauses.append({"created_at": dt_filter})

    if search and search.strip():
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        clauses.append({
            "$or": [
                {"order_number": rx},
                {"order_id": rx},
                {"razorpay_payment_id": rx},
                {"razorpay_order_id": rx},
                {"transaction_id": rx},
                {"customer_name": rx},
                {"customer_email": rx},
                {"customer_phone": rx},
            ]
        })

    if not clauses:
        return {}
    return {"$and": clauses} if len(clauses) > 1 else clauses[0]


@router.get("/")
@router.get("/admin/transactions")
def get_all_payments(
    skip: int = 0,
    limit: int = 50,
    status: Optional[str] = None,
    gateway: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
    current_user: dict = Depends(require_admin),
):
    """List and search enriched payment transactions (Admin only)."""
    db = get_database()
    try:
        _expire_stale_created_payments(db)
        query = _build_payment_query(gateway=gateway, status=status, start_date=start_date, end_date=end_date, search=search)

        total = db["payments"].count_documents(query)
        raw_payments = list(db["payments"].find(query).sort("created_at", -1).skip(skip).limit(limit))

        order_ids = [str(p["order_id"]) for p in raw_payments if p.get("order_id")]
        valid_oids = [ObjectId(oid) for oid in order_ids if ObjectId.is_valid(oid)]
        orders_map = {}
        if valid_oids:
            for o in db["orders"].find({"_id": {"$in": valid_oids}}):
                orders_map[str(o["_id"])] = o

        refunds_map = {}
        if order_ids:
            for r in db["refunds"].find({"order_id": {"$in": order_ids}}):
                refunds_map.setdefault(str(r.get("order_id")), []).append(r)

        enriched = [_enrich_payment_record(p, orders_map, refunds_map) for p in raw_payments]
        return {"payments": enriched, "total": total, "skip": skip, "limit": limit}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/stats")
@router.get("/admin/overview")
def get_payment_stats(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    current_user: dict = Depends(require_admin),
):
    """Unified Payment Dashboard metrics separating Order Value, Successful Payments, and Collected Revenue."""
    db = get_database()
    try:
        _expire_stale_created_payments(db)
        query = _build_payment_query(start_date=start_date, end_date=end_date)
        payments = list(db["payments"].find(query))

        online_payments = [p for p in payments if not ((p.get("payment_method") or "").upper() == "COD" or str(p.get("razorpay_order_id") or "").startswith("cod_"))]
        cod_payments = [p for p in payments if (p.get("payment_method") or "").upper() == "COD" or str(p.get("razorpay_order_id") or "").startswith("cod_")]

        captured = [p for p in online_payments if p.get("status") == "captured"]
        cod_pending = [p for p in cod_payments if p.get("status") == "cod_pending"]
        cod_done = [p for p in cod_payments if p.get("status") == "cod_completed"]
        failed = [p for p in payments if p.get("status") == "failed"]
        pending_all = [p for p in payments if p.get("status") in ("cod_pending", "created", "authorized")]
        refunded = [p for p in payments if p.get("status") in ("refunded", "refund_initiated")]

        online_rev = round(sum(float(p.get("amount") or 0) for p in captured + [p for p in online_payments if p.get("status") in ("refunded", "refund_initiated")]), 2)
        cod_collected_rev = round(sum(float(p.get("amount") or 0) for p in cod_done), 2)
        cod_pending_rev = round(sum(float(p.get("amount") or 0) for p in cod_pending), 2)

        # Real refunds from refunds collection + refunded payments
        refund_docs = list(db["refunds"].find({"status": "success"}))
        refund_sum_from_docs = sum(float(r.get("amount") or 0) for r in refund_docs)
        refund_sum_from_payments = sum(float(p.get("refund_amount") or (p.get("amount") if p.get("status") == "refunded" else 0) or 0) for p in refunded)
        total_refund_amount = round(max(refund_sum_from_docs, refund_sum_from_payments), 2)

        net_collected_revenue = round(max(0.0, online_rev + cod_collected_rev - total_refund_amount), 2)

        return {
            "total_payments": len(payments),
            "total_online_payments": len(online_payments),
            "total_cod_orders": len(cod_payments),
            "total_successful_payments": len(captured) + len(cod_done),
            "pending_payments": len(pending_all),
            "failed_payments": len(failed),
            "refunded_payments": len(refunded),
            "total_refund_amount": total_refund_amount,
            "total_online_revenue": online_rev,
            "total_cod_collection": cod_collected_rev,
            "total_cod_pending_amount": cod_pending_rev,
            "net_collected_revenue": net_collected_revenue,
            # Legacy compatibility fields
            "captured": len(captured),
            "cod_pending": len(cod_pending),
            "cod_completed": len(cod_done),
            "failed": len(failed),
            "total_revenue": net_collected_revenue,
            "online_revenue": online_rev,
            "cod_revenue_pending": cod_pending_rev,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/admin/transactions/{payment_id}")
def get_admin_transaction_detail(payment_id: str, current_user: dict = Depends(require_admin)):
    """Complete transaction detail with order items, refunds, COD collection logs, and webhooks."""
    db = get_database()
    query = (
        {"$or": [{"_id": ObjectId(payment_id)}, {"razorpay_order_id": payment_id}, {"razorpay_payment_id": payment_id}]}
        if ObjectId.is_valid(payment_id)
        else {"$or": [{"razorpay_order_id": payment_id}, {"razorpay_payment_id": payment_id}, {"transaction_id": payment_id}]}
    )
    p = db["payments"].find_one(query)
    if not p:
        raise HTTPException(status_code=404, detail="Transaction not found")

    oid = str(p.get("order_id") or "")
    order = db["orders"].find_one({"_id": ObjectId(oid)}) if ObjectId.is_valid(oid) else None
    refunds = list(db["refunds"].find({"order_id": oid})) if oid else []
    cod_history = list(db["cod_collections"].find({"order_id": oid}).sort("created_at", -1)) if oid else []
    logs = list(db["payment_logs"].find({"razorpay_order_id": p.get("razorpay_order_id")}).sort("created_at", 1))
    webhooks = list(db["webhook_events"].find({"razorpay_order_id": p.get("razorpay_order_id")}).sort("created_at", -1))

    enriched = _enrich_payment_record(p, {oid: order} if order else {}, {oid: refunds} if refunds else {})
    return _sanitize_for_json({
        "transaction": enriched,
        "order": order,
        "logs": logs,
        "webhooks": webhooks,
        "cod_history": cod_history,
    })


@router.post("/admin/cod/{order_id}/collect")
def mark_cod_payment_collected(order_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Verify and record actual Cash-on-Delivery collection at delivery."""
    db = get_database()
    if not ObjectId.is_valid(order_id):
        raise HTTPException(status_code=400, detail="Invalid order_id")

    order = db["orders"].find_one({"_id": ObjectId(order_id)})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if str(order.get("payment_method") or "").upper() != "COD":
        raise HTTPException(status_code=400, detail="Only COD orders can be marked collected here.")

    collection_method = str(data.get("collection_method") or "Cash").strip()
    collected_amount = float(data.get("amount") if data.get("amount") is not None else order.get("total_amount", 0))
    notes = str(data.get("notes") or "").strip()
    now = now_utc()
    admin_id = str(current_user.get("id") or current_user.get("_id") or "admin")

    db["orders"].update_one(
        {"_id": ObjectId(order_id)},
        {"$set": {
            "payment_status": "paid",
            "cod_collection_status": "collected",
            "payment_received": True,
            "collection_date": now,
            "collection_method": collection_method,
            "updated_at": now,
        }},
    )
    db["payments"].update_one(
        {"$or": [{"order_id": order_id}, {"razorpay_order_id": f"cod_{order_id}"}]},
        {"$set": {
            "status": "cod_completed",
            "cod_collection_status": "collected",
            "payment_received": True,
            "collection_date": now,
            "collection_method": collection_method,
            "updated_at": now,
        }},
    )
    db["cod_collections"].insert_one({
        "order_id": order_id,
        "order_number": order.get("order_number"),
        "amount": collected_amount,
        "collection_method": collection_method,
        "collected_by": admin_id,
        "notes": notes,
        "created_at": now,
    })
    _log_payment_event(
        db,
        "cod_payment_collected",
        razorpay_order_id=f"cod_{order_id}",
        status="cod_completed",
        amount=collected_amount,
        raw_payload={"collected_by": admin_id, "collection_method": collection_method, "notes": notes},
    )
    return {"success": True, "message": "COD payment collection verified and recorded.", "order_id": order_id}


@router.post("/admin/refund")
def admin_initiate_refund(data: dict, current_user: dict = Depends(require_admin)):
    """Admin-initiated full or partial refund via real Razorpay API (or COD settlement)."""
    db = get_database()
    order_id = str(data.get("order_id") or "").strip()
    reason = str(data.get("reason") or "Admin initiated refund").strip()
    amount = data.get("amount")

    if not ObjectId.is_valid(order_id):
        raise HTTPException(status_code=400, detail="Valid order_id is required")
    order = db["orders"].find_one({"_id": ObjectId(order_id)})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    order_total = float(order.get("total_amount") or 0)
    refund_amt = float(amount) if amount is not None else order_total
    if refund_amt <= 0 or refund_amt > order_total:
        raise HTTPException(status_code=400, detail=f"Refund amount must be between ₹1 and ₹{order_total:.2f}")

    from app.services.refund_service import RefundService
    svc = RefundService(db)
    ref_doc = svc.create_refund(
        order_id=order_id,
        amount=refund_amt,
        reason=reason,
        initiated_by=str(current_user.get("id") or "admin"),
        auto_process=True,
    )

    is_partial = refund_amt < order_total
    if ref_doc.get("status") == "success":
        db["orders"].update_one(
            {"_id": ObjectId(order_id)},
            {"$set": {
                "payment_status": "partially_refunded" if is_partial else "refunded",
                "refund_amount": refund_amt,
                "updated_at": now_utc(),
            }},
        )
        db["payments"].update_one(
            {"order_id": order_id},
            {"$set": {
                "status": "refunded",
                "refund_status": "refunded",
                "refund_amount": refund_amt,
                "updated_at": now_utc(),
            }},
        )

    _log_payment_event(
        db,
        "admin_refund_initiated",
        razorpay_order_id=order.get("razorpay_order_id") or f"cod_{order_id}",
        razorpay_payment_id=order.get("razorpay_payment_id"),
        status=ref_doc.get("status"),
        amount=refund_amt,
        raw_payload={"reason": reason, "admin_id": current_user.get("id")},
    )
    return _sanitize_for_json({"success": True, "refund": ref_doc})


@router.post("/admin/reconcile")
def reconcile_razorpay_transactions(current_user: dict = Depends(require_admin)):
    """Compare live Razorpay payments & refunds with internal MongoDB records."""
    db = get_database()
    client = _rz_client()
    try:
        rz_payments = (client.payment.all({"count": 100}) or {}).get("items", [])
        rz_refunds = (client.refund.all({"count": 100}) or {}).get("items", [])
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch data from Razorpay API: {e}")

    db_payments = list(db["payments"].find({"razorpay_order_id": {"$not": {"$regex": "^cod_"}}}))
    by_rz_pay_id = {}
    duplicate_transactions = []
    for p in db_payments:
        pid = p.get("razorpay_payment_id")
        if pid:
            if pid in by_rz_pay_id:
                duplicate_transactions.append({"razorpay_payment_id": pid, "payment_ids": [str(by_rz_pay_id[pid]["_id"]), str(p["_id"])]})
            else:
                by_rz_pay_id[pid] = p
    by_rz_ord_id = {p.get("razorpay_order_id"): p for p in db_payments if p.get("razorpay_order_id")}

    rzp_captured_db_pending = []
    rzp_captured_db_missing = []
    amount_mismatches = []
    seen_rzp_ids = set()

    for rzp in rz_payments:
        r_pid = rzp.get("id")
        r_oid = rzp.get("order_id")
        r_status = rzp.get("status")
        r_amt = (rzp.get("amount") or 0) / 100.0
        seen_rzp_ids.add(r_pid)

        db_rec = by_rz_pay_id.get(r_pid) or by_rz_ord_id.get(r_oid)
        if r_status == "captured":
            if not db_rec:
                rzp_captured_db_missing.append({"razorpay_payment_id": r_pid, "razorpay_order_id": r_oid, "amount": r_amt, "method": rzp.get("method")})
            else:
                if db_rec.get("status") not in ("captured", "refunded", "refund_initiated"):
                    rzp_captured_db_pending.append({"db_id": str(db_rec["_id"]), "razorpay_payment_id": r_pid, "razorpay_order_id": r_oid, "db_status": db_rec.get("status"), "amount": r_amt})
                if abs(float(db_rec.get("amount") or 0) - r_amt) > 2.0:
                    amount_mismatches.append({"db_id": str(db_rec["_id"]), "razorpay_payment_id": r_pid, "db_amount": db_rec.get("amount"), "rzp_amount": r_amt})

    db_captured_rzp_unverified = []
    for p in db_payments:
        if p.get("status") == "captured":
            pid = p.get("razorpay_payment_id")
            if pid and pid not in seen_rzp_ids and str(pid).startswith("pay_"):
                # Verify directly via fetch before flagging
                try:
                    fetched = client.payment.fetch(pid)
                    if fetched.get("status") != "captured":
                        db_captured_rzp_unverified.append({"db_id": str(p["_id"]), "razorpay_payment_id": pid, "rzp_status": fetched.get("status")})
                except Exception:
                    db_captured_rzp_unverified.append({"db_id": str(p["_id"]), "razorpay_payment_id": pid, "rzp_status": "not_found_in_razorpay"})

    refund_mismatches = []
    for rzr in rz_refunds:
        if rzr.get("status") == "processed":
            db_ref = db["refunds"].find_one({"razorpay_refund_id": rzr.get("id")})
            if db_ref and db_ref.get("status") != "success":
                refund_mismatches.append({"razorpay_refund_id": rzr.get("id"), "db_status": db_ref.get("status"), "amount": (rzr.get("amount") or 0) / 100.0})

    return {
        "checked_razorpay_payments": len(rz_payments),
        "checked_razorpay_refunds": len(rz_refunds),
        "rzp_captured_db_pending": rzp_captured_db_pending,
        "rzp_captured_db_missing": rzp_captured_db_missing,
        "db_captured_rzp_unverified": db_captured_rzp_unverified,
        "amount_mismatches": amount_mismatches,
        "duplicate_transactions": duplicate_transactions,
        "refund_mismatches": refund_mismatches,
        "reconciled_at": now_utc().isoformat(),
    }


@router.post("/admin/reconcile/resolve")
def resolve_reconciliation_item(data: dict, current_user: dict = Depends(require_admin)):
    """Safely reconcile a payment record by verifying its authoritative state from Razorpay API."""
    db = get_database()
    rz_payment_id = str(data.get("razorpay_payment_id") or "").strip()
    if not rz_payment_id:
        raise HTTPException(status_code=400, detail="razorpay_payment_id is required")

    client = _rz_client()
    try:
        rzp = client.payment.fetch(rz_payment_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not fetch payment from Razorpay: {e}")

    if rzp.get("status") != "captured":
        raise HTTPException(status_code=400, detail=f"Razorpay payment status is '{rzp.get('status')}', cannot mark captured.")

    rz_order_id = rzp.get("order_id")
    amt = (rzp.get("amount") or 0) / 100.0
    gw_meta = _fetch_razorpay_payment_metadata(rz_payment_id)

    db["payments"].update_one(
        {"$or": [{"razorpay_payment_id": rz_payment_id}, {"razorpay_order_id": rz_order_id}]},
        {"$set": {
            "razorpay_payment_id": rz_payment_id,
            "razorpay_order_id": rz_order_id,
            "transaction_id": rz_payment_id,
            "amount": amt,
            "currency": rzp.get("currency", "INR"),
            "status": "captured",
            "payment_method": "Razorpay",
            "reconciled_by_admin": current_user.get("id"),
            **gw_meta,
            "updated_at": now_utc(),
        }},
        upsert=True,
    )
    _log_payment_event(db, "admin_reconciled", razorpay_order_id=rz_order_id, razorpay_payment_id=rz_payment_id, status="captured", amount=amt)
    return {"success": True, "message": f"Payment {rz_payment_id} verified & reconciled from Razorpay."}


@router.get("/admin/export")
def export_admin_payments_csv(
    status: Optional[str] = None,
    gateway: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    search: Optional[str] = None,
    current_user: dict = Depends(require_admin),
):
    """Export filtered Payment Transactions to CSV with IST timestamps."""
    import csv, io
    from fastapi.responses import Response
    from app.utils.timezone import format_ist_csv, now_ist

    db = get_database()
    query = _build_payment_query(gateway=gateway, status=status, start_date=start_date, end_date=end_date, search=search)
    raw_payments = list(db["payments"].find(query).sort("created_at", -1).limit(5000))
    order_ids = [str(p["order_id"]) for p in raw_payments if p.get("order_id")]
    valid_oids = [ObjectId(oid) for oid in order_ids if ObjectId.is_valid(oid)]
    orders_map = {str(o["_id"]): o for o in db["orders"].find({"_id": {"$in": valid_oids}})} if valid_oids else {}
    refunds_map = {}
    if order_ids:
        for r in db["refunds"].find({"order_id": {"$in": order_ids}}):
            refunds_map.setdefault(str(r.get("order_id")), []).append(r)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Transaction ID", "Order Number", "Gateway", "Method", "Customer Name", "Email", "Phone",
        "Products", "Subtotal (INR)", "Discount (INR)", "Shipping (INR)", "Final Amount (INR)",
        "Payment Status", "COD Collection Status", "Refund Amount (INR)", "Date & Time (IST)",
    ])
    for p in raw_payments:
        rec = _enrich_payment_record(p, orders_map, refunds_map)
        writer.writerow([
            rec["transaction_id"],
            rec["order_number"],
            rec["payment_gateway"],
            rec["payment_method_detail"],
            rec["customer_name"],
            rec["customer_email"],
            rec["customer_phone"],
            rec["product_summary"],
            rec["subtotal"],
            rec["discount_amount"],
            rec["shipping_fee"],
            rec["final_paid_amount"],
            rec["status"],
            rec["cod_collection_status"],
            rec["refund_amount"],
            format_ist_csv(p.get("created_at")),
        ])

    filename = f"nari_pehnawa_payments_{now_ist().strftime('%Y%m%d_%H%M%S')}.csv"
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ── 7. Admin: payment audit log for a specific payment/order ────────────────


@router.get("/logs/{razorpay_order_id}")
def get_payment_logs(razorpay_order_id: str, current_user: dict = Depends(require_admin)):
    """Full audit trail for a Razorpay order (Admin only) — every event
    from order_created through captured/failed/webhook reconciliation."""
    db = get_database()
    logs = list(
        db["payment_logs"]
        .find({"razorpay_order_id": razorpay_order_id})
        .sort("created_at", 1)
    )
    for log in logs:
        log["_id"] = str(log["_id"])
    return {"razorpay_order_id": razorpay_order_id, "logs": logs}


# ── 8. Customer/Admin: retry a failed payment ────────────────────────────────


@router.post("/retry/{order_id}")
def retry_payment(order_id: str, current_user: dict = Depends(get_current_user)):
    """
    Creates a fresh Razorpay order for an existing app order whose payment
    previously failed, so the customer can pay again without re-entering
    their address/cart. Only allowed while the order's payment_status is
    still 'pending' or 'failed' — an already-captured or COD order cannot
    be "retried".
    """
    from bson import ObjectId

    db = get_database()
    try:
        oid = ObjectId(order_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid order_id")

    order = db["orders"].find_one({"_id": oid})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if str(order.get("user_id")) != str(current_user.get("id")) and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Not authorised for this order")

    if order.get("payment_status") not in ("pending", "failed"):
        raise HTTPException(
            status_code=400,
            detail=f"Order payment_status is '{order.get('payment_status')}' — cannot retry",
        )

    client = _rz_client()
    amount = float(order.get("total_amount", 0))
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid order amount")

    try:
        rz_order = client.order.create(
            {
                "amount": int(amount * 100),
                "currency": "INR",
                "receipt": f"retry_{order_id[-10:]}_{''.join(random.choices(string.digits, k=4))}",
                "notes": {"order_id": order_id, "retry": "true"},
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Razorpay retry order creation failed: {e}")

    db["payments"].insert_one(
        {
            "razorpay_order_id": rz_order["id"],
            "amount": amount,
            "currency": "INR",
            "status": "created",
            "order_id": order_id,
            "order_number": order.get("order_number"),
            "user_id": current_user.get("id"),
            "is_retry": True,
            "created_at": now_utc(),
            "updated_at": now_utc(),
        }
    )
    _log_payment_event(
        db, "retry_order_created", razorpay_order_id=rz_order["id"], amount=amount
    )

    return {
        "razorpay_order_id": rz_order["id"],
        "amount": amount,
        "currency": rz_order["currency"],
        "key_id": razorpay_key_id,
        "order_id": order_id,
        "order_number": order.get("order_number"),
    }


# ── 9. Admin: update payment record (Strict Financial Immutability Enforced) ──


@router.put("/{payment_id}")
def update_payment(payment_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Admin: Payment records are strictly immutable financial transaction records.
    Modifications to amounts, gateway references, or verification statuses are strictly prohibited.
    """
    raise HTTPException(
        status_code=403,
        detail="Financial transaction records are strictly immutable. Payment amounts, transaction IDs, and statuses cannot be modified."
    )


# ── 10. Admin: delete payment record ─────────────────────────────────────────


@router.delete("/{payment_id}")
def delete_payment(payment_id: str, current_user: dict = Depends(require_admin)):
    """Admin: Delete payment record (supports cleanup of duplicate/failed test payments)."""
    from bson import ObjectId

    db = get_database()
    query = {}
    if ObjectId.is_valid(payment_id):
        query = {"$or": [{"_id": ObjectId(payment_id)}, {"razorpay_order_id": payment_id}, {"razorpay_payment_id": payment_id}]}
    else:
        query = {"$or": [{"razorpay_order_id": payment_id}, {"razorpay_payment_id": payment_id}]}

    existing = db["payments"].find_one(query)
    if not existing:
        raise HTTPException(status_code=404, detail="Payment record not found")

    db["payments"].delete_one({"_id": existing["_id"]})
    _log_payment_event(
        db,
        "admin_payment_deleted",
        razorpay_order_id=existing.get("razorpay_order_id"),
        razorpay_payment_id=existing.get("razorpay_payment_id"),
        status="deleted",
    )
    return {"success": True, "message": "Payment record deleted successfully"}
