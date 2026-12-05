from typing import List, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from app.database import get_database
from app.utils.timezone import now_utc
from app.database.schemas.coupon import (
    Coupon,
    CouponCreate,
    CouponUpdate,
    CouponValidateRequest,
    CouponValidateResponse,
)
from app.security import get_current_user, get_optional_current_user, require_admin
from app.services.coupon_service import CouponService

router = APIRouter(prefix="/coupons", tags=["Coupons"])


# ── Customer: validate a coupon at checkout ──────────────────────────────────


@router.post("/validate", response_model=CouponValidateResponse)
def validate_coupon(
    payload: CouponValidateRequest, current_user: Optional[dict] = Depends(get_optional_current_user)
):
    """
    Server-side coupon validation (replaces the old client-only fake
    discount codes). Called from the cart/checkout page whenever the
    customer applies a code — the returned discount_amount is the only
    number the frontend should trust and display.
    """
    db = get_database()
    service = CouponService(db)
    user_id = current_user.get("id") if current_user else None
    result = service.validate(
        payload.code, payload.subtotal, user_id=user_id
    )
    return result


@router.get("/public-active")
def get_public_active_coupons():
    """Get list of active public coupons/offers for banners and product pages (No auth required)"""
    db = get_database()
    coupons_collection = db["coupons"]
    try:
        coupons = list(coupons_collection.find({"is_active": True}).sort("created_at", -1).limit(6))
        result = []
        for c in coupons:
            result.append({
                "code": c.get("code", ""),
                "description": c.get("description", ""),
                "type": c.get("type", "percent"),
                "value": c.get("value", 10),
                "min_order_value": c.get("min_order_value", 0),
                "max_discount": c.get("max_discount"),
            })
        return result
    except Exception:
        return []



# ── Admin: coupon CRUD ────────────────────────────────────────────────────────


@router.post("/", response_model=Coupon, status_code=201)
def create_coupon(coupon: CouponCreate, current_user: dict = Depends(require_admin)):
    """Create a new coupon (Admin only)."""
    db = get_database()
    coupons_collection = db["coupons"]

    code_norm = coupon.code.strip().upper()
    if coupons_collection.find_one({"code": code_norm}):
        raise HTTPException(status_code=400, detail="A coupon with this code already exists")

    try:
        from datetime import datetime

        coupon_data = coupon.model_dump()
        coupon_data["code"] = code_norm
        coupon_data["times_used"] = 0
        coupon_data["created_at"] = now_utc()
        coupon_data["updated_at"] = now_utc()
        result = coupons_collection.insert_one(coupon_data)
        coupon_data["_id"] = str(result.inserted_id)
        return coupon_data
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/", response_model=List[Coupon])
def get_coupons(
    is_active: Optional[bool] = None, current_user: dict = Depends(require_admin)
):
    """List all coupons (Admin only)."""
    db = get_database()
    coupons_collection = db["coupons"]
    try:
        query = {}
        if is_active is not None:
            query["is_active"] = is_active
        coupons = list(coupons_collection.find(query).sort("created_at", -1))
        for c in coupons:
            c["_id"] = str(c["_id"])
        return coupons
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{coupon_id}", response_model=Coupon)
def get_coupon(coupon_id: str, current_user: dict = Depends(require_admin)):
    """Get a single coupon by ID (Admin only)."""
    db = get_database()
    coupons_collection = db["coupons"]
    try:
        coupon = coupons_collection.find_one({"_id": ObjectId(coupon_id)})
        if not coupon:
            raise HTTPException(status_code=404, detail="Coupon not found")
        coupon["_id"] = str(coupon["_id"])
        return coupon
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/{coupon_id}", response_model=Coupon)
def update_coupon(
    coupon_id: str, coupon: CouponUpdate, current_user: dict = Depends(require_admin)
):
    """Update a coupon (Admin only)."""
    db = get_database()
    coupons_collection = db["coupons"]
    try:
        from datetime import datetime

        update_data = {k: v for k, v in coupon.model_dump().items() if v is not None}
        if not update_data:
            raise HTTPException(status_code=400, detail="No fields to update")
        update_data["updated_at"] = now_utc()

        result = coupons_collection.find_one_and_update(
            {"_id": ObjectId(coupon_id)},
            {"$set": update_data},
            return_document=True,
        )
        if not result:
            raise HTTPException(status_code=404, detail="Coupon not found")
        result["_id"] = str(result["_id"])
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{coupon_id}")
def delete_coupon(coupon_id: str, current_user: dict = Depends(require_admin)):
    """Delete a coupon (Admin only)."""
    db = get_database()
    coupons_collection = db["coupons"]
    try:
        result = coupons_collection.delete_one({"_id": ObjectId(coupon_id)})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Coupon not found")
        return {"message": "Coupon deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{coupon_id}/redemptions")
def get_coupon_redemptions(coupon_id: str, current_user: dict = Depends(require_admin)):
    """Admin: View real redemption history for a coupon from orders."""
    db = get_database()
    if not ObjectId.is_valid(coupon_id):
        raise HTTPException(status_code=400, detail="Invalid coupon ID")
    coupon = db["coupons"].find_one({"_id": ObjectId(coupon_id)})
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found")
    code_norm = str(coupon.get("code") or "").strip().upper()
    orders = list(
        db["orders"]
        .find({"coupon_code": code_norm}, {"order_number": 1, "user_id": 1, "total_amount": 1, "discount": 1, "created_at": 1, "shipping_address.name": 1})
        .sort("created_at", -1)
        .limit(100)
    )
    return {
        "code": code_norm,
        "times_used": int(coupon.get("times_used") or 0),
        "redemptions": [
            {
                "order_id": str(o["_id"]),
                "order_number": o.get("order_number"),
                "customer_name": (o.get("shipping_address") or {}).get("name") or "Customer",
                "discount": float(o.get("discount") or 0),
                "total_amount": float(o.get("total_amount") or 0),
                "created_at": o.get("created_at").isoformat() if hasattr(o.get("created_at"), "isoformat") else o.get("created_at"),
            }
            for o in orders
        ],
    }
