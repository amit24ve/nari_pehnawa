from fastapi import APIRouter, HTTPException, Depends, Query, status
from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import datetime, timezone
import uuid
from app.database import get_database

router = APIRouter(prefix="/inquiries", tags=["Inquiries"])

class InquiryCreate(BaseModel):
    name: str = Field(..., min_length=2, description="Customer name")
    phone: str = Field(..., min_length=10, description="Customer mobile number")
    email: Optional[EmailStr] = None
    subject: Optional[str] = "Customization Inquiry"
    message: Optional[str] = ""
    inquiry_type: Optional[str] = "customization"  # "general", "reseller", "customization"
    product_id: Optional[str] = None
    product_name: Optional[str] = None
    product_image: Optional[str] = None
    product_price: Optional[float] = None
    customization_type: Optional[str] = "Top & Bottom"  # "Top", "Bottom", "Top & Bottom"
    custom_size: Optional[str] = None
    custom_color: Optional[str] = None
    reseller_type: Optional[str] = None
    custom_type: Optional[str] = None  # "top_only", "bottom_only", "complete_set"
    
    # ── Seller / Vendor Inquiry Details ──
    business_name: Optional[str] = None
    shop_name: Optional[str] = None
    category: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    seller_type: Optional[str] = None
    gst_status: Optional[str] = None
    gstin: Optional[str] = None
    monthly_capacity: Optional[str] = None
    
    # ── Top Measurements (Inches) ──
    shoulder: Optional[str] = None
    bust: Optional[str] = None
    upper_bust: Optional[str] = None
    waist: Optional[str] = None
    hip: Optional[str] = None
    armhole: Optional[str] = None
    sleeve_length: Optional[str] = None
    sleeve_opening: Optional[str] = None
    kurti_length: Optional[str] = None
    front_neck_depth: Optional[str] = None
    back_neck_depth: Optional[str] = None

    # Legacy Top fields (for backward compatibility)
    height: Optional[str] = None
    bust_size: Optional[str] = None
    cup_size: Optional[str] = None
    waist_size: Optional[str] = None
    hip_size: Optional[str] = None
    sleeve_type: Optional[str] = None
    neck_design: Optional[str] = None
    dress_length: Optional[str] = None

    # ── Bottom Measurements (Inches) ──
    bottom_waist: Optional[str] = None
    bottom_hip: Optional[str] = None
    thigh: Optional[str] = None
    knee: Optional[str] = None
    calf: Optional[str] = None
    bottom_opening: Optional[str] = None
    rise: Optional[str] = None
    inseam_length: Optional[str] = None
    outseam_length: Optional[str] = None
    bottom_length: Optional[str] = None
    bottom_style: Optional[str] = None
    fit_preference: Optional[str] = None

    # ── Customer Address & Instructions ──
    additional_instructions: Optional[str] = None
    delivery_address: Optional[str] = None
    shipping_address: Optional[str] = None
    shipping_city: Optional[str] = None
    shipping_state: Optional[str] = None
    shipping_pincode: Optional[str] = None
    shipping_landmark: Optional[str] = None
    shipping_full_address: Optional[str] = None

    # Payment / User Tracking (Optional)
    advance_amount: Optional[float] = None
    remaining_amount: Optional[float] = None
    advance_paid: Optional[bool] = False
    payment_id: Optional[str] = None
    payment_method: Optional[str] = None
    user_id: Optional[str] = None


class NewsletterSubscribe(BaseModel):
    email: EmailStr


class InquiryStatusUpdate(BaseModel):
    status: str = Field(..., description="Status: Pending, In Progress, Resolved, New, Under Review, Completed, Rejected")


class InquiryPriorityUpdate(BaseModel):
    priority: str = Field(..., description="Priority: High, Medium, Low")


class InquiryNotesUpdate(BaseModel):
    internal_notes: str = Field(..., description="Admin internal notes")


class InquiryReply(BaseModel):
    reply_message: str = Field(..., min_length=2, description="Admin reply message")
    status: Optional[str] = "Resolved"


@router.post("/subscribe", status_code=201)
async def subscribe_newsletter(payload: NewsletterSubscribe):
    """Subscribe a new email address to the newsletter"""
    try:
        db = get_database()
        email_clean = payload.email.strip().lower()
        exists = db.newsletter_subscribers.find_one({"email": email_clean})
        if exists:
            return {"success": True, "message": "Already subscribed"}
        
        db.newsletter_subscribers.insert_one({
            "email": email_clean,
            "subscribed_at": datetime.now(timezone.utc).isoformat()
        })
        return {"success": True, "message": "Subscribed successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Subscription failed: {str(e)}")


@router.post("/", status_code=status.HTTP_201_CREATED)
async def submit_inquiry(payload: InquiryCreate):
    """Public API for customers to submit customization requests and inquiries"""
    try:
        db = get_database()
        inq_type = (payload.inquiry_type or "customization").strip().lower()
        subj_lower = (payload.subject or "").lower()
        if "reseller" in subj_lower or "seller" in subj_lower or inq_type in ["seller", "reseller"]:
            inq_type = "seller"
        elif "custom" in subj_lower:
            inq_type = "customization"

        # Unique inquiry ID with official NP- prefix
        generated_id = f"NP-{uuid.uuid4().hex[:6].upper()}"
        now_iso = datetime.now(timezone.utc).isoformat()

        # Construct full address
        full_addr = (
            payload.delivery_address or
            payload.shipping_full_address or
            f"{payload.shipping_address or ''}, {payload.shipping_city or ''}, {payload.shipping_state or ''} {payload.shipping_pincode or ''}".strip(", ")
        ).strip()

        # Default initial status
        initial_status = "Advance Paid" if payload.advance_paid else "New"

        inquiry_doc = {
            "id": generated_id,
            "name": payload.name.strip(),
            "phone": payload.phone.strip(),
            "email": str(payload.email).strip() if payload.email else "",
            "subject": payload.subject.strip() if payload.subject else ("Seller & Vendor Application" if inq_type == "seller" else f"Custom Outfit: {payload.product_name or 'Bespoke Order'}"),
            "message": (payload.message or payload.additional_instructions or "Customization request submitted").strip(),
            "additional_instructions": (payload.additional_instructions or payload.message or "").strip(),
            "inquiry_type": inq_type,
            "product_id": payload.product_id or "",
            "product_name": payload.product_name or "",
            "product_image": payload.product_image or "",
            "product_price": payload.product_price,
            "customization_type": payload.customization_type or "Top & Bottom",
            "custom_size": payload.custom_size or "",
            "custom_color": payload.custom_color or "",
            "reseller_type": payload.reseller_type or "",
            "custom_type": payload.custom_type or "",

            # ── Seller / Vendor Inquiry Profile ──
            "business_name": (payload.business_name or payload.shop_name or "").strip(),
            "shop_name": (payload.shop_name or payload.business_name or "").strip(),
            "category": (payload.category or "").strip(),
            "city": (payload.city or payload.shipping_city or "").strip(),
            "state": (payload.state or payload.shipping_state or "").strip(),
            "seller_type": (payload.seller_type or payload.reseller_type or "").strip(),
            "gst_status": (payload.gst_status or payload.gstin or "").strip(),
            "gstin": (payload.gstin or payload.gst_status or "").strip(),
            "monthly_capacity": (payload.monthly_capacity or "").strip(),

            # ── Top Measurements (Inches) ──
            "shoulder": payload.shoulder or "",
            "bust": payload.bust or payload.bust_size or "",
            "upper_bust": payload.upper_bust or "",
            "waist": payload.waist or payload.waist_size or "",
            "hip": payload.hip or payload.hip_size or "",
            "armhole": payload.armhole or "",
            "sleeve_length": payload.sleeve_length or "",
            "sleeve_opening": payload.sleeve_opening or "",
            "kurti_length": payload.kurti_length or payload.dress_length or "",
            "front_neck_depth": payload.front_neck_depth or "",
            "back_neck_depth": payload.back_neck_depth or "",

            # Legacy compatibility
            "height": payload.height or "",
            "bust_size": payload.bust_size or payload.bust or "",
            "cup_size": payload.cup_size or "",
            "waist_size": payload.waist_size or payload.waist or "",
            "hip_size": payload.hip_size or payload.hip or "",
            "sleeve_type": payload.sleeve_type or "",
            "neck_design": payload.neck_design or "",
            "dress_length": payload.dress_length or payload.kurti_length or "",

            # ── Bottom Measurements (Inches) ──
            "bottom_waist": payload.bottom_waist or payload.waist or "",
            "bottom_hip": payload.bottom_hip or payload.hip or "",
            "thigh": payload.thigh or "",
            "knee": payload.knee or "",
            "calf": payload.calf or "",
            "bottom_opening": payload.bottom_opening or "",
            "rise": payload.rise or "",
            "inseam_length": payload.inseam_length or "",
            "outseam_length": payload.outseam_length or "",
            "bottom_length": payload.bottom_length or "",
            "bottom_style": payload.bottom_style or "",
            "fit_preference": payload.fit_preference or "",

            # ── Customer Address & Tracking ──
            "delivery_address": full_addr,
            "shipping_address": payload.shipping_address or full_addr,
            "shipping_city": payload.shipping_city or "",
            "shipping_state": payload.shipping_state or "",
            "shipping_pincode": payload.shipping_pincode or "",
            "shipping_landmark": payload.shipping_landmark or "",
            "shipping_full_address": full_addr,

            # Payment / Order Tracking
            "advance_amount": payload.advance_amount,
            "remaining_amount": payload.remaining_amount,
            "advance_paid": bool(payload.advance_paid),
            "payment_id": payload.payment_id or "",
            "payment_method": payload.payment_method or "",
            "user_id": payload.user_id or "",

            # Admin Management
            "status": initial_status,
            "internal_notes": "",
            "status_history": [
                {
                    "status": initial_status,
                    "timestamp": now_iso,
                    "note": "Inquiry submitted by customer"
                }
            ],
            "reply_message": "",
            "replied_at": None,
            "created_at": now_iso,
            "updated_at": now_iso
        }

        db.customer_inquiries.insert_one(inquiry_doc)

        # Generate an admin notification for the new inquiry
        try:
            is_seller_inq = inq_type in ["seller", "reseller"]
            db.admin_notifications.insert_one({
                "type": "seller_inquiry" if is_seller_inq else ("customization_inquiry" if inq_type == "customization" else "customer_inquiry"),
                "inquiry_id": generated_id,
                "title": f"New Seller Partner Inquiry: {payload.business_name or payload.name.strip()}" if is_seller_inq else f"New Customization Request: {payload.name.strip()}",
                "message": f"{payload.name.strip()} ({payload.business_name or 'Seller'}) submitted seller inquiry. Phone: {payload.phone.strip()}" if is_seller_inq else f"{payload.name.strip()} requested custom outfit for {payload.product_name or 'Product'} (ID: {generated_id})",
                "customer_name": payload.name.strip(),
                "customer_phone": payload.phone.strip(),
                "product_name": payload.product_name or "",
                "read": False,
                "created_at": now_iso
            })
        except Exception:
            pass

        if "_id" in inquiry_doc:
            del inquiry_doc["_id"]

        success_msg = "Your seller partner inquiry has been submitted! Our onboarding team will contact you shortly." if inq_type in ["seller", "reseller"] else ("Your customization request has been submitted successfully!" if inq_type == "customization" else "Your inquiry has been submitted successfully!")

        return {
            "success": True,
            "message": success_msg,
            "inquiry_id": generated_id,
            "data": inquiry_doc
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to submit inquiry: {str(e)}")


@router.get("/")
async def list_inquiries(
    status_filter: Optional[str] = Query(None, alias="status"),
    type_filter: Optional[str] = Query(None, alias="type"),
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(350, ge=1, le=1000)
):
    """Admin API to list customer and customization inquiries"""
    try:
        db = get_database()
        query = {}
        if status_filter and status_filter.strip() and status_filter.lower() != "all":
            sf = status_filter.strip().lower()
            if sf == "pending":
                query["status"] = {"$in": ["Pending", "New", "Under Review", "pending", "new"]}
            elif sf in ["in_progress", "in progress"]:
                query["status"] = {"$in": ["In Progress", "in progress", "Contacted", "Measurement Verification", "Quotation Sent", "In Production"]}
            elif sf in ["resolved", "completed"]:
                query["status"] = {"$in": ["Resolved", "resolved", "Solved", "Completed", "Approved"]}
            else:
                query["status"] = status_filter.strip()

        if category and category.strip() and category.lower() != "all":
            c_val = category.strip()
            query["$or"] = [
                {"category": {"$regex": c_val, "$options": "i"}},
                {"inquiry_type": {"$regex": c_val, "$options": "i"}},
                {"subject": {"$regex": c_val, "$options": "i"}}
            ]
        elif type_filter and type_filter.strip() and type_filter.lower() != "all":
            tf = type_filter.strip().lower()
            if tf in ["seller", "reseller"]:
                query["inquiry_type"] = {"$in": ["seller", "reseller"]}
            else:
                query["inquiry_type"] = tf

        if search and search.strip():
            s = search.strip()
            search_clause = [
                {"id": {"$regex": s, "$options": "i"}},
                {"name": {"$regex": s, "$options": "i"}},
                {"phone": {"$regex": s, "$options": "i"}},
                {"email": {"$regex": s, "$options": "i"}},
                {"subject": {"$regex": s, "$options": "i"}},
                {"message": {"$regex": s, "$options": "i"}},
                {"product_name": {"$regex": s, "$options": "i"}},
                {"delivery_address": {"$regex": s, "$options": "i"}}
            ]
            if "$or" in query:
                query = {"$and": [{"$or": query.pop("$or")}, {"$or": search_clause}]}
            else:
                query["$or"] = search_clause
        
        cursor = db.customer_inquiries.find(query).sort("created_at", -1).limit(limit)
        inquiries = []
        for doc in cursor:
            doc["_id"] = str(doc["_id"])
            inquiries.append(doc)
        return inquiries
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch inquiries: {str(e)}")


@router.patch("/{inquiry_id}/status")
async def update_inquiry_status(inquiry_id: str, payload: InquiryStatusUpdate):
    """Admin API to update inquiry status with audit history"""
    try:
        db = get_database()
        now_iso = datetime.now(timezone.utc).isoformat()
        
        history_entry = {
            "status": payload.status,
            "timestamp": now_iso,
            "note": f"Status updated to {payload.status}"
        }

        result = db.customer_inquiries.update_one(
            {"id": inquiry_id},
            {
                "$set": {
                    "status": payload.status,
                    "updated_at": now_iso
                },
                "$push": {
                    "status_history": history_entry
                }
            }
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Inquiry not found")
        return {"success": True, "message": f"Inquiry status updated to {payload.status}"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update status: {str(e)}")


@router.patch("/{inquiry_id}/priority")
async def update_inquiry_priority(inquiry_id: str, payload: InquiryPriorityUpdate):
    """Admin API to update inquiry priority level (High, Medium, Low)"""
    try:
        db = get_database()
        now_iso = datetime.now(timezone.utc).isoformat()
        clean_priority = payload.priority.strip().capitalize()
        if clean_priority not in ["High", "Medium", "Low"]:
            clean_priority = "Medium"
        result = db.customer_inquiries.update_one(
            {"id": inquiry_id},
            {
                "$set": {
                    "priority": clean_priority,
                    "updated_at": now_iso
                }
            }
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Inquiry not found")
        return {"success": True, "message": f"Inquiry priority updated to {clean_priority}"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update priority: {str(e)}")


@router.patch("/{inquiry_id}/notes")
async def update_inquiry_notes(inquiry_id: str, payload: InquiryNotesUpdate):
    """Admin API to add/update internal notes for an inquiry"""
    try:
        db = get_database()
        now_iso = datetime.now(timezone.utc).isoformat()
        result = db.customer_inquiries.update_one(
            {"id": inquiry_id},
            {
                "$set": {
                    "internal_notes": payload.internal_notes.strip(),
                    "updated_at": now_iso
                }
            }
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Inquiry not found")
        return {"success": True, "message": "Internal notes updated successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update notes: {str(e)}")


@router.post("/{inquiry_id}/reply")
async def reply_inquiry(inquiry_id: str, payload: InquiryReply):
    """Admin API to reply to customer inquiry and update status"""
    try:
        db = get_database()
        now_iso = datetime.now(timezone.utc).isoformat()
        new_status = payload.status if payload.status else "Resolved"

        result = db.customer_inquiries.update_one(
            {"id": inquiry_id},
            {"$set": {
                "reply_message": payload.reply_message.strip(),
                "replied_at": now_iso,
                "status": new_status,
                "updated_at": now_iso
            }}
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Inquiry not found")

        updated_doc = db.customer_inquiries.find_one({"id": inquiry_id}, {"_id": 0})
        if updated_doc and updated_doc.get("inquiry_type") == "product_question":
            q_text = updated_doc.get("message")
            p_id = updated_doc.get("product_id")
            q_id = updated_doc.get("question_id")
            reply_text = payload.reply_message.strip()
            if q_id:
                db.product_questions.update_one(
                    {"id": q_id},
                    {"$set": {"reply": reply_text, "status": "answered", "replied_at": now_iso}}
                )
            if p_id and q_text:
                from bson import ObjectId
                cond = {"$or": [{"_id": ObjectId(p_id)} if ObjectId.is_valid(p_id) else {"_id": p_id}, {"id": p_id}]}
                db.products.update_one(cond, {"$push": {"q_and_a": {"q": q_text, "a": reply_text}}})

        return {"success": True, "message": "Reply saved successfully", "data": updated_doc}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save reply: {str(e)}")


@router.delete("/{inquiry_id}")
async def delete_inquiry(inquiry_id: str):
    """Admin API to delete inquiry"""
    try:
        db = get_database()
        result = db.customer_inquiries.delete_one({"id": inquiry_id})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Inquiry not found")
        return {"success": True, "message": "Inquiry deleted"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete inquiry: {str(e)}")
