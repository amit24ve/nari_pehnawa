from datetime import datetime
from typing import Optional

from bson import ObjectId
from app.database import get_database
from app.security import get_current_user
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from app.utils.timezone import now_utc
from app.utils.variant_pricing import resolve_variant_snapshot

router = APIRouter(prefix="/cart", tags=["Cart"])


class AddToCartRequest(BaseModel):
    product_id: str
    name: str
    price: float
    image: Optional[str] = None
    size: str
    color: Optional[str] = None
    variant_id: Optional[str] = None
    sku: Optional[str] = None
    regular_price: Optional[float] = None
    sale_price: Optional[float] = None
    quantity: int = 1
    deal_text: Optional[str] = None
    offer_type: Optional[str] = None


class UpdateQuantityRequest(BaseModel):
    quantity: int


class UpdateCartVariantRequest(BaseModel):
    old_size: str
    old_color: Optional[str] = None
    old_variant_id: Optional[str] = None
    new_size: str
    new_color: Optional[str] = None


class MergeCartRequest(BaseModel):
    items: list[AddToCartRequest]


def _find_product_doc(db, product_id: str) -> Optional[dict]:
    if ObjectId.is_valid(str(product_id)):
        doc = db["products"].find_one({"_id": ObjectId(str(product_id))})
        if doc:
            return doc
    return db["products"].find_one({"_id": str(product_id)})


def _same_cart_variant(existing: dict, product_id: str, size: str, color: Optional[str], variant_id: Optional[str], deal_text: Optional[str] = None, check_deal: bool = False) -> bool:
    if existing.get("product_id") != product_id:
        return False
    if str(existing.get("size") or "").strip().lower() != str(size or "").strip().lower():
        return False
    if str(existing.get("color") or "").strip().lower() != str(color or "").strip().lower():
        return False
    if variant_id and existing.get("variant_id") and str(existing.get("variant_id")) != str(variant_id):
        return False
    if check_deal and existing.get("deal_text") != deal_text:
        return False
    return True


def _serialize_cart(cart: dict) -> dict:
    cart["_id"] = str(cart["_id"])
    return cart


@router.get("/")
def get_cart(current_user: dict = Depends(get_current_user)):
    """Get current user's cart"""
    db = get_database()
    user_id = current_user.get("id")
    cart = db["carts"].find_one({"user_id": user_id})
    if cart:
        return _serialize_cart(cart)
    return {"user_id": user_id, "items": [], "total": 0.0}


@router.post("/merge")
def merge_cart(request: MergeCartRequest, current_user: dict = Depends(get_current_user)):
    """Merge guest cart items with authenticated user's cart"""
    db = get_database()
    user_id = current_user.get("id")
    carts = db["carts"]

    cart = carts.find_one({"user_id": user_id})
    user_items = cart.get("items", []) if cart else []

    for guest_item in request.items:
        prod = _find_product_doc(db, guest_item.product_id)
        snap = resolve_variant_snapshot(prod, size=guest_item.size, color=guest_item.color, variant_id=guest_item.variant_id) if prod else {}
        unit_p = float(snap.get("unit_price") or guest_item.price or 0.0)
        new_item = {
            "product_id": guest_item.product_id,
            "name": guest_item.name,
            "price": unit_p,
            "regular_price": float(snap.get("regular_price") or guest_item.regular_price or unit_p),
            "sale_price": unit_p,
            "variant_id": snap.get("variant_id") or guest_item.variant_id,
            "sku": snap.get("sku") or guest_item.sku,
            "image": guest_item.image or "",
            "size": guest_item.size,
            "color": guest_item.color or "",
            "quantity": max(1, guest_item.quantity),
            "added_at": now_utc().isoformat()
        }

        found = False
        for i, existing in enumerate(user_items):
            if _same_cart_variant(existing, new_item["product_id"], new_item["size"], new_item["color"], new_item["variant_id"]):
                user_items[i]["quantity"] = existing["quantity"] + new_item["quantity"]
                user_items[i]["price"] = unit_p
                found = True
                break

        if not found:
            user_items.append(new_item)

    carts.update_one(
        {"user_id": user_id},
        {"$set": {"items": user_items, "updated_at": now_utc().isoformat()}},
        upsert=True
    )

    updated = carts.find_one({"user_id": user_id})
    return _serialize_cart(updated)


@router.post("/add")
def add_to_cart(item: AddToCartRequest, current_user: dict = Depends(get_current_user)):
    """Add item to cart or increase quantity if exact same product+color+size+variant exists."""
    db = get_database()
    user_id = current_user.get("id")
    carts = db["carts"]

    prod = _find_product_doc(db, item.product_id)
    if not prod or prod.get("is_deleted"):
        raise HTTPException(status_code=404, detail="Product not found")

    snap = resolve_variant_snapshot(prod, size=item.size, color=item.color, variant_id=item.variant_id)
    if snap.get("is_active") is False:
        raise HTTPException(status_code=400, detail="Selected variant is currently unavailable")

    req_qty = max(1, item.quantity)
    avail_stock = int(snap.get("stock") or 0)
    if avail_stock < req_qty:
        raise HTTPException(status_code=409, detail=f"Only {avail_stock} unit(s) available for this variant")

    unit_price = float(snap.get("unit_price") or item.price or 0.0)
    new_item = {
        "product_id": item.product_id,
        "name": item.name,
        "price": unit_price,
        "regular_price": float(snap.get("regular_price") or item.regular_price or unit_price),
        "sale_price": unit_price,
        "variant_id": snap.get("variant_id") or item.variant_id,
        "sku": snap.get("sku") or item.sku,
        "image": item.image or "",
        "size": item.size,
        "color": item.color or "",
        "quantity": req_qty,
        "deal_text": item.deal_text,
        "offer_type": item.offer_type,
        "added_at": now_utc().isoformat(),
    }

    cart = carts.find_one({"user_id": user_id})

    if not cart:
        cart_data = {
            "user_id": user_id,
            "items": [new_item],
            "updated_at": now_utc().isoformat(),
        }
        result = carts.insert_one(cart_data)
        cart_data["_id"] = str(result.inserted_id)
        return cart_data

    # Cart exists — check if exact same product+color+size+variant+deal already in cart
    items = cart.get("items", [])
    found = False
    for i, existing in enumerate(items):
        if _same_cart_variant(existing, item.product_id, item.size, item.color, new_item["variant_id"], item.deal_text, check_deal=True):
            new_q = existing["quantity"] + new_item["quantity"]
            if new_q > avail_stock:
                raise HTTPException(status_code=409, detail=f"Only {avail_stock} unit(s) available for this variant")
            items[i]["quantity"] = new_q
            items[i]["price"] = unit_price
            items[i]["regular_price"] = new_item["regular_price"]
            items[i]["sale_price"] = unit_price
            items[i]["variant_id"] = new_item["variant_id"]
            items[i]["sku"] = new_item["sku"]
            found = True
            break

    if not found:
        items.append(new_item)

    carts.update_one(
        {"user_id": user_id},
        {"$set": {"items": items, "updated_at": now_utc().isoformat()}},
    )
    updated = carts.find_one({"user_id": user_id})
    return _serialize_cart(updated)


@router.put("/item/{product_id}")
def update_cart_item(
    product_id: str,
    size: str = Query(..., description="Product size"),
    color: Optional[str] = Query(None, description="Product color"),
    variant_id: Optional[str] = Query(None, description="Variant ID"),
    body: UpdateQuantityRequest = ...,
    current_user: dict = Depends(get_current_user),
):
    """Update quantity of a specific cart item (product_id + color + size) with stock check."""
    db = get_database()
    user_id = current_user.get("id")
    carts = db["carts"]

    cart = carts.find_one({"user_id": user_id})
    if not cart:
        raise HTTPException(status_code=404, detail="Cart not found")

    items = cart.get("items", [])
    found = False
    for i, item in enumerate(items):
        if _same_cart_variant(item, product_id, size, color, variant_id):
            if body.quantity <= 0:
                items.pop(i)
            else:
                prod = _find_product_doc(db, product_id)
                if prod:
                    snap = resolve_variant_snapshot(prod, size=size, color=color or item.get("color"), variant_id=variant_id or item.get("variant_id"))
                    if body.quantity > int(snap.get("stock") or 0):
                        raise HTTPException(status_code=409, detail=f"Only {snap.get('stock', 0)} unit(s) available")
                    items[i]["price"] = float(snap.get("unit_price") or item.get("price") or 0.0)
                items[i]["quantity"] = body.quantity
            found = True
            break

    if not found:
        raise HTTPException(status_code=404, detail="Item not found in cart")

    carts.update_one(
        {"user_id": user_id},
        {"$set": {"items": items, "updated_at": now_utc().isoformat()}},
    )
    updated = carts.find_one({"user_id": user_id})
    return _serialize_cart(updated)


@router.put("/item/{product_id}/variant")
def change_cart_item_variant(
    product_id: str,
    body: UpdateCartVariantRequest,
    current_user: dict = Depends(get_current_user),
):
    """Change size/color of a cart item, recalculate price, and validate stock."""
    db = get_database()
    user_id = current_user.get("id")
    carts = db["carts"]
    cart = carts.find_one({"user_id": user_id})
    if not cart:
        raise HTTPException(status_code=404, detail="Cart not found")

    prod = _find_product_doc(db, product_id)
    if not prod or prod.get("is_deleted"):
        raise HTTPException(status_code=404, detail="Product not found")

    items = cart.get("items", [])
    idx = next(
        (i for i, it in enumerate(items) if _same_cart_variant(it, product_id, body.old_size, body.old_color, body.old_variant_id)),
        None,
    )
    if idx is None:
        raise HTTPException(status_code=404, detail="Item not found in cart")

    target_color = body.new_color if body.new_color is not None else items[idx].get("color")
    snap = resolve_variant_snapshot(prod, size=body.new_size, color=target_color)
    if snap.get("is_active") is False:
        raise HTTPException(status_code=400, detail="Selected size/color is unavailable")
    qty = int(items[idx].get("quantity") or 1)
    if int(snap.get("stock") or 0) < qty:
        raise HTTPException(status_code=409, detail=f"Only {snap.get('stock', 0)} unit(s) left in size {body.new_size}")

    items[idx]["size"] = body.new_size
    items[idx]["color"] = target_color or ""
    items[idx]["variant_id"] = snap.get("variant_id")
    items[idx]["sku"] = snap.get("sku")
    items[idx]["price"] = float(snap.get("unit_price") or items[idx].get("price") or 0.0)
    items[idx]["regular_price"] = float(snap.get("regular_price") or items[idx]["price"])
    items[idx]["sale_price"] = items[idx]["price"]

    carts.update_one({"user_id": user_id}, {"$set": {"items": items, "updated_at": now_utc().isoformat()}})
    return _serialize_cart(carts.find_one({"user_id": user_id}))


@router.delete("/item/{product_id}")
def remove_cart_item(
    product_id: str,
    size: str = Query(..., description="Product size"),
    color: Optional[str] = Query(None, description="Product color"),
    variant_id: Optional[str] = Query(None, description="Variant ID"),
    current_user: dict = Depends(get_current_user),
):
    """Remove a specific variant item from cart"""
    db = get_database()
    user_id = current_user.get("id")
    carts = db["carts"]

    cart = carts.find_one({"user_id": user_id})
    if not cart:
        raise HTTPException(status_code=404, detail="Cart not found")

    items = cart.get("items", [])
    new_items = [
        it
        for it in items
        if not _same_cart_variant(it, product_id, size, color, variant_id)
    ]

    carts.update_one(
        {"user_id": user_id},
        {"$set": {"items": new_items, "updated_at": now_utc().isoformat()}},
    )
    return {"message": "Item removed", "items_count": len(new_items)}


@router.delete("/clear")
def clear_cart(current_user: dict = Depends(get_current_user)):
    """Clear all items from cart"""
    db = get_database()
    user_id = current_user.get("id")
    db["carts"].update_one(
        {"user_id": user_id},
        {"$set": {"items": [], "updated_at": now_utc().isoformat()}},
        upsert=True,
    )
    return {"message": "Cart cleared successfully"}
