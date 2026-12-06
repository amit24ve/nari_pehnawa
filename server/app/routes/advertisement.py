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
    name: Optional[str] = None
    advertisement_type: Optional[str] = "image_text"  # image | video | text | image_text | video_text | external | custom_creative
    media_type: Optional[str] = "image"  # image | video | text | mixed
    image: Optional[str] = ""
    mobile_image: Optional[str] = None
    video_url: Optional[str] = None
    video_poster_url: Optional[str] = None
    autoplay: bool = True
    muted: bool = True
    loop: bool = True
    controls: bool = False
    title: Optional[str] = ""
    subtitle: Optional[str] = ""
    promo_message: Optional[str] = ""
    badge: Optional[str] = ""
    link: Optional[str] = "/category/sale"
    cta_text: Optional[str] = ""
    open_in_new_tab: bool = False
    placement: Optional[str] = "below_hero"  # hero | below_hero | homepage_slider | between_sections | category_section | product_listing | product_detail | category_page | landing_page | custom
    campaign_name: Optional[str] = ""
    advertiser_name: Optional[str] = ""
    is_sponsored: bool = False
    text_align: Optional[str] = "left"
    bg_color: Optional[str] = "#1c1917"
    text_color: Optional[str] = "#ffffff"
    accent_color: Optional[str] = "#780016"
    device_visibility: Optional[str] = "all"  # all | desktop | mobile
    priority: int = 0
    order: int = 0
    is_active: bool = True
    status: Optional[str] = "active"  # draft | scheduled | active | paused | expired | archived
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    slide_duration_ms: int = 4500
    transition_effect: Optional[str] = "slide"  # slide | fade | zoom
    ad_source: Optional[str] = "external"  # external | product
    product_ids: List[str] = []
    variant_ids: List[str] = []
    price: Optional[float] = None
    original_price: Optional[float] = None
    utm_source: Optional[str] = ""
    utm_medium: Optional[str] = ""
    utm_campaign: Optional[str] = ""


class AdStatusPatch(BaseModel):
    status: str  # draft | active | paused | archived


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
    effective_status: Optional[str] = "active"
    impressions: int = 0
    clicks: int = 0

    class Config:
        populate_by_name = True


# ── Helpers ───────────────────────────────────────────────────────────────────

def _compute_ad_status(doc: dict) -> str:
    raw_status = str(doc.get("status") or "").strip().lower()
    if raw_status in ("draft", "paused", "archived"):
        return raw_status
    if doc.get("is_active") is False:
        return "paused"
    now_dt = datetime.now(timezone.utc)
    s_dt = _parse_ad_dt(doc.get("start_date"), is_end=False)
    e_dt = _parse_ad_dt(doc.get("end_date"), is_end=True)
    if e_dt and now_dt > e_dt:
        return "expired"
    if s_dt and now_dt < s_dt:
        return "scheduled"
    return "active"


def _fmt(doc: dict) -> dict:
    doc["id"] = str(doc.pop("_id"))
    doc["effective_status"] = _compute_ad_status(doc)
    doc["impressions"] = int(doc.get("impressions") or 0)
    doc["clicks"] = int(doc.get("clicks") or 0)
    return doc


def _validate_ad_payload(data: AdBase) -> None:
    ad_source = (data.ad_source or "external").strip().lower()
    ad_type = (data.advertisement_type or "image_text").strip().lower()
    has_img = bool((data.image or "").strip() or (data.mobile_image or "").strip())
    has_vid = bool((data.video_url or "").strip())
    has_text = bool((data.title or "").strip() or (data.subtitle or "").strip() or (data.promo_message or "").strip())

    if ad_source == "product":
        if not [pid for pid in (data.product_ids or []) if str(pid).strip()]:
            raise HTTPException(status_code=422, detail="Select at least one catalog product for product-based advertisements.")
    else:
        if ad_type in ("image", "custom_creative") and not has_img:
            raise HTTPException(status_code=422, detail="An advertisement image is required for this ad type.")
        if ad_type in ("video", "video_text") and not has_vid:
            raise HTTPException(status_code=422, detail="A video URL is required for video advertisements.")
        if ad_type == "text" and not has_text:
            raise HTTPException(status_code=422, detail="Heading or description text is required for text advertisements.")
        if ad_type == "external" and not ((data.link or "").strip() and (has_img or has_vid or has_text)):
            raise HTTPException(status_code=422, detail="External advertisements require a destination URL and creative content.")
    s_dt = _parse_ad_dt(data.start_date, is_end=False)
    e_dt = _parse_ad_dt(data.end_date, is_end=True)
    if s_dt and e_dt and e_dt < s_dt:
        raise HTTPException(status_code=422, detail="End date cannot be earlier than start date.")


def _hydrate_ad_products(db, ad_doc: dict) -> List[dict]:
    """Fetch live active, non-deleted catalog products for product-based advertisements."""
    if (ad_doc.get("ad_source") or "external").strip().lower() != "product":
        return []
    raw_pids = ad_doc.get("product_ids") or []
    valid_oids = [ObjectId(str(pid)) for pid in raw_pids if ObjectId.is_valid(str(pid))]
    if not valid_oids:
        return []

    selected_vids = set(str(v) for v in (ad_doc.get("variant_ids") or []) if str(v).strip())
    prods = list(
        db["products"].find(
            {
                "_id": {"$in": valid_oids},
                "is_active": {"$ne": False},
                "is_deleted": {"$ne": True},
                "status": {"$ne": "draft"},
            }
        )
    )
    order_map = {str(oid): idx for idx, oid in enumerate(valid_oids)}
    prods.sort(key=lambda p: order_map.get(str(p["_id"]), 999))

    hydrated = []
    for p in prods:
        pid = str(p["_id"])
        imgs = p.get("images") or []
        main_img = imgs[0] if imgs else (p.get("image") or "")
        if main_img and main_img.startswith("/api/api/"):
            main_img = main_img.replace("/api/api/", "/api/")

        price = float(p.get("price") or 0.0)
        orig_price = float(p.get("original_price") or 0.0)
        sizes_list = p.get("sizes") or []
        matching_variants = []
        for s in sizes_list:
            if not isinstance(s, dict):
                continue
            vid = str(s.get("id") or s.get("sku") or s.get("size") or "")
            if not selected_vids or vid in selected_vids or f"{pid}:{vid}" in selected_vids:
                matching_variants.append(s)

        if matching_variants:
            v_prices = [float(v.get("price")) for v in matching_variants if v.get("price") not in (None, "")]
            if v_prices:
                price = min(v_prices)

        disc_pct = round(((orig_price - price) / orig_price) * 100) if orig_price > price > 0 else 0
        hydrated.append({
            "id": pid,
            "name": p.get("name", "Boutique Style"),
            "sku": p.get("sku") or pid[-8:],
            "category": p.get("category", "Kurtis"),
            "price": price,
            "original_price": orig_price if orig_price > price else None,
            "discount_percentage": disc_pct,
            "image": main_img,
            "images": [img for img in imgs if isinstance(img, str) and img.strip()],
            "link": f"/product/{pid}",
            "deal_type": p.get("deal_type"),
            "stock": int(p.get("stock") or 0),
            "variants": matching_variants,
        })
    return hydrated


def _sync_product_ad_to_slider(db, doc: dict, removed_ids: Optional[set] = None) -> None:
    """
    Synchronize Internal Product-Based Advertisements with ad_slider_campaign:
    - Populates primary image if unset.
    - Removes unchecked or deactivated ad product IDs (unless still active in another product ad).
    - Merges active ad product IDs without creating duplicates.
    """
    if (doc.get("ad_source") or "external").strip().lower() != "product":
        return
    prods = _hydrate_ad_products(db, doc)
    if prods and not (doc.get("image") or "").strip():
        doc["image"] = prods[0].get("image") or ""
        if doc.get("_id"):
            db["advertisements"].update_one({"_id": doc["_id"]}, {"$set": {"image": doc["image"]}})

    placement = (doc.get("placement") or "below_hero").strip().lower()
    is_live_slider = bool(doc.get("is_active")) and doc.get("status") == "active" and placement in ("below_hero", "homepage_slider", "")

    cfg = db["admin_settings"].find_one({"key": "ad_slider_campaign"}) or {}
    existing_ids = [str(x) for x in (cfg.get("selected_product_ids") or []) if str(x).strip()]

    # Determine IDs still active in OTHER product-based slider ads so we never remove shared items
    other_active_ids = set()
    cur_id = str(doc.get("_id") or doc.get("id") or "")
    for other in db["advertisements"].find({"ad_source": "product", "is_active": True, "status": "active"}):
        if str(other.get("_id") or "") == cur_id:
            continue
        opl = (other.get("placement") or "below_hero").strip().lower()
        if opl in ("below_hero", "homepage_slider", ""):
            for pid in (other.get("product_ids") or []):
                other_active_ids.add(str(pid).strip())

    to_remove = set(str(x) for x in (removed_ids or set()))
    if not is_live_slider:
        to_remove.update(str(x) for x in (doc.get("product_ids") or []))
    to_remove -= other_active_ids

    merged = [x for x in existing_ids if x not in to_remove]
    if is_live_slider:
        seen = set(merged)
        for pid in (doc.get("product_ids") or []):
            spid = str(pid).strip()
            if spid and spid not in seen:
                seen.add(spid)
                merged.append(spid)

    db["admin_settings"].update_one(
        {"key": "ad_slider_campaign"},
        {
            "$set": {
                "key": "ad_slider_campaign",
                "is_enabled": True,
                "selected_product_ids": merged,
                "updated_at": now_utc(),
            }
        },
        upsert=True,
    )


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
def get_ads(request: Request, active_only: bool = True, placement: Optional[str] = None):
    """Public — fetch advertisements ordered by priority & order."""
    db = get_database()
    query: dict = {}
    if active_only:
        query["is_active"] = True
        query["status"] = {"$nin": ["draft", "paused", "archived"]}
    if placement:
        query["placement"] = placement
    ads = list(db["advertisements"].find(query).sort([("priority", -1), ("order", 1)]))
    formatted = [_fmt(a) for a in ads]
    if active_only:
        formatted = [a for a in formatted if a.get("effective_status") == "active"]
    return formatted


@router.get("/placements")
@cache_response(expire_seconds=120)
def get_ads_by_placement(request: Request, placement: Optional[str] = None, device: Optional[str] = None):
    """Public — fetch active, scheduled advertisements for frontend placements."""
    db = get_database()
    query: dict = {"is_active": True, "status": {"$nin": ["draft", "paused", "archived"]}}
    if placement:
        query["placement"] = placement
    ads = list(db["advertisements"].find(query).sort([("priority", -1), ("order", 1)]))
    items = []
    for a in ads:
        fmt = _fmt(a)
        if fmt.get("effective_status") != "active":
            continue
        dev_vis = (fmt.get("device_visibility") or "all").lower()
        if device and dev_vis != "all" and dev_vis != device.lower():
            continue
        if (fmt.get("ad_source") or "external").lower() == "product":
            live_prods = _hydrate_ad_products(db, fmt)
            if not live_prods:
                continue
            fmt["products"] = live_prods
            if not (fmt.get("image") or "").strip():
                fmt["image"] = live_prods[0].get("image") or ""
            if not (fmt.get("link") or "").strip() or fmt.get("link") == "/category/sale":
                fmt["link"] = live_prods[0].get("link") or "/category/sale"
        items.append(fmt)
    return {"items": items, "total": len(items)}


@router.get("/analytics")
def get_ad_analytics(current_user: dict = Depends(require_admin)):
    """Admin — real tracked advertisement analytics (no fake impressions/clicks)."""
    db = get_database()
    all_ads = [_fmt(a) for a in db["advertisements"].find({})]

    status_counts = {"active": 0, "scheduled": 0, "paused": 0, "expired": 0, "draft": 0, "archived": 0}
    by_placement = {}
    by_media_type = {}
    total_impressions = 0
    total_clicks = 0

    for ad in all_ads:
        st = ad.get("effective_status") or "active"
        status_counts[st] = status_counts.get(st, 0) + 1
        imp = int(ad.get("impressions") or 0)
        clk = int(ad.get("clicks") or 0)
        total_impressions += imp
        total_clicks += clk

        pl = ad.get("placement") or "below_hero"
        if pl not in by_placement:
            by_placement[pl] = {"placement": pl, "count": 0, "impressions": 0, "clicks": 0}
        by_placement[pl]["count"] += 1
        by_placement[pl]["impressions"] += imp
        by_placement[pl]["clicks"] += clk

        mt = ad.get("media_type") or "image"
        if mt not in by_media_type:
            by_media_type[mt] = {"media_type": mt, "count": 0, "impressions": 0, "clicks": 0}
        by_media_type[mt]["count"] += 1
        by_media_type[mt]["impressions"] += imp
        by_media_type[mt]["clicks"] += clk

    top_ads = sorted(all_ads, key=lambda x: (x.get("clicks", 0), x.get("impressions", 0)), reverse=True)[:10]
    ctr = round((total_clicks / total_impressions) * 100, 2) if total_impressions > 0 else 0.0

    return {
        "total_ads": len(all_ads),
        "status_counts": status_counts,
        "total_impressions": total_impressions,
        "total_clicks": total_clicks,
        "ctr": ctr,
        "by_placement": list(by_placement.values()),
        "by_media_type": list(by_media_type.values()),
        "top_ads": [
            {
                "id": a["id"],
                "name": a.get("name") or a.get("title") or "Untitled Ad",
                "advertisement_type": a.get("advertisement_type", "image_text"),
                "placement": a.get("placement", "below_hero"),
                "impressions": a.get("impressions", 0),
                "clicks": a.get("clicks", 0),
                "ctr": round((a["clicks"] / a["impressions"]) * 100, 2) if a["impressions"] > 0 else 0.0,
                "effective_status": a.get("effective_status"),
            }
            for a in top_ads
        ],
    }


@router.post("/", response_model=AdOut, status_code=201)
def create_ad(data: AdCreate, _admin=Depends(require_admin)):
    _validate_ad_payload(data)
    db = get_database()
    doc = data.model_dump()
    doc["impressions"] = 0
    doc["clicks"] = 0
    doc["is_active"] = (doc.get("status") not in ("draft", "paused", "archived")) and bool(doc.get("is_active", True))
    doc["created_at"] = now_utc()
    doc["updated_at"] = now_utc()
    result = db["advertisements"].insert_one(doc)
    doc["_id"] = result.inserted_id
    _sync_product_ad_to_slider(db, doc)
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
    _validate_ad_payload(data)
    db = get_database()
    try:
        oid = ObjectId(ad_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ad id")

    prev_doc = db["advertisements"].find_one({"_id": oid}) or {}
    prev_pids = set(str(x) for x in (prev_doc.get("product_ids") or []))

    update = data.model_dump()
    update["is_active"] = (update.get("status") not in ("draft", "paused", "archived")) and bool(update.get("is_active", True))
    update["updated_at"] = now_utc()
    result = db["advertisements"].find_one_and_update(
        {"_id": oid}, {"$set": update}, return_document=True
    )
    if not result:
        raise HTTPException(status_code=404, detail="Advertisement not found")
    new_pids = set(str(x) for x in (result.get("product_ids") or []))
    _sync_product_ad_to_slider(db, result, removed_ids=prev_pids - new_pids)
    clear_api_cache()
    return _fmt(result)


@router.patch("/{ad_id}/status")
def update_ad_status(ad_id: str, payload: AdStatusPatch, _admin=Depends(require_admin)):
    """Admin — publish, pause, draft, or archive an advertisement without deleting it."""
    st = (payload.status or "").strip().lower()
    if st not in ("draft", "active", "paused", "archived"):
        raise HTTPException(status_code=422, detail="status must be draft, active, paused, or archived")
    if not ObjectId.is_valid(ad_id):
        raise HTTPException(status_code=400, detail="Invalid ad id")
    db = get_database()
    res = db["advertisements"].find_one_and_update(
        {"_id": ObjectId(ad_id)},
        {"$set": {"status": st, "is_active": st == "active", "updated_at": now_utc()}},
        return_document=True,
    )
    if not res:
        raise HTTPException(status_code=404, detail="Advertisement not found")
    _sync_product_ad_to_slider(db, res)
    clear_api_cache()
    return _fmt(res)


@router.post("/{ad_id}/impression")
def track_ad_impression(ad_id: str):
    """Public — atomically increment real impression counter for an advertisement."""
    if not ObjectId.is_valid(ad_id):
        return {"ok": False}
    db = get_database()
    db["advertisements"].update_one({"_id": ObjectId(ad_id)}, {"$inc": {"impressions": 1}})
    return {"ok": True}


@router.post("/{ad_id}/click")
def track_ad_click(ad_id: str):
    """Public — atomically increment real click counter for an advertisement."""
    if not ObjectId.is_valid(ad_id):
        return {"ok": False}
    db = get_database()
    db["advertisements"].update_one({"_id": ObjectId(ad_id)}, {"$inc": {"clicks": 1}})
    return {"ok": True}


@router.delete("/{ad_id}")
def delete_ad(ad_id: str, _admin=Depends(require_admin)):
    db = get_database()
    try:
        oid = ObjectId(ad_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid ad id")
    ad_doc = db["advertisements"].find_one({"_id": oid})
    res = db["advertisements"].delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Advertisement not found")
    if ad_doc:
        ad_doc["is_active"] = False
        ad_doc["status"] = "archived"
        _sync_product_ad_to_slider(db, ad_doc)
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
    new_status = "active" if new_active else "paused"
    updated = db["advertisements"].find_one_and_update(
        {"_id": oid},
        {"$set": {"is_active": new_active, "status": new_status, "updated_at": now_utc()}},
        return_document=True,
    )
    if updated:
        _sync_product_ad_to_slider(db, updated)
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

    # 1. Fetch active, scheduled promo/mixed-media advertisement cards (ordered by priority & `order`)
    custom_ads = []
    for ad in db["advertisements"].find({"is_active": True, "status": {"$nin": ["draft", "paused", "archived"]}}).sort([("priority", -1), ("order", 1)]):
        if _compute_ad_status(ad) != "active":
            continue
        pl = (ad.get("placement") or "below_hero").strip().lower()
        if pl not in ("below_hero", "homepage_slider", ""):
            continue
        ad_id = str(ad["_id"])
        img = (ad.get("image") or "").strip()
        mob_img = (ad.get("mobile_image") or "").strip() or None
        vid = (ad.get("video_url") or "").strip() or None
        ad_type = (ad.get("advertisement_type") or "image_text").strip().lower()
        has_text = bool((ad.get("title") or "").strip() or (ad.get("subtitle") or "").strip() or (ad.get("promo_message") or "").strip())
        ad_source = (ad.get("ad_source") or "external").strip().lower()
        live_prods = _hydrate_ad_products(db, ad) if ad_source == "product" else []
        if ad_source == "product" and not live_prods:
            continue
        if not img and live_prods:
            img = live_prods[0].get("image") or ""
        if not img and not mob_img and not vid and not has_text and not live_prods:
            continue
        custom_ads.append({
            "id": ad_id,
            "kind": "promo",
            "ad_source": ad_source,
            "product_ids": ad.get("product_ids") or [],
            "variant_ids": ad.get("variant_ids") or [],
            "products": live_prods,
            "advertisement_type": ad_type,
            "media_type": ad.get("media_type") or ("video" if vid else ("text" if not (img or mob_img) else "image")),
            "title": ad.get("title") or "",
            "name": ad.get("name") or ad.get("title") or "",
            "subtitle": ad.get("subtitle") or "",
            "promo_message": ad.get("promo_message") or "",
            "badge": ad.get("badge") or "",
            "cta_text": ad.get("cta_text") or "",
            "price": ad.get("price"),
            "original_price": ad.get("original_price"),
            "image": img or mob_img or "",
            "mobile_image": mob_img or img or "",
            "video_url": vid,
            "video_poster_url": ad.get("video_poster_url") or img or "",
            "autoplay": ad.get("autoplay", True),
            "muted": ad.get("muted", True),
            "loop": ad.get("loop", True),
            "controls": ad.get("controls", False),
            "bg_color": ad.get("bg_color") or "#1c1917",
            "text_color": ad.get("text_color") or "#ffffff",
            "text_align": ad.get("text_align") or "left",
            "advertiser_name": ad.get("advertiser_name") or "",
            "is_sponsored": bool(ad.get("is_sponsored", False)),
            "open_in_new_tab": bool(ad.get("open_in_new_tab", False)),
            "device_visibility": ad.get("device_visibility") or "all",
            "link": ad.get("link") or "/category/sale",
            "accent_color": ad.get("accent_color") or "#780016",
            "slide_duration_ms": int(ad.get("slide_duration_ms") or 4500),
            "transition_effect": ad.get("transition_effect") or "slide",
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
            "is_deleted": {"$ne": True},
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
            query["offer_visibility"] = {"$ne": False}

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

            deal = p.get("deal_type") if p.get("offer_visibility") is not False else None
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

    # Expand product-based custom ads into per-product cards and deduplicate against slider_items
    expanded_slides = []
    seen_product_ids = set()
    for ad_card in custom_ads:
        if ad_card.get("ad_source") == "product" and ad_card.get("products"):
            is_single = len(ad_card["products"]) == 1
            for p in ad_card["products"]:
                pid = str(p.get("id") or "")
                if not pid or pid in seen_product_ids:
                    continue
                seen_product_ids.add(pid)
                custom_title = (ad_card.get("title") or "").strip()
                custom_sub = (ad_card.get("subtitle") or "").strip()
                custom_price = ad_card.get("price")
                custom_orig = ad_card.get("original_price")
                resolved_price = (
                    float(custom_price)
                    if is_single and custom_price not in (None, "") and float(custom_price or 0) > 0
                    else p.get("price")
                )
                resolved_orig = (
                    float(custom_orig)
                    if is_single and custom_orig not in (None, "") and float(custom_orig or 0) > 0
                    else p.get("original_price")
                )
                resolved_img = (ad_card.get("image") or "").strip() if is_single else ""
                expanded_slides.append({
                    "id": pid,
                    "ad_id": ad_card["id"],
                    "kind": "product",
                    "ad_source": "product",
                    "name": (custom_title if is_single and custom_title else p.get("name")) or "Featured Style",
                    "title": (custom_title if is_single and custom_title else p.get("name")) or "Featured Style",
                    "subtitle": (custom_sub if is_single and custom_sub else (p.get("category") or custom_sub)) or "Kurtis",
                    "price": resolved_price,
                    "original_price": resolved_orig,
                    "discount_percentage": p.get("discount_percentage") or 0,
                    "image": resolved_img or p.get("image") or ad_card.get("image") or "",
                    "category": p.get("category") or "Kurtis",
                    "deal_type": p.get("deal_type"),
                    "badge": ad_card.get("badge") or ("BUY 1 GET 1 FREE" if p.get("deal_type") == "bogo" else (f"{p.get('discount_percentage')}% OFF" if p.get("discount_percentage") else "FEATURED")),
                    "cta_text": ad_card.get("cta_text") or "Shop Now",
                    "link": p.get("link") or f"/product/{pid}",
                    "stock": p.get("stock", 0),
                    "in_stock": p.get("stock", 0) > 0 or bool(p.get("variants")),
                    "updated_at": ad_card.get("updated_at") or "",
                })
        else:
            expanded_slides.append(ad_card)

    for prod_slide in slider_items:
        pid = str(prod_slide.get("id") or "")
        if pid and pid not in seen_product_ids:
            seen_product_ids.add(pid)
            expanded_slides.append(prod_slide)

    return {
        "enabled": len(expanded_slides) > 0,
        "campaign_title": config.get("campaign_title", "Trending Boutique Styles"),
        "display_mode": config.get("display_mode", "slider"),
        "fixed_ad_id": config.get("fixed_ad_id"),
        "total": len(expanded_slides),
        "auto_slide_speed": config.get("auto_slide_speed", 3500),
        "custom_ads": custom_ads,
        "products": slider_items,
        "slides": expanded_slides,
    }
