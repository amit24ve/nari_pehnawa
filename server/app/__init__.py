from pathlib import Path
import asyncio
import json
import logging
import threading

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse
from app.range_static import RangeStaticFiles
from app.utils.cache import get_cache_version, subscribe_cache_events, unsubscribe_cache_events

from app.api.shipping import router as shipping_router
from app.database import close_database_connection, connect_to_database
from app.routes.address import router as address_router
from app.routes.admin import router as admin_router
from app.routes.analytics import router as analytics_router
from app.routes.auth import router as auth_router
from app.routes.cart import router as cart_router
from app.routes.category import router as category_router
from app.routes.coupon import router as coupon_router
from app.routes.exchange import router as exchange_router
from app.routes.invoice import router as invoice_router
from app.routes.order import router as order_router
from app.routes.payment import router as payment_router
from app.routes.product import router as product_router
from app.routes.returns import router as returns_router
from app.routes.review import router as review_router
from app.routes.slider import router as slider_router
from app.routes.upload import router as upload_router
from app.routes.user import router as user_router
from app.routes.wishlist import router as wishlist_router
from app.routes.reels import router as reels_router
from app.routes.celeb_looks import router as celeb_looks_router
from app.routes.inquiries import router as inquiries_router
from app.routes.brand import router as brand_router
from app.routes.coins import router as coins_router
from app.routes.mobile_sessions import router as mobile_sessions_router
from app.routes.referrals import router as referrals_router
from app.routes.department import router as department_router
from app.routes.campaign import router as campaign_router
from app.routes.feed import router as feed_router
from app.routes.announcements import router as announcements_router
from app.routes.collaboration import router as collaboration_router
from app.routes.seo import router as seo_router
from app.routes.seller import router as seller_router
from app.routes.advertisement import router as advertisement_router
from app.routes.owner import router as owner_router
from app.routes.warehouse import router as warehouse_router

app = FastAPI(
    title="Nari Pehnawa API",
    description="Backend API for Nari Pehnawa E-commerce Platform with Razorpay & Shiprocket",
    version="2.0.0",
    docs_url="/docs",
    redoc_url=None,
    openapi_url="/openapi.json",
)

ALLOWED_CORS_ORIGINS = [
    "https://naripehnawa.com",
    "https://www.naripehnawa.com",
    "https://naripehnawa.com:7100",
    "https://www.naripehnawa.com:7100",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Authorization",
        "Accept",
        "Origin",
        "X-Requested-With",
        "Cache-Control",
        "Pragma",
    ],
    expose_headers=["Content-Disposition", "X-Cache-Version"],
    max_age=86400,
)


@app.exception_handler(Exception)
async def global_cors_exception_handler(request: Request, exc: Exception):
    logging.exception(f"Unhandled exception on {request.method} {request.url.path}: {exc}")
    headers = {}
    origin = request.headers.get("origin")
    if origin in ALLOWED_CORS_ORIGINS:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again."},
        headers=headers,
    )

connect_to_database()


@app.on_event("startup")
def start_referral_settlement():
    from app.database import get_database
    from app.services.referral_service import ensure_indexes, settle_due, reconcile_reversals

    def run():
        while True:
            try:
                db = get_database()
                ensure_indexes(db)
                settle_due(db)
                reconcile_reversals(db)
            except Exception:
                logging.exception("Referral settlement failed; will retry")
            threading.Event().wait(1800)

    threading.Thread(target=run, name="referral-settlement", daemon=True).start()


@app.on_event("shutdown")
def shutdown_event():
    close_database_connection()
    print("Application shutdown successfully!")


@app.get("/")
def root():
    return {
        "message": "Welcome to Nari Pehnawa API",
        "version": "2.0.0",
        "status": "online",
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.get("/cache/version")
def cache_version():
    return {"version": get_cache_version()}


@app.get("/cache/events")
async def cache_events(request: Request):
    """Server-Sent Events stream for instant frontend cache invalidation."""
    entry = subscribe_cache_events()
    _, queue = entry

    async def event_stream():
        try:
            yield f"data: {json.dumps({'version': get_cache_version(), 'scopes': ['init']})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=25.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            unsubscribe_cache_events(entry)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/redoc", response_class=HTMLResponse, include_in_schema=False)
def custom_redoc():
    return """<!DOCTYPE html>
<html>
<head>
    <title>Nari Pehnawa API - ReDoc</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
    <redoc spec-url="/openapi.json"></redoc>
    <script src="https://cdn.redoc.ly/redoc/latest/bundles/redoc.standalone.js"></script>
</body>
</html>"""


# Register all routers
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(product_router)
app.include_router(category_router)
app.include_router(cart_router)
app.include_router(order_router)
app.include_router(review_router)
app.include_router(user_router)
app.include_router(address_router)
app.include_router(wishlist_router)
app.include_router(payment_router)
app.include_router(shipping_router)
app.include_router(upload_router)
app.include_router(slider_router)
app.include_router(reels_router)
app.include_router(celeb_looks_router)
app.include_router(inquiries_router)
app.include_router(analytics_router)
app.include_router(coupon_router)
app.include_router(invoice_router)
app.include_router(returns_router)
app.include_router(exchange_router)
app.include_router(brand_router)
app.include_router(coins_router)
app.include_router(mobile_sessions_router)
app.include_router(referrals_router)
app.include_router(department_router)
app.include_router(campaign_router)
app.include_router(feed_router)
app.include_router(announcements_router)
app.include_router(collaboration_router)
app.include_router(seo_router)
app.include_router(seller_router)
app.include_router(advertisement_router)
app.include_router(owner_router)
app.include_router(warehouse_router)

# Serve uploaded images as static files
Path("uploads").mkdir(exist_ok=True)
app.mount("/uploads", RangeStaticFiles(directory="uploads"), name="uploads")
app.mount("/api/uploads", RangeStaticFiles(directory="uploads"), name="api_uploads")
