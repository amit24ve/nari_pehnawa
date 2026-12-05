from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from app.utils.timezone import now_utc


class ProductBase(BaseModel):
    name: str
    brand: str = "Nari Pehnawa"
    price: float
    original_price: Optional[float] = None
    discount: Optional[int] = None
    image: str
    images: Optional[List[str]] = []
    category: str
    department: Optional[str] = None
    sub_category: Optional[str] = None
    sub_categories: Optional[List[str]] = []
    description: Optional[str] = None
    highlights: Optional[List[str]] = []
    style_tip: Optional[str] = None
    fit_type: Optional[str] = None
    viewers_count: Optional[int] = 0
    sold_24h: Optional[int] = 0
    wishlist_count: Optional[int] = 0
    q_and_a: Optional[List[Dict[str, str]]] = []
    on_sale: bool = False
    is_new: bool = False
    in_stock: bool = True
    stock_quantity: int = 100
    sizes: List[str] = ["S", "M", "L", "XL"]
    size_stock: Optional[Dict[str, int]] = {}
    size_pricing: Optional[Dict[str, Any]] = {}
    variants: Optional[List[Dict[str, Any]]] = []
    colors: List[str] = []
    fabric: Optional[str] = None
    pattern: Optional[str] = None
    sleeve_type: Optional[str] = None
    rating: float = 0.0
    review_count: int = 0
    tags: List[str] = []
    hsn_code: Optional[str] = None  # GST HSN/SAC code, used on invoices
    delivery_charge: float = 0.0
    pickup_location: Optional[str] = None  # Shiprocket pickup warehouse nickname
    warehouse_stock: Optional[Dict[str, int]] = {}  # e.g. {"Home": 15, "home-1": 10}
    warehouse_size_stock: Optional[Dict[str, Dict[str, int]]] = {}  # e.g. {"Home": {"S": 5, "M": 10}, "home-1": {"S": 2, "M": 8}}
    sale_title: Optional[str] = None
    deal_text: Optional[str] = None
    deal_type: Optional[str] = None
    buy_qty: Optional[int] = None
    get_free_qty: Optional[int] = None
    mega_sale_price: Optional[float] = None
    offer_description: Optional[str] = None
    bogo_start_date: Optional[str] = None
    bogo_end_date: Optional[str] = None
    offer_visibility: Optional[bool] = True
    is_returnable: bool = True
    return_policy: Optional[str] = "Easy 3-Day Returns"
    return_days: Optional[int] = 3
    color_variants: Optional[List[Dict[str, Any]]] = []
    occasion: Optional[str] = "Festive, Casual, Office Wear"
    country_of_origin: Optional[str] = "India"
    wash_care: Optional[str] = "Hand Wash or Gentle Machine Wash in Cold Water"
    specifications: Optional[Dict[str, str]] = {}
    offer_code: Optional[str] = None
    offer_text: Optional[str] = None
    offer_type: Optional[str] = "none"
    sku: Optional[str] = None
    meta_catalog_id: Optional[str] = None
    is_customizable: Optional[bool] = True
    customization_type: Optional[str] = "Top & Bottom"  # "Top", "Bottom", "Top & Bottom"
    customization_scope: Optional[str] = "both"  # "both", "top_only", "bottom_only"
    size_chart_image: Optional[str] = None
    size_chart_text: Optional[str] = None
    size_chart_data: Optional[Any] = None


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    sku: Optional[str] = None
    meta_catalog_id: Optional[str] = None
    name: Optional[str] = None
    brand: Optional[str] = None
    price: Optional[float] = None
    original_price: Optional[float] = None
    discount: Optional[int] = None
    image: Optional[str] = None
    images: Optional[List[str]] = None
    category: Optional[str] = None
    department: Optional[str] = None
    sub_category: Optional[str] = None
    sub_categories: Optional[List[str]] = None
    description: Optional[str] = None
    highlights: Optional[List[str]] = None
    style_tip: Optional[str] = None
    fit_type: Optional[str] = None
    viewers_count: Optional[int] = None
    sold_24h: Optional[int] = None
    wishlist_count: Optional[int] = None
    q_and_a: Optional[List[Dict[str, str]]] = None
    on_sale: Optional[bool] = None
    is_new: Optional[bool] = None
    in_stock: Optional[bool] = None
    stock_quantity: Optional[int] = None
    sizes: Optional[List[str]] = None
    size_stock: Optional[Dict[str, int]] = None
    size_pricing: Optional[Dict[str, Any]] = None
    variants: Optional[List[Dict[str, Any]]] = None
    colors: Optional[List[str]] = None
    fabric: Optional[str] = None
    pattern: Optional[str] = None
    sleeve_type: Optional[str] = None
    tags: Optional[List[str]] = None
    hsn_code: Optional[str] = None
    delivery_charge: Optional[float] = None
    pickup_location: Optional[str] = None
    warehouse_stock: Optional[Dict[str, int]] = None
    warehouse_size_stock: Optional[Dict[str, Dict[str, int]]] = None
    sale_title: Optional[str] = None
    deal_text: Optional[str] = None
    deal_type: Optional[str] = None
    buy_qty: Optional[int] = None
    get_free_qty: Optional[int] = None
    mega_sale_price: Optional[float] = None
    offer_description: Optional[str] = None
    bogo_start_date: Optional[str] = None
    bogo_end_date: Optional[str] = None
    offer_visibility: Optional[bool] = None
    is_returnable: Optional[bool] = None
    return_policy: Optional[str] = None
    return_days: Optional[int] = None
    color_variants: Optional[List[Dict[str, Any]]] = None
    occasion: Optional[str] = None
    country_of_origin: Optional[str] = None
    wash_care: Optional[str] = None
    specifications: Optional[Dict[str, str]] = None
    offer_code: Optional[str] = None
    offer_text: Optional[str] = None
    offer_type: Optional[str] = None
    is_customizable: Optional[bool] = None
    customization_type: Optional[str] = None
    customization_scope: Optional[str] = None
    size_chart_image: Optional[str] = None
    size_chart_text: Optional[str] = None
    size_chart_data: Optional[Any] = None


class Product(ProductBase):
    id: str = Field(alias="_id")
    created_at: datetime = Field(default_factory=now_utc)
    updated_at: datetime = Field(default_factory=now_utc)

    class Config:
        populate_by_name = True
        json_schema_extra = {
            "example": {
                "_id": "507f1f77bcf86cd799439011",
                "name": "Blush Glow Anarkali Kurta Set",
                "brand": "Bunaai",
                "price": 4000,
                "original_price": 4500,
                "discount": 11,
                "image": "/product_anarkali_1.png",
                "category": "Anarkali",
                "on_sale": True,
                "is_new": True
            }
        }
