from fastapi import APIRouter, HTTPException, Query, Depends
from typing import List, Optional
from app.database.schemas.user import User, UserCreate, UserUpdate, PasswordChange, UserSettings
from app.database import get_database
from app.security import get_password_hash, get_current_user, require_admin, verify_password, create_access_token
from bson import ObjectId
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from app.utils.timezone import now_utc

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/{user_id}/details")
def get_user_detailed_view(user_id: str, current_user: dict = Depends(require_admin)):
    """Get full user details including addresses and complete order history (Admin only)"""
    db = get_database()
    users_collection = db["users"]
    addresses_collection = db["addresses"]
    orders_collection = db["orders"]
    try:
        user = None
        oid = None
        try:
            oid = ObjectId(user_id)
            user = users_collection.find_one({"_id": oid})
        except Exception:
            pass

        if not user:
            # Check if user_id is seller_id in db["sellers"]
            s_match = None
            if oid:
                s_match = db["sellers"].find_one({"_id": oid})
            if not s_match:
                s_match = db["sellers"].find_one({"id": user_id})

            if s_match:
                s_email = (s_match.get("email") or "").strip().lower()
                user = users_collection.find_one({"$or": [{"seller_id": str(s_match["_id"])}, {"email": s_email}]})
                if not user:
                    now = datetime.now(timezone.utc)
                    new_u = {
                        "email": s_email,
                        "name": s_match.get("name") or s_match.get("shop_name") or "Seller",
                        "full_name": s_match.get("name") or s_match.get("shop_name") or "Seller",
                        "phone": s_match.get("phone") or "",
                        "role": "seller",
                        "is_seller": True,
                        "seller_id": str(s_match["_id"]),
                        "shop_name": s_match.get("shop_name") or "",
                        "kyc_status": s_match.get("kyc_status") or "submitted",
                        "status": "active",
                        "created_at": s_match.get("created_at") or now,
                        "coins_balance": 0,
                    }
                    ins_res = users_collection.insert_one(new_u)
                    user = users_collection.find_one({"_id": ins_res.inserted_id})

        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        user_id_str = str(user["_id"])
        user_email = user.get("email")

        # Format created_at to IST
        created_raw = user.get("created_at")
        created_ist = "N/A"
        if isinstance(created_raw, datetime):
            if created_raw.tzinfo is None:
                created_raw = created_raw.replace(tzinfo=timezone.utc)
            created_ist = created_raw.astimezone(ZoneInfo("Asia/Kolkata")).strftime("%d %b %Y, %I:%M %p IST")
        elif created_raw:
            try:
                dt = datetime.fromisoformat(str(created_raw).replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                created_ist = dt.astimezone(ZoneInfo("Asia/Kolkata")).strftime("%d %b %Y, %I:%M %p IST")
            except Exception:
                created_ist = str(created_raw)
        else:
            created_ist = user.get("joined_date") or "N/A"

        is_admin_flag = bool(user.get("role") in ("admin", "super_admin") or user.get("is_admin"))
        # Format user fields
        user_out = {
            "id": user_id_str,
            "email": user_email or "",
            "name": user.get("name") or user.get("full_name") or (user_email.split("@")[0] if user_email else None) or (f"User {user.get('phone', '')[-4:]}" if user.get("phone") else "Customer"),
            "phone": user.get("phone") or "",
            "role": user.get("role") or ("admin" if is_admin_flag else "customer"),
            "is_admin": is_admin_flag,
            "status": user.get("status", "active"),
            "auth_provider": user.get("auth_provider") or "email",
            "avatar": user.get("avatar") or "",
            "age": user.get("age"),
            "bio": user.get("bio") or "",
            "joined_date": user.get("joined_date") or created_ist[:11],
            "created_at_ist": created_ist,
            "last_login": user.get("last_login") or "",
            "coins_balance": int(user.get("coins_balance", 0) or 0),
            "coins_earned_total": int(user.get("coins_earned_total", 0) or 0),
            "coins_spent_total": int(user.get("coins_spent_total", 0) or 0),
            "coins_rupee_value": round((user.get("coins_balance", 0) or 0) / 10, 2),
        }

        # Fetch saved addresses
        addresses_cursor = addresses_collection.find({"user_id": user_id_str})
        addresses = []
        for addr in addresses_cursor:
            addr["id"] = str(addr["_id"])
            addr.pop("_id", None)
            addresses.append(addr)

        # Fetch all orders (by user_id, email, or phone)
        user_order_filters = [{"user_id": user_id_str}]
        if user_email:
            user_order_filters.extend([{"customer_email": user_email}, {"email": user_email}])
        if user.get("phone"):
            user_order_filters.extend([{"customer_phone": user.get("phone")}, {"phone": user.get("phone")}])

        orders_query = {"$or": user_order_filters}
        orders_cursor = orders_collection.find(orders_query).sort("_id", -1)
        orders = []
        total_spent = 0.0
        delivered_count = 0
        in_transit_count = 0
        cancelled_count = 0
        active_orders_count = 0

        for o in orders_cursor:
            order_id = o.get("order_number") or o.get("order_id") or str(o.get("_id"))
            total = float(o.get("total_amount") or o.get("total") or 0)
            status = (o.get("status") or "pending").lower()

            if status in ["cancelled", "canceled", "failed"]:
                cancelled_count += 1
            else:
                active_orders_count += 1
                total_spent += total
                if status in ["delivered", "complete", "completed"]:
                    delivered_count += 1
                elif status in ["shipped", "in_transit", "dispatched", "out_for_delivery"]:
                    in_transit_count += 1

            # Format order created_at to IST
            o_created_raw = o.get("created_at")
            o_created_ist = "N/A"
            if isinstance(o_created_raw, datetime):
                if o_created_raw.tzinfo is None:
                    o_created_raw = o_created_raw.replace(tzinfo=timezone.utc)
                o_created_ist = o_created_raw.astimezone(ZoneInfo("Asia/Kolkata")).strftime("%d %b %Y, %I:%M %p IST")
            elif o_created_raw:
                try:
                    dt = datetime.fromisoformat(str(o_created_raw).replace("Z", "+00:00"))
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    o_created_ist = dt.astimezone(ZoneInfo("Asia/Kolkata")).strftime("%d %b %Y, %I:%M %p IST")
                except Exception:
                    o_created_ist = str(o_created_raw)

            shipping_info = o.get("shipping") or {}
            orders.append({
                "id": str(o.get("_id")),
                "order_id": order_id,
                "order_number": o.get("order_number") or order_id,
                "created_at_ist": o_created_ist,
                "total": total,
                "items_count": len(o.get("items") or []),
                "items": o.get("items") or [],
                "status": status,
                "payment_status": o.get("payment_status") or "pending",
                "payment_method": o.get("payment_method") or "Online",
                "shipping_address": o.get("shipping_address") or {},
                "phone": o.get("phone") or o.get("customer_phone") or "",
                "awb_code": shipping_info.get("awb") or o.get("awb_code") or o.get("tracking_number") or "",
                "courier_name": shipping_info.get("courier_name") or o.get("courier_name") or "",
                "shipment_status": shipping_info.get("shipment_status") or o.get("shipment_status") or status,
                "cancellation_reason": o.get("cancellation_reason") or o.get("cancel_reason") or ""
            })

        # Check if user has an associated seller profile or inquiries
        seller_doc = None
        seller_inquiries = []
        seller_products_count = 0
        seller_or_filters = []
        if user.get("seller_id"):
            try:
                seller_or_filters.append({"_id": ObjectId(user["seller_id"])})
            except Exception:
                pass
            seller_or_filters.append({"id": user["seller_id"]})
        if user_id_str:
            seller_or_filters.append({"user_id": user_id_str})
        if user_email:
            seller_or_filters.append({"email": user_email})
        if user.get("phone"):
            seller_or_filters.append({"phone": user.get("phone")})

        if seller_or_filters:
            seller_doc = db["sellers"].find_one({"$or": seller_or_filters})
            if seller_doc:
                sid = str(seller_doc["_id"])
                # Fetch seller's support inquiries
                raw_inqs = list(
                    db["seller_inquiries"]
                    .find({"$or": [{"seller_id": sid}, {"seller_id": user_id_str}]})
                    .sort("created_at", -1)
                )
                for inq in raw_inqs:
                    inq["id"] = str(inq.pop("_id"))
                    if isinstance(inq.get("created_at"), datetime):
                        inq["created_at"] = inq["created_at"].isoformat()
                    if isinstance(inq.get("updated_at"), datetime):
                        inq["updated_at"] = inq["updated_at"].isoformat()
                    seller_inquiries.append(inq)

                seller_products_count = db["products"].count_documents({"seller_id": sid})
                seller_doc["id"] = sid
                seller_doc.pop("_id", None)
                seller_doc.pop("password_hash", None)

        return {
            **user_out,
            "user": user_out,
            "addresses": addresses,
            "orders": orders,
            "seller_profile": seller_doc,
            "seller_inquiries": seller_inquiries,
            "seller_products_count": seller_products_count,
            "stats": {
                "total_orders": active_orders_count,
                "active_orders": active_orders_count,
                "cancelled_orders": cancelled_count,
                "total_spent": total_spent,
                "delivered_orders": delivered_count,
                "in_transit_orders": in_transit_count,
                "seller_inquiries_total": len(seller_inquiries),
                "seller_inquiries_open": sum(1 for i in seller_inquiries if i.get("status") == "open"),
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/", response_model=User, status_code=201)
def create_user(user: UserCreate):
    """Create a new user with hashed password"""
    db = get_database()
    users_collection = db["users"]
    try:
        existing_user = users_collection.find_one({"email": user.email})
        if existing_user:
            raise HTTPException(status_code=400, detail="User with this email already exists")
        
        user_data = user.model_dump(exclude={"password"})
        user_data["password_hash"] = get_password_hash(user.password)
        user_data["joined_date"] = now_utc().strftime("%Y-%m-%d")
        user_data["orders_count"] = 0
        
        result = users_collection.insert_one(user_data)
        user_data["id"] = str(result.inserted_id)
        user_data.pop("_id", None)
        user_data.pop("password_hash", None)
        return user_data
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/", response_model=List[User])
def get_users(
    skip: int = 0, 
    limit: int = 500,
    role: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    current_user: dict = Depends(require_admin)
):
    """Get all users with pagination and filters (Admin only)"""
    db = get_database()
    users_collection = db["users"]
    orders_collection = db["orders"]
    try:
        # Auto-sync any sellers from db["sellers"] into db["users"] so they are always visible in Admin Users
        try:
            sellers = list(db["sellers"].find({}))
            for s in sellers:
                sid = str(s["_id"])
                s_email = (s.get("email") or "").strip().lower()
                s_phone = (s.get("phone") or "").strip()
                s_name = s.get("name") or s.get("shop_name") or "Seller"
                s_shop = s.get("shop_name") or s_name
                
                or_terms = [{"seller_id": sid}]
                if s_email:
                    or_terms.append({"email": s_email})
                if s_phone:
                    or_terms.append({"phone": s_phone})
                
                existing_u = users_collection.find_one({"$or": or_terms})
                if not existing_u:
                    users_collection.insert_one({
                        "email": s_email,
                        "name": s_name,
                        "full_name": s_name,
                        "phone": s_phone,
                        "role": "seller",
                        "is_seller": True,
                        "seller_id": sid,
                        "seller_code": s.get("seller_code"),
                        "shop_name": s_shop,
                        "kyc_status": s.get("kyc_status", "submitted"),
                        "status": s.get("status", "active"),
                        "created_at": s.get("created_at") or datetime.now(timezone.utc),
                        "coins_balance": 0,
                    })
                elif existing_u.get("role") != "seller" or not existing_u.get("seller_id") or not existing_u.get("shop_name"):
                    users_collection.update_one(
                        {"_id": existing_u["_id"]},
                        {"$set": {
                            "role": "seller",
                            "is_seller": True,
                            "seller_id": sid,
                            "shop_name": s_shop,
                            "seller_code": s.get("seller_code"),
                        }}
                    )
        except Exception as sync_err:
            print(f"Seller auto-sync error: {sync_err}")

        query = {}
        if role:
            if role == "seller":
                query["$or"] = [{"role": "seller"}, {"is_seller": True}]
            elif role == "admin":
                query["$or"] = [{"role": {"$in": ["admin", "super_admin"]}}, {"is_admin": True}]
            elif role == "customer":
                query["$or"] = [{"role": "customer"}, {"role": {"$nin": ["admin", "super_admin", "seller"]}}]
            else:
                query["role"] = role

        if status:
            query["status"] = status
        if search:
            query["$or"] = [
                {"name": {"$regex": search, "$options": "i"}},
                {"full_name": {"$regex": search, "$options": "i"}},
                {"email": {"$regex": search, "$options": "i"}},
                {"phone": {"$regex": search, "$options": "i"}},
                {"shop_name": {"$regex": search, "$options": "i"}}
            ]
        
        cursor = users_collection.find(query).sort("_id", -1).skip(skip).limit(limit)
        users = list(cursor)
        for user in users:
            user["id"] = str(user["_id"])
            if not user.get("name"):
                user["name"] = user.get("full_name") or (user.get("email", "").split("@")[0] if user.get("email") else None) or (f"User {user.get('phone', '')[-4:]}" if user.get("phone") else "Customer")
            if not user.get("email"):
                user["email"] = user.get("email") or ""

            # Standardize role
            if user.get("is_seller") or user.get("seller_id") or user.get("role") == "seller":
                user["role"] = "seller"
                user["is_seller"] = True
            elif user.get("is_admin") or user.get("role") in ("admin", "super_admin"):
                user["role"] = "admin"
                user["is_admin"] = True
            elif not user.get("role"):
                user["role"] = "customer"

            user["shop_name"] = user.get("shop_name") or ""
            user["seller_id"] = user.get("seller_id") or ""
            user["seller_code"] = user.get("seller_code") or ""
            user["kyc_status"] = user.get("kyc_status") or ""

            if not user.get("status"):
                user["status"] = "active"
            
            # Format joined date properly
            joined = user.get("joined_date") or user.get("created_at")
            if isinstance(joined, datetime):
                user["joined_date"] = joined.strftime("%Y-%m-%d")
            elif joined:
                user["joined_date"] = str(joined)[:10]
            else:
                user["joined_date"] = now_utc().strftime("%Y-%m-%d")

            # Get order count for each user
            user_orders_query = [{"user_id": user["id"]}]
            if user.get("email"):
                user_orders_query.append({"email": user.get("email")})
                user_orders_query.append({"customer_email": user.get("email")})
            if user.get("phone"):
                user_orders_query.append({"phone": user.get("phone")})
                user_orders_query.append({"customer_phone": user.get("phone")})

            user["orders_count"] = orders_collection.count_documents({
                "$and": [
                    {"$or": user_orders_query},
                    {"status": {"$nin": ["cancelled", "canceled", "failed"]}}
                ]
            })
            user["cancelled_orders_count"] = orders_collection.count_documents({
                "$and": [
                    {"$or": user_orders_query},
                    {"status": {"$in": ["cancelled", "canceled", "failed"]}}
                ]
            })
            user["coins_balance"] = int(user.get("coins_balance", 0) or 0)
            user["coins_earned_total"] = int(user.get("coins_earned_total", 0) or 0)
            user["coins_spent_total"] = int(user.get("coins_spent_total", 0) or 0)
            user["coins_rupee_value"] = round(user["coins_balance"] / 10, 2)
            user.pop("_id", None)
            user.pop("password_hash", None)
        return users
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ===== Current User (me) Routes - Must be before /{user_id} =====
@router.get("/me", response_model=User)
def get_current_user_profile(current_user: dict = Depends(get_current_user)):
    """Get current authenticated user's profile"""
    db = get_database()
    users_collection = db["users"]
    orders_collection = db["orders"]
    try:
        user_id = current_user.get("id")
        user = None
        try:
            user = users_collection.find_one({"_id": ObjectId(user_id)})
        except Exception:
            user = None

        if not user:
            # Check sellers collection in case a seller is browsing the storefront
            try:
                seller = None
                try:
                    seller = db["sellers"].find_one({"_id": ObjectId(user_id)})
                except Exception:
                    pass
                if not seller and current_user.get("email"):
                    seller = db["sellers"].find_one({"email": current_user.get("email").strip().lower()})

                if seller:
                    return {
                        "id": str(seller["_id"]),
                        "email": seller.get("email"),
                        "name": seller.get("name") or seller.get("shop_name") or "Merchant Seller",
                        "full_name": seller.get("name") or seller.get("shop_name") or "Merchant Seller",
                        "phone": seller.get("phone", ""),
                        "role": "seller",
                        "is_seller": True,
                        "shop_name": seller.get("shop_name", ""),
                        "coins_balance": 0,
                        "orders_count": 0,
                        "cancelled_orders_count": 0,
                        "coins_earned_total": 0,
                        "coins_spent_total": 0,
                        "coins_rupee_value": 0.0,
                        "is_active": True,
                    }
            except Exception:
                pass
            raise HTTPException(status_code=404, detail="User not found")
        
        user["id"] = str(user["_id"])
        if "name" not in user or not user["name"]:
            user["name"] = user.get("full_name") or "User"

        # Check if user matches any registered merchant seller
        seller_record = None
        if user.get("email") or user.get("phone"):
            query_parts = []
            if user.get("email"):
                query_parts.append({"email": user.get("email").strip().lower()})
            if user.get("phone"):
                query_parts.append({"phone": user.get("phone").strip()})
            if query_parts:
                seller_record = db["sellers"].find_one({"$or": query_parts})

        if seller_record and user.get("role") != "admin":
            user["role"] = "seller"
            user["is_seller"] = True
            user["shop_name"] = seller_record.get("shop_name", "")
            user["seller_id"] = str(seller_record["_id"])
        elif user.get("role") == "admin":
            user["is_admin"] = True
            user["role"] = "admin"

        user_order_filters = [{"user_id": user_id}]
        if user.get("email"):
            user_order_filters.extend([{"customer_email": user.get("email")}, {"email": user.get("email")}])
        if user.get("phone"):
            user_order_filters.extend([{"customer_phone": user.get("phone")}, {"phone": user.get("phone")}])

        user["orders_count"] = orders_collection.count_documents({
            "$and": [
                {"$or": user_order_filters},
                {"status": {"$nin": ["cancelled", "canceled", "failed"]}}
            ]
        })
        user["cancelled_orders_count"] = orders_collection.count_documents({
            "$and": [
                {"$or": user_order_filters},
                {"status": {"$in": ["cancelled", "canceled", "failed"]}}
            ]
        })
        user.pop("_id", None)
        user.pop("password_hash", None)
        
        return user
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/me", response_model=User)
def update_current_user_profile_v2(user_update: UserUpdate, current_user: dict = Depends(get_current_user)):
    """Update current authenticated user's profile"""
    db = get_database()
    users_collection = db["users"]
    try:
        user_id = current_user.get("id")
        
        # Prepare update data (exclude None values and restricted fields)
        update_data = {k: v for k, v in user_update.model_dump().items() if v is not None}
        
        # Remove fields that users shouldn't be able to update themselves
        update_data.pop("role", None)
        update_data.pop("is_admin", None)
        update_data.pop("status", None)
        
        if not update_data:
            raise HTTPException(status_code=400, detail="No fields to update")
        
        # Check if email is being changed and if it's already taken
        if "email" in update_data:
            existing = users_collection.find_one({
                "email": update_data["email"],
                "_id": {"$ne": ObjectId(user_id)}
            })
            if existing:
                raise HTTPException(status_code=400, detail="Email already in use")
        
        # Handle name update and sync
        if "name" in update_data:
            clean_name = str(update_data["name"]).strip()
            if clean_name:
                update_data["name"] = clean_name
                update_data["full_name"] = clean_name
                rev_filter = [{"user_id": str(user_id)}]
                cur_email = current_user.get("email")
                if cur_email:
                    rev_filter.append({"user_email": cur_email})
                db["reviews"].update_many(
                    {"$or": rev_filter},
                    {"$set": {"user_name": clean_name, "reviewer_name": clean_name}}
                )

        # Handle password update if passed
        if "password" in update_data or "new_password" in update_data:
            pwd = str(update_data.pop("password", None) or update_data.pop("new_password", "")).strip()
            if pwd:
                if len(pwd) < 6:
                    raise HTTPException(status_code=400, detail="Password must be at least 6 characters long")
                now_utc = datetime.now(timezone.utc)
                cur_user_doc = users_collection.find_one({"_id": ObjectId(user_id)}) or {}
                current_ver = cur_user_doc.get("token_version") or 1
                new_hash = get_password_hash(pwd)
                update_data["password_hash"] = new_hash
                update_data["password_changed_at"] = now_utc
                update_data["token_version"] = current_ver + 1
                cur_user_email = current_user.get("email") or cur_user_doc.get("email")
                if cur_user_email:
                    db["sellers"].update_many(
                        {"email": cur_user_email},
                        {"$set": {"password_hash": new_hash, "password_changed_at": now_utc, "token_version": current_ver + 1}}
                    )
                db["mobile_refresh_sessions"].delete_many({"user_id": str(user_id)})

        # Update user
        users_collection.update_one(
            {"_id": ObjectId(user_id)},
            {"$set": update_data, "$unset": {"password": "", "new_password": ""}}
        )
        
        # Get updated user
        updated_user = users_collection.find_one({"_id": ObjectId(user_id)})
        updated_user["id"] = str(updated_user["_id"])
        if "name" not in updated_user or not updated_user["name"]:
            updated_user["name"] = updated_user.get("full_name") or "User"
        updated_user.pop("_id", None)
        updated_user.pop("password_hash", None)
        
        return updated_user
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ===== Other User Routes =====
@router.get("/{user_id}", response_model=User)
def get_user(user_id: str, current_user: dict = Depends(get_current_user)):
    """Get a specific user by ID (Authenticated users only)"""
    db = get_database()
    users_collection = db["users"]
    try:
        user = None
        oid = None
        try:
            oid = ObjectId(user_id)
            user = users_collection.find_one({"_id": oid})
        except Exception:
            pass

        if not user:
            # Check if user_id is seller_id in db["sellers"]
            s_match = None
            if oid:
                s_match = db["sellers"].find_one({"_id": oid})
            if not s_match:
                s_match = db["sellers"].find_one({"id": user_id})

            if s_match:
                s_email = (s_match.get("email") or "").strip().lower()
                user = users_collection.find_one({"$or": [{"seller_id": str(s_match["_id"])}, {"email": s_email}]})
                if not user:
                    now = datetime.now(timezone.utc)
                    new_u = {
                        "email": s_email,
                        "name": s_match.get("name") or s_match.get("shop_name") or "Seller",
                        "full_name": s_match.get("name") or s_match.get("shop_name") or "Seller",
                        "phone": s_match.get("phone") or "",
                        "role": "seller",
                        "is_seller": True,
                        "seller_id": str(s_match["_id"]),
                        "shop_name": s_match.get("shop_name") or "",
                        "kyc_status": s_match.get("kyc_status") or "submitted",
                        "status": "active",
                        "created_at": s_match.get("created_at") or now,
                        "coins_balance": 0,
                    }
                    ins_res = users_collection.insert_one(new_u)
                    user = users_collection.find_one({"_id": ins_res.inserted_id})

        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        user["id"] = str(user["_id"])
        if "name" not in user or not user["name"]:
            user["name"] = user.get("full_name") or "User"
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/email/{email}", response_model=User)
def get_user_by_email(email: str):
    """Get a user by email address"""
    db = get_database()
    users_collection = db["users"]
    try:
        user = users_collection.find_one({"email": email})
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        user["id"] = str(user["_id"])
        if "name" not in user or not user["name"]:
            user["name"] = user.get("full_name") or "User"
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/{user_id}", response_model=User)
def update_user(user_id: str, user_update: UserUpdate, current_user: dict = Depends(get_current_user)):
    """Update user information (User can update own profile, Admin can update any user)"""
    db = get_database()
    users_collection = db["users"]
    try:
        # Check permissions: must be admin or updating own account
        is_admin = current_user.get("role") == "admin" or current_user.get("is_admin")
        is_self = str(current_user.get("id")) == str(user_id)
        
        if not is_admin and not is_self:
            raise HTTPException(status_code=403, detail="You do not have permission to update this user")

        # Check if user exists
        existing_user = users_collection.find_one({"_id": ObjectId(user_id)})
        if not existing_user:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Prepare update data (exclude None values)
        update_data = {k: v for k, v in user_update.model_dump().items() if v is not None}
        
        # Email & Phone are permanent unique identifiers and locked from editing
        update_data.pop("phone", None)
        update_data.pop("email", None)
        if not is_admin:
            update_data.pop("role", None)
            update_data.pop("is_admin", None)
            update_data.pop("status", None)

        # Handle name update
        if "name" in update_data:
            clean_name = str(update_data["name"]).strip()
            if clean_name:
                update_data["name"] = clean_name
                update_data["full_name"] = clean_name
                # Cascade update to all reviews written by this user
                existing_email = existing_user.get("email")
                rev_filter = [{"user_id": str(user_id)}]
                if existing_email:
                    rev_filter.append({"user_email": existing_email})
                db["reviews"].update_many(
                    {"$or": rev_filter},
                    {"$set": {"user_name": clean_name, "reviewer_name": clean_name}}
                )

        # Handle password update if passed
        if "password" in update_data or "new_password" in update_data:
            pwd = str(update_data.pop("password", None) or update_data.pop("new_password", "")).strip()
            if pwd:
                if len(pwd) < 6:
                    raise HTTPException(status_code=400, detail="Password must be at least 6 characters long")
                now_utc = datetime.now(timezone.utc)
                current_ver = existing_user.get("token_version") or 1
                new_hash = get_password_hash(pwd)
                update_data["password_hash"] = new_hash
                update_data["password_changed_at"] = now_utc
                update_data["token_version"] = current_ver + 1
                if existing_user.get("email"):
                    db["sellers"].update_many(
                        {"email": existing_user["email"]},
                        {"$set": {"password_hash": new_hash, "password_changed_at": now_utc, "token_version": current_ver + 1}}
                    )
                db["mobile_refresh_sessions"].delete_many({"user_id": str(user_id)})

        if "role" in update_data and is_admin:
            update_data["is_admin"] = (update_data["role"] == "admin")

        if "status" in update_data and is_admin:
            update_data["is_active"] = (update_data["status"] == "active")

        if not update_data:
            raise HTTPException(status_code=400, detail="No valid fields provided for update")
        
        # Update user
        users_collection.update_one(
            {"_id": ObjectId(user_id)},
            {"$set": update_data, "$unset": {"password": "", "new_password": ""}}
        )
        
        # Get updated user
        updated_user = users_collection.find_one({"_id": ObjectId(user_id)})
        updated_user["id"] = str(updated_user["_id"])
        if "name" not in updated_user or not updated_user["name"]:
            updated_user["name"] = updated_user.get("full_name") or "User"
        updated_user.pop("_id", None)
        updated_user.pop("password_hash", None)
        
        return updated_user
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{user_id}/reset-password")
def admin_reset_user_password(user_id: str, payload: dict, current_user: dict = Depends(require_admin)):
    """Admin endpoint to reset any user's password directly"""
    db = get_database()
    users_collection = db["users"]
    try:
        new_password = payload.get("password") or payload.get("new_password")
        if not new_password or len(str(new_password).strip()) < 6:
            raise HTTPException(status_code=400, detail="Password must be at least 6 characters long")

        user = users_collection.find_one({"_id": ObjectId(user_id)})
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        now_utc = datetime.now(timezone.utc)
        current_ver = user.get("token_version") or 1
        new_hash = get_password_hash(str(new_password).strip())

        users_collection.update_one(
            {"_id": ObjectId(user_id)},
            {
                "$set": {
                    "password_hash": new_hash,
                    "password_changed_at": now_utc,
                    "token_version": current_ver + 1
                }
            }
        )
        if user.get("email"):
            db["sellers"].update_many(
                {"email": user["email"]},
                {"$set": {"password_hash": new_hash, "password_changed_at": now_utc, "token_version": current_ver + 1}}
            )
        db["mobile_refresh_sessions"].delete_many({"user_id": str(user_id)})

        return {"success": True, "message": "Password updated successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{user_id}")
def delete_user(user_id: str, current_user: dict = Depends(require_admin)):
    """Delete a user or admin account (Admin only). Allows deleting any selected user or admin account, protecting only the currently logged-in account from accidental self-deletion."""
    db = get_database()
    users_collection = db["users"]
    try:
        try:
            oid = ObjectId(user_id)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid user ID format")

        target_user = users_collection.find_one({"_id": oid})
        if not target_user:
            raise HTTPException(status_code=404, detail="User not found")

        # Prevent admin from accidentally deleting their own currently logged-in session account
        curr_id = str(current_user.get("id") or current_user.get("_id") or "")
        curr_email = (current_user.get("email") or "").strip().lower()
        target_email = (target_user.get("email") or "").strip().lower()

        if str(oid) == curr_id or (curr_email and curr_email == target_email):
            raise HTTPException(
                status_code=400,
                detail="You cannot delete your own logged-in admin account. Please ask another administrator to delete this account if required."
            )

        # Proceed with deletion
        users_collection.delete_one({"_id": oid})

        # If this account is a seller, also remove from sellers collection and clean inquiries
        try:
            seller_id = target_user.get("seller_id")
            seller_queries = []
            if seller_id:
                try:
                    seller_queries.append({"_id": ObjectId(seller_id)})
                except Exception:
                    pass
                seller_queries.append({"id": seller_id})
            if target_email:
                seller_queries.append({"email": target_email})
            if target_user.get("phone"):
                seller_queries.append({"phone": target_user.get("phone")})
            
            if seller_queries:
                matched_sellers = list(db["sellers"].find({"$or": seller_queries}))
                for s in matched_sellers:
                    sid = str(s["_id"])
                    db["sellers"].delete_one({"_id": s["_id"]})
                    db["seller_inquiries"].delete_many({"$or": [{"seller_id": sid}, {"seller_id": user_id}]})
                    db["kyc_documents"].delete_many({"seller_id": sid})
        except Exception as seller_del_err:
            print(f"Error cleaning up seller data on user delete: {seller_del_err}")

        # Clean up related helper collections
        try:
            db["addresses"].delete_many({"user_id": user_id})
            db["mobile_refresh_sessions"].delete_many({"user_id": user_id})
        except Exception:
            pass

        account_name = target_user.get("name") or target_user.get("full_name") or target_email or "Account"
        account_role = target_user.get("role") or ("admin" if target_user.get("is_admin") else "user")
        return {
            "success": True,
            "message": f"{account_role.capitalize()} account '{account_name}' deleted successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/me/change-password")
def change_password(password_data: PasswordChange, current_user: dict = Depends(get_current_user)):
    """Change or set current user's password (supports Google Auth users setting password for the first time)"""
    db = get_database()
    users_collection = db["users"]
    sellers_collection = db["sellers"]
    try:
        user_id = current_user.get("id")
        user_email = current_user.get("email")

        if not password_data.new_password or len(password_data.new_password.strip()) < 6:
            raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

        user = None
        try:
            user = users_collection.find_one({"_id": ObjectId(user_id)})
        except Exception:
            user = None

        seller = None
        try:
            seller = sellers_collection.find_one({"_id": ObjectId(user_id)})
        except Exception:
            seller = None

        if not user and user_email:
            user = users_collection.find_one({"email": user_email})
        if not seller and user_email:
            seller = sellers_collection.find_one({"email": user_email})

        if not user and not seller:
            raise HTTPException(status_code=404, detail="User account not found")

        # Hash and update new password
        new_password_hash = get_password_hash(password_data.new_password.strip())
        now_utc = datetime.now(timezone.utc)

        updated = False
        if user:
            current_ver = user.get("token_version") or 1
            users_collection.update_one(
                {"_id": user["_id"]},
                {
                    "$set": {
                        "password_hash": new_password_hash,
                        "password_changed_at": now_utc,
                        "token_version": current_ver + 1
                    },
                    "$unset": {"password": ""}
                }
            )
            updated = True

        if seller or user_email:
            seller_filter = {"_id": seller["_id"]} if seller else {"email": user_email}
            current_ver_s = (seller.get("token_version") or 1) if seller else 1
            sellers_collection.update_many(
                seller_filter,
                {
                    "$set": {
                        "password_hash": new_password_hash,
                        "password_changed_at": now_utc,
                        "token_version": current_ver_s + 1
                    },
                    "$unset": {"password": ""}
                }
            )
            updated = True

        try:
            db["mobile_refresh_sessions"].delete_many({"user_id": str(user_id)})
        except Exception:
            pass

        # Issue fresh access token with updated token_version so current session stays seamless
        new_token_version = (current_ver + 1) if user else ((current_ver_s + 1) if seller else 1)
        new_token = create_access_token(
            data={
                "sub": str(user_id),
                "id": str(user_id),
                "email": user_email,
                "role": current_user.get("role") or "customer",
                "token_version": new_token_version,
            }
        )

        return {
            "status": "success",
            "message": "Password updated successfully! Your account is secured.",
            "access_token": new_token,
            "token": new_token,
            "token_type": "bearer",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/me/settings")
def get_user_settings(current_user: dict = Depends(get_current_user)):
    """Get current user's settings"""
    db = get_database()
    users_collection = db["users"]
    try:
        user_id = current_user.get("id")
        user = None
        try:
            user = users_collection.find_one({"_id": ObjectId(user_id)})
        except Exception:
            user = None

        if not user:
            # Check sellers collection in case a seller is browsing the storefront
            try:
                seller = db["sellers"].find_one({"_id": ObjectId(user_id)})
                if seller:
                    return {
                        "id": str(seller["_id"]),
                        "email": seller.get("email"),
                        "name": seller.get("name") or seller.get("shop_name") or "Merchant Seller",
                        "full_name": seller.get("name") or seller.get("shop_name") or "Merchant Seller",
                        "phone": seller.get("phone", ""),
                        "role": "seller",
                        "coins_balance": 0,
                        "orders_count": 0,
                        "cancelled_orders_count": 0,
                        "coins_earned_total": 0,
                        "coins_spent_total": 0,
                        "coins_rupee_value": 0.0,
                        "is_active": True,
                    }
            except Exception:
                pass
            raise HTTPException(status_code=404, detail="User not found")
        
        # Return settings or defaults
        settings = user.get("settings", {
            "notifications": {
                "orderUpdates": True,
                "promotions": False,
                "newsletter": True,
                "sms": False
            },
            "privacy": {
                "showProfile": True,
                "showOrders": False
            }
        })
        
        return settings
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/me/settings")
def update_user_settings(settings: UserSettings, current_user: dict = Depends(get_current_user)):
    """Update current user's settings"""
    db = get_database()
    users_collection = db["users"]
    try:
        user_id = current_user.get("id")
        
        # Prepare settings data
        settings_data = {}
        if settings.notifications is not None:
            settings_data["settings.notifications"] = settings.notifications
        if settings.privacy is not None:
            settings_data["settings.privacy"] = settings.privacy
        
        if not settings_data:
            raise HTTPException(status_code=400, detail="No settings to update")
        
        # Update settings
        users_collection.update_one(
            {"_id": ObjectId(user_id)},
            {"$set": settings_data}
        )
        
        return {"message": "Settings updated successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
