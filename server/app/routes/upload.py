"""
Image and Video upload route — saves files to /uploads/ and serves via FastAPI StaticFiles.
"""

import hashlib
import io
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from app.database import get_database
from app.security import get_current_user, require_admin, require_admin_or_seller
from app.utils.cache import clear_api_cache
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile

router = APIRouter(prefix="/upload", tags=["Upload"])

# Directory relative to where uvicorn is started (server/)
UPLOAD_DIR = Path("uploads")
VARIANTS_DIR = UPLOAD_DIR / "variants"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
VARIANTS_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_MIME = {
    # Images
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
    # Videos
    "video/mp4",
    "video/webm",
    "video/ogg",
    "video/quicktime",
}
MAX_SIZE_MB = 100
RESPONSIVE_WIDTHS = (400, 800, 1600)


def _generate_variants_bg(content_hash: str, primary_webp_path: Path):
    """Background task: generate responsive WebP (400w/800w/1600w) and AVIF variants."""
    try:
        from PIL import Image

        if not primary_webp_path.exists():
            return

        with Image.open(primary_webp_path) as base_img:
            has_alpha = base_img.mode in ("RGBA", "LA") or (
                base_img.mode == "P" and "transparency" in base_img.info
            )
            src_img = base_img.convert("RGBA" if has_alpha else "RGB")
            orig_w, orig_h = src_img.size

            generated: Dict[str, str] = {}
            for target_w in RESPONSIVE_WIDTHS:
                if orig_w < target_w and target_w != RESPONSIVE_WIDTHS[0]:
                    continue
                w = min(orig_w, target_w)
                h = max(1, int(round(orig_h * (w / orig_w))))
                resized = src_img.resize((w, h), Image.Resampling.LANCZOS) if w < orig_w else src_img

                webp_name = f"{content_hash}_{target_w}w.webp"
                resized.save(VARIANTS_DIR / webp_name, "WEBP", quality=82, method=4)
                generated[f"webp_{target_w}w"] = f"/api/uploads/variants/{webp_name}"

                if target_w in (400, 800):
                    try:
                        avif_name = f"{content_hash}_{target_w}w.avif"
                        resized.save(VARIANTS_DIR / avif_name, "AVIF", quality=68)
                        generated[f"avif_{target_w}w"] = f"/api/uploads/variants/{avif_name}"
                    except Exception:
                        pass

            # Full-size AVIF for modern browsers
            try:
                full_avif = f"{content_hash}.avif"
                src_img.save(VARIANTS_DIR / full_avif, "AVIF", quality=70)
                generated["avif"] = f"/api/uploads/variants/{full_avif}"
            except Exception:
                pass

        db = get_database()
        db["media_assets"].update_one(
            {"hash": content_hash},
            {
                "$set": {
                    "variants": generated,
                    "variants_status": "ready",
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            },
            upsert=True,
        )
    except Exception as exc:
        print(f"[Upload Variants] Background note for {content_hash}: {exc}")


def _process_and_store_image(
    content: bytes,
    content_type: str,
    background_tasks: Optional[BackgroundTasks] = None,
) -> dict:
    from PIL import Image, ImageOps

    content_hash = hashlib.sha256(content).hexdigest()[:20]
    filename = f"{content_hash}.webp"
    dest = UPLOAD_DIR / filename

    ext_map = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/avif": "avif",
    }
    orig_ext = ext_map.get(content_type, "jpg")
    orig_filename = f"{content_hash}_orig.{orig_ext}"
    orig_dest = UPLOAD_DIR / orig_filename

    # Deduplication: return already-optimized image immediately without re-processing
    if dest.exists():
        db = get_database()
        asset = db["media_assets"].find_one({"hash": content_hash}, {"_id": 0}) or {}
        if not asset.get("variants") and background_tasks is not None:
            background_tasks.add_task(_generate_variants_bg, content_hash, dest)
        return {
            "url": f"/api/uploads/{filename}",
            "original_url": f"/api/uploads/{orig_filename}" if orig_dest.exists() else f"/api/uploads/{filename}",
            "filename": filename,
            "hash": content_hash,
            "width": asset.get("width"),
            "height": asset.get("height"),
            "size_kb": round(dest.stat().st_size / 1024, 1),
            "variants_status": asset.get("variants_status", "ready" if asset.get("variants") else "processing"),
            "variants": asset.get("variants", {}),
            "deduplicated": True,
        }

    # Preserve original high-quality image
    with open(orig_dest, "wb") as f:
        f.write(content)

    img = Image.open(io.BytesIO(content))
    img = ImageOps.exif_transpose(img)
    orig_w, orig_h = img.size

    # Downscale primary web asset only if excessively large (raw 4K/6K camera upload)
    max_dimension = 2560
    if img.width > max_dimension or img.height > max_dimension:
        img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    if has_alpha:
        img.save(dest, "WEBP", quality=85, method=4)
    else:
        img = img.convert("RGB")
        img.save(dest, "WEBP", quality=85, method=4)

    final_w, final_h = img.size
    size_kb = round(dest.stat().st_size / 1024, 1)

    db = get_database()
    db["media_assets"].update_one(
        {"hash": content_hash},
        {
            "$set": {
                "hash": content_hash,
                "url": f"/api/uploads/{filename}",
                "original_url": f"/api/uploads/{orig_filename}",
                "width": final_w,
                "height": final_h,
                "original_width": orig_w,
                "original_height": orig_h,
                "size_kb": size_kb,
                "variants_status": "processing",
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        },
        upsert=True,
    )

    if background_tasks is not None:
        background_tasks.add_task(_generate_variants_bg, content_hash, dest)

    return {
        "url": f"/api/uploads/{filename}",
        "original_url": f"/api/uploads/{orig_filename}",
        "filename": filename,
        "hash": content_hash,
        "width": final_w,
        "height": final_h,
        "size_kb": size_kb,
        "variants_status": "processing",
        "variants": {},
        "deduplicated": False,
    }


@router.get("/status/{asset_hash}")
def get_upload_status(asset_hash: str):
    """Check background variant processing status for an uploaded image hash."""
    db = get_database()
    asset = db["media_assets"].find_one({"hash": asset_hash}, {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Media asset not found")
    return asset


@router.post("/image")
async def upload_image(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: dict = Depends(require_admin_or_seller),
):
    """
    Upload an image or video file.
    Validates format & size, preserves original, writes fast WebP immediately,
    and generates responsive WebP + AVIF variants asynchronously.
    """
    if file.content_type not in ALLOWED_MIME:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{file.content_type}'. Allowed: JPEG, PNG, WebP, AVIF, GIF, MP4, WebM, QuickTime.",
        )

    content = await file.read()
    if len(content) > MAX_SIZE_MB * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail=f"File too large. Maximum size is {MAX_SIZE_MB} MB.",
        )

    is_image = file.content_type in {"image/jpeg", "image/png", "image/webp", "image/avif"}

    if is_image:
        try:
            result = _process_and_store_image(content, file.content_type, background_tasks)
            clear_api_cache()
            return result
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid or corrupted image file: {exc}")

    # Derive extension from mime type (safer than trusting filename)
    ext_map = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
        "image/avif": "avif",
        "video/mp4": "mp4",
        "video/webm": "webm",
        "video/ogg": "ogg",
        "video/quicktime": "mov",
    }
    ext = ext_map.get(file.content_type, "jpg")
    filename = f"{uuid.uuid4().hex}.{ext}"
    dest = UPLOAD_DIR / filename

    with open(dest, "wb") as f:
        f.write(content)

    return {
        "url": f"/api/uploads/{filename}",
        "filename": filename,
        "size_kb": round(len(content) / 1024, 1),
    }


@router.post("/images")
async def upload_multiple_images(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    current_user: dict = Depends(require_admin_or_seller),
):
    """
    Upload multiple product images at once.
    Returns { "urls": [ ... ], "assets": [ ... ] }
    """
    ext_map = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
        "image/avif": "avif",
        "video/mp4": "mp4",
        "video/webm": "webm",
        "video/ogg": "ogg",
        "video/quicktime": "mov",
    }
    saved_urls = []
    assets = []

    for file in files:
        if file.content_type not in ALLOWED_MIME:
            continue
        content = await file.read()
        if len(content) > MAX_SIZE_MB * 1024 * 1024:
            continue

        is_image = file.content_type in {"image/jpeg", "image/png", "image/webp", "image/avif"}
        if is_image:
            try:
                res = _process_and_store_image(content, file.content_type, background_tasks)
                saved_urls.append(res["url"])
                assets.append(res)
                continue
            except Exception:
                continue

        ext = ext_map.get(file.content_type, "jpg")
        filename = f"{uuid.uuid4().hex}.{ext}"
        dest = UPLOAD_DIR / filename
        with open(dest, "wb") as f:
            f.write(content)
        saved_urls.append(f"/api/uploads/{filename}")

    return {"urls": saved_urls}


@router.post("/review-image")
async def upload_review_image(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Customer upload photo for product reviews."""
    if file.content_type not in ALLOWED_MIME:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{file.content_type}'. Please upload JPG, PNG, or WebP.",
        )

    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="Image too large. Maximum size is 15 MB.",
        )

    ext_map = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
        "image/avif": "avif",
    }
    ext = ext_map.get(file.content_type, "jpg")
    filename = f"rev_{uuid.uuid4().hex[:12]}.{ext}"
    dest = UPLOAD_DIR / filename

    with open(dest, "wb") as f:
        f.write(content)

    return {
        "url": f"/api/uploads/{filename}",
        "filename": filename,
        "size_kb": round(len(content) / 1024, 1),
    }


@router.post("/avatar")
async def upload_user_avatar(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Customer / User profile avatar upload."""
    if file.content_type not in {"image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"}:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image type. Please upload JPG, PNG, WebP, or AVIF.",
        )

    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="Image too large. Maximum size is 10 MB.",
        )

    ext_map = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
        "image/avif": "avif",
    }
    ext = ext_map.get(file.content_type, "jpg")
    filename = f"avatar_{uuid.uuid4().hex[:12]}.{ext}"
    dest = UPLOAD_DIR / filename

    with open(dest, "wb") as f:
        f.write(content)

    avatar_url = f"/api/uploads/{filename}"

    # Auto-update avatar in user record
    try:
        from app.database import get_database
        from bson import ObjectId
        db = get_database()
        uid = current_user.get("id")
        if uid:
            if ObjectId.is_valid(uid):
                db["users"].update_one({"_id": ObjectId(uid)}, {"$set": {"avatar": avatar_url}})
                db["sellers"].update_one({"_id": ObjectId(uid)}, {"$set": {"avatar": avatar_url}})
            u_email = current_user.get("email")
            if u_email:
                db["users"].update_many({"email": u_email}, {"$set": {"avatar": avatar_url}})
                db["sellers"].update_many({"email": u_email}, {"$set": {"avatar": avatar_url}})
    except Exception as e:
        print(f"[Upload] Warning: avatar DB update failed: {e}")

    return {
        "url": avatar_url,
        "filename": filename,
        "size_kb": round(len(content) / 1024, 1),
        "message": "Avatar uploaded and updated successfully."
    }
