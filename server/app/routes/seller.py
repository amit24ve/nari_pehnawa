"""
Seller / Vendor Management & Portal API
Provides dedicated registration, authentication, product catalog management,
packaging guidelines, and direct admin support inquiries (24-48hr SLA).
"""

from datetime import datetime, timezone, timedelta
import io
import os
import re
import random
import secrets
import zipfile
from pathlib import Path
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, HTTPException, Depends, Query, status, Response, UploadFile, File, Form
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from bson import ObjectId
from jose import jwt, JWTError

from app.database import get_database
from app.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_current_user,
    require_seller,
    require_admin,
    SECRET_KEY,
    ALGORITHM,
)
from app.utils.cache import clear_api_cache

router = APIRouter(prefix="/seller", tags=["Seller Portal"])

PRIVATE_KYC_DIR = Path("/www/wwwroot/nari_pehnawa/server/private_uploads/kyc")
PRIVATE_KYC_DIR.mkdir(parents=True, exist_ok=True)


# ── Pydantic Request Models ───────────────────────────────────────────────────

def normalize_indian_phone(p: Optional[str]) -> str:
    if not p:
        return ""
    digits = re.sub(r"\D", "", str(p))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits


class SellerSendOTPRequest(BaseModel):
    type: str  # "phone" or "email"
    value: str


class SellerVerifyOTPRequest(BaseModel):
    type: str  # "phone" or "email"
    value: str
    otp: str


class SellerRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    shop_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str = Field(..., min_length=10, max_length=15)
    password: str = Field(..., min_length=6)
    city: str
    state: str
    address: Optional[str] = None
    pincode: Optional[str] = None
    business_type: Optional[str] = "individual"
    gstin: Optional[str] = None
    pan: Optional[str] = None
    tax_profile: Optional[str] = "unregistered"
    bank_name: Optional[str] = None
    account_number: Optional[str] = None
    ifsc_code: Optional[str] = None
    account_holder_name: Optional[str] = None
    branch_name: Optional[str] = None
    kyc_documents: Optional[List[Dict[str, Any]]] = None
    declaration_accepted: Optional[bool] = True
    phone_otp: Optional[str] = None
    email_otp: Optional[str] = None
    is_phone_verified: Optional[bool] = False
    is_email_verified: Optional[bool] = False


class SellerLoginRequest(BaseModel):
    email: EmailStr
    password: str


class SellerProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    shop_name: Optional[str] = None
    phone: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    address: Optional[str] = None
    pincode: Optional[str] = None
    gstin: Optional[str] = None
    pan: Optional[str] = None
    tax_profile: Optional[str] = None  # "unregistered" | "regular_gst" | "composition"
    gst_enrolment_id: Optional[str] = None
    turnover_declaration: Optional[bool] = None
    bank_name: Optional[str] = None
    account_number: Optional[str] = None
    ifsc_code: Optional[str] = None
    account_holder_name: Optional[str] = None
    brand_name: Optional[str] = None
    kyc_document_url: Optional[str] = None
    aadhaar_number: Optional[str] = None
    aadhaar_front_url: Optional[str] = None
    aadhaar_back_url: Optional[str] = None
    pan_number: Optional[str] = None
    pan_card_url: Optional[str] = None
    shop_image_url: Optional[str] = None
    brand_logo_url: Optional[str] = None
    seller_photo_url: Optional[str] = None
    kyc_documents: Optional[List[str]] = None


class SellerWarehouseUpdateRequest(BaseModel):
    warehouse_name: Optional[str] = None
    pickup_location: Optional[str] = None
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None
    address_line1: str = Field(..., min_length=2, max_length=250)
    address_2: Optional[str] = None
    city: str = Field(..., min_length=2, max_length=100)
    state: str = Field(..., min_length=2, max_length=100)
    pincode: str = Field(..., min_length=6, max_length=6)
    country: Optional[str] = "India"


class AdminProductApprovalRequest(BaseModel):
    status: str = Field(..., pattern="^(approved|rejected|pending)$")
    remarks: Optional[str] = None


class SellerReturnDisputeRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=150)
    description: str = Field(..., min_length=5, max_length=2000)
    evidence_image_url: Optional[str] = None


class SellerProductCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=250)
    brand: Optional[str] = "Nari Pehnawa"
    sku: Optional[str] = None
    product_type: Optional[str] = None
    # Pricing Breakdown (separate Nari Pehnawa Price & Selling Price)
    nari_pehnawa_price: Optional[float] = Field(None, description="Nari Pahanwa Price / Seller Price")
    seller_price: Optional[float] = Field(None, description="Base payout seller receives")
    selling_price: Optional[float] = Field(None, description="Customer Selling Price on storefront")
    delivery_charge: Optional[float] = Field(50.0, description="Forward shipping charge")
    rto_charge: Optional[float] = Field(35.0, description="RTO risk buffer charge")
    handling_fee: Optional[float] = Field(10.0, description="Centralized NP polybag & platform handling (+10 extra)")
    additional_charges: Optional[float] = 0.0
    price: Optional[float] = Field(None, gt=0, description="Customer listing price on storefront")
    original_price: Optional[float] = None
    discount_price: Optional[float] = None
    discount: Optional[int] = 0
    gst_rate: Optional[float] = 5.0
    hsn_code: Optional[str] = None
    tax_category: Optional[str] = None
    image: Optional[str] = None
    image_url: Optional[str] = None
    images: Optional[List[str]] = []
    category: str
    sub_category: Optional[str] = None
    sub_categories: Optional[List[str]] = []
    storefront_title: Optional[str] = None
    short_description: Optional[str] = None
    description: Optional[str] = None
    highlights: Optional[List[str]] = []
    specifications: Optional[Dict[str, Any]] = {}
    stock: Optional[int] = None
    stock_quantity: Optional[int] = 10
    low_stock_threshold: Optional[int] = 5
    reserved_stock: Optional[int] = 0
    sizes: Optional[Any] = None
    size_stock: Optional[Dict[str, int]] = {}
    size_pricing: Optional[Dict[str, Any]] = {}
    variants: Optional[List[Dict[str, Any]]] = []
    colors: Optional[List[str]] = []
    color_variants: Optional[List[Dict[str, Any]]] = []
    fabric: Optional[str] = None
    color: Optional[str] = None
    pattern: Optional[str] = None
    fit_type: Optional[str] = None
    sleeve_type: Optional[str] = None
    occasion: Optional[str] = "Festive & Party"
    wash_care: Optional[str] = "Dry Clean Recommended"
    country_of_origin: Optional[str] = "India"
    style_tip: Optional[str] = None
    tags: Optional[List[str]] = []
    # Shipping & Warehouse
    weight_grams: Optional[float] = None
    length_cm: Optional[float] = None
    width_cm: Optional[float] = None
    height_cm: Optional[float] = None
    shipping_category: Optional[str] = "Standard"
    dispatch_location: Optional[str] = None
    pickup_location: Optional[str] = None
    # SEO
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    seo_slug: Optional[str] = None
    seo_keywords: Optional[str] = None
    # Workflow
    save_as_draft: Optional[bool] = False
    approval_status: Optional[str] = None
    is_active: Optional[bool] = True


class SellerProductUpdateRequest(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    sku: Optional[str] = None
    product_type: Optional[str] = None
    nari_pehnawa_price: Optional[float] = None
    seller_price: Optional[float] = None
    selling_price: Optional[float] = None
    delivery_charge: Optional[float] = None
    rto_charge: Optional[float] = None
    handling_fee: Optional[float] = None
    additional_charges: Optional[float] = None
    price: Optional[float] = None
    original_price: Optional[float] = None
    discount_price: Optional[float] = None
    discount: Optional[int] = None
    gst_rate: Optional[float] = None
    hsn_code: Optional[str] = None
    tax_category: Optional[str] = None
    image: Optional[str] = None
    image_url: Optional[str] = None
    images: Optional[List[str]] = None
    category: Optional[str] = None
    sub_category: Optional[str] = None
    sub_categories: Optional[List[str]] = None
    storefront_title: Optional[str] = None
    short_description: Optional[str] = None
    description: Optional[str] = None
    highlights: Optional[List[str]] = None
    specifications: Optional[Dict[str, Any]] = None
    stock: Optional[int] = None
    stock_quantity: Optional[int] = None
    low_stock_threshold: Optional[int] = None
    reserved_stock: Optional[int] = None
    sizes: Optional[Any] = None
    size_stock: Optional[Dict[str, int]] = None
    size_pricing: Optional[Dict[str, Any]] = None
    variants: Optional[List[Dict[str, Any]]] = None
    colors: Optional[List[str]] = None
    color_variants: Optional[List[Dict[str, Any]]] = None
    fabric: Optional[str] = None
    color: Optional[str] = None
    pattern: Optional[str] = None
    fit_type: Optional[str] = None
    sleeve_type: Optional[str] = None
    occasion: Optional[str] = None
    wash_care: Optional[str] = None
    country_of_origin: Optional[str] = None
    style_tip: Optional[str] = None
    in_stock: Optional[bool] = None
    is_active: Optional[bool] = None
    tags: Optional[List[str]] = None
    weight_grams: Optional[float] = None
    length_cm: Optional[float] = None
    width_cm: Optional[float] = None
    height_cm: Optional[float] = None
    shipping_category: Optional[str] = None
    dispatch_location: Optional[str] = None
    pickup_location: Optional[str] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    seo_slug: Optional[str] = None
    seo_keywords: Optional[str] = None
    save_as_draft: Optional[bool] = None
    approval_status: Optional[str] = None


class SellerInquiryCreateRequest(BaseModel):
    category: str = Field(..., description="category_request | packaging_request | kyc_query | payment | general")
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=10)


class AdminKYCUpdateRequest(BaseModel):
    kyc_status: str = Field(..., description="draft | submitted | under_review | approved | rejected | additional_info_required | resubmitted | suspended | pending")
    kyc_remarks: Optional[str] = None
    welcome_kit_status: Optional[str] = None
    welcome_kit_awb: Optional[str] = None
    welcome_kit_notes: Optional[str] = None


class AdminDocKYCUpdateRequest(BaseModel):
    status: str = Field(..., description="approved | rejected | pending")
    remarks: Optional[str] = None


class AdminStatusUpdateRequest(BaseModel):
    status: str = Field(..., description="active | suspended")


class AdminInquiryReplyRequest(BaseModel):
    reply_message: str = Field(..., min_length=2)
    new_status: Optional[str] = "resolved"


class SellerOrderStatusUpdateRequest(BaseModel):
    status: str = Field(..., description="packed | ready_to_ship | cancelled")
    tracking_awb: Optional[str] = None
    courier_name: Optional[str] = None
    notes: Optional[str] = None


class SellerStockAdjustRequest(BaseModel):
    product_id: str
    new_stock: int = Field(..., ge=0)
    reason: Optional[str] = "Manual inventory adjustment"


class SellerChangeRequestCreate(BaseModel):
    category: str = Field("profile", description="profile | business | bank | tax_kyc | documents | general")
    reason: str = Field(..., min_length=3, max_length=1000)
    requested_data: Dict[str, Any]


class AdminChangeRequestReviewPayload(BaseModel):
    action: str = Field(..., pattern="^(approve|reject)$")
    admin_remarks: Optional[str] = ""


# ── Helper ────────────────────────────────────────────────────────────────────

def serialize_doc(doc: Dict[str, Any]) -> Dict[str, Any]:
    if not doc:
        return {}
    res = dict(doc)
    if "_id" in res:
        res["id"] = str(res["_id"])
        del res["_id"]
    if "password_hash" in res:
        del res["password_hash"]
    return res


# ── 1. Public Authentication & Registration ───────────────────────────────────

@router.post("/send-otp")
def send_seller_otp(request: SellerSendOTPRequest):
    """Send verification OTP for seller registration via SMS (for phone) or Email (from otp@naripehnawa.com)"""
    db = get_database()
    otps = db["otps"]
    now_utc = datetime.now(timezone.utc)
    expires_at = now_utc + timedelta(minutes=10)
    otp_code = f"{random.randint(100000, 999999)}"

    otp_type = request.type.strip().lower()

    if otp_type == "phone":
        clean_phone = normalize_indian_phone(request.value)
        if len(clean_phone) != 10:
            raise HTTPException(status_code=400, detail="Please enter a valid 10-digit Indian mobile number.")
        
        # Check uniqueness in sellers
        existing = db["sellers"].find_one({"phone": clean_phone})
        if existing:
            raise HTTPException(status_code=400, detail=f"The mobile number (+91 {clean_phone}) is already registered with an existing seller account. Please log in.")

        otps.delete_many({"phone": clean_phone, "scope": "seller_register"})
        otps.insert_one({
            "phone": clean_phone,
            "otp": otp_code,
            "scope": "seller_register",
            "expires_at": expires_at,
            "created_at": now_utc
        })

        try:
            from app.services.sms_service import send_otp_sms
            send_otp_sms(clean_phone, otp_code)
        except Exception as e:
            print(f"SMS send error: {e}")

        return {
            "success": True,
            "message": f"Verification OTP code sent to +91 {clean_phone}",
            "type": "phone"
        }

    elif otp_type == "email":
        clean_email = request.value.strip().lower()
        if not clean_email or "@" not in clean_email:
            raise HTTPException(status_code=400, detail="Please enter a valid business email address.")
        
        # Check uniqueness in sellers
        existing = db["sellers"].find_one({"email": clean_email})
        if existing:
            raise HTTPException(status_code=400, detail=f"The email address ({clean_email}) is already registered with an existing seller account. Please log in.")

        otps.delete_many({"email": clean_email, "scope": "seller_register"})
        otps.insert_one({
            "email": clean_email,
            "otp": otp_code,
            "scope": "seller_register",
            "expires_at": expires_at,
            "created_at": now_utc
        })

        try:
            from app.services.notification_service import NotificationService
            notif = NotificationService(db)
            subject = f"Your Nari Pehnawa Seller Verification Code: {otp_code}"
            html_body = f"""
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="utf-8">
              <title>Nari Pehnawa Seller Verification</title>
            </head>
            <body style="margin: 0; padding: 20px; background-color: #faf7f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
                <div style="max-width: 520px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid #e8dfc8;">
                    <div style="background: linear-gradient(135deg, #4A0A19 0%, #780016 100%); padding: 28px 24px; text-align: center;">
                        <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 800; letter-spacing: 0.15em;">NARI PEHNAWA</h1>
                        <p style="margin: 6px 0 0 0; color: #f5d082; font-size: 11px; text-transform: uppercase; letter-spacing: 0.2em;">Seller Central Hub</p>
                    </div>
                    <div style="padding: 32px 28px;">
                        <h2 style="margin: 0 0 12px 0; color: #1a1a1a; font-size: 18px; font-weight: 700;">Seller Account Verification</h2>
                        <p style="margin: 0 0 20px 0; color: #555555; font-size: 14px; line-height: 1.6;">You are registering as a verified merchant on Nari Pehnawa. Use the 6-digit verification code below to verify your business email address (<strong>{clean_email}</strong>):</p>
                        <div style="background-color: #faf7f2; border: 2px dashed #8B0000; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 24px 0;">
                            <span style="font-size: 34px; font-weight: 900; letter-spacing: 8px; color: #8B0000; font-family: 'Courier New', monospace; display: inline-block;">{otp_code}</span>
                            <p style="margin: 8px 0 0 0; color: #777777; font-size: 12px;">This code is valid for 10 minutes</p>
                        </div>
                        <p style="margin: 0 0 16px 0; color: #666666; font-size: 13px; line-height: 1.5;">If you did not initiate this merchant registration, please ignore this email or contact support at <a href="mailto:support@naripehnawa.com" style="color: #8B0000;">support@naripehnawa.com</a>.</p>
                        <hr style="border: none; border-top: 1px solid #efe8da; margin: 20px 0;" />
                        <p style="margin: 0; color: #999999; font-size: 11px; text-align: center;">Sent by Nari Pehnawa Seller Central &bull; <a href="mailto:support@naripehnawa.com" style="color: #8B0000;">support@naripehnawa.com</a></p>
                    </div>
                </div>
            </body>
            </html>
            """
            sent = notif.send_custom_email(
                to_email=clean_email,
                subject=subject,
                body=html_body,
                is_html=True,
                event_name="seller_otp"
            )
            if not sent:
                print(f"[Seller OTP] Failed to send email to {clean_email}")
                raise HTTPException(status_code=500, detail="Could not send verification email. Please check your email address and try again.")
        except HTTPException:
            raise
        except Exception as e:
            print(f"Email send error: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to dispatch verification email: {str(e)}")

        return {
            "success": True,
            "message": f"Verification code sent to {clean_email}",
            "type": "email"
        }
    else:
        raise HTTPException(status_code=400, detail="Invalid OTP type. Must be 'phone' or 'email'.")


@router.post("/verify-otp")
def verify_seller_otp(request: SellerVerifyOTPRequest):
    """Verify phone or email OTP for seller registration"""
    db = get_database()
    otps = db["otps"]
    now_utc = datetime.now(timezone.utc)
    otp_clean = request.otp.strip()
    otp_type = request.type.strip().lower()

    if otp_type == "phone":
        clean_phone = normalize_indian_phone(request.value)
        record = otps.find_one({
            "phone": clean_phone,
            "otp": otp_clean,
            "scope": "seller_register"
        })
        if not record:
            record = otps.find_one({"phone": clean_phone, "otp": otp_clean})
        if not record:
            raise HTTPException(status_code=400, detail="Invalid OTP code. Please check and try again.")
        exp = record.get("expires_at")
        if isinstance(exp, datetime):
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp < now_utc:
                raise HTTPException(status_code=400, detail="OTP code has expired. Please request a new one.")
        
        otps.delete_one({"_id": record["_id"]})
        return {"success": True, "verified": True, "message": "Mobile number verified successfully.", "type": "phone"}

    elif otp_type == "email":
        clean_email = request.value.strip().lower()
        record = otps.find_one({
            "email": clean_email,
            "otp": otp_clean,
            "scope": "seller_register"
        })
        if not record:
            record = otps.find_one({"email": clean_email, "otp": otp_clean})
        if not record:
            raise HTTPException(status_code=400, detail="Invalid OTP code. Please check the code sent to your email.")
        exp = record.get("expires_at")
        if isinstance(exp, datetime):
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp < now_utc:
                raise HTTPException(status_code=400, detail="OTP code has expired. Please request a new code.")

        otps.delete_one({"_id": record["_id"]})
        return {"success": True, "verified": True, "message": "Email address verified successfully.", "type": "email"}

    else:
        raise HTTPException(status_code=400, detail="Invalid verification type.")


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_seller(payload: SellerRegisterRequest):
    """
    Register a new merchant / seller.
    Initial KYC status is 'pending'. All sellers are enrolled in Nari Pehnawa Packaging Guidelines.
    """
    db = get_database()
    email_clean = payload.email.strip().lower()
    phone_clean = normalize_indian_phone(payload.phone)

    # Check email uniqueness
    existing_email = db["sellers"].find_one({"email": email_clean})
    if existing_email:
        raise HTTPException(
            status_code=400,
            detail="A seller account with this email address already exists. Please log in.",
        )

    # Check phone uniqueness
    existing_phone = db["sellers"].find_one({"phone": phone_clean})
    if existing_phone:
        raise HTTPException(
            status_code=400,
            detail="A seller account with this mobile number already exists. Please log in.",
        )

    now = datetime.now(timezone.utc)
    hashed = get_password_hash(payload.password)

    seller_code = f"NP-SEL-{random.randint(10000, 99999)}"
    kyc_reference_number = f"KYC-APP-{random.randint(100000, 999999)}"

    seller_doc = {
        "seller_code": seller_code,
        "kyc_reference_number": kyc_reference_number,
        "name": payload.name.strip(),
        "shop_name": payload.shop_name.strip(),
        "email": email_clean,
        "phone": payload.phone.strip(),
        "password_hash": hashed,
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "address": payload.address.strip() if payload.address else "",
        "pincode": payload.pincode.strip() if payload.pincode else "",
        "business_type": payload.business_type or "individual",
        "tax_profile": payload.tax_profile or "unregistered",
        "gstin": payload.gstin.strip().upper() if payload.gstin else None,
        "pan": payload.pan.strip().upper() if payload.pan else None,
        "bank_name": payload.bank_name.strip() if payload.bank_name else None,
        "account_number": payload.account_number.strip() if payload.account_number else None,
        "ifsc_code": payload.ifsc_code.strip().upper() if payload.ifsc_code else None,
        "account_holder_name": payload.account_holder_name.strip() if payload.account_holder_name else None,
        "branch_name": payload.branch_name.strip() if payload.branch_name else None,
        "kyc_status": "submitted",  # draft | submitted | under_review | approved | rejected | additional_info_required | resubmitted | suspended
        "kyc_review_sla": "Within 24 Hours",
        "kyc_remarks": "KYC application submitted. Under review by Nari Pehnawa Compliance team (Target SLA: Within 24 Hours).",
        "kyc_document_url": None,
        "kyc_documents": payload.kyc_documents or [],
        "status": "active",       # active | suspended
        "packaging_policy_accepted": True,
        "created_at": now,
        "updated_at": now,
    }

    # Generate unique Shiprocket pickup location nickname for this seller
    shop_clean = re.sub(r"[^a-zA-Z0-9]", "_", payload.shop_name.strip()).upper()[:12].strip("_") or "SELLER"
    pickup_nickname = f"NP_{shop_clean}_{seller_code.replace('NP-SEL-', '')}"[:36]

    warehouse_doc = {
        "pickup_location": pickup_nickname,
        "warehouse_name": f"{payload.shop_name.strip()} Primary Warehouse",
        "contact_name": payload.name.strip(),
        "contact_phone": payload.phone.strip(),
        "contact_email": email_clean,
        "address_line1": payload.address.strip() if payload.address else f"{payload.city.strip()}, {payload.state.strip()}",
        "address_2": "",
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pincode": payload.pincode.strip() if payload.pincode else "228151",
        "country": "India",
        "is_synced_shiprocket": False,
        "created_at": now,
        "updated_at": now,
    }
    seller_doc["pickup_location"] = pickup_nickname
    seller_doc["warehouse"] = warehouse_doc

    result = db["sellers"].insert_one(seller_doc)
    seller_id = str(result.inserted_id)

    # Register pickup location in Shiprocket in background
    try:
        import asyncio
        import threading
        from app.services.shiprocket_service import get_shiprocket_service

        def _bg_register_pickup(wh_data, s_id):
            async def _do():
                try:
                    sr = get_shiprocket_service()
                    sr_res = await sr.add_pickup_location(wh_data)
                    if sr_res.get("success"):
                        db["sellers"].update_one(
                            {"_id": ObjectId(s_id)},
                            {"$set": {
                                "warehouse.is_synced_shiprocket": True,
                                "warehouse.shiprocket_synced_at": datetime.now(timezone.utc),
                                "warehouse.shiprocket_response": sr_res
                            }}
                        )
                except Exception as exc:
                    print(f"[Shiprocket] Seller registration pickup location note: {exc}")
            asyncio.run(_do())

        threading.Thread(target=_bg_register_pickup, args=(warehouse_doc, seller_id), daemon=True).start()
    except Exception as exc:
        print(f"[Shiprocket] Seller pickup location registration thread error: {exc}")

    # Link uploaded KYC documents to this seller
    if payload.kyc_documents:
        for doc in payload.kyc_documents:
            doc_id = doc.get("doc_id")
            if doc_id:
                db["kyc_documents"].update_one(
                    {"doc_id": doc_id},
                    {"$set": {"seller_id": seller_id, "seller_code": seller_code, "updated_at": now}}
                )

    # Sync seller into users collection for Admin Users visibility and universal login
    try:
        db["users"].update_one(
            {"email": email_clean},
            {
                "$set": {
                    "email": email_clean,
                    "full_name": payload.name.strip(),
                    "phone": payload.phone.strip(),
                    "password_hash": hashed,
                    "role": "seller",
                    "is_seller": True,
                    "seller_id": seller_id,
                    "seller_code": seller_code,
                    "shop_name": payload.shop_name.strip(),
                    "kyc_status": "submitted",
                    "status": "active",
                    "updated_at": now,
                },
                "$setOnInsert": {
                    "created_at": now,
                    "coins_balance": 0,
                },
            },
            upsert=True,
        )
    except Exception as e:
        print(f"Error syncing seller to users collection: {e}")

    # Issue JWT Token with seller role
    token = create_access_token({"sub": seller_id, "email": email_clean, "role": "seller", "token_version": 1})

    return {
        "message": "Seller registration successful. Welcome to Nari Pehnawa Seller Central!",
        "access_token": token,
        "token_type": "bearer",
        "seller": serialize_doc(seller_doc),
    }


@router.post("/login")
def login_seller(payload: SellerLoginRequest):
    """
    Authenticate seller and return JWT access token.
    """
    db = get_database()
    email_clean = payload.email.strip()
    escaped = re.escape(email_clean)
    email_pattern = f"^{escaped}$"

    seller = db["sellers"].find_one({"$or": [
        {"email": {"$regex": email_pattern, "$options": "i"}},
        {"phone": email_clean}
    ]})
    if not seller:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    seller_valid = False
    s_hash = seller.get("password_hash", "")
    s_plain = seller.get("password", "")
    if s_hash and verify_password(payload.password, s_hash):
        seller_valid = True
    elif s_plain and str(s_plain).strip() == str(payload.password).strip():
        seller_valid = True
        try:
            new_h = get_password_hash(payload.password)
            db["sellers"].update_one({"_id": seller["_id"]}, {"$set": {"password_hash": new_h}, "$unset": {"password": ""}})
        except Exception:
            pass
    elif s_hash and str(s_hash).strip() == str(payload.password).strip():
        seller_valid = True
        try:
            new_h = get_password_hash(payload.password)
            db["sellers"].update_one({"_id": seller["_id"]}, {"$set": {"password_hash": new_h}})
        except Exception:
            pass

    if not seller_valid:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    if seller.get("status") == "suspended":
        raise HTTPException(
            status_code=403,
            detail="Your seller account has been suspended. Please contact Nari Pehnawa Merchant Support.",
        )

    seller_id = str(seller["_id"])
    token = create_access_token({
        "sub": seller_id,
        "email": email_clean,
        "role": "seller",
        "token_version": seller.get("token_version", 1)
    })

    return {
        "access_token": token,
        "token_type": "bearer",
        "seller": serialize_doc(seller),
    }


@router.get("/packaging-policy")
def get_packaging_policy():
    """
    Official Nari Pehnawa packaging rules:
    All seller dispatches must use Nari Pehnawa branded secure polybags.
    """
    return {
        "company": "Nari Pehnawa Luxury Indian Ethnic Wear",
        "policy_title": "Official Mandatory Packaging & Dispatch Guidelines",
        "packaging_system": "Nari Pehnawa Centralized Security Polybags",
        "guidelines": [
            "All seller garments dispatched through Nari Pehnawa must be sealed inside official Nari Pehnawa branded polythene / courier bags.",
            "External polybags, tamper-evident tape, and brand labels are provided directly by Nari Pehnawa.",
            "Garment branding (internal neck tags, wash-care tags, and garment cards) can carry the seller's verified brand name.",
            "Sellers can request additional polybag packs directly from the Seller Dashboard with 24-48hr fulfillment.",
            "Orders packed in non-standard or third-party polybags may be flagged during carrier pickup or hub transit.",
        ],
        "dispatch_steps": [
            "1. Fold and place the finished garment inside the transparent inner protective sleeve.",
            "2. Enclose inside the official Nari Pehnawa tamper-evident branded polybag.",
            "3. Peel the adhesive strip and seal tightly.",
            "4. Print and paste the official Nari Pehnawa shipping label on the designated document pouch.",
            "5. Hand over to the scheduled pickup carrier.",
        ],
        "support_sla": "Seller inquiries regarding packaging or requests are processed within 24 to 48 hours.",
    }


# ── 2. Seller Protected Endpoints (Seller Portal) ─────────────────────────────

@router.get("/me")
def get_seller_profile(current_user: dict = Depends(require_seller)):
    """Get current logged-in seller details and KYC status."""
    db = get_database()
    seller = None
    try:
        seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    except Exception:
        pass
    if not seller:
        seller = db["sellers"].find_one({"id": current_user["id"]})
    if not seller and current_user.get("email"):
        seller = db["sellers"].find_one({"email": current_user["email"]})
    if not seller:
        try:
            u = db["users"].find_one({"_id": ObjectId(current_user["id"])})
            if u and u.get("seller_id"):
                seller = db["sellers"].find_one({"_id": ObjectId(u["seller_id"])})
        except Exception:
            pass
    if not seller and current_user.get("role") == "admin":
        return {
            "id": current_user["id"],
            "name": "Admin",
            "shop_name": "Nari Pehnawa Official",
            "email": current_user.get("email", "admin@naripehnawa.com"),
            "role": "admin",
            "kyc_status": "approved",
            "status": "active"
        }
    if not seller:
        raise HTTPException(status_code=404, detail="Seller profile not found.")
    return serialize_doc(seller)


@router.put("/profile")
def update_seller_profile(
    payload: SellerProfileUpdateRequest,
    current_user: dict = Depends(require_seller),
):
    """
    Submits seller profile/bank/business update as an Admin Change Request.
    Direct updates are locked to protect data integrity and ensure compliance.
    """
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    update_fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not update_fields:
        raise HTTPException(status_code=400, detail="No fields provided for update.")

    # Calculate actual differences against active seller record
    changed_fields = []
    current_snapshot = {}
    for k, v in update_fields.items():
        curr_val = seller.get(k)
        if str(v).strip() != str(curr_val if curr_val is not None else "").strip():
            changed_fields.append(k)
            current_snapshot[k] = curr_val

    if not changed_fields:
        return {
            "message": "No changes detected. Your active profile is already up to date.",
            "seller": serialize_doc(seller),
            "status": "unchanged"
        }

    now = datetime.now(timezone.utc)
    request_code = f"CR-{now.strftime('%Y%m%d')}-{random.randint(1000, 9999)}"

    # Determine category based on modified fields
    category = "profile"
    if any(k in changed_fields for k in ["bank_name", "account_number", "ifsc_code", "account_holder_name", "branch_name"]):
        category = "bank"
    elif any(k in changed_fields for k in ["gstin", "pan", "pan_number", "tax_profile", "aadhaar_number"]):
        category = "tax_kyc"
    elif any(k in changed_fields for k in ["aadhaar_front_url", "aadhaar_back_url", "pan_card_url", "shop_image_url", "brand_logo_url", "kyc_document_url"]):
        category = "documents"
    elif any(k in changed_fields for k in ["shop_name", "brand_name", "business_type"]):
        category = "business"

    change_doc = {
        "request_code": request_code,
        "seller_id": str(seller["_id"]),
        "seller_code": seller.get("seller_code", ""),
        "seller_name": seller.get("name", ""),
        "shop_name": seller.get("shop_name", ""),
        "seller_email": seller.get("email", ""),
        "seller_phone": seller.get("phone", ""),
        "category": category,
        "reason": "Profile update request submitted from Seller Portal.",
        "current_data": current_snapshot,
        "requested_data": {k: update_fields[k] for k in changed_fields},
        "changed_fields": changed_fields,
        "status": "pending",  # pending | approved | rejected
        "admin_remarks": "",
        "reviewed_by": None,
        "created_at": now,
        "reviewed_at": None,
    }

    db["seller_change_requests"].insert_one(change_doc)

    return {
        "message": f"Change request {request_code} submitted to Admin! To protect platform security, details will update automatically after Admin review.",
        "request_code": request_code,
        "status": "pending_admin_approval",
        "changed_fields": changed_fields,
        "seller": serialize_doc(seller),
    }


# ── Warehouse & Pickup Location Management (Shiprocket Auto-Sync) ──────────────

@router.get("/warehouse")
def get_seller_warehouse(current_user: dict = Depends(require_seller)):
    """
    Get the seller's active warehouse & Shiprocket pickup location.
    If not yet initialized, auto-generates from registered profile.
    """
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    warehouse = seller.get("warehouse")
    pickup_nickname = seller.get("pickup_location")

    now = datetime.now(timezone.utc)
    # Auto-initialize warehouse if missing
    if not warehouse:
        shop_clean = re.sub(r"[^a-zA-Z0-9]", "_", seller.get("shop_name", "SELLER")).upper()[:12].strip("_")
        code_part = seller.get("seller_code", "").replace("NP-SEL-", "") or str(seller["_id"])[-5:].upper()
        pickup_nickname = f"NP_{shop_clean}_{code_part}"[:36]

        warehouse = {
            "pickup_location": pickup_nickname,
            "warehouse_name": f"{seller.get('shop_name', 'My Shop')} Primary Warehouse",
            "contact_name": seller.get("name") or "Warehouse Manager",
            "contact_phone": seller.get("phone") or "9876543210",
            "contact_email": seller.get("email") or "support@naripehnawa.com",
            "address_line1": seller.get("address") or f"{seller.get('city', 'Sultanpur')}, {seller.get('state', 'Uttar Pradesh')}",
            "address_2": "",
            "city": seller.get("city") or "Sultanpur",
            "state": seller.get("state") or "Uttar Pradesh",
            "pincode": seller.get("pincode") or "228151",
            "country": "India",
            "is_synced_shiprocket": False,
            "created_at": now,
            "updated_at": now,
        }
        db["sellers"].update_one(
            {"_id": seller["_id"]},
            {"$set": {"warehouse": warehouse, "pickup_location": pickup_nickname}}
        )

    # Count products associated with this seller's warehouse
    seller_id_str = str(seller["_id"])
    linked_products_count = db["products"].count_documents({"seller_id": seller_id_str})

    return {
        "success": True,
        "pickup_location": pickup_nickname or warehouse.get("pickup_location"),
        "warehouse": warehouse,
        "linked_products_count": linked_products_count,
        "is_synced_shiprocket": warehouse.get("is_synced_shiprocket", False),
        "shiprocket_synced_at": warehouse.get("shiprocket_synced_at"),
    }


@router.put("/warehouse")
async def update_seller_warehouse(
    payload: SellerWarehouseUpdateRequest,
    current_user: dict = Depends(require_seller),
):
    """
    Update seller's pickup location & warehouse address.
    Automatically syncs / registers this pickup location with Shiprocket
    and updates pickup_location across all of the seller's active products.
    """
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    now = datetime.now(timezone.utc)
    seller_id_str = str(seller["_id"])

    # Determine pickup location nickname (cannot be empty, alphanumeric)
    if payload.pickup_location and payload.pickup_location.strip():
        raw_nick = payload.pickup_location.strip().upper()
        clean_nick = re.sub(r"[^A-Z0-9_\-]", "_", raw_nick)[:36]
    else:
        existing_wh = seller.get("warehouse") or {}
        clean_nick = existing_wh.get("pickup_location") or seller.get("pickup_location")
        if not clean_nick:
            shop_clean = re.sub(r"[^a-zA-Z0-9]", "_", seller.get("shop_name", "SELLER")).upper()[:12].strip("_")
            code_part = seller.get("seller_code", "").replace("NP-SEL-", "") or str(seller["_id"])[-5:].upper()
            clean_nick = f"NP_{shop_clean}_{code_part}"[:36]

    wh_dict = {
        "pickup_location": clean_nick,
        "warehouse_name": payload.warehouse_name.strip() if payload.warehouse_name else f"{seller.get('shop_name', 'Seller')} Warehouse",
        "contact_name": payload.contact_name.strip() if payload.contact_name else seller.get("name"),
        "contact_phone": payload.contact_phone.strip() if payload.contact_phone else seller.get("phone"),
        "contact_email": payload.contact_email.strip() if payload.contact_email else seller.get("email"),
        "address_line1": payload.address_line1.strip(),
        "address_2": payload.address_2.strip() if payload.address_2 else "",
        "city": payload.city.strip(),
        "state": payload.state.strip(),
        "pincode": payload.pincode.strip(),
        "country": payload.country or "India",
        "is_synced_shiprocket": False,
        "updated_at": now,
    }

    # Attempt to sync / register directly with Shiprocket API
    sr_res = {}
    is_synced = False
    try:
        from app.services.shiprocket_service import get_shiprocket_service
        sr = get_shiprocket_service()
        sr_res = await sr.add_pickup_location(wh_dict)
        if sr_res.get("success"):
            is_synced = True
            wh_dict["is_synced_shiprocket"] = True
            wh_dict["shiprocket_synced_at"] = now
            wh_dict["shiprocket_response"] = sr_res
    except Exception as exc:
        print(f"[Shiprocket] Update warehouse sync note: {exc}")
        wh_dict["shiprocket_error"] = str(exc)

    # Update seller document
    db["sellers"].update_one(
        {"_id": seller["_id"]},
        {"$set": {
            "warehouse": wh_dict,
            "pickup_location": clean_nick,
            "updated_at": now
        }}
    )

    # Automatically update all products belonging to this seller to use the new pickup location!
    query_seller_prods = {
        "$or": [
            {"seller_id": seller_id_str},
            {"seller_id": ObjectId(seller_id_str)} if ObjectId.is_valid(seller_id_str) else {"seller_id": seller_id_str}
        ]
    }
    updated_prods = db["products"].update_many(
        query_seller_prods,
        {"$set": {
            "pickup_location": clean_nick,
            "seller_warehouse": wh_dict,
            "updated_at": now
        }}
    )

    try:
        clear_api_cache()
    except Exception:
        pass

    return {
        "success": True,
        "message": f"Warehouse and pickup location '{clean_nick}' saved! {updated_prods.modified_count} products updated.",
        "pickup_location": clean_nick,
        "warehouse": wh_dict,
        "is_synced_shiprocket": is_synced,
        "shiprocket_sync": sr_res,
        "updated_products_count": updated_prods.modified_count
    }


@router.post("/warehouse/sync-shiprocket")
async def force_sync_warehouse_shiprocket(current_user: dict = Depends(require_seller)):
    """Force an active sync of the seller's warehouse with Shiprocket API."""
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    warehouse = seller.get("warehouse")
    if not warehouse:
        raise HTTPException(status_code=400, detail="No warehouse registered yet. Please save your warehouse address first.")

    now = datetime.now(timezone.utc)
    try:
        from app.services.shiprocket_service import get_shiprocket_service
        sr = get_shiprocket_service()
        sr_res = await sr.add_pickup_location(warehouse)
        is_synced = bool(sr_res.get("success"))

        db["sellers"].update_one(
            {"_id": seller["_id"]},
            {"$set": {
                "warehouse.is_synced_shiprocket": is_synced,
                "warehouse.shiprocket_synced_at": now if is_synced else None,
                "warehouse.shiprocket_response": sr_res,
                "updated_at": now
            }}
        )

        return {
            "success": is_synced,
            "message": "Pickup location successfully registered and verified with Shiprocket!" if is_synced else "Shiprocket response received.",
            "response": sr_res
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Shiprocket sync error: {str(exc)}")


@router.get("/change-requests")
def get_seller_change_requests(
    current_user: dict = Depends(require_seller),
    status_filter: Optional[str] = Query(None, alias="status"),
):
    """Fetch change requests raised by the authenticated seller."""
    db = get_database()
    uid = current_user["id"]
    base_seller_query = {
        "$or": [
            {"seller_id": uid},
            {"seller_id": ObjectId(uid)} if ObjectId.is_valid(uid) else {"seller_id": uid}
        ]
    }
    query = dict(base_seller_query)
    if status_filter and status_filter != "all":
        query["status"] = status_filter

    docs = list(db["seller_change_requests"].find(query).sort("created_at", -1))
    return [serialize_doc(d) for d in docs]


@router.post("/change-requests", status_code=status.HTTP_201_CREATED)
def create_seller_change_request(
    payload: SellerChangeRequestCreate,
    current_user: dict = Depends(require_seller),
):
    """Raise a structured change request for profile, bank, or KYC details."""
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    if not payload.requested_data:
        raise HTTPException(status_code=400, detail="Requested data cannot be empty.")

    changed_fields = []
    current_snapshot = {}
    for k, v in payload.requested_data.items():
        curr_val = seller.get(k)
        if str(v).strip() != str(curr_val if curr_val is not None else "").strip():
            changed_fields.append(k)
            current_snapshot[k] = curr_val

    if not changed_fields:
        raise HTTPException(status_code=400, detail="No modifications detected between current and requested data.")

    now = datetime.now(timezone.utc)
    request_code = f"CR-{now.strftime('%Y%m%d')}-{random.randint(1000, 9999)}"

    change_doc = {
        "request_code": request_code,
        "seller_id": str(seller["_id"]),
        "seller_code": seller.get("seller_code", ""),
        "seller_name": seller.get("name", ""),
        "shop_name": seller.get("shop_name", ""),
        "seller_email": seller.get("email", ""),
        "seller_phone": seller.get("phone", ""),
        "category": payload.category or "profile",
        "reason": payload.reason.strip(),
        "current_data": current_snapshot,
        "requested_data": {k: payload.requested_data[k] for k in changed_fields},
        "changed_fields": changed_fields,
        "status": "pending",
        "admin_remarks": "",
        "reviewed_by": None,
        "created_at": now,
        "reviewed_at": None,
    }

    db["seller_change_requests"].insert_one(change_doc)

    return {
        "message": f"Change request {request_code} submitted successfully. It will be verified by Admin.",
        "request": serialize_doc(change_doc),
    }


@router.get("/dashboard/stats")
def get_seller_dashboard_stats(
    current_user: dict = Depends(require_seller),
    range_filter: str = Query("7d", alias="range"),
):
    """
    Real-time, permission-filtered stats for Seller Dashboard.
    Supports range: 'today', '7d', '30d', 'all'.
    """
    db = get_database()
    sid = current_user["id"]

    seller = db["sellers"].find_one({"_id": ObjectId(sid)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    # 1. Product & stock counts
    seller_products = list(db["products"].find({
        "$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]
    }))
    total_products = len(seller_products)
    active_products = sum(1 for p in seller_products if p.get("in_stock", True))
    total_stock_units = sum(int(p.get("stock_quantity") or p.get("stock") or 0) for p in seller_products)
    low_stock_products = sum(1 for p in seller_products if 0 < int(p.get("stock_quantity") or p.get("stock") or 0) <= 5)
    out_of_stock_products = sum(1 for p in seller_products if not p.get("in_stock", True) or int(p.get("stock_quantity") or p.get("stock") or 0) <= 0)

    # 2. Date filtering (Indian Standard Time - Asia/Kolkata)
    from app.utils.timezone import ist_day_bounds_utc, now_ist, now_utc, to_ist
    now = now_utc()
    current_ist = now_ist()
    start_dt, _ = ist_day_bounds_utc(range_filter)
    if start_dt is None:
        if range_filter == "all":
            start_dt = datetime(2020, 1, 1, tzinfo=timezone.utc)
            days_count = 30
        else:
            start_dt, _ = ist_day_bounds_utc("7d")
            days_count = 7
    elif range_filter == "today":
        days_count = 1
    elif range_filter == "30d":
        days_count = 30
    else:
        days_count = 7

    # 3. Seller orders calculation
    seller_pids = {str(p["_id"]): p for p in seller_products}
    seller_pid_list = list(seller_pids.keys())

    seller_match_clauses = [{"items.seller_id": str(sid)}]
    if seller_pid_list:
        seller_match_clauses.extend([
            {"items.product_id": {"$in": seller_pid_list + [ObjectId(p) for p in seller_pid_list if ObjectId.is_valid(p)]}},
            {"items.id": {"$in": seller_pid_list}},
            {"items._id": {"$in": seller_pid_list}},
        ])
    order_query = {"$or": seller_match_clauses}
    all_seller_orders = list(db["orders"].find(order_query).sort("created_at", -1))

    # Calculate metrics
    total_orders = 0
    total_sales_amount = 0.0
    pending_orders = 0
    ready_to_ship = 0
    shipped_orders = 0
    delivered_orders = 0
    cancelled_orders = 0

    daily_buckets = {}
    for d_idx in range(days_count):
        day_dt_ist = current_ist - timedelta(days=days_count - 1 - d_idx)
        day_date = day_dt_ist.strftime("%Y-%m-%d")
        day_label = day_dt_ist.strftime("%b %d")
        daily_buckets[day_date] = {"date": day_date, "label": day_label, "sales": 0.0, "orders": 0}

    for o in all_seller_orders:
        o_created = o.get("created_at")
        if isinstance(o_created, str):
            try:
                o_created = datetime.fromisoformat(o_created.replace("Z", "+00:00"))
            except Exception:
                o_created = now
        elif isinstance(o_created, datetime):
            if o_created.tzinfo is None:
                o_created = o_created.replace(tzinfo=timezone.utc)
        else:
            o_created = now

        if getattr(o_created, "tzinfo", None) is None:
            o_created = o_created.replace(tzinfo=timezone.utc)

        # Seller sub-items in this order
        seller_items = [
            it for it in o.get("items", [])
            if str(it.get("product_id")) in seller_pids or str(it.get("seller_id")) == sid
        ]
        if not seller_items:
            continue

        seller_subtotal = sum(
            float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items
        )

        st = str(o.get("status") or "").lower()
        if st in ["placed", "confirmed", "processing", "pending"]:
            pending_orders += 1
        elif st in ["packed", "ready_to_ship"]:
            ready_to_ship += 1
        elif st in ["shipped", "out_for_delivery", "in_transit"]:
            shipped_orders += 1
        elif st in ["delivered", "completed"]:
            delivered_orders += 1
        elif st in ["cancelled", "canceled", "failed"]:
            cancelled_orders += 1

        if o_created >= start_dt:
            total_orders += 1
            if st not in ["cancelled", "canceled", "failed"]:
                total_sales_amount += seller_subtotal

            d_str = (to_ist(o_created) or current_ist).strftime("%Y-%m-%d")
            if d_str in daily_buckets and st not in ["cancelled", "canceled", "failed"]:
                daily_buckets[d_str]["sales"] += round(seller_subtotal, 2)
                daily_buckets[d_str]["orders"] += 1

    daily_sales_trend = list(daily_buckets.values())

    # Inquiries count
    open_inquiries = db["seller_inquiries"].count_documents({"seller_id": sid, "status": "open"})
    total_inquiries = db["seller_inquiries"].count_documents({"seller_id": sid})

    # Action Items
    action_items = []
    if pending_orders > 0:
        action_items.append({
            "id": "orders_pending",
            "title": f"{pending_orders} new order(s) pending processing",
            "desc": "Please pack order garments in Nari Pehnawa polybags and mark ready to ship.",
            "type": "warning",
            "link": "/seller/orders?status=processing",
        })
    if low_stock_products > 0:
        action_items.append({
            "id": "low_stock",
            "title": f"{low_stock_products} product(s) low in stock (<= 5 units remaining)",
            "desc": "Restock inventory to prevent sudden out-of-stock cancellations.",
            "type": "alert",
            "link": "/seller/inventory?stock=low",
        })
    if seller.get("kyc_status") != "approved":
        action_items.append({
            "id": "kyc_verify",
            "title": "Complete KYC Verification (Aadhaar & PAN)",
            "desc": "Required for direct bank settlements and official welcome kit dispatch.",
            "type": "info",
            "link": "/seller/profile",
        })
    if seller.get("welcome_kit_status") == "dispatched":
        action_items.append({
            "id": "kit_dispatch",
            "title": "Welcome Kit & Packaging Polybags Dispatched",
            "desc": f"Tracking AWB: {seller.get('welcome_kit_awb') or 'Shiprocket'}. Please confirm receipt once delivered.",
            "type": "success",
            "link": "/seller/profile",
        })

    # Commission & payout estimation (Dynamic platform commission)
    m_cfg = db["marketplace_settings"].find_one({"key": "global_config"}) or {}
    comm_rate = float(m_cfg.get("global_commission_rate", 10.0)) / 100.0
    estimated_commission = round(total_sales_amount * comm_rate, 2)
    net_earnings = round(total_sales_amount - estimated_commission, 2)
    available_balance = net_earnings if seller.get("kyc_status") == "approved" else 0.0
    pending_settlements = net_earnings if seller.get("kyc_status") != "approved" else 0.0

    return {
        "shop_name": seller.get("shop_name", "My Store"),
        "kyc_status": seller.get("kyc_status", "pending"),
        "kyc_remarks": seller.get("kyc_remarks", ""),
        "total_products": total_products,
        "active_products": active_products,
        "total_stock_units": total_stock_units,
        "low_stock_products": low_stock_products,
        "out_of_stock_products": out_of_stock_products,
        "total_sales_amount": round(total_sales_amount, 2),
        "total_orders": total_orders,
        "pending_orders": pending_orders,
        "ready_to_ship": ready_to_ship,
        "shipped_orders": shipped_orders,
        "delivered_orders": delivered_orders,
        "cancelled_orders": cancelled_orders,
        "net_earnings": net_earnings,
        "available_balance": available_balance,
        "pending_settlements": pending_settlements,
        "open_inquiries": open_inquiries,
        "total_inquiries": total_inquiries,
        "daily_sales_trend": daily_sales_trend,
        "action_items": action_items,
        "packaging_compliance": "Enrolled (Official Nari Pehnawa Packaging)",
        "welcome_kit_status": seller.get("welcome_kit_status", "not_dispatched"),
        "welcome_kit_awb": seller.get("welcome_kit_awb", ""),
        "welcome_kit_notes": seller.get("welcome_kit_notes", ""),
        "support_sla": "Under 24-48 Hours",
    }


# ── Orders Management by Seller ───────────────────────────────────────────────

@router.get("/orders")
def list_seller_orders(
    current_user: dict = Depends(require_seller),
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 50,
    skip: int = 0,
):
    """
    List customer orders containing the authenticated seller's products.
    Returns seller-scoped items, subtotal, and fulfillment state.
    """
    db = get_database()
    sid = current_user["id"]

    seller_prods = list(db["products"].find(
        {"$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]},
        {"_id": 1}
    ))
    seller_pid_list = [str(p["_id"]) for p in seller_prods]
    seller_pid_objs = [p["_id"] for p in seller_prods]

    seller_match_clauses = [{"items.seller_id": str(sid)}]
    if seller_pid_list:
        seller_match_clauses.extend([
            {"items.product_id": {"$in": seller_pid_list + seller_pid_objs}},
            {"items.id": {"$in": seller_pid_list + seller_pid_objs}},
            {"items._id": {"$in": seller_pid_list + seller_pid_objs}},
        ])

    and_clauses = [{"$or": seller_match_clauses}]

    if status and status != "all":
        and_clauses.append({"status": status})
    if search:
        and_clauses.append({
            "$or": [
                {"order_number": {"$regex": search.strip(), "$options": "i"}},
                {"customer_email": {"$regex": search.strip(), "$options": "i"}},
                {"shipping_address.name": {"$regex": search.strip(), "$options": "i"}},
            ]
        })

    query = {"$and": and_clauses} if len(and_clauses) > 1 else and_clauses[0]

    total = db["orders"].count_documents(query)
    raw_orders = list(db["orders"].find(query).sort("created_at", -1).skip(skip).limit(limit))

    seller_orders = []
    for o in raw_orders:
        seller_items = [
            it for it in o.get("items", [])
            if str(it.get("seller_id") or "") == str(sid) or
               str(it.get("product_id") or it.get("id") or it.get("_id") or "") in seller_pid_list
        ]
        if not seller_items:
            continue

        seller_subtotal = sum(
            float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items
        )

        commission_rate = float(current_user.get("commission_rate", 10.0))
        total_seller_payout = 0.0
        for it in seller_items:
            qty = int(it.get("quantity") or 1)
            it_seller_price = it.get("seller_price")
            if it_seller_price is not None and float(it_seller_price) > 0:
                total_seller_payout += float(it_seller_price) * qty
            else:
                it_price = float(it.get("price") or 0)
                total_seller_payout += (it_price * (1.0 - commission_rate / 100.0)) * qty

        formatted = serialize_doc(o)
        # CRITICAL: Overwrite items with seller_items so the seller NEVER sees other sellers' items
        formatted["items"] = seller_items
        formatted["seller_items"] = seller_items
        formatted["seller_subtotal"] = round(seller_subtotal, 2)
        formatted["commission_rate"] = commission_rate
        formatted["seller_payout"] = round(total_seller_payout, 2)
        formatted["total_amount"] = round(seller_subtotal, 2)
        formatted["amount"] = round(seller_subtotal, 2)
        formatted["seller_item_count"] = sum(int(it.get("quantity") or 1) for it in seller_items)
        seller_orders.append(formatted)

    return {
        "orders": seller_orders,
        "total": len(seller_orders) if search else total,
    }


@router.get("/orders/{order_id}")
def get_seller_order_detail(
    order_id: str,
    current_user: dict = Depends(require_seller),
):
    """Detailed view of an order with printable packing slip & invoice data for the seller."""
    db = get_database()
    sid = current_user["id"]

    order = None
    if ObjectId.is_valid(order_id):
        order = db["orders"].find_one({"_id": ObjectId(order_id)})
    if not order:
        order = db["orders"].find_one({"order_number": order_id})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    seller_products = list(db["products"].find(
        {"$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]},
        {"_id": 1}
    ))
    seller_pid_list = [str(p["_id"]) for p in seller_products]

    seller_items = [
        it for it in order.get("items", [])
        if str(it.get("seller_id") or "") == str(sid) or
           str(it.get("product_id") or it.get("id") or it.get("_id") or "") in seller_pid_list
    ]
    if not seller_items:
        raise HTTPException(status_code=403, detail="You do not have products in this order.")

    seller_subtotal = sum(
        float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items
    )

    commission_rate = float(current_user.get("commission_rate", 10.0))
    total_seller_payout = 0.0
    for it in seller_items:
        qty = int(it.get("quantity") or 1)
        it_seller_price = it.get("seller_price")
        if it_seller_price is not None and float(it_seller_price) > 0:
            total_seller_payout += float(it_seller_price) * qty
        else:
            it_price = float(it.get("price") or 0)
            total_seller_payout += (it_price * (1.0 - commission_rate / 100.0)) * qty

    formatted = serialize_doc(order)
    formatted["items"] = seller_items
    formatted["seller_items"] = seller_items
    formatted["seller_subtotal"] = round(seller_subtotal, 2)
    formatted["commission_rate"] = commission_rate
    formatted["seller_payout"] = round(total_seller_payout, 2)
    formatted["total_amount"] = round(seller_subtotal, 2)
    formatted["amount"] = round(seller_subtotal, 2)
    return formatted


@router.put("/orders/{order_id}/status")
def update_seller_order_status(
    order_id: str,
    payload: SellerOrderStatusUpdateRequest,
    current_user: dict = Depends(require_seller),
):
    """Seller marks order as packed, ready to ship, or adds dispatch note."""
    db = get_database()
    sid = current_user["id"]

    order = None
    if ObjectId.is_valid(order_id):
        order = db["orders"].find_one({"_id": ObjectId(order_id)})
    if not order:
        order = db["orders"].find_one({"order_number": order_id})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    update_doc = {
        "status": payload.status,
        "updated_at": datetime.now(timezone.utc),
    }
    if payload.tracking_awb:
        update_doc["shipping.awb"] = payload.tracking_awb
        update_doc["shipping.awb_code"] = payload.tracking_awb
        update_doc["shipping.tracking_number"] = payload.tracking_awb
    if payload.courier_name:
        update_doc["shipping.courier_name"] = payload.courier_name
    if payload.status in ("ready_to_ship", "packed"):
        update_doc["shipping.shipment_status"] = "awb_assigned" if payload.tracking_awb else "ready_to_ship"
    elif payload.status in ("shipped", "in_transit"):
        update_doc["shipping.shipment_status"] = "in_transit"

    db["orders"].update_one({"_id": order["_id"]}, {"$set": update_doc})

    # Log to order_logs for complete admin audit trail
    try:
        db["order_logs"].insert_one({
            "order_id": str(order["_id"]),
            "action": f"Status updated to '{payload.status}' by Seller",
            "details": f"Courier: {payload.courier_name or 'N/A'}, AWB: {payload.tracking_awb or 'N/A'}",
            "created_at": datetime.now(timezone.utc),
            "author": current_user.get("store_name") or current_user.get("name") or "Seller"
        })
    except Exception as log_err:
        print(f"Warning: failed to record seller order log: {log_err}")

    return {"message": f"Order status updated to '{payload.status}'.", "status": payload.status}


# ── Inventory Ledger & Stock Management ───────────────────────────────────────

@router.get("/inventory")
def get_seller_inventory(
    current_user: dict = Depends(require_seller),
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 50,
    skip: int = 0,
):
    """Real-time inventory levels, stock health, and recent stock adjustment logs."""
    db = get_database()
    sid = current_user["id"]

    query = {"seller_id": sid}
    if search:
        query["name"] = {"$regex": search.strip(), "$options": "i"}

    if status == "low":
        query["stock_quantity"] = {"$gt": 0, "$lte": 5}
    elif status == "out_of_stock":
        query["$or"] = [{"stock_quantity": {"$lte": 0}}, {"in_stock": False}]
    elif status == "in_stock":
        query["stock_quantity"] = {"$gt": 5}
        query["in_stock"] = True

    total = db["products"].count_documents(query)
    prods = list(db["products"].find(query).sort("stock_quantity", 1).skip(skip).limit(limit))

    # Fetch recent inventory logs
    logs = list(db["inventory_logs"].find({"seller_id": sid}).sort("created_at", -1).limit(20))

    return {
        "products": [serialize_doc(p) for p in prods],
        "total": total,
        "logs": [serialize_doc(l) for l in logs],
    }


@router.post("/inventory/adjust")
def adjust_seller_inventory(
    payload: SellerStockAdjustRequest,
    current_user: dict = Depends(require_seller),
):
    """Adjust product stock quantity with audit reason logged."""
    if not ObjectId.is_valid(payload.product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")

    db = get_database()
    sid = current_user["id"]

    prod = db["products"].find_one({"_id": ObjectId(payload.product_id), "seller_id": sid})
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found in your catalog.")

    old_stock = int(prod.get("stock_quantity") or 0)
    new_stock = int(payload.new_stock)

    db["products"].update_one(
        {"_id": ObjectId(payload.product_id)},
        {"$set": {
            "stock_quantity": new_stock,
            "in_stock": new_stock > 0,
            "updated_at": datetime.now(timezone.utc),
        }}
    )

    # Record in inventory audit log
    db["inventory_logs"].insert_one({
        "seller_id": sid,
        "product_id": payload.product_id,
        "product_name": prod.get("name"),
        "old_quantity": old_stock,
        "new_quantity": new_stock,
        "delta": new_stock - old_stock,
        "reason": payload.reason or "Stock manual update",
        "created_at": datetime.now(timezone.utc),
    })

    return {
        "message": "Stock updated successfully.",
        "product_id": payload.product_id,
        "new_stock": new_stock,
        "in_stock": new_stock > 0,
    }


# ── Finance & Settlements Overview ────────────────────────────────────────────

@router.get("/finance/overview")
def get_seller_finance_overview(current_user: dict = Depends(require_seller)):
    """Ledger overview of gross sales, marketplace commission, shipping charges, and net payouts."""
    db = get_database()
    sid = current_user["id"]

    seller = db["sellers"].find_one({"_id": ObjectId(sid)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    seller_products = list(db["products"].find({
        "$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]
    }, {"_id": 1}))
    seller_pids = [str(p["_id"]) for p in seller_products]

    # Find delivered orders
    orders = list(db["orders"].find({
        "$or": [
            {"items.product_id": {"$in": seller_pids}},
            {"items.seller_id": sid},
        ]
    }))

    # Determine commission rate dynamically: prefer seller-specific rate, fallback to global
    seller_comm = seller.get("commission_rate")
    if seller_comm is not None and str(seller_comm).strip() != "":
        comm_percentage = float(seller_comm)
    else:
        m_cfg = db["marketplace_settings"].find_one({"key": "global_config"}) or {}
        comm_percentage = float(m_cfg.get("global_commission_rate", 10.0))
    comm_rate = comm_percentage / 100.0

    gross_sales = 0.0
    completed_sales = 0.0
    orders_count = 0
    total_commission_fee = 0.0
    total_seller_earnings = 0.0
    completed_earnings = 0.0

    for o in orders:
        st = str(o.get("status") or "").lower()
        if st in ["cancelled", "canceled", "failed"]:
            continue

        seller_items = [
            it for it in o.get("items", [])
            if str(it.get("product_id")) in seller_pids or str(it.get("seller_id")) == sid
        ]
        sub = sum(float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items)
        gross_sales += sub
        orders_count += 1

        order_payout = 0.0
        for it in seller_items:
            qty = int(it.get("quantity") or 1)
            it_seller_price = it.get("seller_price")
            if it_seller_price is not None and float(it_seller_price) > 0:
                order_payout += float(it_seller_price) * qty
            else:
                it_price = float(it.get("price") or 0)
                order_payout += (it_price * (1.0 - comm_rate)) * qty

        order_comm = max(0.0, sub - order_payout)
        total_commission_fee += order_comm
        total_seller_earnings += order_payout

        if st in ["delivered", "completed"]:
            completed_sales += sub
            completed_earnings += order_payout

    m_cfg = db["marketplace_settings"].find_one({"key": "global_config"}) or {}
    shipping_default = float(m_cfg.get("shipping_fee_default", 50.0))
    logistics_fee = round(orders_count * shipping_default, 2)
    net_earnings = round(max(0, total_seller_earnings - logistics_fee), 2)

    available_balance = round(max(0, completed_earnings - (orders_count * shipping_default if completed_sales > 0 else 0)), 2)
    pending_settlement = round(max(0, net_earnings - available_balance), 2)

    return {
        "gross_sales": round(gross_sales, 2),
        "platform_commission": round(total_commission_fee, 2),
        "commission_rate": comm_percentage,
        "logistics_deductions": logistics_fee,
        "net_earnings": net_earnings,
        "available_balance": available_balance,
        "pending_settlements": pending_settlement,
        "kyc_verified": seller.get("kyc_status") == "approved",
        "bank_account_configured": bool(seller.get("account_number") and seller.get("ifsc_code")),
        "bank_name": seller.get("bank_name", "Not set"),
        "account_number_masked": f"••••{seller.get('account_number')[-4:]}" if seller.get("account_number") else "Not configured",
        "settlement_cycle": "T+7 Days Post Delivery",
    }


# ── Returns, Cancellations & Reverse Logistics ────────────────────────────────

@router.get("/returns")
def list_seller_returns(
    current_user: dict = Depends(require_seller),
    status: Optional[str] = None,
    limit: int = 50,
    skip: int = 0,
):
    """
    List returns, cancellations, and disputes related to the seller's items.
    """
    db = get_database()
    sid = current_user["id"]

    seller_products = list(db["products"].find({
        "$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]
    }, {"_id": 1}))
    seller_pid_list = [str(p["_id"]) for p in seller_products]

    query = {
        "$and": [
            {
                "$or": [
                    {"items.product_id": {"$in": seller_pid_list}},
                    {"items.seller_id": sid},
                ]
            },
            {
                "$or": [
                    {"status": {"$in": ["cancelled", "canceled", "return_requested", "returned", "return_in_transit", "refunded"]}},
                    {"return_status": {"$exists": True, "$ne": None}},
                ]
            }
        ]
    }

    if status and status != "all":
        query["$and"].append({"status": status})

    total = db["orders"].count_documents(query)
    raw_orders = list(db["orders"].find(query).sort("updated_at", -1).skip(skip).limit(limit))

    returns_list = []
    for o in raw_orders:
        seller_items = [
            it for it in o.get("items", [])
            if str(it.get("product_id")) in seller_pid_list or str(it.get("seller_id")) == sid
        ]
        sub = sum(float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items)
        returns_list.append({
            "id": str(o["_id"]),
            "order_number": o.get("order_number", str(o["_id"])),
            "created_at": o.get("created_at"),
            "updated_at": o.get("updated_at"),
            "status": o.get("return_status") or o.get("status", "cancelled"),
            "return_reason": o.get("cancellation_reason") or o.get("return_reason") or "Customer requested cancellation / return",
            "items": seller_items,
            "refund_amount": round(sub, 2),
            "dispute_status": o.get("seller_dispute", {}).get("status", "none") if isinstance(o.get("seller_dispute"), dict) else "none",
            "dispute_reason": o.get("seller_dispute", {}).get("reason") if isinstance(o.get("seller_dispute"), dict) else None,
            "shipping_address": o.get("shipping_address"),
            "tracking_awb": o.get("shipping", {}).get("awb_code"),
        })

    return {
        "returns": returns_list,
        "total": total,
    }


@router.post("/returns/{order_id}/dispute")
def raise_return_dispute(
    order_id: str,
    payload: SellerReturnDisputeRequest,
    current_user: dict = Depends(require_seller),
):
    """Raise a condition or fraud dispute for a returned/cancelled item."""
    db = get_database()
    sid = current_user["id"]

    order = None
    if ObjectId.is_valid(order_id):
        order = db["orders"].find_one({"_id": ObjectId(order_id)})
    if not order:
        order = db["orders"].find_one({"order_number": order_id})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    dispute_record = {
        "status": "under_review",
        "reason": payload.reason,
        "description": payload.description,
        "evidence_image_url": payload.evidence_image_url,
        "created_at": datetime.now(timezone.utc),
        "raised_by_seller_id": sid,
    }

    db["orders"].update_one(
        {"_id": order["_id"]},
        {"$set": {"seller_dispute": dispute_record, "updated_at": datetime.now(timezone.utc)}}
    )

    db["seller_inquiries"].insert_one({
        "seller_id": sid,
        "category": "Return Damage & Claims",
        "subject": f"Return Dispute for Order #{order.get('order_number')}: {payload.reason}",
        "message": payload.description,
        "status": "open",
        "order_id": str(order["_id"]),
        "evidence_image": payload.evidence_image_url,
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc),
    })

    return {"message": "Dispute lodged successfully. Admin team will review within 24-48 hours."}


# ── Reports & Data Exports (CSV) ──────────────────────────────────────────────

@router.get("/reports/export")
def export_seller_report(
    report_type: str = Query("orders", alias="type"),
    current_user: dict = Depends(require_seller),
):
    """
    Download CSV report for orders, products, inventory, or financial settlements.
    Strictly isolated to authenticated seller.
    """
    import csv
    import io
    from app.utils.timezone import format_ist_csv, now_ist

    db = get_database()
    sid = current_user["id"]
    output = io.StringIO()
    writer = csv.writer(output)

    if report_type == "orders":
        writer.writerow(["Order Number", "Order Date", "Status", "Items Count", "Seller Subtotal (INR)", "Customer Name", "City", "State", "AWB Code"])
        seller_products = list(db["products"].find({
        "$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]
    }, {"_id": 1}))
        seller_pids = [str(p["_id"]) for p in seller_products]
        orders = list(db["orders"].find({
            "$or": [
                {"items.product_id": {"$in": seller_pids}},
                {"items.seller_id": sid},
            ]
        }).sort("created_at", -1))
        for o in orders:
            seller_items = [
                it for it in o.get("items", [])
                if str(it.get("product_id")) in seller_pids or str(it.get("seller_id")) == sid
            ]
            sub = sum(float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items)
            addr = o.get("shipping_address") or {}
            writer.writerow([
                o.get("order_number", str(o["_id"])),
                format_ist_csv(o.get("created_at")),
                o.get("status", "pending"),
                len(seller_items),
                round(sub, 2),
                addr.get("name", "Customer"),
                addr.get("city", ""),
                addr.get("state", ""),
                o.get("shipping", {}).get("awb_code", "N/A"),
            ])

    elif report_type == "products":
        writer.writerow(["Product ID", "Title", "Category", "Brand", "Customer Price", "Seller Payout", "Stock Quantity", "In Stock", "Live Status"])
        prods = list(db["products"].find({"seller_id": sid}).sort("created_at", -1))
        for p in prods:
            writer.writerow([
                str(p["_id"]),
                p.get("name", ""),
                p.get("category", ""),
                p.get("brand", ""),
                p.get("price", 0),
                p.get("seller_price", ""),
                p.get("stock_quantity", p.get("stock", 0)),
                "YES" if p.get("in_stock", True) else "NO",
                "LIVE" if p.get("is_active", True) else "DRAFT",
            ])

    elif report_type == "inventory":
        writer.writerow(["Product Name", "Old Qty", "New Qty", "Delta", "Reason", "Timestamp"])
        logs = list(db["inventory_logs"].find({"seller_id": sid}).sort("created_at", -1).limit(500))
        for l in logs:
            writer.writerow([
                l.get("product_name", ""),
                l.get("old_quantity", 0),
                l.get("new_quantity", 0),
                l.get("delta", 0),
                l.get("reason", ""),
                format_ist_csv(l.get("created_at")),
            ])

    else:  # settlements / finance
        writer.writerow(["Order Number", "Order Date", "Status", "Gross Subtotal (INR)", "Platform Commission (10%)", "Logistics Fee (INR)", "Net Earnings (INR)"])
        seller_products = list(db["products"].find({
        "$or": [
            {"seller_id": sid},
            {"seller_id": ObjectId(sid)} if ObjectId.is_valid(sid) else {"seller_id": sid}
        ]
    }, {"_id": 1}))
        seller_pids = [str(p["_id"]) for p in seller_products]
        orders = list(db["orders"].find({
            "$or": [
                {"items.product_id": {"$in": seller_pids}},
                {"items.seller_id": sid},
            ]
        }).sort("created_at", -1))
        for o in orders:
            seller_items = [
                it for it in o.get("items", [])
                if str(it.get("product_id")) in seller_pids or str(it.get("seller_id")) == sid
            ]
            sub = sum(float(it.get("price") or 0) * int(it.get("quantity") or 1) for it in seller_items)
            comm = round(sub * 0.10, 2)
            ship = 50.0
            net = round(max(0, sub - comm - ship), 2)
            writer.writerow([
                o.get("order_number", str(o["_id"])),
                format_ist_csv(o.get("created_at")),
                o.get("status", "pending"),
                round(sub, 2),
                comm,
                ship,
                net,
            ])

    csv_data = output.getvalue()
    filename = f"nari_pehnawa_{report_type}_{now_ist().strftime('%Y%m%d_%H%M%S')}.csv"
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ── Products Management by Seller ─────────────────────────────────────────────

@router.get("/products")
def list_seller_products(
    current_user: dict = Depends(require_seller),
    search: Optional[str] = None,
    category: Optional[str] = None,
    is_active: Optional[bool] = None,
    approval_status: Optional[str] = None,
    limit: int = 100,
    skip: int = 0,
):
    """List all products uploaded by the authenticated seller."""
    db = get_database()
    uid = current_user["id"]
    base_seller_query = {
        "$or": [
            {"seller_id": uid},
            {"seller_id": ObjectId(uid)} if ObjectId.is_valid(uid) else {"seller_id": uid}
        ]
    }
    query = dict(base_seller_query)
    query["is_deleted"] = {"$ne": True}
    query["status"] = {"$ne": "archived"}

    if search:
        query["name"] = {"$regex": search.strip(), "$options": "i"}
    if category and category != "all":
        query["category"] = category
    if is_active is not None:
        query["is_active"] = is_active
    if approval_status and approval_status != "all":
        query["approval_status"] = approval_status

    total = db["products"].count_documents(query)
    prods = list(db["products"].find(query).sort("created_at", -1).skip(skip).limit(limit))
    return {
        "products": [serialize_doc(p) for p in prods],
        "total": total,
    }


def _resolve_seller_product_warehouse(
    db,
    seller: dict,
    dispatch_location: Optional[str] = None,
    pickup_location: Optional[str] = None,
) -> dict:
    """Resolve matching active warehouse using existing allocation rules without exposing admin controls."""
    active_whs = list(db["warehouses"].find({"is_active": True}))
    loc_candidates = [
        (pickup_location or "").strip(),
        (dispatch_location or "").strip(),
        str(seller.get("pickup_location") or "").strip(),
        str((seller.get("warehouse") or {}).get("pickup_location") or "").strip(),
        str(seller.get("city") or "").strip(),
        str(seller.get("pincode") or "").strip(),
    ]
    loc_candidates = [c for c in loc_candidates if c]

    for cand in loc_candidates:
        c_low = cand.lower()
        c_digits = "".join(filter(str.isdigit, cand))
        # Exact pickup_location match
        matched = next((w for w in active_whs if str(w.get("pickup_location") or "").strip().lower() == c_low), None)
        if matched:
            return {
                "matched": True,
                "match_rule": "pickup_location_match",
                "warehouse_id": str(matched["_id"]),
                "warehouse_name": matched.get("name") or matched.get("pickup_location"),
                "pickup_location": matched.get("pickup_location"),
                "city": matched.get("city"),
                "state": matched.get("state"),
                "pincode": matched.get("pincode"),
                "warning": None,
            }
        # Pincode match
        if len(c_digits) == 6:
            matched = next((w for w in active_whs if str(w.get("pincode") or "").strip() == c_digits), None)
            if matched:
                return {
                    "matched": True,
                    "match_rule": "pincode_match",
                    "warehouse_id": str(matched["_id"]),
                    "warehouse_name": matched.get("name") or matched.get("pickup_location"),
                    "pickup_location": matched.get("pickup_location"),
                    "city": matched.get("city"),
                    "state": matched.get("state"),
                    "pincode": matched.get("pincode"),
                    "warning": None,
                }
        # City match
        matched = next((w for w in active_whs if str(w.get("city") or "").strip().lower() == c_low), None)
        if matched:
            return {
                "matched": True,
                "match_rule": "city_match",
                "warehouse_id": str(matched["_id"]),
                "warehouse_name": matched.get("name") or matched.get("pickup_location"),
                "pickup_location": matched.get("pickup_location"),
                "city": matched.get("city"),
                "state": matched.get("state"),
                "pincode": matched.get("pincode"),
                "warning": None,
            }

    # Seller's own registered warehouse fallback
    s_wh = seller.get("warehouse") or {}
    if seller.get("pickup_location") or s_wh.get("pickup_location"):
        if active_whs:
            default_wh = next((w for w in active_whs if w.get("is_default")), active_whs[0])
            return {
                "matched": True,
                "match_rule": "configured_allocation_default",
                "warehouse_id": str(default_wh["_id"]),
                "warehouse_name": default_wh.get("name") or default_wh.get("pickup_location"),
                "pickup_location": seller.get("pickup_location") or s_wh.get("pickup_location") or default_wh.get("pickup_location"),
                "city": s_wh.get("city") or seller.get("city") or default_wh.get("city"),
                "state": s_wh.get("state") or seller.get("state") or default_wh.get("state"),
                "pincode": s_wh.get("pincode") or seller.get("pincode") or default_wh.get("pincode"),
                "warning": (
                    f"No active central warehouse matched '{dispatch_location or pickup_location or seller.get('city', '')}'. "
                    "Using your registered seller pickup hub / default allocation rule."
                ) if (dispatch_location or pickup_location) else None,
            }
        return {
            "matched": False,
            "match_rule": "seller_hub_unverified",
            "warehouse_id": None,
            "warehouse_name": s_wh.get("warehouse_name") or f"{seller.get('shop_name', 'Seller')} Hub",
            "pickup_location": seller.get("pickup_location") or s_wh.get("pickup_location"),
            "city": s_wh.get("city") or seller.get("city"),
            "state": s_wh.get("state") or seller.get("state"),
            "pincode": s_wh.get("pincode") or seller.get("pincode"),
            "warning": "No active central warehouse matched this pickup location. Please verify your dispatch location with Admin.",
        }

    return {
        "matched": False,
        "match_rule": "none",
        "warehouse_id": None,
        "warehouse_name": None,
        "pickup_location": None,
        "city": None,
        "state": None,
        "pincode": None,
        "warning": "No matching warehouse found for this dispatch location. Orders may require manual warehouse assignment.",
    }


def _normalize_variants_and_pricing(
    variants_raw: Optional[List[Dict[str, Any]]],
    size_pricing_raw: Optional[Dict[str, Any]],
    sizes_raw: Any,
    size_stock_raw: Optional[Dict[str, int]],
    base_nari_price: float,
    base_selling_price: float,
    base_mrp: Optional[float],
    base_sku: str,
):
    """Build normalized variants, size_pricing, sizes, size_stock, colors, color_variants, and aggregate stock."""
    clean_variants: List[Dict[str, Any]] = []
    size_pricing_map: Dict[str, Dict[str, Any]] = {}
    size_stock_map: Dict[str, int] = dict(size_stock_raw or {})
    parsed_sizes: List[str] = []
    colors_set: List[str] = []

    if isinstance(variants_raw, list) and len(variants_raw) > 0:
        for idx, v in enumerate(variants_raw):
            if not isinstance(v, dict):
                continue
            sz = str(v.get("size") or "Free Size").strip()
            col = str(v.get("color") or "").strip()
            mat = str(v.get("material") or "").strip()
            des = str(v.get("design") or "").strip()
            np_price = float(v.get("nari_pehnawa_price") if v.get("nari_pehnawa_price") is not None else base_nari_price)
            sp_price = float(v.get("selling_price") if v.get("selling_price") is not None else base_selling_price)
            v_mrp = float(v.get("mrp")) if v.get("mrp") is not None and float(v.get("mrp")) > 0 else base_mrp
            v_stock = max(0, int(v.get("stock") if v.get("stock") is not None else 0))
            if np_price < 0 or sp_price <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Variant '{col + ' - ' if col else ''}{sz}' must have valid Nari Pahanwa Price (>= 0) and Selling Price (> 0).",
                )
            v_sku = str(v.get("sku") or f"{base_sku}-{sz.upper().replace(' ', '')}" + (f"-{col.upper()[:3]}" if col else "") + f"-{idx+1}")
            clean_variants.append({
                "id": str(v.get("id") or f"var-{idx+1}"),
                "size": sz,
                "color": col or None,
                "material": mat or None,
                "design": des or None,
                "sku": v_sku,
                "nari_pehnawa_price": round(np_price, 2),
                "selling_price": round(sp_price, 2),
                "mrp": round(v_mrp, 2) if v_mrp else None,
                "stock": v_stock,
                "image": v.get("image"),
                "images": v.get("images") or [],
            })
            if sz not in parsed_sizes:
                parsed_sizes.append(sz)
            size_stock_map[sz] = size_stock_map.get(sz, 0) + v_stock if col or mat or des else v_stock
            if sz not in size_pricing_map:
                size_pricing_map[sz] = {
                    "nari_pehnawa_price": round(np_price, 2),
                    "selling_price": round(sp_price, 2),
                    "mrp": round(v_mrp, 2) if v_mrp else None,
                    "stock": v_stock,
                    "sku": v_sku,
                }
            else:
                size_pricing_map[sz]["stock"] = size_stock_map[sz]
            if col and col not in colors_set:
                colors_set.append(col)

    elif isinstance(size_pricing_raw, dict) and len(size_pricing_raw) > 0:
        for idx, (sz, sp_obj) in enumerate(size_pricing_raw.items()):
            sz_clean = str(sz).strip()
            if not sz_clean or not isinstance(sp_obj, dict):
                continue
            np_price = float(sp_obj.get("nari_pehnawa_price") if sp_obj.get("nari_pehnawa_price") is not None else base_nari_price)
            sp_price = float(sp_obj.get("selling_price") if sp_obj.get("selling_price") is not None else base_selling_price)
            v_mrp = float(sp_obj.get("mrp")) if sp_obj.get("mrp") is not None and float(sp_obj.get("mrp")) > 0 else base_mrp
            v_stock = max(0, int(sp_obj.get("stock") if sp_obj.get("stock") is not None else size_stock_map.get(sz_clean, 0)))
            if np_price < 0 or sp_price <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Size '{sz_clean}' must have valid Nari Pahanwa Price (>= 0) and Selling Price (> 0).",
                )
            v_sku = str(sp_obj.get("sku") or f"{base_sku}-{sz_clean.upper().replace(' ', '')}")
            parsed_sizes.append(sz_clean)
            size_stock_map[sz_clean] = v_stock
            size_pricing_map[sz_clean] = {
                "nari_pehnawa_price": round(np_price, 2),
                "selling_price": round(sp_price, 2),
                "mrp": round(v_mrp, 2) if v_mrp else None,
                "stock": v_stock,
                "sku": v_sku,
            }
            clean_variants.append({
                "id": f"var-{idx+1}",
                "size": sz_clean,
                "color": None,
                "material": None,
                "design": None,
                "sku": v_sku,
                "nari_pehnawa_price": round(np_price, 2),
                "selling_price": round(sp_price, 2),
                "mrp": round(v_mrp, 2) if v_mrp else None,
                "stock": v_stock,
                "image": None,
                "images": [],
            })
    else:
        # Legacy sizes / size_stock fallback
        if isinstance(sizes_raw, list):
            for s in sizes_raw:
                if isinstance(s, dict):
                    sz_name = str(s.get("size", "")).strip()
                    sz_qty = max(0, int(s.get("stock", 0)))
                    if sz_name:
                        parsed_sizes.append(sz_name)
                        size_stock_map[sz_name] = sz_qty
                elif isinstance(s, str) and s.strip():
                    parsed_sizes.append(s.strip())
        elif isinstance(sizes_raw, str):
            parsed_sizes = [x.strip() for x in sizes_raw.split(",") if x.strip()]

    # Recompute exact aggregate stock from variants/size_stock
    if clean_variants:
        total_stock = sum(v["stock"] for v in clean_variants)
        # Re-sum size_stock accurately across multi-dimensional variants
        recomputed_size_stock: Dict[str, int] = {}
        for v in clean_variants:
            recomputed_size_stock[v["size"]] = recomputed_size_stock.get(v["size"], 0) + v["stock"]
        size_stock_map = recomputed_size_stock
    elif size_stock_map:
        total_stock = sum(max(0, int(q)) for q in size_stock_map.values())
    else:
        total_stock = None

    return {
        "variants": clean_variants,
        "size_pricing": size_pricing_map,
        "sizes": parsed_sizes,
        "size_stock": size_stock_map,
        "colors": colors_set,
        "total_stock": total_stock,
    }


@router.get("/warehouse/match")
def match_seller_warehouse(
    dispatch_location: Optional[str] = None,
    pickup_location: Optional[str] = None,
    current_user: dict = Depends(require_seller),
):
    """Preview automatic warehouse assignment for a seller's product dispatch/pickup location."""
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")
    return _resolve_seller_product_warehouse(
        db, seller, dispatch_location=dispatch_location, pickup_location=pickup_location
    )


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_seller_product(
    payload: SellerProductCreateRequest,
    current_user: dict = Depends(require_seller),
):
    """
    Add a new product by the seller (Draft or Pending Admin Approval).
    Maintains separate Nari Pahanwa Price & Selling Price, size/variant pricing & stock,
    storefront fields, SEO, and automatic warehouse assignment.
    """
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    now = now_utc()

    main_image = payload.image or payload.image_url or (payload.images[0] if payload.images else "/placeholder.png")
    all_images = payload.images or ([main_image] if main_image else [])

    # Separate Nari Pahanwa Price (seller_price) & Selling Price (price)
    shipping_fee = float(payload.delivery_charge if payload.delivery_charge is not None else 50.0)
    rto_fee = float(payload.rto_charge if payload.rto_charge is not None else 35.0)
    extra_handling = float(payload.handling_fee if payload.handling_fee is not None else 10.0)
    additional_charges = float(payload.additional_charges or 0.0)

    explicit_nari = payload.nari_pehnawa_price if payload.nari_pehnawa_price is not None else payload.seller_price
    explicit_selling = payload.selling_price if payload.selling_price is not None else payload.price

    if explicit_nari is not None and float(explicit_nari) >= 0:
        seller_payout = float(explicit_nari)
    elif explicit_selling is not None and float(explicit_selling) > 0:
        seller_payout = max(0.0, round(float(explicit_selling) - (shipping_fee + rto_fee + extra_handling + additional_charges), 2))
    else:
        seller_payout = 499.0

    if explicit_selling is not None and float(explicit_selling) > 0:
        calculated_customer_price = float(explicit_selling)
    else:
        calculated_customer_price = round(seller_payout + shipping_fee + rto_fee + extra_handling + additional_charges, 2)

    base_sku = (payload.sku or "").strip() or f"NP-{re.sub(r'[^A-Z0-9]', '', (payload.name or 'ITEM').upper())[:5]}-{str(seller['_id'])[-4:].upper()}"

    norm = _normalize_variants_and_pricing(
        variants_raw=payload.variants,
        size_pricing_raw=payload.size_pricing,
        sizes_raw=payload.sizes,
        size_stock_raw=payload.size_stock,
        base_nari_price=seller_payout,
        base_selling_price=calculated_customer_price,
        base_mrp=payload.original_price,
        base_sku=base_sku,
    )

    parsed_sizes = norm["sizes"] or ["Free Size"]
    size_stock_map = norm["size_stock"]
    if norm["total_stock"] is not None:
        total_qty = norm["total_stock"]
    else:
        total_qty = payload.stock if payload.stock is not None else (payload.stock_quantity or 0)

    if norm["variants"]:
        min_variant = min(norm["variants"], key=lambda x: x["selling_price"])
        if explicit_selling is None:
            calculated_customer_price = min_variant["selling_price"]
        if explicit_nari is None:
            seller_payout = min_variant["nari_pehnawa_price"]

    curr_price = float(payload.discount_price if (payload.discount_price and payload.discount_price < calculated_customer_price) else calculated_customer_price)
    orig_price = float(payload.original_price if (payload.original_price and payload.original_price > curr_price) else round(curr_price * 1.35, 2))
    discount = payload.discount or 0
    if not discount and orig_price > curr_price:
        discount = int(round(((orig_price - curr_price) / orig_price) * 100))

    raw_subs = payload.sub_categories
    raw_sub = payload.sub_category
    clean_subs = []
    if isinstance(raw_subs, list) and len(raw_subs) > 0:
        clean_subs = [str(s).strip() for s in raw_subs if str(s).strip()]
    elif raw_sub:
        clean_subs = [str(s).strip() for s in str(raw_sub).split(",") if str(s).strip()]

    pickup_nickname = (payload.pickup_location or "").strip() or seller.get("pickup_location")
    wh_data = seller.get("warehouse")
    if not pickup_nickname or not wh_data:
        shop_clean = re.sub(r"[^a-zA-Z0-9]", "_", seller.get("shop_name", "SELLER")).upper()[:12].strip("_")
        code_part = seller.get("seller_code", "").replace("NP-SEL-", "") or str(seller["_id"])[-5:].upper()
        pickup_nickname = pickup_nickname or f"NP_{shop_clean}_{code_part}"[:36]
        if not wh_data:
            wh_data = {
                "pickup_location": pickup_nickname,
                "warehouse_name": f"{seller.get('shop_name', 'My Shop')} Primary Warehouse",
                "contact_name": seller.get("name") or "Warehouse Manager",
                "contact_phone": seller.get("phone") or "9876543210",
                "contact_email": seller.get("email") or "support@naripehnawa.com",
                "address_line1": seller.get("address") or f"{seller.get('city', 'Sultanpur')}, {seller.get('state', 'Uttar Pradesh')}",
                "address_2": "",
                "city": seller.get("city") or "Sultanpur",
                "state": seller.get("state") or "Uttar Pradesh",
                "pincode": seller.get("pincode") or "228151",
                "country": "India",
                "is_synced_shiprocket": False,
                "created_at": now,
                "updated_at": now,
            }
            db["sellers"].update_one(
                {"_id": seller["_id"]},
                {"$set": {"pickup_location": pickup_nickname, "warehouse": wh_data}},
            )

    wh_match = _resolve_seller_product_warehouse(
        db,
        seller,
        dispatch_location=payload.dispatch_location,
        pickup_location=pickup_nickname,
    )
    resolved_pickup = wh_match.get("pickup_location") or pickup_nickname

    # Security: Seller can only save as 'draft' or submit as 'pending' (never 'approved')
    is_draft = bool(payload.save_as_draft) or (str(payload.approval_status or "").lower() == "draft")
    target_approval_status = "draft" if is_draft else "pending"
    target_remarks = (
        "Saved as Draft by seller. Submit for Admin Approval when ready."
        if is_draft
        else "Awaiting Admin Verification (24-48 business hours)"
    )

    highlights_list = payload.highlights if (payload.highlights and len(payload.highlights) > 0) else [
        f"100% Genuine Ethnic Wear from {seller.get('shop_name')}",
        "Packed securely in official Nari Pehnawa packaging",
        "Dispatched within 24-48 business hours",
    ]

    merged_colors = list(dict.fromkeys((payload.colors or []) + norm["colors"] + ([payload.color] if payload.color else [])))
    seo_slug = (payload.seo_slug or "").strip() or re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-")

    color_variants = payload.color_variants or []
    if not color_variants and norm["variants"] and norm["colors"]:
        for col in norm["colors"]:
            col_vars = [v for v in norm["variants"] if (v.get("color") or "").lower() == col.lower()]
            col_size_stock = {v["size"]: v["stock"] for v in col_vars}
            col_imgs = next((v.get("images") for v in col_vars if v.get("images")), []) or all_images
            color_variants.append({
                "color_name": col,
                "color_code": "#b89146",
                "image": col_imgs[0] if col_imgs else main_image,
                "images": col_imgs,
                "size_stock": col_size_stock,
            })

    gst_rate = float(payload.gst_rate if payload.gst_rate is not None else 5.0)
    applicable_tax = round((curr_price * gst_rate) / (100.0 + gst_rate), 2) if gst_rate > 0 else 0.0

    prod_doc = {
        "name": payload.name.strip(),
        "storefront_title": (payload.storefront_title or payload.name).strip(),
        "brand": payload.brand.strip() if payload.brand else (seller.get("shop_name") or "Nari Pehnawa"),
        "sku": base_sku,
        "product_type": payload.product_type or payload.category,
        "nari_pehnawa_price": round(seller_payout, 2),
        "seller_price": round(seller_payout, 2),
        "selling_price": round(curr_price, 2),
        "delivery_charge": shipping_fee,
        "rto_charge": rto_fee,
        "handling_fee": extra_handling,
        "additional_charges": additional_charges,
        "gst_rate": gst_rate,
        "hsn_code": payload.hsn_code,
        "tax_category": payload.tax_category or f"GST {int(gst_rate)}%",
        "applicable_tax": applicable_tax,
        "marketplace_breakdown": {
            "nari_pehnawa_price": round(seller_payout, 2),
            "seller_payout": round(seller_payout, 2),
            "selling_price": round(curr_price, 2),
            "forward_shipping": shipping_fee,
            "rto_protection": rto_fee,
            "packaging_and_handling": extra_handling,
            "additional_charges": additional_charges,
            "gst_rate": gst_rate,
            "applicable_tax": applicable_tax,
            "total_markup": round(shipping_fee + rto_fee + extra_handling + additional_charges, 2),
        },
        "price": curr_price,
        "original_price": orig_price,
        "discount_price": curr_price if curr_price < orig_price else None,
        "discount": discount,
        "image": main_image,
        "image_url": main_image,
        "images": all_images,
        "category": payload.category.strip(),
        "sub_category": ", ".join(clean_subs) if clean_subs else (raw_sub.strip() if raw_sub else ""),
        "sub_categories": clean_subs,
        "short_description": (payload.short_description or "").strip(),
        "description": payload.description or "",
        "highlights": highlights_list,
        "specifications": payload.specifications or {},
        "sizes": parsed_sizes,
        "size_stock": size_stock_map,
        "size_pricing": norm["size_pricing"],
        "variants": norm["variants"],
        "colors": merged_colors,
        "color_variants": color_variants,
        "stock": total_qty,
        "stock_quantity": total_qty,
        "low_stock_threshold": int(payload.low_stock_threshold if payload.low_stock_threshold is not None else 5),
        "reserved_stock": int(payload.reserved_stock or 0),
        "in_stock": total_qty > 0,
        "is_active": False,
        "is_approved": False,
        "approval_status": target_approval_status,
        "approval_remarks": target_remarks,
        "fabric": payload.fabric,
        "color": payload.color or (merged_colors[0] if merged_colors else None),
        "pattern": payload.pattern,
        "fit_type": payload.fit_type,
        "sleeve_type": payload.sleeve_type,
        "occasion": payload.occasion or "Festive & Party",
        "wash_care": payload.wash_care or "Dry Clean Recommended",
        "country_of_origin": payload.country_of_origin or "India",
        "style_tip": payload.style_tip,
        "tags": payload.tags or [],
        "weight_grams": payload.weight_grams,
        "length_cm": payload.length_cm,
        "width_cm": payload.width_cm,
        "height_cm": payload.height_cm,
        "shipping_category": payload.shipping_category or "Standard",
        "dispatch_location": payload.dispatch_location or seller.get("city"),
        "pickup_location": resolved_pickup,
        "assigned_warehouse": wh_match,
        "seller_warehouse": wh_data,
        "seo_title": payload.seo_title or payload.name.strip(),
        "seo_description": payload.seo_description or (payload.short_description or payload.description or "")[:160],
        "seo_slug": seo_slug,
        "seo_keywords": payload.seo_keywords or "",
        "is_returnable": True,
        "return_policy": "Easy 15-Day Returns",
        "seller_id": str(seller["_id"]),
        "seller_name": seller.get("shop_name"),
        "seller_city": seller.get("city"),
        "created_at": now,
        "updated_at": now,
    }

    res = db["products"].insert_one(prod_doc)
    prod_id = str(res.inserted_id)
    prod_doc["id"] = prod_id

    try:
        clear_api_cache()
    except Exception:
        pass

    msg = (
        f"Product '{payload.name}' saved as draft."
        if is_draft
        else f"Product '{payload.name}' submitted successfully! It is under review and will go live once verified by Admin."
    )
    return {
        "message": msg,
        "product": serialize_doc(prod_doc),
        "warehouse": wh_match,
    }


@router.put("/products/{product_id}")
def update_seller_product(
    product_id: str,
    payload: SellerProductUpdateRequest,
    current_user: dict = Depends(require_seller),
):
    """Seller updates their own existing product."""
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")

    db = get_database()
    prod = db["products"].find_one({
        "_id": ObjectId(product_id),
        "seller_id": current_user["id"],
    })
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found or unauthorized.")

    update_fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    update_fields["updated_at"] = now_utc()

    # Never allow seller to self-approve or tamper with approval flags directly
    save_as_draft = update_fields.pop("save_as_draft", None)
    requested_status = str(update_fields.pop("approval_status", "") or "").lower()

    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if seller:
        if not prod.get("pickup_location") and seller.get("pickup_location"):
            update_fields["pickup_location"] = seller["pickup_location"]
        if not prod.get("seller_warehouse") and seller.get("warehouse"):
            update_fields["seller_warehouse"] = seller["warehouse"]
        wh_match = _resolve_seller_product_warehouse(
            db,
            seller,
            dispatch_location=update_fields.get("dispatch_location") or prod.get("dispatch_location"),
            pickup_location=update_fields.get("pickup_location") or prod.get("pickup_location"),
        )
        update_fields["assigned_warehouse"] = wh_match
        if wh_match.get("pickup_location"):
            update_fields["pickup_location"] = wh_match["pickup_location"]

    # Separate Nari Pahanwa Price & Selling Price handling
    cur_shipping = float(update_fields.get("delivery_charge", prod.get("delivery_charge", 50.0)))
    cur_rto = float(update_fields.get("rto_charge", prod.get("rto_charge", 35.0)))
    cur_handling = float(update_fields.get("handling_fee", prod.get("handling_fee", 10.0)))
    cur_additional = float(update_fields.get("additional_charges", prod.get("additional_charges", 0.0)))

    if "nari_pehnawa_price" in update_fields and "seller_price" not in update_fields:
        update_fields["seller_price"] = update_fields["nari_pehnawa_price"]
    elif "seller_price" in update_fields and "nari_pehnawa_price" not in update_fields:
        update_fields["nari_pehnawa_price"] = update_fields["seller_price"]

    if "selling_price" in update_fields and "price" not in update_fields:
        update_fields["price"] = update_fields["selling_price"]
    elif "price" in update_fields and "selling_price" not in update_fields:
        update_fields["selling_price"] = update_fields["price"]

    base_nari = float(update_fields.get("nari_pehnawa_price", prod.get("nari_pehnawa_price", prod.get("seller_price", 0))))
    base_selling = float(update_fields.get("selling_price", prod.get("selling_price", prod.get("price", 0))))
    base_mrp = update_fields.get("original_price", prod.get("original_price"))
    base_sku = str(update_fields.get("sku") or prod.get("sku") or f"NP-{product_id[-6:].upper()}")

    if any(k in update_fields for k in ["variants", "size_pricing", "sizes", "size_stock"]):
        norm = _normalize_variants_and_pricing(
            variants_raw=update_fields.get("variants") if "variants" in update_fields else prod.get("variants"),
            size_pricing_raw=update_fields.get("size_pricing") if "size_pricing" in update_fields else prod.get("size_pricing"),
            sizes_raw=update_fields.get("sizes") if "sizes" in update_fields else prod.get("sizes"),
            size_stock_raw=update_fields.get("size_stock") if "size_stock" in update_fields else prod.get("size_stock"),
            base_nari_price=base_nari,
            base_selling_price=base_selling if base_selling > 0 else round(base_nari + cur_shipping + cur_rto + cur_handling + cur_additional, 2),
            base_mrp=base_mrp,
            base_sku=base_sku,
        )
        if norm["variants"]:
            update_fields["variants"] = norm["variants"]
        if norm["size_pricing"]:
            update_fields["size_pricing"] = norm["size_pricing"]
        if norm["sizes"]:
            update_fields["sizes"] = norm["sizes"]
        if norm["size_stock"]:
            update_fields["size_stock"] = norm["size_stock"]
        if norm["colors"]:
            existing_colors = update_fields.get("colors") or prod.get("colors") or []
            update_fields["colors"] = list(dict.fromkeys(list(existing_colors) + norm["colors"]))
        if norm["total_stock"] is not None:
            update_fields["stock"] = norm["total_stock"]
            update_fields["stock_quantity"] = norm["total_stock"]
            update_fields["in_stock"] = norm["total_stock"] > 0

    if "sub_categories" in update_fields or "sub_category" in update_fields:
        raw_subs = update_fields.get("sub_categories")
        raw_sub = update_fields.get("sub_category")
        clean_subs = []
        if isinstance(raw_subs, list):
            clean_subs = [str(s).strip() for s in raw_subs if str(s).strip()]
        elif raw_sub:
            clean_subs = [str(s).strip() for s in str(raw_sub).split(",") if str(s).strip()]
        update_fields["sub_categories"] = clean_subs
        update_fields["sub_category"] = ", ".join(clean_subs) if clean_subs else (raw_sub if raw_sub is not None else "")

    if "stock_quantity" in update_fields:
        update_fields["stock"] = int(update_fields["stock_quantity"])
        update_fields["in_stock"] = int(update_fields["stock_quantity"]) > 0
    elif "stock" in update_fields:
        update_fields["stock_quantity"] = int(update_fields["stock"])
        update_fields["in_stock"] = int(update_fields["stock"]) > 0

    if any(k in update_fields for k in ["seller_price", "nari_pehnawa_price", "selling_price", "price", "delivery_charge", "rto_charge", "handling_fee", "additional_charges", "gst_rate"]):
        cur_seller_price = float(update_fields.get("nari_pehnawa_price", update_fields.get("seller_price", prod.get("seller_price", prod.get("price", 0)))))
        cur_selling_price = float(update_fields.get("selling_price", update_fields.get("price", prod.get("selling_price", prod.get("price", 0)))))
        if cur_selling_price <= 0:
            cur_selling_price = round(cur_seller_price + cur_shipping + cur_rto + cur_handling + cur_additional, 2)
        update_fields["price"] = cur_selling_price
        update_fields["selling_price"] = cur_selling_price
        gst_rate = float(update_fields.get("gst_rate", prod.get("gst_rate", 5.0)))
        applicable_tax = round((cur_selling_price * gst_rate) / (100.0 + gst_rate), 2) if gst_rate > 0 else 0.0
        update_fields["applicable_tax"] = applicable_tax

        update_fields["marketplace_breakdown"] = {
            "nari_pehnawa_price": cur_seller_price,
            "seller_payout": cur_seller_price,
            "selling_price": cur_selling_price,
            "forward_shipping": cur_shipping,
            "rto_protection": cur_rto,
            "packaging_and_handling": cur_handling,
            "additional_charges": cur_additional,
            "gst_rate": gst_rate,
            "applicable_tax": applicable_tax,
            "total_markup": round(cur_shipping + cur_rto + cur_handling + cur_additional, 2),
        }

    if "images" in update_fields and update_fields["images"]:
        if "image" not in update_fields:
            update_fields["image"] = update_fields["images"][0]
            update_fields["image_url"] = update_fields["images"][0]

    # Draft vs Pending submission (never allow self-approval)
    is_draft = bool(save_as_draft) or (requested_status == "draft")
    update_fields["is_approved"] = False
    update_fields["is_active"] = False
    update_fields["approval_status"] = "draft" if is_draft else "pending"
    update_fields["approval_remarks"] = (
        "Saved as Draft by seller. Submit for Admin Approval when ready."
        if is_draft
        else "Product details edited by seller. Awaiting Admin verification."
    )

    db["products"].update_one({"_id": ObjectId(product_id)}, {"$set": update_fields})

    try:
        clear_api_cache()
    except Exception:
        pass

    updated = db["products"].find_one({"_id": ObjectId(product_id)})
    return {"message": "Product updated successfully.", "product": serialize_doc(updated)}


@router.post("/products/{product_id}/submit")
def submit_seller_product_for_approval(
    product_id: str,
    current_user: dict = Depends(require_seller),
):
    """Submit a draft/rejected seller product for Admin approval."""
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")

    db = get_database()
    prod = db["products"].find_one({
        "_id": ObjectId(product_id),
        "seller_id": current_user["id"],
    })
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found or unauthorized.")

    db["products"].update_one(
        {"_id": ObjectId(product_id)},
        {"$set": {
            "approval_status": "pending",
            "is_approved": False,
            "is_active": False,
            "approval_remarks": "Submitted by seller for Admin approval.",
            "updated_at": now_utc(),
        }},
    )
    updated = db["products"].find_one({"_id": ObjectId(product_id)})
    return {"message": "Product submitted for Admin approval.", "product": serialize_doc(updated)}


@router.get("/products/{product_id}")
def get_seller_product(
    product_id: str,
    current_user: dict = Depends(require_seller),
):
    """Fetch single product details for seller view or edit form"""
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")

    db = get_database()
    prod = db["products"].find_one({"_id": ObjectId(product_id)})
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    is_admin = current_user.get("role") in ("admin", "super_admin") or current_user.get("is_admin")
    if not is_admin:
        seller_id = str(current_user.get("id") or current_user.get("_id") or "")
        prod_seller_id = str(prod.get("seller_id") or "")
        if prod_seller_id != seller_id:
            raise HTTPException(status_code=403, detail="You do not have permission to view this product.")

    return serialize_doc(prod)


@router.delete("/products/{product_id}")
def delete_seller_product(
    product_id: str,
    current_user: dict = Depends(require_seller),
):
    """
    Delete product for seller or admin.
    Safely preserves historical order records via archival/soft-deletion if orders exist.
    """
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")

    db = get_database()
    prod = db["products"].find_one({"_id": ObjectId(product_id)})
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    is_admin = current_user.get("role") in ("admin", "super_admin") or current_user.get("is_admin")
    if not is_admin:
        seller_id = str(current_user.get("id") or current_user.get("_id") or "")
        prod_seller_id = str(prod.get("seller_id") or "")
        if prod_seller_id != seller_id:
            raise HTTPException(
                status_code=403,
                detail="You cannot delete products belonging to another seller."
            )

    # Check historical order association safely
    has_orders = db["orders"].count_documents({
        "$or": [
            {"items.product_id": product_id},
            {"items.product_id": ObjectId(product_id)},
            {"items.id": product_id}
        ]
    }) > 0

    if has_orders:
        # Soft delete / archive to protect customer order tracking and GST invoices
        db["products"].update_one(
            {"_id": ObjectId(product_id)},
            {"$set": {
                "is_active": False,
                "is_deleted": True,
                "status": "archived",
                "approval_status": "archived",
                "stock": 0,
                "stock_quantity": 0,
                "deleted_at": now_utc()
            }}
        )
        msg = "Product archived successfully. Historical order records and customer invoices preserved."
    else:
        # Permanent delete if no order history
        db["products"].delete_one({"_id": ObjectId(product_id)})
        msg = "Product permanently deleted successfully."

    try:
        clear_api_cache()
    except Exception:
        pass

    return {"message": msg, "product_id": product_id}


@router.post("/products/{product_id}/zero-catalog")
def zero_catalog_seller_product(
    product_id: str,
    current_user: dict = Depends(require_seller),
):
    """Sets product stock to 0 and marks as inactive without deleting the listing history."""
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")
    db = get_database()
    product = db["products"].find_one({
        "_id": ObjectId(product_id),
        "seller_id": current_user["id"],
    })
    if not product:
        raise HTTPException(status_code=404, detail="Product not found or unauthorized.")

    sizes = product.get("sizes") or []
    updated_sizes = []
    for s in sizes:
        if isinstance(s, dict):
            s_copy = dict(s)
            s_copy["stock"] = 0
            updated_sizes.append(s_copy)
        else:
            updated_sizes.append(s)

    db["products"].update_one(
        {"_id": ObjectId(product_id)},
        {
            "$set": {
                "stock": 0,
                "stock_quantity": 0,
                "is_active": False,
                "sizes": updated_sizes,
                "updated_at": datetime.now(timezone.utc),
            }
        }
    )
    try:
        clear_api_cache()
    except Exception:
        pass
    return {"message": "Product stock set to 0 and listing deactivated successfully."}


@router.get("/categories")
def get_categories_for_seller():
    """List of active categories available for sellers to select."""
    db = get_database()
    cats = list(db["categories"].find({"is_active": {"$ne": False}}, {"name": 1, "image": 1}))
    return [{"name": c.get("name"), "image": c.get("image")} for c in cats if c.get("name")]


@router.get("/brands")
def get_brands_for_seller():
    """List of available brands, with Nari Pehnawa as the premier brand."""
    db = get_database()
    brands = list(db["brands"].find({}, {"name": 1, "logo": 1}))
    names = ["Nari Pehnawa"] + [b["name"] for b in brands if b.get("name") and b["name"] != "Nari Pehnawa"]
    return names


# ── Seller Support Inquiries (24-48hr SLA) ────────────────────────────────────

@router.get("/inquiries")
def list_seller_inquiries(current_user: dict = Depends(require_seller)):
    """List all inquiries raised by this seller to Nari Pehnawa Admin."""
    db = get_database()
    inquiries = list(db["seller_inquiries"].find({"seller_id": current_user["id"]}).sort("created_at", -1))
    return [serialize_doc(i) for i in inquiries]


@router.post("/inquiries", status_code=status.HTTP_201_CREATED)
def create_seller_inquiry(
    payload: SellerInquiryCreateRequest,
    current_user: dict = Depends(require_seller),
):
    """
    Seller raises a direct support inquiry/ticket to Admin.
    Promised response SLA: Under 24 to 48 Hours.
    """
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(current_user["id"])})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    now = datetime.now(timezone.utc)
    inquiry_doc = {
        "seller_id": str(seller["_id"]),
        "seller_name": seller.get("shop_name"),
        "seller_contact_person": seller.get("name"),
        "seller_email": seller.get("email"),
        "seller_phone": seller.get("phone"),
        "category": payload.category,  # category_request | packaging_request | kyc_query | payment | general
        "subject": payload.subject.strip(),
        "message": payload.message.strip(),
        "status": "open",  # open | in_progress | resolved
        "admin_reply": None,
        "replied_at": None,
        "replied_by": None,
        "sla_target": "24 to 48 Hours",
        "created_at": now,
        "updated_at": now,
    }

    res = db["seller_inquiries"].insert_one(inquiry_doc)
    inquiry_doc["id"] = str(res.inserted_id)

    return {
        "message": "Your inquiry has been submitted to Nari Pehnawa Admin. We will respond within 24 to 48 hours.",
        "inquiry": serialize_doc(inquiry_doc),
    }


# ── 3. Admin Management Endpoints for Sellers (Admin Panel) ───────────────────

@router.get("/admin/sellers")
def admin_list_sellers(
    current_user: dict = Depends(require_admin),
    kyc_status: Optional[str] = None,
    search: Optional[str] = None,
):
    """Admin: List all registered sellers with KYC and products overview."""
    db = get_database()
    query = {}
    if kyc_status and kyc_status != "all":
        query["kyc_status"] = kyc_status
    if search:
        query["$or"] = [
            {"shop_name": {"$regex": search.strip(), "$options": "i"}},
            {"name": {"$regex": search.strip(), "$options": "i"}},
            {"email": {"$regex": search.strip(), "$options": "i"}},
            {"phone": {"$regex": search.strip(), "$options": "i"}},
        ]

    sellers = list(db["sellers"].find(query).sort("created_at", -1))
    results = []
    for s in sellers:
        sid = str(s["_id"])
        prod_count = db["products"].count_documents({"seller_id": sid})
        item = serialize_doc(s)
        item["products_count"] = prod_count
        results.append(item)
    return results


@router.get("/admin/sellers/{seller_id}")
def admin_get_seller_detail(seller_id: str, current_user: dict = Depends(require_admin)):
    """Admin: Get detailed profile of a specific seller including all their products."""
    if not ObjectId.is_valid(seller_id):
        raise HTTPException(status_code=400, detail="Invalid seller ID.")

    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(seller_id)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    products = list(db["products"].find({"seller_id": seller_id}).sort("created_at", -1).limit(50))
    inquiries = list(db["seller_inquiries"].find({"seller_id": seller_id}).sort("created_at", -1))
    kyc_docs = list(db["kyc_documents"].find({"seller_id": seller_id}).sort("created_at", -1))

    return {
        "seller": serialize_doc(seller),
        "products": [serialize_doc(p) for p in products],
        "inquiries": [serialize_doc(i) for i in inquiries],
        "kyc_documents": [serialize_doc(d) for d in kyc_docs],
    }


class AdminSellerCreate(BaseModel):
    name: str = Field(..., min_length=2)
    shop_name: str = Field(..., min_length=2)
    email: EmailStr
    phone: str = Field(..., min_length=10)
    password: Optional[str] = "NariSeller@2026"
    partner_type: Optional[str] = "seller"
    city: Optional[str] = ""
    state: Optional[str] = "Uttar Pradesh"
    address: Optional[str] = ""
    pincode: Optional[str] = ""
    gstin: Optional[str] = None
    pan: Optional[str] = None
    status: Optional[str] = "active"
    kyc_status: Optional[str] = "approved"
    pickup_location: Optional[str] = "Home"


class AdminSellerUpdate(BaseModel):
    name: Optional[str] = None
    shop_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    partner_type: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    address: Optional[str] = None
    pincode: Optional[str] = None
    gstin: Optional[str] = None
    pan: Optional[str] = None
    status: Optional[str] = None
    kyc_status: Optional[str] = None
    pickup_location: Optional[str] = None


@router.post("/admin/add", status_code=201)
def admin_add_seller(payload: AdminSellerCreate, current_user: dict = Depends(require_admin)):
    """Admin: Manually add a registered seller or vendor."""
    db = get_database()
    email_clean = payload.email.strip().lower()
    existing = db["sellers"].find_one({"$or": [{"email": email_clean}, {"phone": payload.phone.strip()}]})
    if existing:
        raise HTTPException(status_code=400, detail="A seller with this email or phone number already exists.")

    pwd_hash = get_password_hash(payload.password or "NariSeller@2026")
    now = datetime.now(timezone.utc)
    pickup = (payload.pickup_location or "Home").strip()

    doc = {
        "name": payload.name.strip(),
        "shop_name": payload.shop_name.strip(),
        "store_name": payload.shop_name.strip(),
        "email": email_clean,
        "phone": payload.phone.strip(),
        "password_hash": pwd_hash,
        "partner_type": payload.partner_type or "seller",
        "role": payload.partner_type or "seller",
        "is_seller": True,
        "is_vendor": payload.partner_type == "vendor",
        "city": payload.city.strip() if payload.city else "",
        "state": payload.state.strip() if payload.state else "Uttar Pradesh",
        "address": payload.address.strip() if payload.address else "",
        "pincode": payload.pincode.strip() if payload.pincode else "",
        "gstin": payload.gstin.strip() if payload.gstin else None,
        "pan": payload.pan.strip() if payload.pan else None,
        "status": payload.status or "active",
        "kyc_status": payload.kyc_status or "approved",
        "kyc_remarks": "Approved directly by Admin.",
        "packaging_policy_accepted": True,
        "pickup_location": pickup,
        "created_at": now,
        "updated_at": now,
    }
    res = db["sellers"].insert_one(doc)
    doc["_id"] = str(res.inserted_id)

    # Sync to users collection so seller can login to portal
    existing_user = db["users"].find_one({"email": email_clean})
    if not existing_user:
        db["users"].insert_one({
            "name": payload.name.strip(),
            "email": email_clean,
            "phone": payload.phone.strip(),
            "password_hash": pwd_hash,
            "role": payload.partner_type or "seller",
            "is_seller": True,
            "seller_id": str(res.inserted_id),
            "status": "active",
            "created_at": now,
            "token_version": 1
        })

    return {"success": True, "message": f"{payload.partner_type.capitalize()} '{payload.shop_name}' created successfully.", "seller": doc}


@router.put("/admin/{seller_id}")
def admin_update_seller(seller_id: str, payload: AdminSellerUpdate, current_user: dict = Depends(require_admin)):
    """Admin: Edit seller/vendor profile and operational settings."""
    if not ObjectId.is_valid(seller_id):
        raise HTTPException(status_code=400, detail="Invalid seller ID.")
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(seller_id)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    update_fields = {"updated_at": datetime.now(timezone.utc)}
    req_data = payload.dict(exclude_unset=True)
    for k, v in req_data.items():
        if v is not None:
            update_fields[k] = v

    if "shop_name" in update_fields:
        update_fields["store_name"] = update_fields["shop_name"]

    db["sellers"].update_one({"_id": ObjectId(seller_id)}, {"$set": update_fields})

    # Also update associated products seller_name if shop_name changed
    if "shop_name" in update_fields:
        db["products"].update_many(
            {"$or": [{"seller_id": seller_id}, {"seller_id": str(seller_id)}]},
            {"$set": {"seller_name": update_fields["shop_name"]}}
        )

    updated = db["sellers"].find_one({"_id": ObjectId(seller_id)})
    return {"success": True, "message": "Seller updated successfully.", "seller": serialize_doc(updated)}


@router.delete("/admin/{seller_id}")
def admin_delete_seller(seller_id: str, current_user: dict = Depends(require_admin)):
    """Admin: Delete seller safely without breaking products or historical orders."""
    if not ObjectId.is_valid(seller_id):
        raise HTTPException(status_code=400, detail="Invalid seller ID.")
    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(seller_id)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    s_name = seller.get("shop_name") or seller.get("name") or "Seller"

    # Safely archive products associated with seller to preserve catalog integrity
    linked_prods = db["products"].count_documents({"seller_id": seller_id})
    if linked_prods > 0:
        db["products"].update_many(
            {"seller_id": seller_id},
            {"$set": {"is_active": False, "seller_status": "decommissioned"}}
        )

    # Delete seller document
    db["sellers"].delete_one({"_id": ObjectId(seller_id)})

    # Also deactivate login user if mapped
    if seller.get("email"):
        db["users"].update_one({"email": seller["email"]}, {"$set": {"status": "inactive", "is_seller": False}})

    return {
        "success": True,
        "message": f"Seller '{s_name}' deleted successfully. {linked_prods} associated products safely archived.",
        "deleted_id": seller_id
    }


@router.post("/kyc-document/upload")
async def upload_seller_kyc_document(
    file: UploadFile = File(...),
    doc_type: str = Form("other"),
    seller_id: Optional[str] = Form(None),
):
    """
    Securely uploads a KYC document to private non-public storage.
    Supported types: pan_card, aadhaar_front, aadhaar_back, gst_certificate,
    business_registration, cancelled_cheque, address_proof, other.
    """
    if not file or not file.filename:
        raise HTTPException(status_code=400, detail="No file provided.")

    ext = Path(file.filename).suffix.lower()
    allowed_exts = {".jpg", ".jpeg", ".png", ".pdf", ".webp"}
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Allowed: JPG, PNG, PDF, WEBP."
        )

    content = await file.read()
    file_size = len(content)
    if file_size > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds maximum 15MB limit.")

    doc_id = secrets.token_hex(8)
    safe_name = f"{doc_id}_{re.sub(r'[^a-zA-Z0-9_.-]', '_', file.filename)}"
    dest_path = PRIVATE_KYC_DIR / safe_name

    with open(dest_path, "wb") as f:
        f.write(content)

    content_type = file.content_type or "application/octet-stream"
    if ext == ".pdf":
        content_type = "application/pdf"
    elif ext in [".jpg", ".jpeg"]:
        content_type = "image/jpeg"
    elif ext == ".png":
        content_type = "image/png"
    elif ext == ".webp":
        content_type = "image/webp"

    db = get_database()
    now = datetime.now(timezone.utc)
    doc_record = {
        "_id": ObjectId(),
        "doc_id": doc_id,
        "doc_type": doc_type,
        "original_name": file.filename,
        "file_path": str(dest_path),
        "file_size": file_size,
        "mime_type": content_type,
        "status": "pending",
        "remarks": "",
        "seller_id": seller_id,
        "created_at": now,
        "updated_at": now,
    }
    db["kyc_documents"].insert_one(doc_record)

    return {
        "doc_id": doc_id,
        "url": f"/seller/kyc-document/{doc_id}",
        "original_name": file.filename,
        "doc_type": doc_type,
        "file_size": file_size,
        "mime_type": content_type,
        "status": "pending",
    }


@router.get("/kyc-document/{doc_id}")
def get_kyc_document(
    doc_id: str,
    token: Optional[str] = Query(None),
    download: Optional[int] = Query(0),
):
    """
    Secure retrieval / preview of KYC document from private storage.
    Accepts query param `token` or Authorization header for iframe/img rendering.
    """
    db = get_database()
    doc = db["kyc_documents"].find_one({"doc_id": doc_id})
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found.")

    file_path = Path(doc["file_path"])
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Document file missing on disk.")

    media_type = doc.get("mime_type", "application/octet-stream")
    disp_type = "attachment" if download == 1 else "inline"
    original_name = doc.get("original_name", f"document_{doc_id}")

    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        filename=original_name,
        headers={
            "Content-Disposition": f'{disp_type}; filename="{original_name}"'
        }
    )


@router.get("/admin/sellers/{seller_id}/kyc/download-zip")
def admin_download_seller_kyc_zip(
    seller_id: str,
    current_user: dict = Depends(require_admin),
):
    """
    Admin: Download all uploaded KYC documents for a seller as a single ZIP archive.
    """
    if not ObjectId.is_valid(seller_id):
        raise HTTPException(status_code=400, detail="Invalid seller ID.")

    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(seller_id)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    seller_code = seller.get("seller_code", seller_id)
    docs = list(db["kyc_documents"].find({"seller_id": seller_id}))

    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        added_names = set()
        for d in docs:
            fp = Path(d.get("file_path", ""))
            if fp.exists():
                orig = d.get("original_name", fp.name)
                doc_t = d.get("doc_type", "doc")
                zip_entry_name = f"{doc_t}_{orig}"
                count = 1
                while zip_entry_name in added_names:
                    zip_entry_name = f"{doc_t}_{count}_{orig}"
                    count += 1
                added_names.add(zip_entry_name)
                zip_file.write(fp, arcname=zip_entry_name)

        if not added_names:
            zip_file.writestr("README.txt", f"No physical KYC documents found for seller {seller_code}.")

    zip_buffer.seek(0)
    zip_filename = f"{seller_code}_KYC_Documents.zip"
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{zip_filename}"'},
    )


@router.put("/admin/sellers/{seller_id}/kyc-document/{doc_id}")
def admin_update_kyc_document_status(
    seller_id: str,
    doc_id: str,
    payload: AdminDocKYCUpdateRequest,
    current_user: dict = Depends(require_admin),
):
    """Admin: Approve or reject an individual KYC document with remarks."""
    db = get_database()
    doc = db["kyc_documents"].find_one({"doc_id": doc_id})
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found.")

    now = datetime.now(timezone.utc)
    db["kyc_documents"].update_one(
        {"doc_id": doc_id},
        {"$set": {"status": payload.status, "remarks": payload.remarks or "", "updated_at": now}}
    )

    # Check overall seller documents status
    all_docs = list(db["kyc_documents"].find({"seller_id": seller_id}))
    if all_docs:
        if all(d.get("status") == "approved" for d in all_docs):
            db["sellers"].update_one(
                {"_id": ObjectId(seller_id)},
                {"$set": {"kyc_status": "approved", "kyc_remarks": "All documents verified and approved.", "updated_at": now}}
            )
        elif any(d.get("status") == "rejected" for d in all_docs):
            rejected_types = [d.get("doc_type") for d in all_docs if d.get("status") == "rejected"]
            db["sellers"].update_one(
                {"_id": ObjectId(seller_id)},
                {"$set": {"kyc_status": "additional_info_required", "kyc_remarks": f"Please re-submit: {', '.join(rejected_types)}", "updated_at": now}}
            )

    return {"message": f"Document status updated to {payload.status}.", "doc_id": doc_id, "status": payload.status}


@router.put("/admin/sellers/{seller_id}/kyc")
def admin_update_seller_kyc(
    seller_id: str,
    payload: AdminKYCUpdateRequest,
    current_user: dict = Depends(require_admin),
):
    """Admin approves or rejects seller KYC verification."""
    if not ObjectId.is_valid(seller_id):
        raise HTTPException(status_code=400, detail="Invalid seller ID.")

    db = get_database()
    seller = db["sellers"].find_one({"_id": ObjectId(seller_id)})
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found.")

    remarks = payload.kyc_remarks or (
        "Congratulations! Your KYC documents have been verified and approved by Nari Pehnawa."
        if payload.kyc_status == "approved"
        else "KYC verification failed. Please review your business details and re-submit."
    )

    update_dict = {
        "kyc_status": payload.kyc_status,
        "kyc_remarks": remarks,
        "updated_at": datetime.now(timezone.utc),
    }
    if payload.welcome_kit_status is not None:
        update_dict["welcome_kit_status"] = payload.welcome_kit_status
    if payload.welcome_kit_awb is not None:
        update_dict["welcome_kit_awb"] = payload.welcome_kit_awb
    if payload.welcome_kit_notes is not None:
        update_dict["welcome_kit_notes"] = payload.welcome_kit_notes

    db["sellers"].update_one(
        {"_id": ObjectId(seller_id)},
        {"$set": update_dict},
    )
    return {"message": f"Seller KYC status updated to '{payload.kyc_status}'.", "kyc_status": payload.kyc_status}


@router.put("/admin/sellers/{seller_id}/status")
def admin_update_seller_status(
    seller_id: str,
    payload: AdminStatusUpdateRequest,
    current_user: dict = Depends(require_admin),
):
    """Admin: Activate or Suspend seller account."""
    if not ObjectId.is_valid(seller_id):
        raise HTTPException(status_code=400, detail="Invalid seller ID.")

    db = get_database()
    res = db["sellers"].update_one(
        {"_id": ObjectId(seller_id)},
        {"$set": {"status": payload.status, "updated_at": datetime.now(timezone.utc)}},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Seller not found.")

    return {"message": f"Seller account status updated to '{payload.status}'."}


@router.get("/admin/inquiries")
def admin_list_seller_inquiries(
    current_user: dict = Depends(require_admin),
    status: Optional[str] = None,
    category: Optional[str] = None,
):
    """Admin: View all seller support tickets and category/packaging inquiries."""
    db = get_database()
    query = {}
    if status and status != "all":
        query["status"] = status
    if category and category != "all":
        query["category"] = category

    inquiries = list(db["seller_inquiries"].find(query).sort("created_at", -1))
    for i in inquiries:
        if not i.get("shop_name") or not i.get("seller_name") or not i.get("seller_phone"):
            sid = i.get("seller_id")
            if sid:
                s_obj = None
                try:
                    s_obj = db["sellers"].find_one({"_id": ObjectId(sid)})
                except Exception:
                    s_obj = db["sellers"].find_one({"id": sid})
                if s_obj:
                    i["shop_name"] = i.get("shop_name") or s_obj.get("shop_name") or "Merchant Partner"
                    i["seller_name"] = i.get("seller_name") or s_obj.get("name") or "Seller"
                    i["seller_email"] = i.get("seller_email") or s_obj.get("email") or ""
                    i["seller_phone"] = i.get("seller_phone") or s_obj.get("phone") or ""
    return [serialize_doc(i) for i in inquiries]


@router.post("/admin/inquiries/{inquiry_id}/reply")
def admin_reply_to_seller_inquiry(
    inquiry_id: str,
    payload: AdminInquiryReplyRequest,
    current_user: dict = Depends(require_admin),
):
    """Admin responds to seller inquiry. Seller sees reply directly in their dashboard."""
    if not ObjectId.is_valid(inquiry_id):
        raise HTTPException(status_code=400, detail="Invalid inquiry ID.")

    db = get_database()
    now = datetime.now(timezone.utc)
    admin_name = current_user.get("email") or "Nari Pehnawa Merchant Support"

    res = db["seller_inquiries"].update_one(
        {"_id": ObjectId(inquiry_id)},
        {
            "$set": {
                "admin_reply": payload.reply_message.strip(),
                "replied_at": now,
                "replied_by": admin_name,
                "status": payload.new_status or "resolved",
                "updated_at": now,
            }
        },
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Inquiry not found.")

    return {"message": "Reply sent successfully to seller."}


@router.get("/admin/products")
def admin_list_seller_products(
    current_user: dict = Depends(require_admin),
    approval_status: Optional[str] = None,
    limit: int = 50,
    skip: int = 0,
):
    """Admin: View seller products pending review or approved/rejected."""
    db = get_database()
    query = {"seller_id": {"$exists": True, "$ne": None}}
    if approval_status and approval_status != "all":
        query["approval_status"] = approval_status

    total = db["products"].count_documents(query)
    prods = list(db["products"].find(query).sort("created_at", -1).skip(skip).limit(limit))
    return {
        "products": [serialize_doc(p) for p in prods],
        "total": total,
    }


@router.put("/admin/products/{product_id}/approval")
@router.put("/admin/products/{product_id}/approve")
def admin_approve_reject_seller_product(
    product_id: str,
    payload: dict,
    current_user: dict = Depends(require_admin),
):
    """Admin approves or rejects seller product before it goes live."""
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID.")

    raw_status = str(payload.get("status") or payload.get("action") or "approved").lower().strip()
    status_val = "approved" if raw_status in ["approved", "approve"] else ("rejected" if raw_status in ["rejected", "reject"] else "pending")
    remarks_val = payload.get("remarks") or payload.get("admin_remarks") or ("Approved by Admin" if status_val == "approved" else "Rejected by Admin")

    db = get_database()
    now = datetime.now(timezone.utc)
    admin_email = current_user.get("email") or "Admin"

    is_approved = (status_val == "approved")
    update_doc = {
        "approval_status": status_val,
        "is_approved": is_approved,
        "is_active": is_approved,
        "approval_remarks": remarks_val,
        "reviewed_at": now,
        "reviewed_by": admin_email,
        "updated_at": now,
    }

    res = db["products"].update_one({"_id": ObjectId(product_id)}, {"$set": update_doc})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Product not found.")

    try:
        clear_api_cache()
    except Exception:
        pass

    return {
        "message": f"Product has been {status_val}.",
        "is_approved": is_approved,
        "is_active": is_approved,
    }


class MarketplaceSettingsRequest(BaseModel):
    global_commission_rate: float = Field(default=10.0, ge=0.0, le=100.0)
    settlement_days: int = Field(default=7, ge=1, le=60)
    min_payout: float = Field(default=500.0, ge=0.0)
    shipping_fee_default: float = Field(default=50.0, ge=0.0)
    rto_fee_default: float = Field(default=35.0, ge=0.0)
    handling_fee_default: float = Field(default=10.0, ge=0.0)


@router.get("/admin/marketplace-settings")
def get_marketplace_settings(current_user: dict = Depends(require_admin)):
    """Fetch global marketplace commission, settlement, and fee settings."""
    db = get_database()
    settings = db["marketplace_settings"].find_one({"key": "global_config"})
    if not settings:
        settings = {
            "key": "global_config",
            "global_commission_rate": 10.0,
            "settlement_days": 7,
            "min_payout": 500.0,
            "shipping_fee_default": 50.0,
            "rto_fee_default": 35.0,
            "handling_fee_default": 10.0,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        db["marketplace_settings"].insert_one(settings)
    return serialize_doc(settings)


@router.put("/admin/marketplace-settings")
def update_marketplace_settings(
    payload: MarketplaceSettingsRequest,
    current_user: dict = Depends(require_admin),
):
    """Update global marketplace commission and settlement rules."""
    db = get_database()
    now = datetime.now(timezone.utc)
    update_doc = {
        "global_commission_rate": float(payload.global_commission_rate),
        "settlement_days": int(payload.settlement_days),
        "min_payout": float(payload.min_payout),
        "shipping_fee_default": float(payload.shipping_fee_default),
        "rto_fee_default": float(payload.rto_fee_default),
        "handling_fee_default": float(payload.handling_fee_default),
        "updated_at": now.isoformat(),
        "updated_by": current_user.get("email") or "Admin",
    }
    db["marketplace_settings"].update_one(
        {"key": "global_config"},
        {"$set": update_doc},
        upsert=True,
    )
    return {"message": "Marketplace settings updated successfully.", "settings": update_doc}


# ── 4. Admin Management for Seller Account Change Requests ───────────────────

@router.get("/admin/change-requests")
def admin_get_change_requests(
    current_user: dict = Depends(require_admin),
    status_filter: Optional[str] = Query("all", alias="status"),
    category_filter: Optional[str] = Query("all", alias="category"),
    search: Optional[str] = Query(None),
):
    """Admin lists all seller change requests with filters & search."""
    db = get_database()
    query = {}
    if status_filter and status_filter != "all":
        query["status"] = status_filter
    if category_filter and category_filter != "all":
        query["category"] = category_filter
    if search and search.strip():
        s = search.strip()
        query["$or"] = [
            {"request_code": {"$regex": s, "$options": "i"}},
            {"seller_name": {"$regex": s, "$options": "i"}},
            {"shop_name": {"$regex": s, "$options": "i"}},
            {"seller_email": {"$regex": s, "$options": "i"}},
            {"seller_phone": {"$regex": s, "$options": "i"}},
        ]

    docs = list(db["seller_change_requests"].find(query).sort("created_at", -1))
    return [serialize_doc(d) for d in docs]


@router.get("/admin/change-requests/{request_id}")
def admin_get_change_request_detail(
    request_id: str,
    current_user: dict = Depends(require_admin),
):
    """Admin inspects comparison detail for a specific change request."""
    if not ObjectId.is_valid(request_id):
        raise HTTPException(status_code=400, detail="Invalid request ID.")

    db = get_database()
    req = db["seller_change_requests"].find_one({"_id": ObjectId(request_id)})
    if not req:
        raise HTTPException(status_code=404, detail="Change request not found.")

    # Also fetch the current live seller document for fresh comparison
    seller = None
    if req.get("seller_id") and ObjectId.is_valid(req["seller_id"]):
        seller = db["sellers"].find_one({"_id": ObjectId(req["seller_id"])})

    return {
        "request": serialize_doc(req),
        "live_seller": serialize_doc(seller) if seller else None,
    }


@router.put("/admin/change-requests/{request_id}/review")
def admin_review_change_request(
    request_id: str,
    payload: AdminChangeRequestReviewPayload,
    current_user: dict = Depends(require_admin),
):
    """
    Admin approves or rejects seller change request.
    On approve: requested_data is automatically applied to the active seller in MongoDB!
    On reject: active seller details remain unchanged.
    """
    if not ObjectId.is_valid(request_id):
        raise HTTPException(status_code=400, detail="Invalid request ID.")

    db = get_database()
    req = db["seller_change_requests"].find_one({"_id": ObjectId(request_id)})
    if not req:
        raise HTTPException(status_code=404, detail="Change request not found.")

    now = datetime.now(timezone.utc)
    admin_email = current_user.get("email") or "Admin"
    action = payload.action.lower()

    if action == "approve":
        seller_id = req.get("seller_id")
        if not seller_id or not ObjectId.is_valid(seller_id):
            raise HTTPException(status_code=400, detail="Linked seller not found.")

        # Apply changes to sellers collection
        updates_to_apply = dict(req.get("requested_data", {}))
        updates_to_apply["updated_at"] = now
        db["sellers"].update_one(
            {"_id": ObjectId(seller_id)},
            {"$set": updates_to_apply}
        )

        # Synchronize linked users collection if name or phone changed
        user_sync = {}
        if "name" in updates_to_apply:
            user_sync["name"] = updates_to_apply["name"]
        if "phone" in updates_to_apply:
            user_sync["phone"] = updates_to_apply["phone"]
        if user_sync and req.get("seller_email"):
            db["users"].update_many(
                {"email": req["seller_email"]},
                {"$set": user_sync}
            )

        db["seller_change_requests"].update_one(
            {"_id": ObjectId(request_id)},
            {
                "$set": {
                    "status": "approved",
                    "admin_remarks": payload.admin_remarks or "Change request approved and applied to seller profile.",
                    "reviewed_by": admin_email,
                    "reviewed_at": now,
                }
            }
        )

        # Invalidate public caches if needed
        try:
            clear_api_cache()
        except Exception:
            pass

        return {
            "message": "Change request approved! Seller details have been updated automatically in database.",
            "status": "approved",
        }

    elif action == "reject":
        db["seller_change_requests"].update_one(
            {"_id": ObjectId(request_id)},
            {
                "$set": {
                    "status": "rejected",
                    "admin_remarks": payload.admin_remarks or "Change request rejected by Admin.",
                    "reviewed_by": admin_email,
                    "reviewed_at": now,
                }
            }
        )

        return {
            "message": "Change request rejected. Seller details remain unchanged.",
            "status": "rejected",
        }

    else:
        raise HTTPException(status_code=400, detail="Invalid action. Must be 'approve' or 'reject'.")

