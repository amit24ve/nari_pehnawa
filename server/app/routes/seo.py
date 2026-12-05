"""
Nari Pehnawa - SEO, Open Graph & Social Share Preview System.

Provides authoritative server-rendered metadata (Open Graph, Twitter Cards, Schema.org)
for WhatsApp, Facebook, Instagram, Twitter, Telegram, LinkedIn, and human browser visitors.
Generates dynamic 1200x630 (1.91:1) high-resolution preview cards with live pricing,
authoritative MRP, and genuine discounts directly from MongoDB.
"""

import io
import html
import json
import os
import re
import urllib.request
import xml.sax.saxutils as saxutils
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, Request, Response, HTTPException
from fastapi.responses import HTMLResponse
from PIL import Image, ImageDraw, ImageFont

from app.database import get_database

router = APIRouter(tags=["SEO & Social Previews"])

BASE_URL = "https://naripehnawa.com"

# Paths
BASE_DIR = Path(__file__).resolve().parent.parent.parent
CLIENT_DIST_DIR = BASE_DIR.parent / "client" / "dist"
CLIENT_PUBLIC_DIR = BASE_DIR.parent / "client" / "public"
INDEX_PATH = CLIENT_DIST_DIR / "index.html"
DEV_INDEX_PATH = BASE_DIR.parent / "client" / "index.html"
UPLOADS_DIR = BASE_DIR / "uploads"
OG_CACHE_DIR = UPLOADS_DIR / "og_cache"
OG_CACHE_DIR.mkdir(parents=True, exist_ok=True)

LOGO_PATH = CLIENT_DIST_DIR / "logo.png"
if not LOGO_PATH.exists():
    LOGO_PATH = CLIENT_PUBLIC_DIR / "logo.png"

# System font fallback
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REGULAR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

# In-memory HTML cache with mtime check
_cached_index_html: Optional[str] = None
_cached_mtime: float = 0.0


def is_crawler_request(user_agent: str) -> bool:
    """Detects social media crawlers and link preview scrapers."""
    if not user_agent:
        return False
    ua = user_agent.lower()
    crawlers = [
        "whatsapp",
        "facebookexternalhit",
        "facebot",
        "twitterbot",
        "telegrambot",
        "linkedinbot",
        "pinterest",
        "slackbot",
        "discordbot",
        "applebot",
        "bingbot",
        "googlebot",
        "google-inspectiontool",
        "vkshare",
        "skypeuripreview",
        "meta-externalagent",
        "outbrain",
        "w3c_validator",
    ]
    return any(c in ua for c in crawlers)


def get_base_html() -> str:
    """Reads dist/index.html with auto-invalidation on build update."""
    global _cached_index_html, _cached_mtime
    target = INDEX_PATH if INDEX_PATH.exists() else DEV_INDEX_PATH
    if not target.exists():
        return """<!doctype html><html><head><title>Nari Pehnawa</title></head><body><div id="root"></div></body></html>"""

    mtime = os.path.getmtime(target)
    if _cached_index_html is None or mtime != _cached_mtime:
        _cached_index_html = target.read_text(encoding="utf-8")
        _cached_mtime = mtime
    return _cached_index_html


def load_source_image(image_raw: Optional[str]) -> Image.Image:
    """Loads product image from local uploads directory or remote URL with safe fallback."""
    raw_img = None
    if image_raw and str(image_raw).strip():
        img_str = str(image_raw).strip()
        clean_name = os.path.basename(img_str.split("?")[0])
        local_file = UPLOADS_DIR / clean_name
        if local_file.exists():
            try:
                raw_img = Image.open(local_file)
            except Exception as e:
                print(f"Error opening local image {local_file}: {e}")

        # Check public directory
        if raw_img is None:
            public_file = CLIENT_PUBLIC_DIR / clean_name
            if public_file.exists():
                try:
                    raw_img = Image.open(public_file)
                except Exception:
                    pass

        # If it's a remote URL
        if raw_img is None and (img_str.startswith("http://") or img_str.startswith("https://")):
            try:
                req = urllib.request.Request(
                    img_str,
                    headers={"User-Agent": "Mozilla/5.0 (compatible; NariPehnawa-SEO/1.0)"},
                )
                with urllib.request.urlopen(req, timeout=4) as resp:
                    raw_img = Image.open(io.BytesIO(resp.read()))
            except Exception as e:
                print(f"Error fetching remote image {img_str}: {e}")

    # Fallback to store logo
    if raw_img is None and LOGO_PATH.exists():
        try:
            raw_img = Image.open(LOGO_PATH)
        except Exception:
            pass

    if raw_img is None:
        return Image.new("RGB", (800, 800), (255, 255, 255))

    # Convert to RGB with clean white background for transparent images
    try:
        if raw_img.mode in ("RGBA", "LA") or (raw_img.mode == "P" and "transparency" in raw_img.info):
            raw_img = raw_img.convert("RGBA")
            bg = Image.new("RGBA", raw_img.size, (255, 255, 255, 255))
            return Image.alpha_composite(bg, raw_img).convert("RGB")
        return raw_img.convert("RGB")
    except Exception:
        return raw_img.convert("RGB")


def parse_pricing_details(product: dict) -> dict:
    """
    Authoritative pricing parser. Never invents discounts.
    Extracts price, MRP, and discount percentage strictly from MongoDB record.
    """
    selling_price = product.get("price")
    try:
        selling_price = float(selling_price) if selling_price is not None else None
    except Exception:
        selling_price = None

    original_price = product.get("original_price") or product.get("originalPrice")
    try:
        original_price = float(original_price) if original_price is not None else None
    except Exception:
        original_price = None

    discount_val = product.get("discount")
    try:
        discount_val = int(discount_val) if discount_val is not None else None
    except Exception:
        discount_val = None

    # Determine if discount is genuine and MRP > selling price
    has_discount = False
    if selling_price and original_price and original_price > selling_price:
        has_discount = True
        if not discount_val or discount_val <= 0:
            discount_val = int(round(((original_price - selling_price) / original_price) * 100))

    formatted_selling = f"₹{int(selling_price):,}" if (selling_price and selling_price.is_integer()) else (f"₹{selling_price:,.2f}" if selling_price else "")
    formatted_original = f"₹{int(original_price):,}" if (original_price and original_price.is_integer()) else (f"₹{original_price:,.2f}" if original_price else "")

    if has_discount and formatted_selling and formatted_original:
        summary_text = f"Price: {formatted_selling} | MRP: {formatted_original} | {discount_val}% OFF"
        badge_short = f"{formatted_selling} ({discount_val}% OFF)"
    elif formatted_selling:
        summary_text = f"Price: {formatted_selling}"
        badge_short = formatted_selling
    else:
        summary_text = ""
        badge_short = ""

    return {
        "selling_price": selling_price,
        "original_price": original_price,
        "discount_val": discount_val,
        "has_discount": has_discount,
        "formatted_selling": formatted_selling,
        "formatted_original": formatted_original,
        "summary_text": summary_text,
        "badge_short": badge_short,
    }


def generate_nari_preview_banner(image_raw: Optional[str], product: Optional[dict] = None) -> bytes:
    """
    Generates a 1200x630 (1.91:1 standard) luxury preview banner for Nari Pehnawa:
    - Pristine white canvas with subtle golden aesthetic
    - Product kurti/dress photo centered, full-height (610px out of 630px)
    - Royal Maroon (#8B0000) & Gold (#D4AF37) badge with Price, MRP, and genuine discount
    """
    src_img = load_source_image(image_raw)
    src_w, src_h = src_img.size
    aspect = src_w / max(src_h, 1)

    canvas_w, canvas_h = 1200, 630
    canvas = Image.new("RGB", (canvas_w, canvas_h), (255, 255, 255))

    # Fit image neatly inside canvas with 10px vertical padding
    max_pw, max_ph = 1140, 610
    new_ph = min(max_ph, int(max_pw / aspect))
    new_pw = int(new_ph * aspect)
    if new_pw > max_pw:
        new_pw = max_pw
        new_ph = int(new_pw / aspect)

    resized = src_img.resize((new_pw, new_ph), Image.Resampling.LANCZOS)
    px = (canvas_w - new_pw) // 2
    py = (canvas_h - new_ph) // 2
    canvas.paste(resized, (px, py))

    # Draw royal Nari Pehnawa price badge if pricing exists
    if product:
        pricing = parse_pricing_details(product)
        if pricing["formatted_selling"]:
            try:
                draw = ImageDraw.Draw(canvas)
                font_bold = None
                try:
                    font_bold = ImageFont.truetype(FONT_BOLD, 38)
                except Exception:
                    font_bold = ImageFont.load_default()

                # Badge text construction
                price_main = f"Price: {pricing['formatted_selling']}"
                extra_text = ""
                if pricing["has_discount"]:
                    extra_text = f"  |  MRP: {pricing['formatted_original']} ({pricing['discount_val']}% OFF)"

                badge_full = f"{price_main}{extra_text}"
                bbox = draw.textbbox((0, 0), badge_full, font=font_bold)
                text_w = bbox[2] - bbox[0]
                text_h = bbox[3] - bbox[1]

                pad_x, pad_y = 28, 16
                bx0 = 36
                by0 = canvas_h - text_h - (pad_y * 2) - 34
                bx1 = bx0 + text_w + (pad_x * 2)
                by1 = by0 + text_h + (pad_y * 2)

                # Nari Pehnawa Royal Maroon container (#8B0000)
                draw.rounded_rectangle([bx0, by0, bx1, by1], radius=16, fill=(139, 0, 0))
                # Gold Accent Border (#D4AF37)
                draw.rounded_rectangle([bx0, by0, bx1, by1], radius=16, outline=(212, 175, 55), width=3)

                # Draw main price text in pure White, extra details in Gold
                draw.text((bx0 + pad_x, by0 + pad_y - 2), badge_full, fill=(255, 255, 255), font=font_bold)
            except Exception as e:
                print(f"Error drawing Nari Pehnawa price badge: {e}")

    buf = io.BytesIO()
    canvas.save(buf, format="JPEG", quality=92, optimize=True)
    return buf.getvalue()


def find_product_by_id_or_slug(product_id: str, db) -> Optional[dict]:
    """Finds product by ObjectId, string _id, id, slug, sku, or name regex."""
    products_col = db["products"]
    product = None

    # 1. Try ObjectId
    if ObjectId.is_valid(product_id):
        try:
            product = products_col.find_one({"_id": ObjectId(product_id)})
            if product:
                return product
        except Exception:
            pass

    # 2. Try _id as string, id field, sku, or meta_catalog_id
    product = products_col.find_one({
        "$or": [
            {"_id": product_id},
            {"id": product_id},
            {"sku": product_id},
            {"meta_catalog_id": product_id}
        ]
    })
    if product:
        return product

    # 3. Try slug field
    product = products_col.find_one({"slug": product_id})
    if product:
        return product

    # 4. If slug format like "black-floral-kurti" or "product_1_sky_bloom", try fuzzy name match
    clean_str = product_id.replace("_", "-").replace(" ", "-")
    words = [re.escape(w) for w in clean_str.split("-") if len(w) > 2 and w.lower() not in ["product", "item", "null", "undefined"]]
    if words:
        pattern = ".*".join(words)
        product = products_col.find_one({"name": {"$regex": pattern, "$options": "i"}})
        if product:
            return product

    return None


@router.options("/product/{product_id}")
@router.options("/product/{product_id}/og-image.jpg")
@router.options("/p/{product_id}")
@router.options("/p/{product_id}/og-image.jpg")
def seo_cors_preflight(request: Request):
    return Response(
        status_code=204,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Max-Age": "86400",
        },
    )


@router.api_route(
    "/product/{product_id}/og-image.jpg",
    methods=["GET", "HEAD", "OPTIONS"],
)
@router.api_route(
    "/p/{product_id}/og-image.jpg",
    methods=["GET", "HEAD", "OPTIONS"],
)
def get_product_preview_image(product_id: str, request: Request):
    """
    Returns the 1200x630 full product preview image banner for social media link cards.
    Disk-cached for instant 1ms response.
    """
    if request.method == "OPTIONS":
        return Response(status_code=204, headers={"Access-Control-Allow-Origin": "*"})

    cache_file = OG_CACHE_DIR / f"nari_{product_id}.jpg"
    if cache_file.exists():
        content = cache_file.read_bytes()
        return Response(
            content=content,
            media_type="image/jpeg",
            headers={
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "public, max-age=604800, immutable",
                "Content-Type": "image/jpeg",
                "Content-Length": str(len(content)),
                "Accept-Ranges": "bytes",
            },
        )

    db = get_database()
    product = find_product_by_id_or_slug(product_id, db)

    image_raw = None
    if product:
        image_raw = product.get("image")
        if not image_raw and product.get("images"):
            valid = [img for img in product.get("images", []) if img]
            if valid:
                image_raw = valid[0]

    jpeg_data = generate_nari_preview_banner(image_raw, product)
    try:
        cache_file.write_bytes(jpeg_data)
    except Exception as e:
        print(f"Error caching Nari Pehnawa OG image: {e}")

    return Response(
        content=jpeg_data,
        media_type="image/jpeg",
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=604800, immutable",
            "Content-Type": "image/jpeg",
            "Content-Length": str(len(jpeg_data)),
            "Accept-Ranges": "bytes",
        },
    )


@router.api_route(
    "/product/{product_id}",
    methods=["GET", "HEAD", "OPTIONS"],
    response_class=HTMLResponse,
)
@router.api_route(
    "/p/{product_id}",
    methods=["GET", "HEAD", "OPTIONS"],
    response_class=HTMLResponse,
)
def get_product_page_with_meta(product_id: str, request: Request):
    """
    Renders product detail URL with server-side Open Graph & Twitter Card metadata.
    - Crawlers (WhatsApp, Facebook, Twitter, Telegram, etc.) receive dedicated lightweight HTML.
    - Human visitors receive the full React index.html with pre-injected metadata in <head>.
    - Missing products return an authoritative 404 response.
    """
    if request.method == "OPTIONS":
        return Response(status_code=204, headers={"Access-Control-Allow-Origin": "*"})

    user_agent = request.headers.get("user-agent", "")
    db = get_database()
    product = find_product_by_id_or_slug(product_id, db)

    # Fallback for missing products
    if not product:
        # For real human browser visitors, serve the React SPA index.html so React Router handles the route smoothly
        if not is_crawler_request(user_agent):
            return HTMLResponse(content=get_base_html(), status_code=200)

        # For social crawlers, return 404 metadata
        not_found_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Product Not Found • Nari Pehnawa</title>
    <meta name="description" content="The requested ethnic wear product could not be found. Explore our latest designer kurtis and collections at Nari Pehnawa.">
    <meta name="robots" content="noindex, follow">
    <link rel="canonical" href="{BASE_URL}/product/{product_id}">
</head>
<body style="font-family: Arial, sans-serif; text-align: center; padding: 60px 20px; color: #1e293b;">
    <h1 style="color: #8B0000; font-size: 28px;">Product Not Found</h1>
    <p style="color: #64748b; font-size: 16px;">We could not find the product you're looking for.</p>
    <p style="margin-top: 24px;"><a href="{BASE_URL}" style="background: #8B0000; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: bold;">Explore Nari Pehnawa</a></p>
</body>
</html>"""
        return HTMLResponse(content=not_found_html, status_code=404)

    # Canonical identification
    canonical_id = str(product.get("_id") or product.get("id") or product_id)
    canonical_url = f"{BASE_URL}/product/{canonical_id}"
    large_image_url = f"{BASE_URL}/product/{canonical_id}/og-image.jpg"

    # Product details & Pricing
    raw_name = (product.get("name") or product.get("title") or "Designer Kurti").strip()
    pricing = parse_pricing_details(product)

    # Page Title & Open Graph Title
    if pricing["badge_short"]:
        card_title = f"{raw_name} • {pricing['badge_short']}"
    else:
        card_title = f"{raw_name} • Nari Pehnawa"
    safe_title = html.escape(card_title)
    safe_product_name = html.escape(raw_name)

    # Description
    category_name = (product.get("category") or "Ethnic Wear").strip()
    fabric = (product.get("fabric") or "Premium Fabric").strip()
    if pricing["summary_text"]:
        desc_text = f"{pricing['summary_text']} • {category_name} ({fabric}). Handcrafted luxury Indian ethnic wear by Nari Pehnawa. Free Shipping & COD available."
    else:
        desc_text = f"{raw_name} • {category_name}. Handcrafted luxury Indian ethnic wear by Nari Pehnawa. Free Shipping & COD available."
    safe_desc = html.escape(desc_text)

    # Ensure OG image is generated and cached
    cache_file = OG_CACHE_DIR / f"nari_{canonical_id}.jpg"
    if not cache_file.exists():
        try:
            image_raw = product.get("image")
            if not image_raw and product.get("images"):
                valid = [img for img in product.get("images", []) if img]
                if valid:
                    image_raw = valid[0]
            jpeg_data = generate_nari_preview_banner(image_raw, product)
            cache_file.write_bytes(jpeg_data)
        except Exception as e:
            print(f"Error pre-generating Nari Pehnawa preview image: {e}")

    # Build complete JSON-LD Structured Data Schema (Product, Offer, Brand, BreadcrumbList)
    all_imgs = product.get("images") or []
    if not all_imgs and product.get("image"):
        all_imgs = [product.get("image")]
    schema_image_urls = [large_image_url]
    for m in all_imgs:
        if m:
            clean_m = os.path.basename(str(m).strip().split("?")[0])
            u = f"{BASE_URL}/uploads/{clean_m}"
            if u not in schema_image_urls:
                schema_image_urls.append(u)

    in_stock_bool = product.get("in_stock", True) is not False
    cat_slug_clean = re.sub(r'[^a-zA-Z0-9]+', '-', category_name).strip('-').lower() or "kurtis"

    jsonld_dict = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Product",
                "@id": f"{canonical_url}#product",
                "name": raw_name,
                "description": desc_text[:5000],
                "image": schema_image_urls,
                "sku": canonical_id,
                "productID": canonical_id,
                "brand": {
                    "@type": "Brand",
                    "name": str(product.get("brand") or "Nari Pehnawa").strip()
                },
                "category": f"Women's Ethnic Wear > {category_name}",
                "offers": {
                    "@type": "Offer",
                    "url": canonical_url,
                    "priceCurrency": "INR",
                    "price": float(product.get("price", 0.0) or 0.0),
                    "itemCondition": "https://schema.org/NewCondition",
                    "availability": "https://schema.org/InStock" if in_stock_bool else "https://schema.org/OutOfStock",
                    "priceValidUntil": "2027-12-31",
                    "seller": {
                        "@type": "Organization",
                        "name": "Nari Pehnawa"
                    },
                    "hasMerchantReturnPolicy": {
                        "@type": "MerchantReturnPolicy",
                        "applicableCountry": "IN",
                        "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow",
                        "merchantReturnDays": 7,
                        "returnMethod": "https://schema.org/ReturnByMail",
                        "returnFees": "https://schema.org/FreeReturn"
                    },
                    "shippingDetails": {
                        "@type": "OfferShippingDetails",
                        "shippingRate": {
                            "@type": "MonetaryAmount",
                            "value": 0.0,
                            "currency": "INR"
                        },
                        "shippingDestination": {
                            "@type": "DefinedRegion",
                            "addressCountry": "IN"
                        },
                        "deliveryTime": {
                            "@type": "ShippingDeliveryTime",
                            "handlingTime": {
                                "@type": "QuantitativeValue",
                                "minValue": 1,
                                "maxValue": 2,
                                "unitCode": "DAY"
                            },
                            "transitTime": {
                                "@type": "QuantitativeValue",
                                "minValue": 3,
                                "maxValue": 7,
                                "unitCode": "DAY"
                            }
                        }
                    }
                }
            },
            {
                "@type": "BreadcrumbList",
                "@id": f"{canonical_url}#breadcrumb",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": "Home",
                        "item": f"{BASE_URL}/"
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": category_name,
                        "item": f"{BASE_URL}/category/{cat_slug_clean}"
                    },
                    {
                        "@type": "ListItem",
                        "position": 3,
                        "name": raw_name,
                        "item": canonical_url
                    }
                ]
            }
        ]
    }
    jsonld_script = f'<script type="application/ld+json">{json.dumps(jsonld_dict, ensure_ascii=False)}</script>'

    # CRAWLER / BOT OPTIMIZATION (WhatsApp, Facebook, Twitter, Telegram, etc.):
    if is_crawler_request(user_agent):
        bot_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>{safe_title}</title>
    <meta name="description" content="{safe_desc}">
    <link rel="canonical" href="{canonical_url}">

    <!-- Schema.org Structured Data (JSON-LD) -->
    {jsonld_script}

    <!-- Schema.org Microdata -->
    <meta itemprop="name" content="{safe_product_name}">
    <meta itemprop="description" content="{safe_desc}">
    <meta itemprop="image" content="{large_image_url}">

    <!-- Open Graph for WhatsApp, Facebook, LinkedIn -->
    <meta property="og:site_name" content="Nari Pehnawa">
    <meta property="og:type" content="website">
    <meta property="og:url" content="{canonical_url}">
    <meta property="og:title" content="{safe_title}">
    <meta property="og:description" content="{safe_desc}">
    <meta property="og:image" content="{large_image_url}">
    <meta property="og:image:secure_url" content="{large_image_url}">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="{safe_product_name}">

    <!-- Twitter Card -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:site" content="@naripehnawa">
    <meta name="twitter:url" content="{canonical_url}">
    <meta name="twitter:title" content="{safe_title}">
    <meta name="twitter:description" content="{safe_desc}">
    <meta name="twitter:image" content="{large_image_url}">
    <meta name="twitter:image:alt" content="{safe_product_name}">
</head>
<body>
    <h1>{safe_title}</h1>
    <p>{safe_desc}</p>
    <img src="{large_image_url}" alt="{safe_product_name}">
    <p><a href="{canonical_url}">View & Order on Nari Pehnawa</a></p>
</body>
</html>"""
        return HTMLResponse(content=bot_html, status_code=200)

    # HUMAN BROWSER VISITORS:
    # Inject authoritative Open Graph and Twitter tags directly into <head> of dist/index.html
    raw_html = get_base_html()
    output_html = re.sub(r"<title>.*?</title>", "", raw_html, flags=re.IGNORECASE)
    # Strip any existing meta tags from base html
    output_html = re.sub(r"<meta[^>]+(?:og:|twitter:|description|name=title)[^>]*>", "", output_html, flags=re.IGNORECASE)
    output_html = re.sub(r"<link[^>]+canonical[^>]*>", "", output_html, flags=re.IGNORECASE)
    meta_tags = f"""<meta charset="UTF-8" />
        <title>{safe_title}</title>
        <meta name="title" content="{safe_title}" />
        <meta name="description" content="{safe_desc}" />
        <link rel="canonical" href="{canonical_url}" />

        <!-- Schema.org Structured Data (JSON-LD) -->
        {jsonld_script}

        <!-- Open Graph / WhatsApp / Facebook Preview -->
        <meta property="og:site_name" content="Nari Pehnawa" />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="{canonical_url}" />
        <meta property="og:title" content="{safe_title}" />
        <meta property="og:description" content="{safe_desc}" />
        <meta property="og:image" content="{large_image_url}" />
        <meta property="og:image:secure_url" content="{large_image_url}" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="{safe_product_name}" />

        <!-- Twitter Card -->
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:site" content="@naripehnawa" />
        <meta name="twitter:url" content="{canonical_url}" />
        <meta name="twitter:title" content="{safe_title}" />
        <meta name="twitter:description" content="{safe_desc}" />
        <meta name="twitter:image" content="{large_image_url}" />
        <meta name="twitter:image:alt" content="{safe_product_name}" />"""

    if "<head>" in output_html:
        output_html = output_html.replace("<head>", f"<head>\n        {meta_tags}", 1)
    else:
        output_html = f"<head>{meta_tags}</head>\n" + output_html

    return HTMLResponse(content=output_html, status_code=200)


# ═════════════════════════════════════════════════════════════════════════════
# ── GOOGLE MERCHANT CENTER PRODUCT XML FEED & DYNAMIC SITEMAP ───────────────
# ═════════════════════════════════════════════════════════════════════════════

def detect_color_name(name: str, product: dict) -> Optional[str]:
    if product.get("color"):
        return str(product["color"]).strip()
    colors = product.get("colors") or []
    if colors and isinstance(colors, list) and len(colors) > 0 and colors[0]:
        return str(colors[0]).strip()
    known = [
        "Blue", "Green", "Olive", "Black", "Pink", "Coral", "Wine",
        "Maroon", "Cream", "Lavender", "Red", "Yellow", "White",
        "Purple", "Peach", "Orange", "Gold", "Beige", "Teal", "Navy"
    ]
    name_lower = (name or "").lower()
    for c in known:
        if re.search(r"\b" + re.escape(c.lower()) + r"\b", name_lower):
            return c
    return None


def clean_xml_text(text: str) -> str:
    if not text:
        return ""
    cleaned = re.sub(r"<[^>]+>", " ", str(text))
    return " ".join(cleaned.split())


def resolve_cdn_image(img_path: Optional[str]) -> str:
    if not img_path:
        return f"{BASE_URL}/logo_square.png"
    fname = os.path.basename(str(img_path).strip().split("?")[0])
    return f"{BASE_URL}/uploads/{fname}"


def generate_google_merchant_feed(db) -> str:
    """
    Dynamically generates official Google Merchant Center product XML feed.
    Strictly follows Google's Product Data Specification:
    - Automatic inclusion of all approved & active catalog products
    - Variant support for sizes with item_group_id
    - Full pricing (price + sale_price when applicable)
    - High-res HTTPS image links
    - Standard tax, shipping, brand, and condition specifications
    """
    query = {
        "is_deleted": {"$ne": True},
        "$and": [
            {
                "$or": [
                    {"seller_id": {"$exists": False}},
                    {"seller_id": None},
                    {"seller_id": ""},
                    {"is_approved": True},
                    {"approval_status": "approved"},
                ]
            },
            {
                "$or": [
                    {"is_active": True},
                    {"is_active": {"$exists": False}},
                ]
            }
        ]
    }

    products = list(db["products"].find(query))

    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
        '  <channel>',
        '    <title>Nari Pehnawa - Official Google Merchant Product Feed</title>',
        f'    <link>{BASE_URL}</link>',
        '    <description>Luxury Women Ethnic Wear, Handcrafted Floral Kurtis, Dhoti Suits &amp; Sarees</description>',
    ]

    for p in products:
        p_id = str(p["_id"])
        raw_name = clean_xml_text(p.get("name", "Ethnic Outfit"))
        desc = clean_xml_text(p.get("description") or raw_name)
        brand = clean_xml_text(p.get("brand") or "Nari Pehnawa")
        cat = clean_xml_text(p.get("category") or "Kurtis")
        fabric = clean_xml_text(p.get("fabric") or "100% Cotton")
        color = detect_color_name(raw_name, p)

        price_val = float(p.get("price", 0.0) or 0.0)
        orig_price_val = float(p.get("original_price", 0.0) or 0.0)
        size_pricing = p.get("size_pricing") if isinstance(p.get("size_pricing"), dict) else {}
        is_bogo = str(p.get("deal_type") or "").lower() == "bogo" or "bogo" in str(p.get("deal_text") or "").lower()
        if is_bogo:
            desc = f"{desc} | Offer: Buy 1 Get 1 Free (Add 2 BOGO items to cart to get the lower-priced item free)."

        if orig_price_val > price_val:
            regular_price = f"{orig_price_val:.2f} INR"
            sale_price = f"{price_val:.2f} INR"
        else:
            regular_price = f"{price_val:.2f} INR"
            sale_price = None

        images = p.get("images", [])
        if not images and p.get("image"):
            images = [p.get("image")]
        primary_img = resolve_cdn_image(images[0] if images else None)
        add_imgs = [resolve_cdn_image(img) for img in images[1:11]]

        sizes = p.get("sizes") or []
        size_stock = p.get("size_stock") or {}
        product_in_stock = p.get("in_stock", True) is not False

        if sizes and len(sizes) > 1:
            for sz in sizes:
                sz_str = str(sz).strip()
                item_id = f"{p_id}_{sz_str}"
                title = f"{raw_name} - Size {sz_str}"
                link = f"{BASE_URL}/product/{p_id}?size={sz_str}"
                stock_qty = size_stock.get(sz_str, 1)
                avail = "in_stock" if (product_in_stock and stock_qty > 0) else "out_of_stock"

                sz_price = float((size_pricing.get(sz_str) or {}).get("selling_price") or price_val)
                sz_orig = float((size_pricing.get(sz_str) or {}).get("mrp") or orig_price_val)
                if sz_orig > sz_price:
                    sz_reg = f"{sz_orig:.2f} INR"
                    sz_sale = f"{sz_price:.2f} INR"
                else:
                    sz_reg = f"{sz_price:.2f} INR"
                    sz_sale = None
                ship_price = "0.00 INR" if sz_price >= 799 else "99.00 INR"
                ship_service = "Complimentary Express Delivery" if sz_price >= 799 else "Standard Delivery"

                xml_lines.append("    <item>")
                xml_lines.append(f"      <g:id>{saxutils.escape(item_id)}</g:id>")
                xml_lines.append(f"      <g:item_group_id>{saxutils.escape(p_id)}</g:item_group_id>")
                xml_lines.append(f"      <g:title>{saxutils.escape(title)}</g:title>")
                xml_lines.append(f"      <g:description>{saxutils.escape(desc[:5000])}</g:description>")
                xml_lines.append(f"      <g:link>{saxutils.escape(link)}</g:link>")
                xml_lines.append(f"      <g:image_link>{saxutils.escape(primary_img)}</g:image_link>")
                for a_img in add_imgs:
                    xml_lines.append(f"      <g:additional_image_link>{saxutils.escape(a_img)}</g:additional_image_link>")
                xml_lines.append(f"      <g:availability>{avail}</g:availability>")
                xml_lines.append(f"      <g:price>{sz_reg}</g:price>")
                if sz_sale:
                    xml_lines.append(f"      <g:sale_price>{sz_sale}</g:sale_price>")
                xml_lines.append(f"      <g:brand>{saxutils.escape(brand)}</g:brand>")
                xml_lines.append(f"      <g:condition>new</g:condition>")
                xml_lines.append(f"      <g:google_product_category>1604</g:google_product_category>")
                xml_lines.append(f"      <g:product_type>{saxutils.escape(f'Women\'s Ethnic Wear > {cat}')}</g:product_type>")
                xml_lines.append(f"      <g:identifier_exists>no</g:identifier_exists>")
                if is_bogo:
                    xml_lines.append("      <g:custom_label_0>BOGO</g:custom_label_0>")
                if color:
                    xml_lines.append(f"      <g:color>{saxutils.escape(color)}</g:color>")
                xml_lines.append(f"      <g:size>{saxutils.escape(sz_str)}</g:size>")
                xml_lines.append("      <g:gender>female</g:gender>")
                xml_lines.append("      <g:age_group>adult</g:age_group>")
                if fabric:
                    xml_lines.append(f"      <g:material>{saxutils.escape(fabric)}</g:material>")
                xml_lines.append("      <g:shipping>")
                xml_lines.append("        <g:country>IN</g:country>")
                xml_lines.append(f"        <g:service>{ship_service}</g:service>")
                xml_lines.append(f"        <g:price>{ship_price}</g:price>")
                xml_lines.append("      </g:shipping>")
                xml_lines.append("    </item>")
        else:
            sz_str = str(sizes[0]).strip() if sizes else None
            item_id = p_id
            title = raw_name
            link = f"{BASE_URL}/product/{p_id}"
            avail = "in_stock" if (product_in_stock and p.get("stock_quantity", 1) > 0) else "out_of_stock"
            ship_price = "0.00 INR" if price_val >= 799 else "99.00 INR"
            ship_service = "Complimentary Express Delivery" if price_val >= 799 else "Standard Delivery"

            xml_lines.append("    <item>")
            xml_lines.append(f"      <g:id>{saxutils.escape(item_id)}</g:id>")
            xml_lines.append(f"      <g:title>{saxutils.escape(title)}</g:title>")
            xml_lines.append(f"      <g:description>{saxutils.escape(desc[:5000])}</g:description>")
            xml_lines.append(f"      <g:link>{saxutils.escape(link)}</g:link>")
            xml_lines.append(f"      <g:image_link>{saxutils.escape(primary_img)}</g:image_link>")
            for a_img in add_imgs:
                xml_lines.append(f"      <g:additional_image_link>{saxutils.escape(a_img)}</g:additional_image_link>")
            xml_lines.append(f"      <g:availability>{avail}</g:availability>")
            xml_lines.append(f"      <g:price>{regular_price}</g:price>")
            if sale_price:
                xml_lines.append(f"      <g:sale_price>{sale_price}</g:sale_price>")
            xml_lines.append(f"      <g:brand>{saxutils.escape(brand)}</g:brand>")
            xml_lines.append(f"      <g:condition>new</g:condition>")
            xml_lines.append(f"      <g:google_product_category>1604</g:google_product_category>")
            xml_lines.append(f"      <g:product_type>{saxutils.escape(f'Women\'s Ethnic Wear > {cat}')}</g:product_type>")
            xml_lines.append(f"      <g:identifier_exists>no</g:identifier_exists>")
            if is_bogo:
                xml_lines.append("      <g:custom_label_0>BOGO</g:custom_label_0>")
            if color:
                xml_lines.append(f"      <g:color>{saxutils.escape(color)}</g:color>")
            if sz_str:
                xml_lines.append(f"      <g:size>{saxutils.escape(sz_str)}</g:size>")
            xml_lines.append("      <g:gender>female</g:gender>")
            xml_lines.append("      <g:age_group>adult</g:age_group>")
            if fabric:
                xml_lines.append(f"      <g:material>{saxutils.escape(fabric)}</g:material>")
            xml_lines.append("      <g:shipping>")
            xml_lines.append("        <g:country>IN</g:country>")
            xml_lines.append(f"        <g:service>{ship_service}</g:service>")
            xml_lines.append(f"        <g:price>{ship_price}</g:price>")
            xml_lines.append("      </g:shipping>")
            xml_lines.append("    </item>")

    xml_lines.append("  </channel>")
    xml_lines.append("</rss>")
    return "\n".join(xml_lines)


def generate_dynamic_sitemap(db) -> str:
    """Dynamically generates official XML sitemap with all active products and pages."""
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    query = {
        "is_deleted": {"$ne": True},
        "$and": [
            {
                "$or": [
                    {"seller_id": {"$exists": False}},
                    {"seller_id": None},
                    {"seller_id": ""},
                    {"is_approved": True},
                    {"approval_status": "approved"},
                ]
            },
            {
                "$or": [
                    {"is_active": True},
                    {"is_active": {"$exists": False}},
                ]
            }
        ]
    }
    products = list(db["products"].find(query, {"_id": 1, "updated_at": 1, "created_at": 1, "category": 1}))

    static_urls = [
        ("/", "1.0", "daily"),
        ("/owner", "0.95", "daily"),
        ("/support/about-us", "0.90", "weekly"),
        ("/support/contact-us", "0.90", "monthly"),
        ("/new-arrivals", "0.90", "daily"),
        ("/category/sale", "0.90", "daily"),
        ("/category/halter-neck-top", "0.95", "daily"),
        ("/category/sleeveless-kurtis", "0.95", "daily"),
        ("/category/black-floral-kurtis", "0.90", "daily"),
        ("/category/full-sleeve-v-neck", "0.90", "daily"),
        ("/category/dhoti-suit-set", "0.90", "daily"),
        ("/category/lehenga-sets", "0.90", "daily"),
        ("/category/co-ord-sets", "0.90", "daily"),
        ("/support/shipping-delivery", "0.80", "monthly"),
        ("/support/returns-exchange", "0.80", "monthly"),
        ("/support/refund-policy", "0.80", "monthly"),
        ("/support/privacy-policy", "0.80", "monthly"),
        ("/support/terms-conditions", "0.80", "monthly"),
        ("/support/faqs", "0.80", "weekly"),
        ("/support/size-guide", "0.80", "monthly"),
        ("/support/payment-options", "0.80", "monthly"),
        ("/support/cancellation-policy", "0.80", "monthly"),
        ("/track-order", "0.75", "monthly"),
    ]

    xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for path, prio, freq in static_urls:
        xml.append("  <url>")
        xml.append(f"    <loc>{BASE_URL}{path}</loc>")
        xml.append(f"    <lastmod>{now_str}</lastmod>")
        xml.append(f"    <changefreq>{freq}</changefreq>")
        xml.append(f"    <priority>{prio}</priority>")
        xml.append("  </url>")

    for p in products:
        p_id = str(p["_id"])
        p_date = p.get("updated_at") or p.get("created_at")
        date_str = p_date.strftime("%Y-%m-%d") if isinstance(p_date, datetime) else now_str
        xml.append("  <url>")
        xml.append(f"    <loc>{BASE_URL}/product/{p_id}</loc>")
        xml.append(f"    <lastmod>{date_str}</lastmod>")
        xml.append("    <changefreq>daily</changefreq>")
        xml.append("    <priority>0.85</priority>")
        xml.append("  </url>")

    xml.append("</urlset>")
    return "\n".join(xml)


def generate_robots_txt() -> str:
    return f"""User-agent: *
Allow: /
Disallow: /admin/
Disallow: /seller/
Disallow: /user/
Disallow: /checkout

User-agent: Googlebot
Allow: /
Disallow: /admin/
Disallow: /seller/
Disallow: /user/
Disallow: /checkout

User-agent: AdsBot-Google
Allow: /

User-agent: Google-InspectionTool
Allow: /

Sitemap: {BASE_URL}/sitemap.xml
Sitemap: {BASE_URL}/google-product-feed.xml
"""


@router.api_route("/google-product-feed.xml", methods=["GET", "HEAD"], response_class=Response)
@router.api_route("/feed/google-merchant.xml", methods=["GET", "HEAD"], response_class=Response)
def get_google_product_feed(request: Request):
    """
    Public Dynamic Google Merchant Center Product Feed.
    Complies with Google Merchant Center RSS 2.0 specifications.
    Synchronized directly with MongoDB.
    """
    if request.method == "HEAD":
        return Response(
            status_code=200,
            media_type="application/xml; charset=utf-8",
            headers={
                "Content-Type": "application/xml; charset=utf-8",
                "Cache-Control": "public, max-age=300",
                "X-Content-Type-Options": "nosniff",
                "Access-Control-Allow-Origin": "*",
            },
        )
    db = get_database()
    content = generate_google_merchant_feed(db)
    return Response(
        content=content,
        media_type="application/xml; charset=utf-8",
        headers={
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "Access-Control-Allow-Origin": "*",
        },
    )


@router.api_route("/sitemap.xml", methods=["GET", "HEAD"], response_class=Response)
def get_sitemap(request: Request):
    """
    Public Dynamic XML Sitemap for Googlebot, Bingbot, and Merchant Center.
    """
    if request.method == "HEAD":
        return Response(
            status_code=200,
            media_type="application/xml; charset=utf-8",
            headers={
                "Content-Type": "application/xml; charset=utf-8",
                "Cache-Control": "public, max-age=3600",
                "X-Content-Type-Options": "nosniff",
                "Access-Control-Allow-Origin": "*",
            },
        )
    db = get_database()
    content = generate_dynamic_sitemap(db)
    return Response(
        content=content,
        media_type="application/xml; charset=utf-8",
        headers={
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff",
            "Access-Control-Allow-Origin": "*",
        },
    )


@router.api_route("/robots.txt", methods=["GET", "HEAD"], response_class=Response)
def get_robots_txt(request: Request):
    """
    Public robots.txt explicitly permitting Googlebot and AdsBot-Google to crawl products.
    """
    if request.method == "HEAD":
        return Response(
            status_code=200,
            media_type="text/plain; charset=utf-8",
            headers={
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "public, max-age=86400",
                "X-Content-Type-Options": "nosniff",
            },
        )
    content = generate_robots_txt()
    return Response(
        content=content,
        media_type="text/plain; charset=utf-8",
        headers={
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=86400",
            "X-Content-Type-Options": "nosniff",
        },
    )

