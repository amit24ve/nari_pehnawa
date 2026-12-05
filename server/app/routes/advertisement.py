"""
Advertisement API — CRUD for homepage advertisement strip cards.
Ads are stored in MongoDB `advertisements` collection.
Public GET is unauthenticated so AdvertisementStrip can fetch without a token.
All write operations require admin.
"""
from datetime import datetime, timezone
from typing import List, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from app.database import get_database
from app.security import require_admin
from app.utils.cache import cache_response, clear_api_cache
from app.utils.timezone import now_utc

router = APIRouter(prefix="/advertisements", tags=["Advertisements"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class AdBase(BaseModel):
    image: str
    mobile_image: Optional[str] = None
    title: Optional[str] = "Festive Special Offer"
    subtitle: Optional[str] = ""
    badge: Optional[str] = "SPECIAL DEAL"
    link: Optional[str] = "/category/sale"
    cta_text: Optional[str] = "Shop Now"
    order: int = 0
    is_active: bool = True
    accent_color: Optional[str] = "#780016"
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class ReorderAdsRequest(BaseModel):
    ordered_ids: List[str]


class CampaignConfigUpdate(BaseModel):
    is_enabled: bool = True
    campaign_title: Optional[str] = "Trending Boutique Styles"
    display_mode: str = "slider"
    fixed_ad_id: Optional[str] = None
    mode: str = "selected"
    selected_product_ids: List[str] = []
    category_filter: Optional[str] = "all"
    deal_type_filter: Optional[str] = "all"
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    only_in_stock: bool = True
    auto_slide_speed: int = 3500
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class AdCreate(AdBase):
    pass


class AdUpdate(AdBase):
    pass


class AdOut(AdBase):
    id: str

    class Config:
        populate_by_name = True


# ── Helpers ───────────────────────────────────────────────────────────────────

def _fmt(doc: dict) -> dict:
    doc["id"] = str(doc.pop("_id"))
    return doc


def _parse_ad_dt(value: Optional[str], is_end: bool = False) -> Optional[datetime]:
    if not value or not isinstance(value, str):
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        if len(raw) == 10 and raw[4] == "-" and raw[7] == "-":
            raw = f"{raw}T23:59:59+00:00" if is_end else f"{raw}T00:00:00+00:00"
        elif raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _is_within_schedule(start_date: Optional[str], end_date: Optional[str]) -> bool:
    now_dt = datetime.now(timezone.utc)
    s_dt = _parse_ad_dt(start_date, is_end=False)
    e_dt = _parse_ad_dt(end_date, is_end=True)
    if s_dt and now_dt < s_dt:
        return False
    if e_dt and now_dt > e_dt:
        return False
    return True


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/", response_model=List[AdOut])
@cache_response(expire_seconds=120)
def get_ads(request: Request, active_only: bool = True):
    """Public — fetch all advertisements ordered by `order` field."""
    db = get_database()
    query = {"is_active": True} if active_only else {}
    ads = list(db["advertisements"].find(query).sort("order", 1))
    return [_fmt(a) for a in ads]


@router.post("/", response_model=AdOut, status_code=201)
def create_ad(data: AdCreate, _admin=Depends(require_admin)):
    db = get_database()
    doc = data.model_dump()
    doc["created_at"] = now_utc()
    result = db["advertisements"].insert_one(doc)
    doc["_id"] = result.inserted_id
    clear_api_cache()
    return _fmt(doc)


@router.put("/reorder")
def reorder_ads(data: ReorderAdsRequest, _admin=Depends(require_admin)):
    """Admin — persist explicit display order for custom advertisement cards."""
    db = get_database()
    now_val = now_utc()
    updated = 0
    for idx, ad_id in enumerate(data.ordered_ids or []):
        if ObjectId.is_valid(ad_id):
            res = db["advertisements"].update_one(
                {"_id": ObjectId(ad_id)},
                {"$set": {"order": idx, "updated_at": now_val}},
            )
            if res.matched_count:
                updated += 1
    clear_api_cache(["advertisements"])
    return {"status": "reordered", "updated": updated}


@router.get("/campaign-config")
def get_ad_campaign_config(current_user: dict = Depends(require_admin)):
    """Admin: Get dynamic advertisement campaign settings."""
    db = get_database()
    cfg = db["admin_settings"].find_one({"key": "ad_slider_campaign"}) or {}
    return {
        "is_enabled": cfg.get("is_enabled", True),
        "campaign_title": cfg.get("campaign_title", "Trending Boutique Styles"),
        "display_mode": cfg.get("display_mode", "slider"),
        "fixed_ad_id": cfg.get("fixed_ad_id"),
        "mode": cfg.get("mode", "all_eligible"),
        "selected_product_ids": cfg.get("selected_product_ids", []),
        "category_filter": cfg.get("category_filter", "all"),
        "deal_type_filter": cfg.get("deal_type_filter", "all"),
        "min_price": cfg.get("min_price"),
        "max_price": cfg.get("max_price"),
        "only_in_stock": cfg.get("only_in_stock", True),
        "auto_slide_speed": cfg.get("auto_slide_speed", 3500),
        "start_date": cfg.get("start_date"),
        "end_date": cfg.get("end_date"),
    }


@router.put("/campaign-config")
def update_ad_campaign_config(data: CampaignConfigUpdate, current_user: dict = Depends(require_admin)):
    """Admin: Save advertisement campaign configuration with validated schema."""
    if data.display_mode not in ("slider", "fixed"):
        raise HTTPException(status_code=422, detail="display_mode must be 'slider' or 'fixed'")
    if data.min_price is not None and data.min_price < 0:
        raise HTTPException(status_code=422, detail="min_price cannot be negative")
    if data.max_price is not None and data.max_price < 0:
        raise HTTPException(status_code=422, detail="max_price cannot be negative")
    if data.min_price is not None and data.max_price is not None and data.min_price > data.max_price:
        raise HTTPException(status_code=422, detail="min_price cannot exceed max_price")

    db = get_database()
    update_data = {
        "key": "ad_slider_campaign",
        "is_enabled": data.is_enabled,
        "campaign_title": (data.campaign_title or "Trending Boutique Styles").strip(),
        "display_mode": data.display_mode,
        "fixed_ad_id": data.fixed_ad_id or None,
        "mode": data.mode or "selected",
        "selected_product_ids": [str(pid) for pid in (data.selected_product_ids or []) if str(pid).strip()],
        "category_filter": data.category_filter or "all",
        "deal_type_filter": data.deal_type_filter or "all",
        "min_price": data.min_price,
        "max_price": data.max_price,
        "only_in_stock": data.only_in_stock,
        "auto_slide_speed": max(500, int(data.auto_slide_speed or 3500)),
        "start_date": (data.start_date or "").strip() or None,
        "end_date": (data.end_date or "").strip() or None,
        "updated_at": now_utc(),
    }
    db["admin_settings"].update_one(
        {"key": "ad_slider_campaign"},
        {"$set": update_data},
        upsert=True,
    )
    clear_api_cache(["advertisements"])
    return {"success": True, "message": "Campaign configuration saved successfully", "config": update_data}


@router.put("/{ad_id}", response_model=AdOut)
def update_ad(ad_id: str, data: AdUpdate, _admin=Depends(require_admin)):
    db = get_database()
    try:
        oid = ObjectId(ad_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ad id")

    update = data.model_dump()
    update["updated_at"] = now_utc()
    result = db["advertisements"].find_one_and_update(
        {"_id": oid}, {"$set": update}, return_document=True
    )
    if not result:
        raise HTTPException(status_code=404, detail="Advertisement not found")
    clear_api_cache()
    return _fmt(result)


@router.delete("/{ad_id}")
def delete_ad(ad_id: str, _admin=Depends(require_admin)):
    db = get_database()
    try:
        oid = ObjectId(ad_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ad id")
    res = db["advertisements"].delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Advertisement not found")
    clear_api_cache()
    return {"message": "Advertisement deleted successfully"}


@router.patch("/{ad_id}/toggle")
def toggle_ad(ad_id: str, _admin=Depends(require_admin)):
    db = get_database()
    try:
        oid = ObjectId(ad_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ad id")
    ad = db["advertisements"].find_one({"_id": oid})
    if not ad:
        raise HTTPException(status_code=404, detail="Advertisement not found")
    new_active = not ad.get("is_active", True)
    db["advertisements"].update_one({"_id": oid}, {"$set": {"is_active": new_active}})
    clear_api_cache()
    return {"id": ad_id, "is_active": new_active}


# ── Dynamic Product Advertisement Slider Endpoints ─────────────────────────


@router.get("/slider-products")
@cache_response(expire_seconds=120)
def get_slider_products(
    request: Request,
    category: Optional[str] = None,
    deal_type: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    only_in_stock: bool = True,
    limit: int = 50,
):
    """
    Public dynamic endpoint for the homepage advertisement slider.
    STRICT ADMIN CONTROL: Displays ONLY products that the Administrator has
    specifically selected and activated for the homepage advertisement slider.
    Never automatically displays random seller products or general product listings.
    If no products are explicitly selected by Admin, returns an empty list.
    """
    db = get_database()
    config = db["admin_settings"].find_one({"key": "ad_slider_campaign"}) or {}

    # Check if advertisement slider is globally enabled & within campaign schedule
    if config.get("is_enabled") is False or not _is_within_schedule(config.get("start_date"), config.get("end_date")):
        return {
            "enabled": False,
            "total": 0,
            "custom_ads": [],
            "products": [],
            "slides": [],
            "campaign_title": config.get("campaign_title", "Featured Collection"),
            "display_mode": config.get("display_mode", "slider"),
        }

    # 1. Fetch active, scheduled custom promo advertisement cards (ordered by `order`)
    custom_ads = []
    for ad in db["advertisements"].find({"is_active": True}).sort("order", 1):
        if not _is_within_schedule(ad.get("start_date"), ad.get("end_date")):
            continue
        ad_id = str(ad["_id"])
        img = (ad.get("image") or "").strip()
        mob_img = (ad.get("mobile_image") or "").strip() or None
        if not img and not mob_img:
            continue
        custom_ads.append({
            "id": ad_id,
            "kind": "promo",
            "title": ad.get("title") or "Festive Special Offer",
            "name": ad.get("title") or "Festive Special Offer",
            "subtitle": ad.get("subtitle") or "",
            "badge": ad.get("badge") or "SPECIAL DEAL",
            "cta_text": ad.get("cta_text") or "Shop Now",
            "image": img or mob_img,
            "mobile_image": mob_img or img,
            "link": ad.get("link") or "/category/sale",
            "accent_color": ad.get("accent_color") or "#780016",
            "order": int(ad.get("order") or 0),
            "updated_at": str(ad.get("updated_at") or ad.get("created_at") or ""),
        })

    # 2. Admin-selected product list
    selected_pids = config.get("selected_product_ids") or []
    valid_oids = [ObjectId(pid) for pid in selected_pids if ObjectId.is_valid(pid)]

    slider_items = []
    if valid_oids:
        query: dict = {
            "_id": {"$in": valid_oids},
            "is_active": {"$ne": False},
            "status": {"$ne": "draft"},
            "approval_status": {"$in": [None, "approved", "active"]},
        }

        cat_filter = category or config.get("category_filter")
        if cat_filter and cat_filter != "all":
            query["category"] = cat_filter

        dt_filter = deal_type or config.get("deal_type_filter")
        if dt_filter and dt_filter != "all":
            query["deal_type"] = dt_filter

        min_p = min_price if min_price is not None else config.get("min_price")
        max_p = max_price if max_price is not None else config.get("max_price")
        if min_p is not None or max_p is not None:
            price_cond = {}
            if min_p is not None:
                price_cond["$gte"] = float(min_p)
            if max_p is not None:
                price_cond["$lte"] = float(max_p)
            query["price"] = price_cond

        prods_cursor = list(db["products"].find(query))
        order_map = {str(oid): idx for idx, oid in enumerate(valid_oids)}
        prods_cursor.sort(key=lambda p: order_map.get(str(p["_id"]), 999))

        for p in prods_cursor:
            pid = str(p["_id"])
            name = p.get("name", "Boutique Style").strip()
            price = float(p.get("price") or 0.0)
            orig_price = float(p.get("original_price") or 0.0)

            disc_pct = 0
            if orig_price > price and orig_price > 0:
                disc_pct = round(((orig_price - price) / orig_price) * 100)

            imgs = p.get("images") or []
            main_img = imgs[0] if imgs else (p.get("image") or "")
            if main_img and main_img.startswith("/api/api/"):
                main_img = main_img.replace("/api/api/", "/api/")

            total_stock = int(p.get("stock") or 0)
            wh_stock = p.get("warehouse_stock") or {}
            if isinstance(wh_stock, dict):
                wh_sum = sum(int(v or 0) for v in wh_stock.values() if isinstance(v, (int, float)))
                if wh_sum > 0:
                    total_stock = max(total_stock, wh_sum)

            if only_in_stock and total_stock <= 0 and not p.get("sizes"):
                continue

            deal = p.get("deal_type")
            if deal == "bogo":
                badge = "BUY 1 GET 1 FREE"
            elif disc_pct > 0:
                badge = f"{disc_pct}% OFF"
            else:
                badge = "FEATURED"

            slider_items.append({
                "id": pid,
                "kind": "product",
                "name": name,
                "title": name,
                "subtitle": p.get("category", "Kurtis"),
                "price": price,
                "original_price": orig_price if orig_price > price else None,
                "discount_percentage": disc_pct,
                "image": main_img,
                "category": p.get("category", "Kurtis"),
                "deal_type": deal,
                "badge": badge,
                "cta_text": "Shop Now",
                "link": f"/product/{pid}",
                "stock": total_stock,
                "in_stock": total_stock > 0 or bool(p.get("sizes")),
                "rating": float(p.get("rating") or 4.8),
                "reviews_count": int(p.get("reviews_count") or 12),
                "updated_at": str(p.get("updated_at") or p.get("created_at") or ""),
            })

    merged_slides = custom_ads + slider_items
    return {
        "enabled": len(merged_slides) > 0,
        "campaign_title": config.get("campaign_title", "Trending Boutique Styles"),
        "display_mode": config.get("display_mode", "slider"),
        "fixed_ad_id": config.get("fixed_ad_id"),
        "total": len(merged_slides),
        "auto_slide_speed": config.get("auto_slide_speed", 3500),
        "custom_ads": custom_ads,
        "products": slider_items,
        "slides": merged_slides,
    }
