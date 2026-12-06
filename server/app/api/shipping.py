"""
Shipping API routes — the public surface of the Shiprocket integration.

Endpoints:
    POST   /shipping/create-order            (admin)  create Shiprocket order for an app order
    POST   /shipping/generate-awb             (admin)  generate AWB / assign courier
    POST   /shipping/schedule-pickup          (admin)  schedule courier pickup
    GET    /shipping/track/{awb}              (auth)   live tracking by AWB
    POST   /shipping/cancel                   (admin)  cancel a shipment
    GET    /shipping/courier-serviceability   (auth)   list couriers + rates for a route
    GET    /shipping/label/{shipment_id}      (admin)  get shipping label PDF url
    GET    /shipping/invoice/{shipment_id}    (admin)  get invoice PDF url
    POST   /shipping/reassign-courier         (admin)  cancel + reassign a different courier
    POST   /shipping/fulfill/{order_id}       (admin)  full pipeline: create -> AWB -> pickup
    GET    /shipping/order/{order_id}         (auth)   customer/admin shipping status for an order
    POST   /shipping/webhook                          Shiprocket status-update webhook (no auth header,
                                                        verified via shared secret instead)

All admin-only endpoints require the `require_admin` dependency already used
elsewhere in this codebase. Customer-facing tracking endpoints require any
authenticated user and additionally verify the order belongs to them (or
that they're an admin) before returning data.
"""

from __future__ import annotations

from datetime import datetime, timezone
import re
from typing import List, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from pymongo.database import Database

from app.database import get_database
from app.database.repositories.shipping_repository import ShippingRepository
from app.models.shipping import ShippingEvent, ShippingInfo
from app.utils.timezone import now_utc
from app.schemas.shipping import (
    CancelShipmentRequest,
    CancelShipmentResponse,
    CourierOption,
    CreateShipmentRequest,
    CreateShipmentResponse,
    GenerateAWBRequest,
    GenerateAWBResponse,
    OrderShippingInfo,
    ReassignCourierRequest,
    SchedulePickupRequest,
    SchedulePickupResponse,
    ServiceabilityResponse,
    TrackShipmentResponse,
    GenerateManifestRequest,
    BulkActionRequest,
)
from app.security import get_current_user, require_admin
from app.services.shiprocket_service import (
    ShiprocketAPIError,
    ShiprocketService,
    build_tracking_summary,
    get_shiprocket_service,
)
from app.utils.shiprocket_helper import build_tracking_url, logger, map_shiprocket_status
from app.config import shiprocket_pickup_location, shiprocket_webhook_secret

router = APIRouter(prefix="/shipping", tags=["Shipping"])


# ── Dependencies ─────────────────────────────────────────────────────────────


def get_shipping_repository(db: Database = Depends(get_database)) -> ShippingRepository:
    return ShippingRepository(db)


def _require_order(order: Optional[dict], order_id: str) -> dict:
    if not order:
        raise HTTPException(status_code=404, detail=f"Order {order_id} not found")
    return order


async def _load_order_or_404(order_id: str, repo: ShippingRepository) -> dict:
    clean_id = str(order_id or "").strip()
    if not clean_id:
        raise HTTPException(status_code=400, detail="Missing order identifier")
    order = await repo.get_order(clean_id)
    return _require_order(order, clean_id)


def _shipping_info_response(order: dict) -> OrderShippingInfo:
    shipping = order.get("shipping", {}) or {}
    return OrderShippingInfo(
        order_id=str(order.get("_id")),
        order_number=order.get("order_number"),
        shiprocket_order_id=shipping.get("shiprocket_order_id"),
        shipment_id=shipping.get("shipment_id"),
        awb=shipping.get("awb"),
        tracking_number=shipping.get("tracking_number") or shipping.get("awb"),
        tracking_url=shipping.get("tracking_url"),
        courier_name=shipping.get("courier_name"),
        pickup_status=shipping.get("pickup_status", "not_scheduled"),
        shipment_status=shipping.get("shipment_status", "new"),
        pickup_date=shipping.get("pickup_date") or shipping.get("pickup_scheduled_date"),
        delivered_date=shipping.get("delivered_date"),
        shipping_cost=shipping.get("shipping_cost"),
        label_url=shipping.get("label_url"),
        invoice_url=shipping.get("invoice_url"),
        estimated_delivery=shipping.get("estimated_delivery"),
        current_status=shipping.get("current_status"),
    )


# ── Create order ─────────────────────────────────────────────────────────────


@router.post("/create-order", response_model=CreateShipmentResponse)
async def create_shipment(
    payload: CreateShipmentRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Create a Shiprocket order for an existing app order (Admin only)."""
    order = await _load_order_or_404(payload.order_id, repo)
    order_data = {k: v for k, v in order.items() if k != "_id"}
    dims = payload.dimensions.model_dump() if payload.dimensions else None

    try:
        result = await sr.create_order(payload.order_id, order_data, dims)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    info = ShippingInfo(
        shiprocket_order_id=result.get("order_id"),
        shipment_id=result.get("shipment_id"),
        shipment_status="order_created",
    )
    await repo.update_shipping_info(payload.order_id, info)

    return CreateShipmentResponse(
        success=True,
        order_id=payload.order_id,
        shiprocket_order_id=info.shiprocket_order_id,
        shipment_id=info.shipment_id,
        shipment_status=info.shipment_status,
        message="Shiprocket order created successfully",
    )


# ── Generate AWB ─────────────────────────────────────────────────────────────


@router.post("/generate-awb", response_model=GenerateAWBResponse)
async def generate_awb(
    payload: GenerateAWBRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate an AWB / assign a courier for a shipment (Admin only)."""
    try:
        result = await sr.generate_awb(payload.shipment_id, payload.courier_id)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    data = result.get("response", {}).get("data", result)
    awb_code = data.get("awb_code") or result.get("awb_code")
    courier_name = data.get("courier_name") or result.get("courier_name")
    courier_company_id = data.get("courier_company_id")

    order = await repo.find_order_by_shipment_id(payload.shipment_id)

    if order:
        await repo.update_shipping_info(
            str(order["_id"]),
            ShippingInfo(
                awb=awb_code,
                tracking_number=awb_code,
                courier_name=courier_name,
                courier_company_id=courier_company_id,
                tracking_url=build_tracking_url(awb_code),
                shipment_status="awb_assigned" if awb_code else "order_created",
            ),
        )

    return GenerateAWBResponse(
        success=bool(awb_code),
        shipment_id=payload.shipment_id,
        awb_code=awb_code,
        courier_name=courier_name,
        courier_company_id=courier_company_id,
        message="AWB generated successfully" if awb_code else "AWB generation returned no code",
    )


# ── Schedule pickup ──────────────────────────────────────────────────────────


@router.post("/schedule-pickup", response_model=SchedulePickupResponse)
async def schedule_pickup(
    payload: SchedulePickupRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Schedule a courier pickup for a shipment (Admin only)."""
    try:
        await sr.schedule_pickup(payload.shipment_id, payload.pickup_date)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    order = await repo.find_order_by_shipment_id(payload.shipment_id)
    scheduled_date = payload.pickup_date or now_utc().strftime("%Y-%m-%d")
    if order:
        await repo.update_shipping_info(
            str(order["_id"]),
            ShippingInfo(
                pickup_status="scheduled",
                pickup_scheduled_date=scheduled_date,
                shipment_status="pickup_scheduled",
            ),
        )

    return SchedulePickupResponse(
        success=True,
        shipment_id=payload.shipment_id,
        pickup_status="scheduled",
        pickup_scheduled_date=scheduled_date,
        message="Pickup scheduled successfully",
    )


# ── Tracking ─────────────────────────────────────────────────────────────────


@router.get("/track/{awb}", response_model=TrackShipmentResponse)
async def track_shipment(
    awb: str,
    current_user: dict = Depends(get_current_user),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Track a shipment by AWB for the order owner or an admin."""
    order = await repo.find_order_by_awb(awb)
    if not order:
        raise HTTPException(status_code=404, detail=f"No order found for AWB {awb}")
    if current_user.get("role") != "admin" and str(order.get("user_id")) != str(
        current_user.get("id")
    ):
        raise HTTPException(status_code=403, detail="Not authorised to track this order")

    try:
        raw = await sr.track_by_awb(awb)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=404, detail=f"No tracking data for AWB {awb}: {exc}")

    summary = build_tracking_summary(awb, raw)

    # Sync latest status back onto the order for fast subsequent reads.
    mapped_status = map_shiprocket_status(summary["current_status"])
    await repo.update_shipping_info(
        str(order["_id"]),
        ShippingInfo(
            current_status=summary["current_status"],
            shipment_status=mapped_status,
            estimated_delivery=summary.get("estimated_delivery") or None,
            delivered_date=summary.get("delivered_date") or None,
        ),
    )

    return TrackShipmentResponse(**summary, shipment_status=map_shiprocket_status(summary["current_status"]))


# ── Cancel ───────────────────────────────────────────────────────────────────


@router.post("/cancel", response_model=CancelShipmentResponse)
async def cancel_shipment(
    payload: CancelShipmentRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Cancel a shipment by order_id or a list of AWBs (Admin only)."""
    awbs = payload.awbs or []
    target_order_id = payload.order_id

    if target_order_id and not awbs:
        order = await _load_order_or_404(target_order_id, repo)
        awb = (order.get("shipping") or {}).get("awb") or order.get("awb_code") or order.get("tracking_number")
        sr_order_id = (order.get("shipping") or {}).get("shiprocket_order_id") or order.get("shiprocket_order_id")
        
        if awb:
            try:
                await sr.cancel_shipment([str(awb)])
            except Exception as e:
                print(f"[Shiprocket] Cancel shipment error: {e}")
        elif sr_order_id:
            try:
                await sr.cancel_order([int(sr_order_id)])
            except Exception as e:
                print(f"[Shiprocket] Cancel order error: {e}")

        await repo.update_order_status(target_order_id, "cancelled")
        try:
            repo.orders.update_one(
                {"_id": ObjectId(target_order_id)},
                {"$set": {
                    "shipping.shipment_status": "cancelled",
                    "shipment_status": "cancelled",
                    "status": "cancelled",
                    "updated_at": now_utc()
                }}
            )
        except Exception:
            pass

        return CancelShipmentResponse(success=True, message=f"Order {target_order_id} cancelled successfully")

    if not awbs:
        raise HTTPException(status_code=400, detail="Provide order_id or awbs to cancel")

    try:
        await sr.cancel_shipment(awbs)
    except Exception as exc:
        print(f"[Shiprocket API Error on cancel]: {exc}")

    for awb in awbs:
        await repo.update_shipping_by_awb(awb, {"shipment_status": "cancelled"})
        order = await repo.find_order_by_awb(awb)
        if order:
            await repo.update_order_status(str(order["_id"]), "cancelled")

    return CancelShipmentResponse(success=True, message=f"Cancelled {len(awbs)} shipment(s)")


# ── Serviceability ───────────────────────────────────────────────────────────


def _serviceability_response(raw: dict) -> ServiceabilityResponse:
    companies = (raw.get("data") or {}).get("available_courier_companies") or []
    options: List[CourierOption] = []
    for company in companies:
        courier_id = company.get("courier_company_id")
        if courier_id is None:
            continue
        options.append(
            CourierOption(
                courier_company_id=courier_id,
                courier_name=company.get("courier_name", ""),
                rate=float(company.get("rate", 0) or 0),
                estimated_delivery_days=str(company.get("estimated_delivery_days", "")),
                is_cod_available=bool(company.get("cod") or company.get("is_cod")),
                rating=company.get("rating"),
            )
        )
    options.sort(key=lambda option: option.rate)
    recommended = options[0].courier_company_id if options else None
    return ServiceabilityResponse(
        available_couriers=options,
        recommended_courier_id=recommended,
    )


@router.get("/courier-serviceability", response_model=ServiceabilityResponse)
async def courier_serviceability(
    pickup_postcode: str = Query(...),
    delivery_postcode: str = Query(...),
    weight: float = Query(0.5),
    cod: bool = Query(False),
    current_user: dict = Depends(get_current_user),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Check courier availability + rates between two pincodes."""
    try:
        raw = await sr.check_serviceability(pickup_postcode, delivery_postcode, weight, cod)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    return _serviceability_response(raw)


_PINCODE_CACHE: dict = {}
_PINCODE_CACHE_TTL_SECONDS = 900  # 15 minutes


async def _resolve_pickup_postcode_for_product(db, sr: ShiprocketService, product_id: Optional[str] = None) -> tuple[str, str]:
    """Resolve pickup postcode + nickname from product warehouse, seller, default warehouse, or Shiprocket."""
    pickup_name = None
    if product_id:
        prod = None
        if ObjectId.is_valid(str(product_id)):
            prod = db["products"].find_one({"_id": ObjectId(str(product_id))}, {"pickup_location": 1, "seller_id": 1})
        if not prod:
            prod = db["products"].find_one({"_id": str(product_id)}, {"pickup_location": 1, "seller_id": 1})
        if prod:
            pickup_name = prod.get("pickup_location")
            if not pickup_name and prod.get("seller_id") and ObjectId.is_valid(str(prod["seller_id"])):
                seller = db["sellers"].find_one({"_id": ObjectId(str(prod["seller_id"]))}, {"pickup_location": 1, "pincode": 1, "pin_code": 1})
                if seller:
                    s_pin = str(seller.get("pincode") or seller.get("pin_code") or "").strip()
                    if len(s_pin) == 6 and s_pin.isdigit():
                        return s_pin, str(seller.get("pickup_location") or "Seller")
                    pickup_name = seller.get("pickup_location")

    if pickup_name:
        wh = db["warehouses"].find_one({"pickup_location": pickup_name, "is_active": {"$ne": False}})
        if wh:
            w_pin = str(wh.get("pincode") or wh.get("pin_code") or "").strip()
            if len(w_pin) == 6 and w_pin.isdigit():
                return w_pin, str(wh.get("pickup_location") or pickup_name)

    default_wh = db["warehouses"].find_one({"is_default": True, "is_active": {"$ne": False}}) or db["warehouses"].find_one({"is_active": {"$ne": False}})
    if default_wh:
        w_pin = str(default_wh.get("pincode") or default_wh.get("pin_code") or "").strip()
        if len(w_pin) == 6 and w_pin.isdigit():
            return w_pin, str(default_wh.get("pickup_location") or "Default")

    # Fallback to Shiprocket registered primary pickup location
    locations = await sr.get_pickup_locations()
    configured_name = (shiprocket_pickup_location or "").strip().lower()
    pickup = next(
        (loc for loc in locations if str(loc.get("pickup_location") or "").strip().lower() == configured_name),
        None,
    ) or next((loc for loc in locations if loc.get("is_primary_location")), None) or (locations[0] if locations else None)
    p_pin = str((pickup or {}).get("pin_code") or "").strip()
    if len(p_pin) == 6 and p_pin.isdigit():
        return p_pin, str((pickup or {}).get("pickup_location") or "Primary")
    raise HTTPException(status_code=503, detail="Store pickup location is not configured for delivery checks")


@router.get("/check-pincode")
async def check_pincode_serviceability(
    pincode: str = Query(..., description="6-digit Indian delivery pincode"),
    product_id: Optional[str] = Query(None),
    force_refresh: bool = Query(False),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Public Shiprocket-only delivery pincode serviceability check (never hardcoded)."""
    import time
    clean_pin = pincode.strip()
    if not re.match(r"^[1-9]\d{5}$", clean_pin):
        raise HTTPException(status_code=422, detail="Please enter a valid 6-digit Indian pincode.")

    db = get_database()
    try:
        pickup_postcode, pickup_name = await _resolve_pickup_postcode_for_product(db, sr, product_id=product_id)
        cache_key = (pickup_postcode, clean_pin)
        now_ts = time.time()
        if not force_refresh and cache_key in _PINCODE_CACHE:
            cached_val, exp = _PINCODE_CACHE[cache_key]
            if now_ts < exp:
                return {**cached_val, "cached": True}

        # Check COD=True first; if empty, also check Prepaid (COD=False)
        raw_cod = await sr.check_serviceability(pickup_postcode, clean_pin, weight=0.5, cod=True)
        cod_companies = (raw_cod.get("data") or {}).get("available_courier_companies") or []
        prepaid_companies = cod_companies
        if not cod_companies:
            raw_pre = await sr.check_serviceability(pickup_postcode, clean_pin, weight=0.5, cod=False)
            prepaid_companies = (raw_pre.get("data") or {}).get("available_courier_companies") or []

        all_companies = cod_companies or prepaid_companies
        if not all_companies:
            res_payload = {
                "serviceable": False,
                "cod_available": False,
                "prepaid_available": False,
                "estimated_delivery_date": None,
                "etd_days": None,
                "courier_name": None,
                "pickup_location": pickup_name,
                "message": "Currently, delivery is not available at this pincode.",
            }
            _PINCODE_CACHE[cache_key] = (res_payload, now_ts + _PINCODE_CACHE_TTL_SECONDS)
            return res_payload

        best = sorted(all_companies, key=lambda c: float(c.get("rate") or 9999))[0]
        cod_ok = any(bool(c.get("cod") or c.get("is_cod")) for c in cod_companies)
        etd_raw = best.get("etd") or best.get("estimated_delivery_days")
        etd_days = str(best.get("estimated_delivery_days") or "").strip() or None

        res_payload = {
            "serviceable": True,
            "cod_available": cod_ok,
            "prepaid_available": True,
            "estimated_delivery_date": str(best.get("etd")) if best.get("etd") else None,
            "etd_days": etd_days,
            "courier_name": best.get("courier_name"),
            "pickup_location": pickup_name,
            "message": "Delivery Available",
        }
        _PINCODE_CACHE[cache_key] = (res_payload, now_ts + _PINCODE_CACHE_TTL_SECONDS)
        return res_payload
    except HTTPException:
        raise
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=503, detail="Unable to check delivery availability right now. Please try again.") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Unable to check delivery availability right now. Please try again.") from exc


@router.get("/customer-serviceability", response_model=ServiceabilityResponse)
async def customer_serviceability(
    delivery_postcode: str = Query(..., pattern=r"^[1-9]\d{5}$"),
    weight: float = Query(0.5, gt=0, le=50),
    cod: bool = Query(False),
    declared_value: Optional[float] = Query(None, gt=0),
    current_user: dict = Depends(get_current_user),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Check delivery from the store pickup without exposing its postcode."""
    try:
        locations = await sr.get_pickup_locations()
        configured_name = (shiprocket_pickup_location or "").strip().lower()
        pickup = next(
            (
                location
                for location in locations
                if str(
                    location.get("pickup_location")
                    or location.get("pickup_location_name")
                    or location.get("name")
                    or ""
                ).strip().lower()
                == configured_name
            ),
            None,
        )
        pickup = pickup or next(
            (location for location in locations if location.get("is_primary_location")),
            None,
        )
        pickup = pickup or (locations[0] if locations else None)
        pickup_postcode = str((pickup or {}).get("pin_code") or "").strip()
        if len(pickup_postcode) != 6 or not pickup_postcode.isdigit():
            raise HTTPException(
                status_code=503,
                detail="Store pickup location is not configured for delivery checks",
            )
        raw = await sr.check_serviceability(
            pickup_postcode,
            delivery_postcode,
            weight,
            cod,
            declared_value,
        )
    except HTTPException:
        raise
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    return _serviceability_response(raw)


# ── Label / Invoice ──────────────────────────────────────────────────────────


@router.get("/label/{shipment_id}")
async def get_label(
    shipment_id: int,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate/fetch the shipping label PDF URL for a shipment (Admin only)."""
    try:
        result = await sr.generate_label([shipment_id])
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    label_url = result.get("label_url")
    if not label_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return a label URL")

    order = await repo.find_order_by_shipment_id(shipment_id)
    if order:
        await repo.update_shipping_info(str(order["_id"]), ShippingInfo(label_url=label_url))

    return {"success": True, "shipment_id": shipment_id, "label_url": label_url}


@router.get("/invoice/{shipment_id}")
async def get_invoice(
    shipment_id: int,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate/fetch the invoice PDF URL for a shipment's Shiprocket order (Admin only)."""
    order = await repo.find_order_by_shipment_id(shipment_id)
    shiprocket_order_id = (order.get("shipping") or {}).get("shiprocket_order_id") if order else None
    if not shiprocket_order_id:
        raise HTTPException(
            status_code=404, detail="No Shiprocket order found for this shipment_id"
        )

    try:
        result = await sr.generate_invoice([shiprocket_order_id])
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    invoice_url = result.get("invoice_url")
    if not invoice_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return an invoice URL")

    if order:
        await repo.update_shipping_info(str(order["_id"]), ShippingInfo(invoice_url=invoice_url))

    return {"success": True, "shipment_id": shipment_id, "invoice_url": invoice_url}


# ── Reassign courier ─────────────────────────────────────────────────────────


@router.post("/reassign-courier")
async def reassign_courier(
    payload: ReassignCourierRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Cancel the current AWB and reassign a different courier (Admin only)."""
    try:
        result = await sr.reassign_courier(payload.shipment_id, payload.courier_id)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    data = result.get("response", {}).get("data", result)
    awb_code = data.get("awb_code") or result.get("awb_code")
    courier_name = data.get("courier_name") or result.get("courier_name")

    order = await repo.find_order_by_shipment_id(payload.shipment_id)
    if order:
        await repo.update_shipping_info(
            str(order["_id"]),
            ShippingInfo(
                awb=awb_code,
                tracking_number=awb_code,
                courier_name=courier_name,
                courier_company_id=payload.courier_id,
                tracking_url=build_tracking_url(awb_code),
                shipment_status="awb_assigned" if awb_code else "order_created",
            ),
        )

    return {"success": bool(awb_code), "awb_code": awb_code, "courier_name": courier_name}


# ── Full pipeline trigger (used automatically after payment, and manually) ──


class PickupLocationPayload(BaseModel):
    pickup_location: str = Field(..., min_length=2, max_length=60)
    name: str = Field(..., min_length=2)
    email: str = Field(..., min_length=3)
    phone: str = Field(..., min_length=10, max_length=15)
    address: str = Field(..., min_length=5)
    address_2: Optional[str] = ""
    city: str = Field(..., min_length=2)
    state: str = Field(..., min_length=2)
    country: str = "India"
    pin_code: str = Field(..., min_length=6, max_length=6)
    warehouse_id: Optional[str] = None
    location_type: Optional[str] = "warehouse"  # "warehouse" | "home" | "business" | "seller"
    is_default: bool = False
    is_active: bool = True


class PickupLocationUpdatePayload(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    address_2: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    warehouse_id: Optional[str] = None
    location_type: Optional[str] = None
    is_default: Optional[bool] = None
    is_active: Optional[bool] = None


async def _collect_dynamic_pickup_locations(db, sr: ShiprocketService, include_inactive: bool = True) -> dict:
    """Merge DB warehouses, seller pickup locations, and Shiprocket pickup addresses without duplicates."""
    wh_doc = db["admin_settings"].find_one({"key": "removed_warehouses"}, {"_id": 0, "locations": 1})
    removed_wh = {str(r).strip().lower() for r in (wh_doc.get("locations") if wh_doc else ["home-1"])}

    sr_locations = []
    sync_status = "synced"
    sync_error = None
    try:
        sr_locations = await sr.get_pickup_locations() or []
    except ShiprocketAPIError as exc:
        sync_status = "degraded"
        sync_error = str(exc)
    except Exception as exc:
        sync_status = "degraded"
        sync_error = f"Shiprocket unavailable: {exc}"

    sr_by_code = {}
    for loc in sr_locations:
        code = str(loc.get("pickup_location") or "").strip()
        if not code:
            continue
        code_lower = code.lower()
        city_lower = str(loc.get("city") or "").lower()
        if code_lower in removed_wh or code_lower == "home-1" or "allahabad" in city_lower or "prayagraj" in city_lower:
            continue
        sr_by_code[code_lower] = loc

    merged_by_code = {}
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Internal warehouses (single source of truth for warehouse mapping)
    for wh in db["warehouses"].find({}).sort("is_default", -1):
        code = str(wh.get("pickup_location") or wh.get("code") or "").strip()
        if not code:
            continue
        code_lower = code.lower()
        city_lower = str(wh.get("city") or "").lower()
        if code_lower in removed_wh or code_lower == "home-1" or "allahabad" in city_lower or "prayagraj" in city_lower:
            continue
        if not include_inactive and wh.get("is_active") is False:
            continue

        sr_match = sr_by_code.get(code_lower)
        sr_id = (sr_match or {}).get("id") or wh.get("shiprocket_pickup_id")
        if sr_match and sr_match.get("id") and wh.get("shiprocket_pickup_id") != sr_match.get("id"):
            db["warehouses"].update_one(
                {"_id": wh["_id"]},
                {"$set": {"shiprocket_pickup_id": sr_match.get("id"), "shiprocket_synced": True, "updated_at": now_iso}},
            )

        merged_by_code[code_lower] = {
            "id": str(wh["_id"]),
            "warehouse_id": str(wh["_id"]),
            "shiprocket_pickup_id": sr_id,
            "pickup_location": code,
            "name": wh.get("contact_name") or wh.get("name") or code,
            "phone": wh.get("phone") or "",
            "email": wh.get("email") or "",
            "address": wh.get("address") or "",
            "city": wh.get("city") or "",
            "state": wh.get("state") or "",
            "pin_code": str(wh.get("pincode") or wh.get("pin_code") or ""),
            "country": wh.get("country") or "India",
            "location_type": wh.get("location_type") or "warehouse",
            "is_active": wh.get("is_active", True),
            "is_default": bool(wh.get("is_default")),
            "is_primary_location": bool(wh.get("is_default") or (sr_match or {}).get("is_primary_location")),
            "shiprocket_synced": bool(sr_match or wh.get("shiprocket_synced")),
            "source": "warehouse",
        }

    # 2. Active seller pickup addresses (if registered)
    for seller in db["sellers"].find({"status": {"$in": ["approved", "active"]}}):
        s_code = str(seller.get("pickup_location") or (seller.get("warehouse") or {}).get("pickup_location") or "").strip()
        if not s_code or s_code.lower() in removed_wh or s_code.lower() in merged_by_code:
            continue
        sr_match = sr_by_code.get(s_code.lower())
        merged_by_code[s_code.lower()] = {
            "id": f"seller:{seller['_id']}",
            "warehouse_id": str(seller["_id"]),
            "shiprocket_pickup_id": (sr_match or {}).get("id"),
            "pickup_location": s_code,
            "name": seller.get("business_name") or seller.get("name") or s_code,
            "phone": seller.get("phone") or "",
            "email": seller.get("email") or "",
            "address": seller.get("address") or "",
            "city": seller.get("city") or "",
            "state": seller.get("state") or "",
            "pin_code": str(seller.get("pincode") or seller.get("pin_code") or ""),
            "country": "India",
            "location_type": "seller",
            "is_active": True,
            "is_default": False,
            "is_primary_location": False,
            "shiprocket_synced": bool(sr_match),
            "source": "seller",
        }

    # 3. Any Shiprocket-only pickup locations not yet in DB warehouses
    for code_lower, loc in sr_by_code.items():
        if code_lower in merged_by_code:
            continue
        merged_by_code[code_lower] = {
            "id": str(loc.get("id") or code_lower),
            "warehouse_id": None,
            "shiprocket_pickup_id": loc.get("id"),
            "pickup_location": loc.get("pickup_location"),
            "name": loc.get("name") or loc.get("pickup_location"),
            "phone": loc.get("phone") or "",
            "email": loc.get("email") or "",
            "address": loc.get("address") or "",
            "city": loc.get("city") or "",
            "state": loc.get("state") or "",
            "pin_code": str(loc.get("pin_code") or ""),
            "country": loc.get("country") or "India",
            "location_type": "shiprocket",
            "is_active": loc.get("status", 1) in (1, True, "1", "active"),
            "is_default": bool(loc.get("is_primary_location")),
            "is_primary_location": bool(loc.get("is_primary_location")),
            "shiprocket_synced": True,
            "source": "shiprocket",
        }

    locations = sorted(
        merged_by_code.values(),
        key=lambda x: (not x.get("is_default"), not x.get("is_primary_location"), str(x.get("pickup_location") or "").lower()),
    )
    return {
        "success": True,
        "locations": locations,
        "total": len(locations),
        "sync_status": sync_status,
        "sync_error": sync_error,
    }


@router.get("/pickup-locations")
async def get_pickup_locations(
    include_inactive: bool = Query(True),
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """List all dynamic pickup locations merged from warehouses, sellers, and Shiprocket (Admin only)."""
    return await _collect_dynamic_pickup_locations(get_database(), sr, include_inactive=include_inactive)


@router.post("/pickup-locations/sync")
async def sync_pickup_locations(
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Force-refresh pickup locations from Shiprocket and sync internal warehouse IDs."""
    return await _collect_dynamic_pickup_locations(get_database(), sr, include_inactive=True)


@router.post("/pickup-locations", status_code=201)
async def create_pickup_location(
    payload: PickupLocationPayload,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Create or update a dynamic pickup location in DB warehouses and sync with Shiprocket without duplicates."""
    db = get_database()
    clean_code = re.sub(r"[^A-Za-z0-9_-]", "_", payload.pickup_location.strip())
    if not clean_code:
        raise HTTPException(status_code=400, detail="Invalid pickup location code")

    if not re.match(r"^\d{6}$", payload.pin_code.strip()):
        raise HTTPException(status_code=400, detail="Valid 6-digit pincode is required")

    now_iso = datetime.now(timezone.utc).isoformat()
    if payload.is_default:
        db["warehouses"].update_many({}, {"$set": {"is_default": False}})

    sr_id = None
    sr_synced = False
    sr_warning = None
    try:
        sr_res = await sr.add_pickup_location({
            "pickup_location": clean_code,
            "name": payload.name.strip(),
            "email": payload.email.strip(),
            "phone": payload.phone.strip(),
            "address": payload.address.strip(),
            "address_2": (payload.address_2 or "").strip(),
            "city": payload.city.strip(),
            "state": payload.state.strip(),
            "country": payload.country.strip() or "India",
            "pin_code": payload.pin_code.strip(),
        })
        sr_id = (sr_res or {}).get("address", {}).get("id") or (sr_res or {}).get("pickup_id")
        sr_synced = True
    except Exception as exc:
        sr_warning = str(exc)

    existing = db["warehouses"].find_one({"pickup_location": {"$regex": f"^{re.escape(clean_code)}$", "$options": "i"}})
    doc = {
        "pickup_location": clean_code,
        "name": payload.name.strip(),
        "contact_name": payload.name.strip(),
        "email": payload.email.strip(),
        "phone": payload.phone.strip(),
        "address": payload.address.strip(),
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pincode": payload.pin_code.strip(),
        "country": payload.country.strip() or "India",
        "location_type": payload.location_type or "warehouse",
        "is_default": payload.is_default,
        "is_active": payload.is_active,
        "shiprocket_synced": sr_synced,
        "updated_at": now_iso,
    }
    if sr_id:
        doc["shiprocket_pickup_id"] = sr_id

    if existing:
        db["warehouses"].update_one({"_id": existing["_id"]}, {"$set": doc})
        wh_id = str(existing["_id"])
    else:
        doc["created_at"] = now_iso
        res = db["warehouses"].insert_one(doc)
        wh_id = str(res.inserted_id)

    db["admin_settings"].update_one(
        {"key": "removed_warehouses"},
        {"$pull": {"locations": clean_code}},
    )
    return {
        "success": True,
        "id": wh_id,
        "pickup_location": clean_code,
        "shiprocket_synced": sr_synced,
        "warning": sr_warning,
    }


@router.put("/pickup-locations/{location_id}")
async def update_pickup_location(
    location_id: str,
    payload: PickupLocationUpdatePayload,
    current_user: dict = Depends(require_admin),
):
    """Update pickup location details, active status, or default warehouse."""
    db = get_database()
    query = {"_id": ObjectId(location_id)} if ObjectId.is_valid(location_id) else {"pickup_location": location_id}
    existing = db["warehouses"].find_one(query)
    if not existing:
        raise HTTPException(status_code=404, detail="Pickup location not found in warehouse registry")

    update_fields = {k: v for k, v in payload.model_dump(exclude_unset=True).items()}
    if "pin_code" in update_fields:
        pin = str(update_fields.pop("pin_code") or "").strip()
        if not re.match(r"^\d{6}$", pin):
            raise HTTPException(status_code=400, detail="Valid 6-digit pincode is required")
        update_fields["pincode"] = pin
    if "name" in update_fields and update_fields["name"]:
        update_fields["contact_name"] = update_fields["name"]
    if update_fields.get("is_default") is True:
        db["warehouses"].update_many({}, {"$set": {"is_default": False}})
    update_fields["updated_at"] = datetime.now(timezone.utc).isoformat()

    db["warehouses"].update_one({"_id": existing["_id"]}, {"$set": update_fields})
    return {"success": True, "id": str(existing["_id"]), "updated": update_fields}


@router.delete("/pickup-locations/{location_name}")
async def delete_pickup_location(
    location_name: str,
    current_user: dict = Depends(require_admin),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Admin: Remove / deactivate a warehouse pickup location."""
    db = get_database()
    clean_name = location_name.strip()
    db["admin_settings"].update_one(
        {"key": "removed_warehouses"},
        {"$addToSet": {"locations": clean_name}},
        upsert=True
    )
    # Also clean any products pointing to this warehouse to fallback to Home
    db["products"].update_many(
        {"pickup_location": clean_name},
        {"$set": {"pickup_location": "Home"}}
    )
    return {"success": True, "message": f"Warehouse '{clean_name}' removed successfully"}


@router.post("/fulfill/{order_id}")
async def fulfill_order(
    order_id: str,
    pickup_location: Optional[str] = Query(None),
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """
    Run the full pipeline for an existing order: create Shiprocket order ->
    generate AWB -> assign courier -> schedule pickup -> persist everything.
    Optionally accepts a custom pickup_location nickname.
    """
    order = await _load_order_or_404(order_id, repo)
    order_data = {k: v for k, v in order.items() if k != "_id"}
    
    # Priority: explicit param -> order.warehouse_assigned -> order.pickup_location -> product stock resolution
    chosen_warehouse = (
        pickup_location
        or order.get("warehouse_assigned")
        or order.get("pickup_location")
    )

    if chosen_warehouse:
        order_data["pickup_location"] = str(chosen_warehouse).strip()
    else:
        # Fallback to resolve from seller/warehouse in the order products
        items = order_data.get("items", []) or []
        for item in items:
            pid = item.get("product_id") or item.get("id") or item.get("_id")
            if pid:
                try:
                    from bson import ObjectId
                    db = get_database()
                    prod = db["products"].find_one({"_id": ObjectId(str(pid))})
                    if prod:
                        # 1. Check if product belongs to a seller
                        seller_id = prod.get("seller_id")
                        if seller_id:
                            try:
                                seller = db["sellers"].find_one({"_id": ObjectId(str(seller_id))})
                                if seller:
                                    s_pickup = seller.get("pickup_location") or (seller.get("warehouse") or {}).get("pickup_location")
                                    if s_pickup:
                                        order_data["pickup_location"] = str(s_pickup).strip()
                                        # Auto-sync seller warehouse with Shiprocket if needed
                                        wh_data = seller.get("warehouse")
                                        if wh_data and not wh_data.get("is_synced_shiprocket"):
                                            try:
                                                sr_res = await sr.add_pickup_location(wh_data)
                                                if sr_res.get("success"):
                                                    db["sellers"].update_one(
                                                        {"_id": seller["_id"]},
                                                        {"$set": {"warehouse.is_synced_shiprocket": True}}
                                                    )
                                            except Exception as sync_err:
                                                logger.warning("Auto-sync seller warehouse failed: %s", sync_err)
                                        break
                            except Exception as s_err:
                                logger.warning("Seller lookup failed in shipping fulfill: %s", s_err)

                        # 2. Check product's explicit pickup_location
                        if prod.get("pickup_location"):
                            order_data["pickup_location"] = str(prod["pickup_location"]).strip()
                            break

                        # 3. Fallback to in-house store warehouse
                        sz = item.get("size")
                        wh_size_stock = prod.get("warehouse_size_stock") or {}
                        wh_stock = prod.get("warehouse_stock") or {}
                        if sz:
                            if int(wh_size_stock.get("Home", {}).get(sz, 0) or 0) > 0:
                                order_data["pickup_location"] = "Home"
                                break
                            elif int(wh_size_stock.get("home-1", {}).get(sz, 0) or 0) > 0:
                                order_data["pickup_location"] = "home-1"
                                break
                        if int(wh_stock.get("Home", 0) or 0) > 0:
                            order_data["pickup_location"] = "Home"
                            break
                        elif int(wh_stock.get("home-1", 0) or 0) > 0:
                            order_data["pickup_location"] = "home-1"
                            break
                except Exception:
                    pass

    try:
        result = await sr.fulfill_order(order_id, order_data, repo)
        
        # Persist the exact warehouse assigned on the order record
        final_pickup = order_data.get("pickup_location") or "Home"
        from bson import ObjectId
        get_database()["orders"].update_one(
            {"_id": ObjectId(order_id)},
            {"$set": {
                "warehouse_assigned": final_pickup,
                "pickup_location": final_pickup,
                "updated_at": now_utc()
            }}
        )
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    return {"success": True, "order_id": order_id, "shipping": result}


# ── Customer + Admin: order shipping info ────────────────────────────────────


@router.get("/order/{order_id}", response_model=OrderShippingInfo)
async def get_order_shipping(
    order_id: str,
    current_user: dict = Depends(get_current_user),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Fetch stored shipping/tracking info for an order (owner, seller, or admin)."""
    order = await _load_order_or_404(order_id, repo)

    is_admin = current_user.get("role") in ("admin", "super_admin") or bool(current_user.get("is_admin"))
    is_owner = str(order.get("user_id")) == str(current_user.get("id"))
    if not is_owner and current_user.get("email"):
        is_owner = (
            order.get("customer_email") == current_user.get("email")
            or (order.get("shipping_address") or {}).get("email") == current_user.get("email")
        )
    if not is_owner and current_user.get("phone"):
        is_owner = (
            order.get("phone") == current_user.get("phone")
            or (order.get("shipping_address") or {}).get("phone") == current_user.get("phone")
        )

    # Check if seller owns products in this order
    is_seller = False
    if current_user.get("role") == "seller" or current_user.get("is_seller"):
        sid = str(current_user.get("id"))
        for it in order.get("items", []) or []:
            if str(it.get("seller_id")) == sid:
                is_seller = True
                break

    if not (is_admin or is_owner or is_seller):
        raise HTTPException(status_code=403, detail="Not authorised to view this order")

    return _shipping_info_response(order)


# ── Webhook ──────────────────────────────────────────────────────────────────


@router.post("/webhook")
async def shiprocket_webhook(
    payload: dict,
    x_api_key: Optional[str] = Header(None, alias="X-Api-Key"),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """
    Receives Shiprocket status-update webhooks (order created, pickup
    scheduled, in transit, out for delivery, delivered, RTO, cancelled) and
    updates the matching order automatically.

    Shiprocket calls this endpoint server-to-server, so authentication is
    via a shared secret configured on both sides (Shiprocket panel ->
    Settings -> API -> Webhook, and SHIPROCKET_WEBHOOK_SECRET here) rather
    than a user JWT.
    """
    if shiprocket_webhook_secret and x_api_key != shiprocket_webhook_secret:
        logger.warning("Rejected webhook call with invalid X-Api-Key")
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    awb = payload.get("awb") or payload.get("awb_code")
    order_id_field = payload.get("order_id")
    raw_status = payload.get("current_status") or payload.get("shipment_status") or ""
    mapped_status = map_shiprocket_status(raw_status)

    await repo.log_event(
        ShippingEvent(
            awb=awb,
            order_id=str(order_id_field) if order_id_field else None,
            event_type=raw_status or mapped_status,
            raw_payload=payload,
        )
    )

    order = await repo.find_order_by_awb(awb) if awb else None
    if not order and order_id_field:
        order = await repo.find_order_by_shiprocket_order_id(order_id_field)

    if not order:
        logger.warning("Webhook for unknown shipment (awb=%s order_id=%s)", awb, order_id_field)
        return {"success": True, "matched": False}

    update = ShippingInfo(
        current_status=raw_status or None,
        shipment_status=mapped_status,
        courier_name=payload.get("courier_name") or None,
    )
    if mapped_status == "delivered":
        update.delivered_date = now_utc().strftime("%Y-%m-%d")

    await repo.update_shipping_info(str(order["_id"]), update)

    # Mirror the shipment status onto the order's top-level `status` field so
    # existing admin/customer order views (which read `order.status`) reflect
    # the shipment lifecycle without needing to know about `shipping.*`.
    order_status_map = {
        "delivered": "delivered",
        "in_transit": "shipped",
        "out_for_delivery": "shipped",
        "picked_up": "shipped",
        "cancelled": "cancelled",
    }
    if mapped_status in order_status_map:
        await repo.update_order_status(str(order["_id"]), order_status_map[mapped_status])

    return {"success": True, "matched": True, "order_id": str(order["_id"]), "status": mapped_status}


# ── Manifest & Bulk Actions Endpoints ──────────────────────────────────────────


@router.post("/manifest/generate")
async def generate_manifest_route(
    payload: GenerateManifestRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate and print manifest for a list of shipment IDs (Admin only)."""
    if not payload.shipment_ids:
        raise HTTPException(status_code=400, detail="shipment_ids list cannot be empty")
    
    try:
        # Step 1: Generate manifest
        await sr.generate_manifest(payload.shipment_ids)
        # Step 2: Print manifest (returns print URL)
        print_res = await sr.print_manifest(payload.shipment_ids)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    manifest_url = print_res.get("manifest_url")
    if not manifest_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return a manifest URL")

    # Update manifest URL for all matching orders in database
    for shipment_id in payload.shipment_ids:
        order = await repo.find_order_by_shipment_id(shipment_id)
        if order:
            await repo.update_shipping_info(
                str(order["_id"]),
                ShippingInfo(manifest_url=manifest_url)
            )

    return {"success": True, "manifest_url": manifest_url}


@router.get("/manifest/{shipment_id}")
async def get_manifest_route(
    shipment_id: int,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Get or generate the manifest PDF URL for a shipment (Admin only)."""
    order = await repo.find_order_by_shipment_id(shipment_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found for this shipment_id")

    # If already generated, return existing URL
    existing_url = (order.get("shipping") or {}).get("manifest_url")
    if existing_url:
        return {"success": True, "shipment_id": shipment_id, "manifest_url": existing_url}

    # Otherwise, generate and print
    try:
        await sr.generate_manifest([shipment_id])
        print_res = await sr.print_manifest([shipment_id])
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    manifest_url = print_res.get("manifest_url")
    if not manifest_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return a manifest URL")

    await repo.update_shipping_info(
        str(order["_id"]),
        ShippingInfo(manifest_url=manifest_url)
    )

    return {"success": True, "shipment_id": shipment_id, "manifest_url": manifest_url}


@router.post("/bulk/invoices")
async def bulk_generate_invoices(
    payload: BulkActionRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate consolidated invoices for multiple orders in bulk (Admin only)."""
    if not payload.ids:
        raise HTTPException(status_code=400, detail="Order IDs list cannot be empty")

    shiprocket_order_ids = []
    matched_orders = []
    
    for oid in payload.ids:
        order = await repo.get_order(str(oid)) if len(str(oid)) == 24 else None
        if not order:
            # Try finding by shiprocket order ID directly
            order = await repo.find_order_by_shiprocket_order_id(oid)
        
        if order:
            sr_order_id = (order.get("shipping") or {}).get("shiprocket_order_id")
            if sr_order_id:
                shiprocket_order_ids.append(sr_order_id)
                matched_orders.append(order)

    if not shiprocket_order_ids:
        raise HTTPException(status_code=404, detail="No matching Shiprocket orders found")

    try:
        result = await sr.generate_invoice(shiprocket_order_ids)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    invoice_url = result.get("invoice_url")
    if not invoice_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return an invoice URL")

    # Update invoice url in DB for all matched orders
    for order in matched_orders:
        await repo.update_shipping_info(
            str(order["_id"]),
            ShippingInfo(invoice_url=invoice_url)
        )

    return {"success": True, "invoice_url": invoice_url, "processed_count": len(shiprocket_order_ids)}


@router.post("/bulk/labels")
async def bulk_generate_labels(
    payload: GenerateManifestRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate consolidated shipping labels for multiple shipments in bulk (Admin only)."""
    if not payload.shipment_ids:
        raise HTTPException(status_code=400, detail="shipment_ids list cannot be empty")

    try:
        result = await sr.generate_label(payload.shipment_ids)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    label_url = result.get("label_url")
    if not label_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return a label URL")

    # Update label url in DB for all matched orders
    for shipment_id in payload.shipment_ids:
        order = await repo.find_order_by_shipment_id(shipment_id)
        if order:
            await repo.update_shipping_info(
                str(order["_id"]),
                ShippingInfo(label_url=label_url)
            )

    return {"success": True, "label_url": label_url, "processed_count": len(payload.shipment_ids)}


@router.post("/bulk/manifests")
async def bulk_generate_manifests(
    payload: GenerateManifestRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Generate consolidated manifests for multiple shipments in bulk (Admin only)."""
    if not payload.shipment_ids:
        raise HTTPException(status_code=400, detail="shipment_ids list cannot be empty")

    try:
        await sr.generate_manifest(payload.shipment_ids)
        result = await sr.print_manifest(payload.shipment_ids)
    except ShiprocketAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    manifest_url = result.get("manifest_url")
    if not manifest_url:
        raise HTTPException(status_code=502, detail="Shiprocket did not return a manifest URL")

    # Update manifest url in DB for all matched orders
    for shipment_id in payload.shipment_ids:
        order = await repo.find_order_by_shipment_id(shipment_id)
        if order:
            await repo.update_shipping_info(
                str(order["_id"]),
                ShippingInfo(manifest_url=manifest_url)
            )

    return {"success": True, "manifest_url": manifest_url, "processed_count": len(payload.shipment_ids)}


@router.post("/bulk/sync")
async def bulk_sync_shipments(
    payload: GenerateManifestRequest,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """Sync tracking/shipping statuses in bulk for multiple shipment IDs (Admin only)."""
    if not payload.shipment_ids:
        raise HTTPException(status_code=400, detail="shipment_ids list cannot be empty")

    success_count = 0
    for shipment_id in payload.shipment_ids:
        order = await repo.find_order_by_shipment_id(shipment_id)
        if order:
            awb = (order.get("shipping") or {}).get("awb")
            if awb:
                try:
                    raw = await sr.track_by_awb(awb)
                    summary = build_tracking_summary(awb, raw)
                    mapped_status = map_shiprocket_status(summary["current_status"])
                    await repo.update_shipping_info(
                        str(order["_id"]),
                        ShippingInfo(
                            current_status=summary["current_status"],
                            shipment_status=mapped_status,
                            estimated_delivery=summary.get("estimated_delivery") or None,
                            delivered_date=summary.get("delivered_date") or None,
                        )
                    )
                    # Mirror order status
                    order_status_map = {
                        "delivered": "delivered",
                        "in_transit": "shipped",
                        "out_for_delivery": "shipped",
                        "picked_up": "shipped",
                        "cancelled": "cancelled",
                    }
                    if mapped_status in order_status_map:
                        await repo.update_order_status(str(order["_id"]), order_status_map[mapped_status])
                    success_count += 1
                except Exception:
                    pass

    return {"success": True, "processed_count": len(payload.shipment_ids), "synced_count": success_count}


@router.get("/track-public/{query}")
async def track_shipment_public(
    query: str,
    contact: Optional[str] = None,
    pincode: Optional[str] = None,
    sr: ShiprocketService = Depends(get_shiprocket_service),
    repo: ShippingRepository = Depends(get_shipping_repository),
):
    """
    Unified public order & shipment tracking endpoint.
    Supports MongoDB Order ID, Order Number (NP-1002), Shiprocket AWB, Shipment ID,
    as well as mobile number / email and pincode verification.
    No authorization required. Returns customer-safe normalized tracking details.
    """
    clean_query = (query or "").strip()
    if clean_query.lower() in ("search", "lookup", "none", "null", "all"):
        clean_query = ""

    order = await repo.find_order_by_any_identifier(clean_query, contact=contact, pincode=pincode)

    if order:
        shipping = order.get("shipping", {}) or {}
        awb = shipping.get("awb")
        shipping_addr = order.get("shipping_address") or {}
        customer_name = (
            (shipping_addr.get("full_name") if isinstance(shipping_addr, dict) else "")
            or order.get("customer_name")
            or "Customer"
        )

        items_summary = []
        for itm in order.get("items", []) or []:
            items_summary.append({
                "product_name": itm.get("product_name") or itm.get("name") or "Ethnic Wear",
                "quantity": itm.get("quantity", 1),
                "price": itm.get("price", 0),
                "size": itm.get("size"),
                "color": itm.get("color"),
                "image": itm.get("image") or ""
            })

        order_status = str(order.get("status", "processing")).lower()
        can_cancel = order_status in ("pending", "confirmed", "paid", "processing") and not awb
        
        # Return window check: default 3 days from delivery / completion, or admin locked
        return_days = int(order.get("return_days") or 3)
        is_return_window_open = not bool(order.get("return_window_locked"))
        delivery_time = order.get("delivered_at") or order.get("updated_at")
        if is_return_window_open and delivery_time:
            if isinstance(delivery_time, str):
                try:
                    delivery_time = datetime.fromisoformat(delivery_time.replace("Z", "+00:00"))
                except Exception:
                    delivery_time = None
            if delivery_time:
                now = datetime.now(delivery_time.tzinfo) if delivery_time.tzinfo else now_utc()
                if (now - delivery_time).total_seconds() > return_days * 86400:
                    is_return_window_open = False

        can_return = order_status in ("delivered", "completed") and is_return_window_open

        base_res = {
            "order_id": str(order.get("_id")),
            "order_number": order.get("order_number") or str(order.get("_id")),
            "customer_name": customer_name,
            "created_at": order.get("created_at"),
            "payment_method": order.get("payment_method") or "Prepaid",
            "total_amount": float(order.get("total_amount") or 0),
            "order_status": order_status,
            "items": items_summary,
            "can_cancel": can_cancel,
            "can_return": can_return,
            "pincode": (shipping_addr.get("postal_code") or shipping_addr.get("zip") or shipping_addr.get("pincode") or "") if isinstance(shipping_addr, dict) else "",
        }

        if not awb:
            base_res.update({
                "current_status": "Order Placed / Processing",
                "shipment_status": "new",
                "courier_name": shipping.get("courier_name") or "Shiprocket Courier Partner",
                "tracking_history": []
            })
            return base_res

        try:
            raw = await sr.track_by_awb(awb)
            summary = build_tracking_summary(awb, raw)
            mapped_status = map_shiprocket_status(summary["current_status"])
            
            # Sync latest status back to DB
            await repo.update_shipping_info(
                str(order["_id"]),
                ShippingInfo(
                    current_status=summary["current_status"],
                    shipment_status=mapped_status,
                    estimated_delivery=summary.get("estimated_delivery") or None,
                    delivered_date=summary.get("delivered_date") or None,
                )
            )
            
            # Mirror order status
            order_status_map = {
                "delivered": "delivered",
                "in_transit": "shipped",
                "out_for_delivery": "shipped",
                "picked_up": "shipped",
                "cancelled": "cancelled",
            }
            if mapped_status in order_status_map:
                await repo.update_order_status(str(order["_id"]), order_status_map[mapped_status])
                base_res["order_status"] = order_status_map[mapped_status]
                
            base_res.update({
                "awb": awb,
                "current_status": summary["current_status"],
                "shipment_status": mapped_status,
                "courier_name": summary.get("courier_name"),
                "estimated_delivery": summary.get("estimated_delivery"),
                "delivered_date": summary.get("delivered_date"),
                "tracking_url": summary.get("tracking_url"),
                "tracking_history": summary.get("tracking_history")
            })
            return base_res
        except Exception:
            # Fallback to local stored info
            base_res.update({
                "awb": awb,
                "current_status": shipping.get("current_status", "In Transit"),
                "shipment_status": shipping.get("shipment_status", "shipped"),
                "courier_name": shipping.get("courier_name") or "Shiprocket Courier Partner",
                "estimated_delivery": shipping.get("estimated_delivery"),
                "delivered_date": shipping.get("delivered_date"),
                "tracking_url": shipping.get("tracking_url"),
                "tracking_history": []
            })
            return base_res

    # If order is not directly matched in DB, attempt direct Shiprocket lookup by AWB / Shipment ID
    if clean_query:
        try:
            raw = await sr.track_by_awb(clean_query)
            summary = build_tracking_summary(clean_query, raw)
            mapped_status = map_shiprocket_status(summary["current_status"])
            return {
                "order_number": clean_query,
                "awb": clean_query,
                "customer_name": "Customer",
                "current_status": summary["current_status"],
                "shipment_status": mapped_status,
                "courier_name": summary.get("courier_name"),
                "estimated_delivery": summary.get("estimated_delivery"),
                "delivered_date": summary.get("delivered_date"),
                "tracking_url": summary.get("tracking_url"),
                "tracking_history": summary.get("tracking_history")
            }
        except Exception:
            pass

    detail_msg = f"No order or shipment found for '{clean_query or contact or pincode}'."
    if contact or pincode:
        detail_msg = f"No order found matching the provided details. Please check your Order ID, Mobile/Email, or Pincode."
    raise HTTPException(status_code=404, detail=detail_msg)
