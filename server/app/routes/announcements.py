from datetime import datetime, timezone
from typing import List, Optional
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.database import get_database
from app.security import require_admin
from app.utils.cache import clear_api_cache
from app.utils.timezone import now_utc

router = APIRouter(prefix="/announcements", tags=["Top Bar Announcements & Welcome Modal"])


class AnnouncementCreate(BaseModel):
    text: str = Field(..., description="Main announcement offer text")
    sub_text: Optional[str] = Field("", description="Optional short subtext or coupon code")
    cta_text: Optional[str] = Field("", description="Optional CTA button label")
    link: Optional[str] = Field("", description="Optional click destination URL")
    badge: Optional[str] = Field("OFFER", description="Optional badge like NEW, SALE, OFFER")
    icon: Optional[str] = Field("✨", description="Emoji or icon representation")
    announcement_type: Optional[str] = Field("topbar", description="topbar | promotion | offer | notice")
    linked_promotion_id: Optional[str] = Field(None, description="Optional linked coupon/campaign ID")
    is_active: bool = Field(True, description="Whether announcement is currently visible")
    status: Optional[str] = Field("active", description="active | paused | scheduled | expired | archived")
    priority: int = Field(0, description="Higher priority displays first")
    display_order: int = Field(0, description="Display order for sorting")
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    show_on_desktop: bool = True
    show_on_mobile: bool = True
    bg_color: Optional[str] = Field("", description="Optional custom background color override")
    text_color: Optional[str] = Field("", description="Optional custom text color override")


class AnnouncementUpdate(BaseModel):
    text: Optional[str] = None
    sub_text: Optional[str] = None
    cta_text: Optional[str] = None
    link: Optional[str] = None
    badge: Optional[str] = None
    icon: Optional[str] = None
    announcement_type: Optional[str] = None
    linked_promotion_id: Optional[str] = None
    is_active: Optional[bool] = None
    status: Optional[str] = None
    priority: Optional[int] = None
    display_order: Optional[int] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    show_on_desktop: Optional[bool] = None
    show_on_mobile: Optional[bool] = None
    bg_color: Optional[str] = None
    text_color: Optional[str] = None


class WelcomeOfferModalConfig(BaseModel):
    is_enabled: bool = True
    template_type: str = Field("festive-royal", description="festive-royal | new-launch | flash-sale | welcome-gift | free-shipping")
    banner_image: str = "/nari_post_banner.jpg"
    title: str = "Grand Festive Season Sale"
    subtitle: str = "Flat 10% OFF on Handcrafted Designer Kurtis & Ethnic Wear"
    coupon_code: str = "FESTIVE10"
    discount_badge: str = "FLAT 10% OFF"
    button_text: str = "EXPLORE COLLECTION"
    button_link: str = "/new-arrivals"
    show_on_mobile: bool = True
    delay_seconds: int = 3


class MysteryJarOfferConfig(BaseModel):
    is_enabled: bool = True
    show_in_topbar: bool = Field(True, description="Whether to also display this launching offer in top bar ticker")
    ticker_text: Optional[str] = Field(None, description="Custom top bar ticker message text (optional)")
    pill_text: str = Field("Launch Offer | Free Jhumka with Every Kurti", description="Text on slider button")
    pill_subtext: str = Field("View Offers →", description="Subtext / link on slider button")
    image_url: str = Field("/mystery_jewelry_jar.jpg", description="Jar photo URL")
    title: str = Field("🎉 Grand Launch Offer", description="Modal Title")
    overlay_text: str = Field("First 5 Orders Get Free Mystery Jar + Free Jhumka Set with Every Kurti!", description="Text displayed directly on image")
    description: Optional[str] = Field("Grand Launching Celebration: The first 5 customer orders will receive a handcrafted luxury glass jar filled with surprise jewelry! PLUS, receive a complimentary matching Jhumka Set with every single kurti in your order!", description="Modal description")
    button_text: str = Field("Shop Now & Claim Gift", description="Button text")
    button_link: str = Field("/new-arrivals", description="Button link")


def _parse_ann_dt(value: Optional[str], is_end: bool = False) -> Optional[datetime]:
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


def _compute_ann_status(doc: dict) -> str:
    raw = str(doc.get("status") or "").strip().lower()
    if raw in ("paused", "archived", "draft"):
        return raw
    if doc.get("is_active") is False:
        return "paused"
    now_dt = datetime.now(timezone.utc)
    s_dt = _parse_ann_dt(doc.get("start_date"), is_end=False)
    e_dt = _parse_ann_dt(doc.get("end_date"), is_end=True)
    if e_dt and now_dt > e_dt:
        return "expired"
    if s_dt and now_dt < s_dt:
        return "scheduled"
    return "active"


def _format_announcement(doc: dict) -> dict:
    if not doc:
        return {}
    doc["id"] = str(doc.pop("_id"))
    doc["effective_status"] = _compute_ann_status(doc)
    return doc


# ── TOP BAR SETTINGS ──

@router.get("/topbar-settings")
def get_topbar_settings():
    """Get dynamic top announcement bar settings."""
    db = get_database()
    cfg = db["admin_settings"].find_one({"key": "topbar_settings"}) or {}
    return {
        "is_enabled": bool(cfg.get("is_enabled", True)),
        "rotation_interval_ms": int(cfg.get("rotation_interval_ms") or 4000),
        "dismissible": bool(cfg.get("dismissible", False)),
        "persist_dismissal": bool(cfg.get("persist_dismissal", True)),
        "bg_color": cfg.get("bg_color") or "#580C1F",
        "text_color": cfg.get("text_color") or "#FFFFFF",
        "show_on_desktop": bool(cfg.get("show_on_desktop", True)),
        "show_on_mobile": bool(cfg.get("show_on_mobile", True)),
    }


@router.put("/topbar-settings")
def update_topbar_settings(
    payload: dict,
    current_user: dict = Depends(require_admin),
):
    """Admin endpoint: Update dynamic top announcement bar settings."""
    db = get_database()
    update_doc = {
        "key": "topbar_settings",
        "is_enabled": bool(payload.get("is_enabled", True)),
        "rotation_interval_ms": max(1500, int(payload.get("rotation_interval_ms") or 4000)),
        "dismissible": bool(payload.get("dismissible", False)),
        "persist_dismissal": bool(payload.get("persist_dismissal", True)),
        "bg_color": str(payload.get("bg_color") or "#580C1F"),
        "text_color": str(payload.get("text_color") or "#FFFFFF"),
        "show_on_desktop": bool(payload.get("show_on_desktop", True)),
        "show_on_mobile": bool(payload.get("show_on_mobile", True)),
        "updated_at": now_utc(),
    }
    db["admin_settings"].update_one(
        {"key": "topbar_settings"},
        {"$set": update_doc},
        upsert=True,
    )
    clear_api_cache()
    return {"success": True, **update_doc}


# ── WELCOME OFFER MODAL CONFIG (Sync with Top Bar & Banners) ──

@router.get("/welcome-modal")
def get_welcome_offer_modal_config():
    """Public endpoint: Get welcome offer modal configuration"""
    db = get_database()
    cfg = db["admin_settings"].find_one({"key": "welcome_offer_modal"})
    if not cfg:
        return {
            "is_enabled": True,
            "template_type": "festive-royal",
            "banner_image": "/nari_post_banner.jpg",
            "title": "Grand Festive Season Sale",
            "subtitle": "Flat 10% OFF on Handcrafted Designer Kurtis & Ethnic Wear",
            "coupon_code": "FESTIVE10",
            "discount_badge": "FLAT 10% OFF",
            "button_text": "EXPLORE COLLECTION",
            "button_link": "/new-arrivals",
            "show_on_mobile": True,
            "delay_seconds": 3,
        }
    cfg.pop("_id", None)
    cfg.setdefault("template_type", "festive-royal")
    return cfg


@router.put("/welcome-modal")
def update_welcome_offer_modal_config(
    data: WelcomeOfferModalConfig,
    current_user: dict = Depends(require_admin),
):
    """Admin endpoint: Update welcome offer modal configuration"""
    db = get_database()
    doc = data.dict()
    doc["key"] = "welcome_offer_modal"
    doc["updated_at"] = now_utc()
    doc["updated_by"] = current_user.get("email", "admin")

    db["admin_settings"].update_one(
        {"key": "welcome_offer_modal"},
        {"$set": doc},
        upsert=True,
    )
    clear_api_cache()
    return {"success": True, "message": "Welcome offer modal updated successfully!", "config": doc}


# ── MYSTERY JEWELRY JAR LAUNCHING OFFER CONFIG ──

@router.get("/mystery-jar")
def get_mystery_jar_offer_config():
    """Public endpoint: Get mystery jewelry jar launching offer settings"""
    db = get_database()
    cfg = db["admin_settings"].find_one({"key": "mystery_jar_offer"})
    if not cfg:
        return {
            "is_enabled": True,
            "show_in_topbar": True,
            "ticker_text": "Grand Launch Offer: First 5 Orders Get Free Mystery Jewellery Jar + Free Jhumka Set with Every Kurti! 🎁",
            "pill_text": "🎁 Launch Offer | Free Jhumka with Every Kurti",
            "pill_subtext": "View Offers →",
            "image_url": "/mystery_jewelry_jar.jpg",
            "title": "🎉 Grand Launch Offer 🎁",
            "overlay_text": "First 5 Orders Get Free Mystery Jar + Free Jhumka Set with Every Kurti!",
            "description": "Grand Launching Celebration: The first 5 customer orders will receive a handcrafted luxury glass jar filled with surprise jewelry! PLUS, receive a complimentary matching Jhumka Set with every single kurti in your order!",
            "button_text": "Shop Now & Claim Gift",
            "button_link": "/new-arrivals",
        }
    cfg.pop("_id", None)
    cfg.setdefault("show_in_topbar", True)
    return cfg


@router.put("/mystery-jar")
def update_mystery_jar_offer_config(
    data: MysteryJarOfferConfig,
    current_user: dict = Depends(require_admin),
):
    """Admin endpoint: Update mystery jewelry jar launching offer settings and auto-sync with Top Bar ticker"""
    db = get_database()
    doc = data.dict()
    doc["key"] = "mystery_jar_offer"
    doc["updated_at"] = now_utc()
    doc["updated_by"] = current_user.get("email", "admin")

    db["admin_settings"].update_one(
        {"key": "mystery_jar_offer"},
        {"$set": doc},
        upsert=True,
    )

    # Auto-sync with Top Bar Announcement Ticker
    ticker_msg = (data.ticker_text or data.overlay_text or "Top 5 Orders of the Day Get a Free Mystery Jewellery Jar!").strip()
    is_topbar_active = bool(data.is_enabled and data.show_in_topbar)

    db["announcements"].update_one(
        {"key": "mystery_jar_topbar"},
        {
            "$set": {
                "key": "mystery_jar_topbar",
                "text": ticker_msg,
                "sub_text": "CLAIM GIFT 🎁",
                "link": data.button_link or "/new-arrivals",
                "badge": "LAUNCH OFFER",
                "icon": "🎁",
                "is_active": is_topbar_active,
                "display_order": 0,
                "updated_at": now_utc(),
            },
            "$setOnInsert": {
                "created_at": now_utc(),
                "created_by": current_user.get("email", "admin"),
            },
        },
        upsert=True,
    )

    if is_topbar_active:
        # Ensure Top Bar master switch is ON so visitors see the ticker
        db["admin_settings"].update_one(
            {"key": "topbar_settings"},
            {"$set": {"is_enabled": True, "updated_at": now_utc()}},
            upsert=True,
        )

    clear_api_cache()
    return {
        "success": True,
        "message": "Mystery jar offer settings updated and Top Bar ticker synced successfully!",
        "config": doc,
    }


# ── BASIC ANNOUNCEMENTS CRUD ──

@router.get("/")
def get_active_announcements():
    """Public endpoint: Get active, scheduled top bar announcements sorted by priority & display order."""
    db = get_database()
    topbar_cfg = db["admin_settings"].find_one({"key": "topbar_settings"})
    if topbar_cfg and not topbar_cfg.get("is_enabled", True):
        return []

    items = list(
        db["announcements"]
        .find({"is_active": True, "status": {"$nin": ["paused", "archived", "draft"]}})
        .sort([("priority", -1), ("display_order", 1)])
    )
    formatted = [_format_announcement(item) for item in items]
    return [a for a in formatted if a.get("effective_status") == "active"]


@router.get("/promotions-hub")
def get_promotions_central_hub(current_user: dict = Depends(require_admin)):
    """
    Admin: Read-only centralized overview of all existing promotions (Coupons, Flash Sales, BOGO, Product/Category Discounts)
    referencing original promotion records without duplicating pricing logic.
    """
    db = get_database()
    promotions = []

    # 1. Coupons & Promo Codes
    for c in db["coupons"].find({}).sort("created_at", -1):
        promotions.append({
            "id": str(c["_id"]),
            "name": f"Coupon: {c.get('code')}",
            "type": "Coupon / Promo Code",
            "source_module": "Coupons & Promo Codes",
            "edit_route": "/admin/announcements?tab=coupons",
            "start_date": c.get("valid_from").isoformat() if c.get("valid_from") else None,
            "end_date": c.get("valid_until").isoformat() if c.get("valid_until") else None,
            "status": "Active" if c.get("is_active", True) else "Paused",
            "summary": f"{c.get('value')}% OFF" if c.get("type") == "percent" else (f"₹{c.get('value')} OFF" if c.get("type") == "flat" else "Free Shipping"),
            "usage": f"{c.get('times_used', 0)} / {c.get('usage_limit') or '∞'} used",
        })

    # 2. Flash Sales & Events (existing engine)
    for fs in db["flash_sales"].find({}).sort("created_at", -1):
        promotions.append({
            "id": str(fs["_id"]),
            "name": fs.get("title") or "Flash Sale Event",
            "type": "Flash Sale",
            "source_module": "Campaigns / Flash Sales",
            "edit_route": "/admin/campaigns",
            "start_date": fs.get("start_time").isoformat() if hasattr(fs.get("start_time"), "isoformat") else fs.get("start_time"),
            "end_date": fs.get("end_time").isoformat() if hasattr(fs.get("end_time"), "isoformat") else fs.get("end_time"),
            "status": "Active" if fs.get("is_active", True) else "Paused",
            "summary": fs.get("subtitle") or fs.get("deal_type") or "Flash Sale",
            "usage": "Storewide / Selected",
        })

    # 3. Buy 1 Get 1 Free (BOGO) Products (existing product deal engine)
    bogo_prods = list(db["products"].find({
        "deal_type": "bogo",
        "is_deleted": {"$ne": True},
        "is_active": {"$ne": False},
        "offer_visibility": {"$ne": False},
        "offer_type": {"$ne": "none"},
    }, {"name": 1, "title": 1, "deal_text": 1, "bogo_start_date": 1, "bogo_end_date": 1}))
    if bogo_prods:
        promotions.append({
            "id": "bogo_catalog_group",
            "name": f"Buy 1 Get 1 Free ({len(bogo_prods)} Products)",
            "type": "Buy 1 Get 1 Free",
            "source_module": "Product Catalog Deals",
            "edit_route": "/admin/products",
            "start_date": bogo_prods[0].get("bogo_start_date"),
            "end_date": bogo_prods[0].get("bogo_end_date"),
            "status": "Active",
            "summary": bogo_prods[0].get("deal_text") or "BUY 1 GET 1 FREE (BOGO)",
            "usage": f"{len(bogo_prods)} applicable products",
        })

    # 4. Product & Mega Sale Discounts
    sale_count = db["products"].count_documents({
        "on_sale": True,
        "is_deleted": {"$ne": True},
        "is_active": {"$ne": False},
        "offer_visibility": {"$ne": False},
        "offer_type": {"$nin": ["none", None]},
        "deal_type": {"$ne": "bogo"},
    })
    if sale_count > 0:
        promotions.append({
            "id": "product_discounts_group",
            "name": f"Product & Mega Sale Discounts ({sale_count} Products)",
            "type": "Product Discounts",
            "source_module": "Product Catalog",
            "edit_route": "/admin/products",
            "start_date": None,
            "end_date": None,
            "status": "Active",
            "summary": f"{sale_count} discounted products live",
            "usage": f"{sale_count} products",
        })

    return {"promotions": promotions, "total": len(promotions)}


@router.get("/history")
def get_announcement_history(current_user: dict = Depends(require_admin)):
    """Admin: Get all announcements with effective status & timestamps for history/audit."""
    db = get_database()
    items = list(db["announcements"].find({}).sort("updated_at", -1))
    return [_format_announcement(item) for item in items]


@router.get("/all")
def get_all_announcements(current_user: dict = Depends(require_admin)):
    """Admin endpoint: Get all announcements (active & inactive)"""
    db = get_database()
    items = list(db["announcements"].find({}).sort("display_order", 1))
    return [_format_announcement(item) for item in items]


@router.post("/")
def create_announcement(data: AnnouncementCreate, current_user: dict = Depends(require_admin)):
    """Admin endpoint: Create a new top bar announcement"""
    db = get_database()
    doc = data.dict()
    doc["created_at"] = now_utc()
    doc["updated_at"] = now_utc()
    doc["created_by"] = current_user.get("email", "admin")

    res = db["announcements"].insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)
    clear_api_cache()
    return {"success": True, "message": "Announcement created successfully!", "data": doc}


@router.put("/{announcement_id}")
def update_announcement(
    announcement_id: str,
    data: AnnouncementUpdate,
    current_user: dict = Depends(require_admin),
):
    """Admin endpoint: Update an announcement by ID"""
    db = get_database()
    if not ObjectId.is_valid(announcement_id):
        raise HTTPException(status_code=400, detail="Invalid announcement ID")

    update_fields = {k: v for k, v in data.dict().items() if v is not None}
    if not update_fields:
        raise HTTPException(status_code=400, detail="No fields provided for update")

    update_fields["updated_at"] = now_utc()
    update_fields["updated_by"] = current_user.get("email", "admin")

    res = db["announcements"].find_one_and_update(
        {"_id": ObjectId(announcement_id)},
        {"$set": update_fields},
        return_document=True,
    )
    if not res:
        raise HTTPException(status_code=404, detail="Announcement not found")

    clear_api_cache()
    return {"success": True, "message": "Announcement updated successfully!", "data": _format_announcement(res)}


@router.delete("/{announcement_id}")
def delete_announcement(announcement_id: str, current_user: dict = Depends(require_admin)):
    """Admin endpoint: Delete an announcement by ID"""
    db = get_database()
    if not ObjectId.is_valid(announcement_id):
        raise HTTPException(status_code=400, detail="Invalid announcement ID")

    res = db["announcements"].delete_one({"_id": ObjectId(announcement_id)})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Announcement not found")

    clear_api_cache()
    return {"success": True, "message": "Announcement deleted successfully!"}
