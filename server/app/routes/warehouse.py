import re
import logging
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Depends, Query, Body
from bson import ObjectId
from pydantic import BaseModel, Field

from app.database import get_database
from app.security import require_admin
from app.services.shiprocket_service import get_shiprocket_service, ShiprocketService, ShiprocketAPIError
from app.utils.timezone import now_utc

logger = logging.getLogger("warehouse_routes")

router = APIRouter(prefix="/warehouses", tags=["Warehouses"])


class WarehouseCreate(BaseModel):
    name: str = Field(..., description="Display name e.g. 'Sultanpur Central Hub'")
    pickup_location: str = Field(..., description="Shiprocket pickup nickname e.g. 'Home' or 'NP_SULTANPUR'")
    contact_person: str = Field(..., description="Contact person full name")
    phone: str = Field(..., description="10-digit mobile number")
    email: Optional[str] = None
    address_line1: str = Field(..., description="Address line 1")
    address_line2: Optional[str] = ""
    city: str = Field(..., description="City e.g. Sultanpur")
    state: str = Field(..., description="State e.g. Uttar Pradesh")
    pincode: str = Field(..., description="6-digit postal code e.g. 228151")
    is_active: bool = True
    is_default: bool = False
    sync_shiprocket: bool = True


class WarehouseUpdate(BaseModel):
    name: Optional[str] = None
    pickup_location: Optional[str] = None
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address_line1: Optional[str] = None
    address_line2: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    is_active: Optional[bool] = None
    is_default: Optional[bool] = None
    sync_shiprocket: Optional[bool] = None


class WarehouseResolveRequest(BaseModel):
    product_id: Optional[str] = None
    seller_id: Optional[str] = None
    location: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None


def _format_warehouse(doc: dict) -> dict:
    if not doc:
        return {}
    doc["id"] = str(doc.get("_id", ""))
    doc["_id"] = str(doc.get("_id", ""))
    return doc


def _ensure_default_warehouses(db):
    """Seed or update default warehouses if none exist."""
    count = db["warehouses"].count_documents({})
    if count == 0:
        default_whs = [
            {
                "name": "Home - Primary Sultanpur Hub",
                "pickup_location": "Home",
                "contact_person": "Pooja Verma",
                "phone": "9876543210",
                "email": "contact@naripehnawa.com",
                "address_line1": "Main Market, Near Railway Station",
                "address_line2": "Civil Lines",
                "city": "Sultanpur",
                "state": "Uttar Pradesh",
                "pincode": "228151",
                "is_active": True,
                "is_default": True,
                "is_synced_shiprocket": True,
                "created_at": now_utc(),
                "updated_at": now_utc(),
            },
            {
                "name": "Royal Banaras Hub",
                "pickup_location": "NP_ROYAL_BANARA_B628E",
                "contact_person": "Ramesh Kumar",
                "phone": "9876543211",
                "email": "vendor@naripehnawa.com",
                "address_line1": "Chowk, Godowlia",
                "address_line2": "",
                "city": "Varanasi",
                "state": "Uttar Pradesh",
                "pincode": "221002",
                "is_active": True,
                "is_default": False,
                "is_synced_shiprocket": True,
                "created_at": now_utc(),
                "updated_at": now_utc(),
            },
            {
                "name": "Allahabad Facility (Deprecated)",
                "pickup_location": "home-1",
                "contact_person": "Ritika Singh",
                "phone": "9876543212",
                "email": "old@naripehnawa.com",
                "address_line1": "Civil Lines, Allahabad",
                "address_line2": "",
                "city": "Allahabad",
                "state": "Uttar Pradesh",
                "pincode": "211006",
                "is_active": False,
                "is_default": False,
                "is_synced_shiprocket": True,
                "notes": "Deactivated - replaced by Sultanpur Home warehouse",
                "created_at": now_utc(),
                "updated_at": now_utc(),
            },
        ]
        db["warehouses"].insert_many(default_whs)
        # Ensure removed_warehouses blacklist contains home-1
        db["admin_settings"].update_one(
            {"key": "removed_warehouses"},
            {"$addToSet": {"locations": "home-1"}},
            upsert=True,
        )


@router.get("/")
def get_warehouses(active_only: bool = Query(False)):
    """List all warehouses. Publicly accessible for checkout stock & pickup selection, admin can filter."""
    db = get_database()
    _ensure_default_warehouses(db)

    query = {}
    if active_only:
        query["is_active"] = True

    docs = list(db["warehouses"].find(query).sort("is_default", -1))
    results = []
    for d in docs:
        loc = d.get("pickup_location")
        prod_count = db["products"].count_documents({"$or": [{"pickup_location": loc}, {"warehouse": loc}]}) if loc else 0
        seller_count = db["sellers"].count_documents({"$or": [{"pickup_location": loc}, {"warehouse.pickup_location": loc}]}) if loc else 0
        formatted = _format_warehouse(d)
        formatted["associated_products_count"] = prod_count
        formatted["associated_sellers_count"] = seller_count
        results.append(formatted)
    return results


@router.post("/")
async def create_warehouse(
    payload: WarehouseCreate,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Admin: Register a new warehouse facility."""
    db = get_database()
    clean_code = re.sub(r"[^A-Za-z0-9_-]", "_", payload.pickup_location.strip())

    existing = db["warehouses"].find_one({
        "$or": [
            {"pickup_location": clean_code},
            {"name": {"$regex": f"^{re.escape(payload.name.strip())}$", "$options": "i"}},
        ]
    })
    if existing:
        raise HTTPException(status_code=400, detail=f"A warehouse with code '{clean_code}' or name '{payload.name}' already exists.")

    # If new warehouse is marked default, unset all previous defaults
    if payload.is_default:
        db["warehouses"].update_many({}, {"$set": {"is_default": False}})

    synced_sr = False
    if payload.sync_shiprocket:
        try:
            await sr.add_pickup_location({
                "pickup_location": clean_code,
                "name": payload.contact_person,
                "email": payload.email or "care@naripehnawa.com",
                "phone": payload.phone,
                "address": payload.address_line1,
                "address_2": payload.address_line2 or "",
                "city": payload.city,
                "state": payload.state,
                "pin_code": payload.pincode,
                "country": "India",
            })
            synced_sr = True
        except Exception as e:
            logger.warning("Shiprocket sync warning on create warehouse: %s", e)

    doc = {
        "name": payload.name.strip(),
        "pickup_location": clean_code,
        "contact_person": payload.contact_person.strip(),
        "phone": payload.phone.strip(),
        "email": payload.email.strip() if payload.email else "",
        "address_line1": payload.address_line1.strip(),
        "address_line2": payload.address_line2.strip() if payload.address_line2 else "",
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pincode": payload.pincode.strip(),
        "is_active": payload.is_active,
        "is_default": payload.is_default,
        "is_synced_shiprocket": synced_sr,
        "created_at": now_utc(),
        "updated_at": now_utc(),
    }
    res = db["warehouses"].insert_one(doc)
    doc["_id"] = res.inserted_id

    # If this warehouse was previously blacklisted, remove it from blacklist
    db["admin_settings"].update_one(
        {"key": "removed_warehouses"},
        {"$pull": {"locations": clean_code}},
    )

    return {"success": True, "warehouse": _format_warehouse(doc)}


@router.put("/{warehouse_id}")
async def update_warehouse(
    warehouse_id: str,
    payload: WarehouseUpdate,
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Admin: Update warehouse details and sync with Shiprocket."""
    db = get_database()
    query = {}
    if ObjectId.is_valid(warehouse_id):
        query = {"_id": ObjectId(warehouse_id)}
    else:
        query = {"pickup_location": warehouse_id}

    wh = db["warehouses"].find_one(query)
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    update_fields = {"updated_at": now_utc()}
    req_dict = payload.dict(exclude_unset=True)

    if req_dict.get("is_default"):
        db["warehouses"].update_many({}, {"$set": {"is_default": False}})

    for k, v in req_dict.items():
        if k != "sync_shiprocket" and v is not None:
            update_fields[k] = v

    if req_dict.get("sync_shiprocket"):
        try:
            loc_code = update_fields.get("pickup_location") or wh.get("pickup_location")
            await sr.add_pickup_location({
                "pickup_location": loc_code,
                "name": update_fields.get("contact_person") or wh.get("contact_person"),
                "email": update_fields.get("email") or wh.get("email") or "care@naripehnawa.com",
                "phone": update_fields.get("phone") or wh.get("phone"),
                "address": update_fields.get("address_line1") or wh.get("address_line1"),
                "address_2": update_fields.get("address_line2") or wh.get("address_line2") or "",
                "city": update_fields.get("city") or wh.get("city"),
                "state": update_fields.get("state") or wh.get("state"),
                "pin_code": update_fields.get("pincode") or wh.get("pincode"),
                "country": "India",
            })
            update_fields["is_synced_shiprocket"] = True
        except Exception as e:
            logger.warning("Shiprocket sync warning on update warehouse: %s", e)

    db["warehouses"].update_one({"_id": wh["_id"]}, {"$set": update_fields})
    updated = db["warehouses"].find_one({"_id": wh["_id"]})
    return {"success": True, "warehouse": _format_warehouse(updated)}


@router.delete("/{warehouse_id}")
def delete_warehouse(
    warehouse_id: str,
    current_user: dict = Depends(require_admin),
):
    """Admin: Delete warehouse facility. Safely decouples linked products & preserves historical order records."""
    db = get_database()
    query = {}
    if ObjectId.is_valid(warehouse_id):
        query = {"_id": ObjectId(warehouse_id)}
    else:
        query = {"pickup_location": warehouse_id}

    wh = db["warehouses"].find_one(query)
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    loc_name = wh.get("pickup_location")
    wh_id = wh["_id"]

    # Remap active products pointing to this warehouse to another active facility
    active_fallback = db["warehouses"].find_one({"is_active": True, "_id": {"$ne": wh_id}})
    fallback_loc = active_fallback["pickup_location"] if active_fallback else "Home"

    linked_products = db["products"].count_documents({"pickup_location": loc_name})
    if linked_products > 0:
        db["products"].update_many(
            {"pickup_location": loc_name},
            {"$set": {"pickup_location": fallback_loc, "warehouse": fallback_loc}}
        )

    # Remap active sellers pointing to this warehouse
    db["sellers"].update_many(
        {"pickup_location": loc_name},
        {"$set": {"pickup_location": fallback_loc}}
    )

    # Add to blacklist so it cannot be mistakenly auto-assigned
    db["admin_settings"].update_one(
        {"key": "removed_warehouses"},
        {"$addToSet": {"locations": loc_name}},
        upsert=True,
    )

    # Delete warehouse document safely
    db["warehouses"].delete_one({"_id": wh_id})

    return {
        "success": True,
        "message": f"Warehouse '{wh.get('name')}' ({loc_name}) deleted successfully. {linked_products} associated product(s) safely remapped to '{fallback_loc}'.",
        "deleted_id": str(wh_id),
        "pickup_location": loc_name,
    }


@router.post("/auto-resolve")
def auto_resolve_warehouse(payload: WarehouseResolveRequest):
    """
    Automatic Warehouse Selection based on product's registered/associated location.
    1. Product's pickup_location
    2. Product's seller's assigned warehouse / city
    3. Matching warehouse by city / pincode
    4. Primary configured allocation rule
    """
    db = get_database()
    active_whs = list(db["warehouses"].find({"is_active": True}))
    if not active_whs:
        return {"matched": False, "requires_mapping": True, "message": "No active warehouses configured."}

    # 1. Product direct lookup
    if payload.product_id:
        p_query = {"_id": ObjectId(payload.product_id)} if ObjectId.is_valid(payload.product_id) else {"id": payload.product_id}
        prod = db["products"].find_one(p_query)
        if prod:
            prod_pickup = prod.get("pickup_location")
            if prod_pickup:
                matched = next((w for w in active_whs if w.get("pickup_location", "").lower() == prod_pickup.lower()), None)
                if matched:
                    return {"matched": True, "match_rule": "product_pickup_location", "warehouse": _format_warehouse(matched)}
            
            s_id = prod.get("seller_id")
            if s_id:
                s_query = {"$or": [{"_id": ObjectId(s_id)} if ObjectId.is_valid(str(s_id)) else {"seller_id": str(s_id)}, {"seller_id": str(s_id)}]}
                seller = db["sellers"].find_one(s_query)
                if seller:
                    s_pickup = seller.get("pickup_location") or (seller.get("warehouse") or {}).get("pickup_location")
                    if s_pickup:
                        matched = next((w for w in active_whs if w.get("pickup_location", "").lower() == str(s_pickup).lower()), None)
                        if matched:
                            return {"matched": True, "match_rule": "seller_warehouse", "warehouse": _format_warehouse(matched)}
                    if seller.get("city"):
                        matched = next((w for w in active_whs if w.get("city", "").lower() == str(seller.get("city")).lower()), None)
                        if matched:
                            return {"matched": True, "match_rule": "seller_city", "warehouse": _format_warehouse(matched)}

    # 2. Direct pincode match
    if payload.pincode:
        clean_pin = "".join(filter(str.isdigit, str(payload.pincode)))
        matched = next((w for w in active_whs if str(w.get("pincode", "")).strip() == clean_pin), None)
        if matched:
            return {"matched": True, "match_rule": "pincode_match", "warehouse": _format_warehouse(matched)}

    # 3. Direct city match
    if payload.city:
        c_clean = payload.city.strip().lower()
        matched = next((w for w in active_whs if w.get("city", "").strip().lower() == c_clean), None)
        if matched:
            return {"matched": True, "match_rule": "city_match", "warehouse": _format_warehouse(matched)}

    # 4. Direct pickup_location match
    if payload.location:
        loc_clean = payload.location.strip().lower()
        matched = next((w for w in active_whs if w.get("pickup_location", "").strip().lower() == loc_clean), None)
        if matched:
            return {"matched": True, "match_rule": "pickup_location_match", "warehouse": _format_warehouse(matched)}

    # 5. Default primary hub allocation rule
    default_wh = next((w for w in active_whs if w.get("is_default")), active_whs[0])
    return {
        "matched": True,
        "match_rule": "configured_allocation_default",
        "warehouse": _format_warehouse(default_wh),
        "note": "Automatically assigned via primary allocation rule."
    }


@router.post("/assign-seller/{seller_id}")
async def assign_warehouse_to_seller(
    seller_id: str,
    pickup_location: str = Body(..., embed=True),
    current_user: dict = Depends(require_admin),
    sr: ShiprocketService = Depends(get_shiprocket_service),
):
    """Admin: Assign a warehouse to a seller and auto-sync pickup location."""
    db = get_database()

    # Find seller
    if ObjectId.is_valid(seller_id):
        s_query = {"$or": [{"_id": ObjectId(seller_id)}, {"seller_id": seller_id}, {"pickup_location": seller_id}]}
    else:
        s_query = {"$or": [{"seller_id": seller_id}, {"pickup_location": seller_id}]}

    seller = db["sellers"].find_one(s_query)
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found")

    # Find warehouse
    wh = db["warehouses"].find_one({"pickup_location": pickup_location.strip(), "is_active": True})
    if not wh:
        raise HTTPException(status_code=400, detail=f"Active warehouse '{pickup_location}' not found.")

    # Update seller
    clean_loc = wh["pickup_location"]
    db["sellers"].update_one(
        {"_id": seller["_id"]},
        {
            "$set": {
                "pickup_location": clean_loc,
                "warehouse": {
                    "pickup_location": clean_loc,
                    "name": wh.get("name"),
                    "contact_person": wh.get("contact_person"),
                    "phone": wh.get("phone"),
                    "address": wh.get("address_line1"),
                    "city": wh.get("city"),
                    "state": wh.get("state"),
                    "pincode": wh.get("pincode"),
                    "is_synced_shiprocket": wh.get("is_synced_shiprocket", True),
                },
                "updated_at": now_utc(),
            }
        }
    )

    # Update all products associated with this seller
    s_id_str = str(seller.get("seller_id") or seller["_id"])
    db["products"].update_many(
        {"$or": [{"seller_id": s_id_str}, {"seller_id": str(seller["_id"])}]},
        {"$set": {"pickup_location": clean_loc}}
    )

    return {
        "success": True,
        "message": f"Seller '{seller.get('name')}' assigned to warehouse '{wh.get('name')}' ({clean_loc}).",
        "pickup_location": clean_loc,
    }
