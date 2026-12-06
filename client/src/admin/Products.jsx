import React, { useState, useEffect, useRef } from "react";
import { formatIndianDate } from "../utils/dateTime";
import SizePricingMatrix from "./SizePricingMatrix";
import SmartImage from "../components/SmartImage";
import { broadcastCacheInvalidation } from "../utils/cacheSync";
import {
    X,
    Plus,
    Search,
    Filter,
    Edit2,
    Trash2,
    Eye,
    Package,
    IndianRupee,
    Download,
    RefreshCw,
    ShieldAlert,
    Layers,
    Printer,
    QrCode,
    Share2,
    Copy,
    ExternalLink,
    Check,
    Mail,
    Upload,
    Tag,
    Loader2,
    Building2,
    Star,
    Image as ImageIcon,
    Zap,
    Flame,
    PackageCheck,
    CheckCircle2,
    XCircle,
    Clock,
    Sparkles,
    Gift,
    MapPin,
    Store,
    Scissors,
    Folder,
    Palette,
    ChevronDown,
    Ruler,
    Maximize2,
} from "lucide-react";
import shippingApi from "../services/shippingApi";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const DEFAULT_WAREHOUSES = [
    { id: 1, pickup_location: "Home", city: "Sultanpur", state: "Uttar Pradesh", pin_code: "228151", is_primary_location: true }
];

const PRESET_DEPARTMENTS = [
    { id: "Clothing", label: "Clothing / Ethnic", icon: "Sparkles" },
    { id: "Jewellery", label: "Jewellery", icon: "Sparkles" },
    { id: "Footwear", label: "Footwear / Shoes", icon: "Sparkles" },
    { id: "Accessories", label: "Bags & Accessories", icon: "Sparkles" },
];

const Products = () => {
    const [activeTab, setActiveTab] = useState("products"); // "products" | "inventory" | "brands"

    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [filterDepartment, setFilterDepartment] = useState("all");
    const [filterCategory, setFilterCategory] = useState("all");
    const [quickAddCatOpen, setQuickAddCatOpen] = useState(false);
    const [quickCatName, setQuickCatName] = useState("");
    const [quickCatLoading, setQuickCatLoading] = useState(false);
    const [sortBy, setSortBy] = useState("name");
    const [products, setProducts] = useState([]);
    const [totalProducts, setTotalProducts] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [editingProductId, setEditingProductId] = useState(null);
    const [viewingProduct, setViewingProduct] = useState(null);
    const [sharingProduct, setSharingProduct] = useState(null);
    const [copiedLink, setCopiedLink] = useState(false);
    const [shareEmail, setShareEmail] = useState("");
    const [sendingEmail, setSendingEmail] = useState(false);
    const [emailStatusMsg, setEmailStatusMsg] = useState("");

    const [uploadingImage, setUploadingImage] = useState(false);
    const [showPrintCatalogModal, setShowPrintCatalogModal] = useState(false);
    const [showOnlyLowStock, setShowOnlyLowStock] = useState(true);

    // Quick Mega Sale / BOGO Modal state
    const [dealModalProduct, setDealModalProduct] = useState(null);
    const [dealModalForm, setDealModalForm] = useState({
        deal_type: "bogo",
        buy_qty: 1,
        get_free_qty: 1,
        deal_text: "BUY 1 GET 1 FREE (BOGO)",
        offer_description: "",
        regular_price: "",
        sale_price: "",
        original_price: "",
        sale_title: "Mega Festive Sale",
        applicable_product_ids: [],
        start_date: "",
        end_date: "",
        offer_status: "active",
        offer_visibility: true,
    });
    const [savingDeal, setSavingDeal] = useState(false);
    const [togglingDealId, setTogglingDealId] = useState(null);
    const [dealSuccessMsg, setDealSuccessMsg] = useState("");
    const [dealToast, setDealToast] = useState(null);
    const [filterOnlyDeals, setFilterOnlyDeals] = useState(false);
    const [filterStockStatus, setFilterStockStatus] = useState("all"); // "all" | "in_stock" | "out_of_stock" | "low_stock"
    const [filterSize, setFilterSize] = useState("all");
    const [filterColor, setFilterColor] = useState("all");

    // Pagination state
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 8;

    // Brands states (Dynamic from Backend API)
    const [brands, setBrands] = useState([]);
    const [brandsLoading, setBrandsLoading] = useState(false);
    const [showAddBrandModal, setShowAddBrandModal] = useState(false);
    const [showEditBrandModal, setShowEditBrandModal] = useState(false);
    const [editingBrand, setEditingBrand] = useState(null);
    const [newBrand, setNewBrand] = useState({ name: "", country: "", status: "Active" });

    // Seller Submissions & Approvals states
    const [sellerProducts, setSellerProducts] = useState([]);
    const [loadingSellerProducts, setLoadingSellerProducts] = useState(false);
    const [sellerProductFilter, setSellerProductFilter] = useState("all");
    const [sellerProductSearch, setSellerProductSearch] = useState("");
    const [actionLoadingId, setActionLoadingId] = useState(null);
    const [sellerProductApprovalMsg, setSellerProductApprovalMsg] = useState("");

    const fetchSellerProducts = async () => {
        try {
            setLoadingSellerProducts(true);
            const token = localStorage.getItem("neel_token") || localStorage.getItem("token") || "";
            const res = await fetch(`${API_BASE_URL}/seller/admin/products`, {
                headers: {
                    Accept: "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                }
            });
            if (res.ok) {
                const data = await res.json();
                setSellerProducts(Array.isArray(data?.products) ? data.products : []);
            }
        } catch (err) {
            console.error("Error fetching seller products:", err);
        } finally {
            setLoadingSellerProducts(false);
        }
    };

    const handleApproveRejectSellerProduct = async (productId, status, remarks = "") => {
        try {
            setActionLoadingId(productId);
            const token = localStorage.getItem("neel_token") || localStorage.getItem("token") || "";
            const res = await fetch(`${API_BASE_URL}/seller/admin/products/${productId}/approval`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Accept: "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ status, remarks })
            });
            if (res.ok) {
                setSellerProductApprovalMsg(
                    status === "approved"
                        ? "Product approved! It is now live on the storefront / home page."
                        : `Product status updated to ${status}.`
                );
                setTimeout(() => setSellerProductApprovalMsg(""), 5000);
                await fetchSellerProducts();
                fetchProducts();
            } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.detail || "Failed to update product approval status");
            }
        } catch (err) {
            alert("Error updating product approval: " + err.message);
        } finally {
            setActionLoadingId(null);
        }
    };

    // Categories states (Dynamic from Backend API)
    const [categoriesList, setCategoriesList] = useState([]);
    const [categoriesLoading, setCategoriesLoading] = useState(false);

    const fetchCategories = async () => {
        try {
            setCategoriesLoading(true);
            const res = await fetch(`${API_BASE_URL}/categories/`);
            if (res.ok) {
                const data = await res.json();
                setCategoriesList(Array.isArray(data) ? data : []);
            }
        } catch (err) {
            console.error("Error fetching categories:", err);
        } finally {
            setCategoriesLoading(false);
        }
    };

    // Departments states (Dynamic from Backend API)
    const [departmentsList, setDepartmentsList] = useState([]);
    const fetchDepartments = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/departments/`);
            if (res.ok) {
                const data = await res.json();
                setDepartmentsList(Array.isArray(data) ? data : []);
            }
        } catch (err) {
            console.error("Error fetching departments:", err);
        }
    };

    const emptyForm = {
        title: "",
        description: "",
        price: "",
        original_price: "",
        discount: "",
        stock: "0",
        category: "",
        sub_category: "",
        sub_categories: [],
        department: "Women",
        image: "",
        images: [],
        sku: "",
        sizes: "S,M,L,XL",
        colors: "",
        fabric: "",
        brand: "Nari Pehnawa",
        delivery_charge: "",
        pickup_location: "",
        size_stock: { "S": 0, "M": 0, "L": 0, "XL": 0 },
        size_pricing: {},
        variants: [],
        warehouse_stock: {},
        warehouse_size_stock: {},
        is_returnable: true,
        return_policy: "Easy 3-Day Returns",
        return_days: 3,
        color_variants: [],
        active_color_idx: 0,
        pattern: "",
        sleeve_type: "",
        fit_type: "Regular Fit",
        occasion: "Festive, Casual, Office Wear",
        country_of_origin: "India",
        hsn_code: "",
        wash_care: "Hand Wash or Gentle Machine Wash in Cold Water",
        offer_type: "none",
        sale_title: "Mega Festive Sale",
        deal_type: "bogo",
        deal_text: "BUY 1 GET 1 FREE (BOGO)",
        buy_qty: 1,
        get_free_qty: 1,
        on_sale: false,
        mega_sale_price: "",
        offer_code: "",
        offer_text: "",
        highlights: "",
        style_tip: "",
        is_customizable: true,
        customization_type: "Top & Bottom",
        customization_scope: "both",
        tailoring_price: 0,
        size_chart_image: "",
        size_chart_text: "",
        size_chart_data: null
    };

    const [formData, setFormData] = useState(emptyForm);
    const [subCatDropdownOpen, setSubCatDropdownOpen] = useState(false);
    const subCatDropdownRef = useRef(null);
    const [uploadingSizeChart, setUploadingSizeChart] = useState(false);

    // Color variant builder state
    const [newColorInputName, setNewColorInputName] = useState("");
    const [newColorInputHex, setNewColorInputHex] = useState("#15803d");

    const COLOR_HEX_MAP = {
        "green": "#15803d",
        "emerald": "#059669",
        "emerald green": "#059669",
        "dark green": "#14532d",
        "olive": "#65a30d",
        "olive green": "#65a30d",
        "maroon": "#800000",
        "wine": "#581c87",
        "wine maroon": "#701a75",
        "burgundy": "#831843",
        "red": "#dc2626",
        "ruby red": "#be123c",
        "crimson": "#991b1b",
        "blue": "#2563eb",
        "navy": "#1e3a8a",
        "navy blue": "#1e3a8a",
        "royal blue": "#1d4ed8",
        "sky blue": "#0ea5e9",
        "cyan": "#0891b2",
        "pink": "#db2777",
        "baby pink": "#f472b6",
        "hot pink": "#e11d48",
        "magenta": "#c026d3",
        "yellow": "#eab308",
        "mustard": "#ca8a04",
        "mustard yellow": "#ca8a04",
        "orange": "#ea580c",
        "rust": "#c2410c",
        "black": "#1a1a1a",
        "white": "#ffffff",
        "off white": "#f8fafc",
        "cream": "#fef3c7",
        "beige": "#f5f5dc",
        "purple": "#9333ea",
        "lavender": "#a855f7",
        "violet": "#7c3aed",
        "grey": "#64748b",
        "gray": "#64748b",
        "silver": "#94a3b8",
        "gold": "#d97706",
        "golden": "#d97706",
        "peach": "#fb923c",
        "teal": "#0d9488"
    };

    const REVERSE_COLOR_MAP = {
        "#15803d": "Green",
        "#059669": "Emerald Green",
        "#14532d": "Dark Green",
        "#65a30d": "Olive Green",
        "#800000": "Maroon",
        "#581c87": "Wine",
        "#701a75": "Wine Maroon",
        "#831843": "Burgundy",
        "#dc2626": "Red",
        "#be123c": "Ruby Red",
        "#991b1b": "Crimson",
        "#2563eb": "Royal Blue",
        "#1e3a8a": "Navy Blue",
        "#1d4ed8": "Blue",
        "#0ea5e9": "Sky Blue",
        "#0891b2": "Cyan",
        "#db2777": "Pink",
        "#f472b6": "Baby Pink",
        "#e11d48": "Hot Pink",
        "#c026d3": "Magenta",
        "#eab308": "Yellow",
        "#ca8a04": "Mustard",
        "#ea580c": "Orange",
        "#c2410c": "Rust",
        "#1a1a1a": "Black",
        "#ffffff": "White",
        "#fef3c7": "Cream",
        "#f5f5dc": "Beige",
        "#9333ea": "Purple",
        "#a855f7": "Lavender",
        "#64748b": "Grey",
        "#d97706": "Gold",
        "#fb923c": "Peach",
        "#0d9488": "Teal"
    };

    const handleColorNameInputChange = (val) => {
        setNewColorInputName(val);
        const key = val.trim().toLowerCase();
        if (COLOR_HEX_MAP[key]) {
            setNewColorInputHex(COLOR_HEX_MAP[key]);
        }
    };

    const handleColorCodeInputChange = (codeVal) => {
        setNewColorInputHex(codeVal);
        const clean = codeVal.trim().toLowerCase();
        const hex = clean.startsWith("#") ? clean : `#${clean}`;
        if (REVERSE_COLOR_MAP[hex] && !newColorInputName.trim()) {
            setNewColorInputName(REVERSE_COLOR_MAP[hex]);
        }
    };

    const handleUpdateVariantName = (variantIdx, newName) => {
        setFormData(prev => {
            const variants = [...(prev.color_variants || [])];
            if (!variants[variantIdx]) return prev;
            variants[variantIdx] = { ...variants[variantIdx], color_name: newName };
            const updatedColors = variants.map(v => v.color_name).filter(Boolean).join(", ");
            return { ...prev, color_variants: variants, colors: updatedColors };
        });
    };

    const handleUpdateVariantCode = (variantIdx, newCode) => {
        setFormData(prev => {
            const variants = [...(prev.color_variants || [])];
            if (!variants[variantIdx]) return prev;
            variants[variantIdx] = { ...variants[variantIdx], color_code: newCode };
            return { ...prev, color_variants: variants };
        });
    };

    const handleAddNewColorVariant = () => {
        const name = newColorInputName.trim() || (newColorInputHex ? `Color ${newColorInputHex}` : "");
        if (!name) return;
        let hex = newColorInputHex.trim();
        if (hex && !hex.startsWith("#")) hex = "#" + hex;
        handleAddColorVariant(name, hex || "#800000");
        setNewColorInputName("");
        setNewColorInputHex("#800000");
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (subCatDropdownRef.current && !subCatDropdownRef.current.contains(e.target)) {
                setSubCatDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);
    const [pickupLocations, setPickupLocations] = useState(DEFAULT_WAREHOUSES);
    const [isSyncingWarehouses, setIsSyncingWarehouses] = useState(false);

    const fetchPickupLocations = async (force = false) => {
        try {
            setIsSyncingWarehouses(true);
            const res = await shippingApi.getPickupLocations();
            const locationsList = Array.isArray(res) ? res : (res?.locations || res?.shipping_address || []);
            if (locationsList && locationsList.length > 0) {
                setPickupLocations(locationsList);
                return locationsList;
            }
        } catch (e) {
            console.warn("Dynamic pickup locations fetch failed:", e);
        } finally {
            setIsSyncingWarehouses(false);
        }
        return pickupLocations;
    };

    const handleOpenAddModal = () => {
        fetchCategories();
        fetchPickupLocations();
        setFormData({
            ...emptyForm,
            return_policy: "Easy 3-Day Returns",
            return_days: 3,
            color_variants: [],
            active_color_idx: 0,
            size_stock: { "S": 0, "M": 0, "L": 0, "XL": 0 },
            size_pricing: {},
            variants: [],
            stock: "0"
        });
        setShowAddModal(true);
    };

    const handleSizeStockChange = (size, qty) => {
        const val = qty === "" ? "" : Math.max(0, parseInt(qty) || 0);
        setFormData(prev => {
            const updatedSizeStock = { ...(prev.size_stock || {}), [size]: val };
            const sizeValues = Object.values(updatedSizeStock).filter(v => v !== "" && !isNaN(v));
            const totalStock = sizeValues.reduce((a, b) => a + Number(b), 0);
            return {
                ...prev,
                size_stock: updatedSizeStock,
                stock: totalStock.toString()
            };
        });
    };

    const handleQuickAddAllSizes = (delta) => {
        setFormData(prev => {
            const parsedSizes = prev.sizes ? prev.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["S", "M", "L", "XL"];
            const hasVariants = Array.isArray(prev.color_variants) && prev.color_variants.length > 0;
            
            if (hasVariants) {
                const activeIdx = Math.min(prev.active_color_idx || 0, prev.color_variants.length - 1);
                const variants = [...prev.color_variants];
                if (variants[activeIdx]) {
                    const v = { ...variants[activeIdx] };
                    const vStock = { ...(v.size_stock || {}) };
                    parsedSizes.forEach(sz => {
                        const current = parseInt(vStock[sz]) || 0;
                        vStock[sz] = Math.max(0, current + delta);
                    });
                    v.size_stock = vStock;
                    variants[activeIdx] = v;
                    
                    let total = 0;
                    const globalSizeStock = {};
                    variants.forEach(vr => {
                        if (vr.size_stock) {
                            Object.entries(vr.size_stock).forEach(([s, q]) => {
                                const num = Number(q) || 0;
                                globalSizeStock[s] = (globalSizeStock[s] || 0) + num;
                                total += num;
                            });
                        }
                    });
                    return {
                        ...prev,
                        color_variants: variants,
                        size_stock: globalSizeStock,
                        stock: total.toString()
                    };
                }
            }

            const updatedSizeStock = { ...(prev.size_stock || {}) };
            parsedSizes.forEach(sz => {
                const current = parseInt(updatedSizeStock[sz]) || 0;
                updatedSizeStock[sz] = Math.max(0, current + delta);
            });
            const sizeValues = Object.values(updatedSizeStock).filter(v => v !== "" && !isNaN(v));
            const totalStock = sizeValues.reduce((a, b) => a + Number(b), 0);
            return {
                ...prev,
                size_stock: updatedSizeStock,
                stock: totalStock.toString()
            };
        });
    };

    const handleToggleSizePreset = (sizeName) => {
        setFormData(prev => {
            const currentList = prev.sizes ? prev.sizes.split(",").map(s => s.trim()).filter(Boolean) : [];
            let newList;
            const updatedSizeStock = { ...(prev.size_stock || {}) };
            if (currentList.includes(sizeName)) {
                newList = currentList.filter(s => s !== sizeName);
                delete updatedSizeStock[sizeName];
            } else {
                newList = [...currentList, sizeName];
                if (updatedSizeStock[sizeName] === undefined) {
                    updatedSizeStock[sizeName] = 0;
                }
            }

            let updatedVariants = prev.color_variants;
            if (Array.isArray(prev.color_variants) && prev.color_variants.length > 0) {
                updatedVariants = prev.color_variants.map(v => {
                    const vs = { ...(v.size_stock || {}) };
                    if (newList.includes(sizeName)) {
                        if (vs[sizeName] === undefined) vs[sizeName] = 0;
                    } else {
                        delete vs[sizeName];
                    }
                    return { ...v, size_stock: vs };
                });
            }

            let total = 0;
            if (updatedVariants && updatedVariants.length > 0) {
                updatedVariants.forEach(vr => {
                    if (vr.size_stock) {
                        Object.values(vr.size_stock).forEach(q => { total += Number(q) || 0; });
                    }
                });
            } else {
                const sizeValues = Object.values(updatedSizeStock).filter(v => v !== "" && !isNaN(v));
                total = sizeValues.length > 0 ? sizeValues.reduce((a, b) => a + Number(b), 0) : (parseInt(prev.stock) || 0);
            }

            return {
                ...prev,
                sizes: newList.join(","),
                size_stock: updatedSizeStock,
                color_variants: updatedVariants,
                stock: total.toString()
            };
        });
    };

    const showDealToast = (text, type = "success") => {
        setDealToast({ text, type });
        setTimeout(() => {
            setDealToast((prev) => (prev && prev.text === text ? null : prev));
        }, 3500);
    };

    const handleImmediateDeactivateDeal = async (p) => {
        const prodId = String(p.id || p._id || "");
        if (!prodId || togglingDealId === prodId) return;
        setTogglingDealId(prodId);
        try {
            const token = getAuthToken();
            const res = await fetch(`${API_BASE_URL}/products/deals/bogo/toggle`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    action: "deactivate",
                    product_ids: [prodId],
                }),
            });
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || "Failed to deactivate deal");
            }
            setProducts((prev) =>
                prev.map((item) =>
                    String(item.id || item._id) === prodId
                        ? {
                              ...item,
                              deal_type: null,
                              deal_text: null,
                              sale_title: null,
                              mega_sale_price: null,
                              buy_qty: null,
                              get_free_qty: null,
                              offer_description: null,
                              bogo_start_date: null,
                              bogo_end_date: null,
                              offer_visibility: false,
                              on_sale: false,
                              offer_type: "none",
                          }
                        : item
                )
            );
            window.dispatchEvent(new Event("np_announcements_updated"));
            window.dispatchEvent(new Event("np_deals_updated"));
            broadcastCacheInvalidation(["products", "deals", "all"]);
            fetchProducts();
            showDealToast(`Deal deactivated for "${p.title || p.name}".`);
        } catch (err) {
            console.error("Immediate deal deactivation error:", err);
            showDealToast(err.message || "Failed to deactivate deal", "error");
        } finally {
            setTogglingDealId(null);
        }
    };

    const handleOpenDealModal = (p) => {
        setDealModalProduct(p);
        setDealSuccessMsg("");
        const prodId = String(p.id || p._id || "");
        const curDealType = p.deal_type || (p.deal_text ? "custom" : "bogo");
        const isExpiredEnd = p.bogo_end_date && new Date(p.bogo_end_date).getTime() < Date.now();
        setDealModalForm({
            deal_type: curDealType === "none" ? "bogo" : curDealType,
            buy_qty: p.buy_qty || (curDealType === "buy2get1" ? 2 : (curDealType === "buy5get1" ? 5 : 1)),
            get_free_qty: p.get_free_qty || 1,
            deal_text: p.deal_text || "BUY 1 GET 1 FREE (BOGO)",
            offer_description: p.offer_description || "",
            regular_price: p.price ?? "",
            sale_price: p.mega_sale_price || p.price || "",
            original_price: p.original_price || (Math.round((Number(p.price) || 0) * 1.5)),
            sale_title: p.sale_title || "Mega Festive Sale",
            applicable_product_ids: prodId ? [prodId] : [],
            start_date: isExpiredEnd ? "" : (p.bogo_start_date || ""),
            end_date: isExpiredEnd ? "" : (p.bogo_end_date || ""),
            offer_status: "active",
            offer_visibility: true,
        });
    };

    const handleSaveDealOffer = async (isDuplicate = false) => {
        if (!dealModalProduct) return;
        setSavingDeal(true);
        setDealSuccessMsg("");
        try {
            const token = getAuthToken();
            const headers = {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
            };

            const isNone = dealModalForm.deal_type === "none";
            const regPrice = Number(dealModalForm.regular_price) || Number(dealModalProduct.price);
            const salePrice = Number(dealModalForm.sale_price) || regPrice;
            const newOrigPrice = Number(dealModalForm.original_price) || Number(dealModalProduct.original_price) || Math.round(regPrice * 1.5);

            if (isDuplicate) {
                // Clone product with 0 re-uploading needed!
                const newTitle = `${dealModalProduct.title} - [${isNone ? "Special Offer" : dealModalForm.deal_text}]`;
                const newSku = `${dealModalProduct.sku || "NP"}-BOGO-${Date.now().toString().slice(-4)}`;

                const clonePayload = {
                    title: newTitle,
                    description: dealModalProduct.description || "",
                    price: salePrice,
                    original_price: newOrigPrice,
                    category: dealModalProduct.category || "Uncategorized",
                    department: dealModalProduct.department || "Clothing",
                    brand: dealModalProduct.brand || "Nari Pehnawa",
                    image: dealModalProduct.image,
                    images: dealModalProduct.images || [],
                    stock: dealModalProduct.stock || 0,
                    size_stock: dealModalProduct.size_stock || {},
                    sizes: dealModalProduct.sizes || "S,M,L,XL",
                    sku: newSku,
                    fabric: dealModalProduct.fabric || "",
                    pattern: dealModalProduct.pattern || "",
                    sleeve_style: dealModalProduct.sleeve_style || "",
                    fit_type: dealModalProduct.fit_type || "",
                    delivery_charge: dealModalProduct.delivery_charge || 0,
                    is_returnable: dealModalProduct.is_returnable !== false,
                    return_policy_badge: dealModalProduct.return_policy_badge || "Easy 4-Day Returns",
                    on_sale: !isNone,
                    offer_type: isNone ? "none" : "megasale",
                    deal_type: isNone ? null : dealModalForm.deal_type,
                    deal_text: isNone ? null : dealModalForm.deal_text,
                    buy_qty: isNone ? null : dealModalForm.buy_qty,
                    get_free_qty: isNone ? null : dealModalForm.get_free_qty,
                    sale_title: isNone ? null : dealModalForm.sale_title,
                    mega_sale_price: isNone ? null : salePrice,
                };

                const res = await fetch(`${API_BASE_URL}/products/`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify(clonePayload)
                });
                if (!res.ok) throw new Error("Failed to duplicate product listing");
                setDealSuccessMsg("Duplicated as new Mega Sale / BOGO listing successfully!");
            } else {
                const prodId = String(dealModalProduct.id || dealModalProduct._id);
                const selectedIds = Array.from(
                    new Set(
                        (dealModalForm.applicable_product_ids && dealModalForm.applicable_product_ids.length > 0
                            ? dealModalForm.applicable_product_ids
                            : [prodId]
                        ).map(String)
                    )
                );

                const shouldDeactivate = isNone || dealModalForm.offer_status === "inactive";
                if (shouldDeactivate) {
                    const toggleRes = await fetch(`${API_BASE_URL}/products/deals/bogo/toggle`, {
                        method: "POST",
                        headers,
                        body: JSON.stringify({
                            action: "deactivate",
                            product_ids: selectedIds,
                        }),
                    });
                    if (!toggleRes.ok) throw new Error("Failed to deactivate deal");
                    setDealSuccessMsg("Deal deactivated across selected products.");
                    showDealToast("Deal deactivated successfully.");
                } else {
                    // 1. Save price/title/custom deal_type on the primary product
                    const updatePayload = {
                        price: regPrice,
                        mega_sale_price: salePrice,
                        original_price: newOrigPrice,
                        on_sale: true,
                        offer_type: "megasale",
                        deal_type: dealModalForm.deal_type,
                        deal_text: dealModalForm.deal_text,
                        buy_qty: Math.max(1, Number(dealModalForm.buy_qty) || 1),
                        get_free_qty: Math.max(1, Number(dealModalForm.get_free_qty) || 1),
                        sale_title: dealModalForm.sale_title,
                        offer_description: dealModalForm.offer_description || null,
                        bogo_start_date: dealModalForm.start_date || null,
                        bogo_end_date: dealModalForm.end_date || null,
                        offer_visibility: dealModalForm.offer_visibility !== false,
                    };
                    const res = await fetch(`${API_BASE_URL}/products/${prodId}`, {
                        method: "PUT",
                        headers,
                        body: JSON.stringify(updatePayload)
                    });
                    if (!res.ok) {
                        const errBody = await res.json().catch(() => ({}));
                        const detail = Array.isArray(errBody.detail)
                            ? errBody.detail.map((d) => d.msg || JSON.stringify(d)).join("; ")
                            : errBody.detail;
                        throw new Error(detail || "Failed to update product offer");
                    }

                    // 2. If BOGO deal or multiple products selected, sync via /products/deals/bogo/toggle
                    if (dealModalForm.deal_type === "bogo" || selectedIds.length > 1) {
                        const toggleRes = await fetch(`${API_BASE_URL}/products/deals/bogo/toggle`, {
                            method: "POST",
                            headers,
                            body: JSON.stringify({
                                action: "activate",
                                product_ids: selectedIds,
                                deal_title: dealModalForm.deal_text || dealModalForm.sale_title || "BUY 1 GET 1 FREE (BOGO)",
                                offer_description: dealModalForm.offer_description || null,
                                buy_qty: Math.max(1, Number(dealModalForm.buy_qty) || 1),
                                get_free_qty: Math.max(1, Number(dealModalForm.get_free_qty) || 1),
                                mega_sale_price: salePrice,
                                start_date: dealModalForm.start_date || null,
                                end_date: dealModalForm.end_date || null,
                                offer_visibility: dealModalForm.offer_visibility !== false,
                            }),
                        });
                        if (!toggleRes.ok) {
                            const errBody = await toggleRes.json().catch(() => ({}));
                            throw new Error(errBody.detail || "Failed to activate deal on selected products");
                        }
                    }

                    setDealSuccessMsg(`Deal activated on ${selectedIds.length} product(s)! Regular price kept at ₹${regPrice.toLocaleString()}.`);
                    showDealToast(`BOGO deal activated for ${selectedIds.length} product(s)!`);
                }
            }

            await fetchProducts();
            window.dispatchEvent(new Event("np_announcements_updated"));
            window.dispatchEvent(new Event("np_deals_updated"));
            broadcastCacheInvalidation(["products", "deals", "all"]);
            setTimeout(() => {
                setDealModalProduct(null);
                setDealSuccessMsg("");
            }, 1200);
        } catch (err) {
            console.error("Deal error:", err);
            alert("Error updating deal: " + err.message);
        } finally {
            setSavingDeal(false);
        }
    };

    const getAuthToken = () => localStorage.getItem("neel_token") || localStorage.getItem("token") || "";

    const fetchProducts = async () => {
        try {
            setLoading(true);
            setError(null);
            fetchPickupLocations();
            const token = getAuthToken();
            const headers = {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
            };

            const [countResponse, response] = await Promise.all([
                fetch(`${API_BASE_URL}/products/count`, { headers }).catch(() => null),
                fetch(`${API_BASE_URL}/products/?limit=5000`, { headers }).catch(() => null),
            ]);

            if ((response && response.status === 401) || (countResponse && countResponse.status === 401)) {
                localStorage.removeItem("neel_admin_user");
                localStorage.removeItem("neel_token");
                localStorage.removeItem("token");
                window.location.href = "/";
                return;
            }

            if (!response || !response.ok) {
                throw new Error("Failed to fetch products");
            }

            const data = await response.json();
            const productsList = Array.isArray(data) ? data : [];

            if (countResponse && countResponse.ok) {
                const countData = await countResponse.json();
                setTotalProducts(countData.count ?? productsList.length);
            } else {
                setTotalProducts(productsList.length);
            }

            const transformedProducts = productsList.map((product) => ({
                ...product,
                id: product._id || product.id,
                title: product.name || product.title,
                stock: product.stock_quantity || product.stock || 0,
                sku: product.sku || product._id?.slice(-8).toUpperCase() || "N/A",
                brand: product.brand || "Nari Pehnawa"
            }));

            setProducts(transformedProducts);
        } catch (err) {
            setError(err.message);
            console.error("Error fetching products:", err);
        } finally {
            setLoading(false);
        }
    };

    const fetchBrands = async () => {
        try {
            setBrandsLoading(true);
            const token = getAuthToken();
            const res = await fetch(`${API_BASE_URL}/brands/admin/all`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
            });
            if (res.ok) {
                const data = await res.json();
                setBrands(Array.isArray(data) ? data : []);
            }
        } catch (err) {
            console.error("Error fetching brands:", err);
        } finally {
            setBrandsLoading(false);
        }
    };

    useEffect(() => {
        fetchProducts();
        fetchBrands();
        fetchCategories();
        fetchDepartments();
        fetchSellerProducts();
    }, []);

    // Inline stock editing
    const handleUpdateStock = async (productId, newStock) => {
        try {
            const token = getAuthToken();
            const prod = products.find(p => p.id === productId);
            if (!prod) return;

            const res = await fetch(`${API_BASE_URL}/products/${productId}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    stock_quantity: parseInt(newStock),
                    in_stock: parseInt(newStock) > 0
                })
            });

            if (res.ok) {
                setProducts(prev => prev.map(p => p.id === productId ? { ...p, stock: parseInt(newStock) } : p));
            } else {
                alert("Failed to update stock quantity on server");
            }
        } catch (e) {
            console.error(e);
        }
    };

    // Product form handlers
    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const token = getAuthToken();
            const parsedSizes = formData.sizes ? formData.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["S", "M", "L", "XL"];
            const parsedColors = formData.colors ? formData.colors.split(",").map(c => c.trim()).filter(Boolean) : [];
            
            // Map clean size_stock from formData.size_stock
            const cleanSizeStock = {};
            if (parsedSizes.length > 0) {
                parsedSizes.forEach(sz => {
                    const q = formData.size_stock?.[sz];
                    cleanSizeStock[sz] = (q !== "" && !isNaN(q)) ? Math.max(0, parseInt(q)) : 0;
                });
            } else if (formData.size_stock && Object.keys(formData.size_stock).length > 0) {
                Object.entries(formData.size_stock).forEach(([sz, q]) => {
                    cleanSizeStock[sz] = (q !== "" && !isNaN(q)) ? Math.max(0, parseInt(q)) : 0;
                });
            }

            const colorVariants = Array.isArray(formData.color_variants) ? formData.color_variants : [];
            let variantTotalStock = 0;
            const variantSizeStockAgg = {};
            if (colorVariants.length > 0) {
                colorVariants.forEach(v => {
                    if (v.size_stock) {
                        Object.entries(v.size_stock).forEach(([sz, q]) => {
                            const num = Math.max(0, parseInt(q) || 0);
                            variantSizeStockAgg[sz] = (variantSizeStockAgg[sz] || 0) + num;
                            variantTotalStock += num;
                        });
                    }
                });
            }

            const sizeStockSum = Object.values(cleanSizeStock).reduce((a, b) => a + Number(b), 0);
            const totalStock = variantTotalStock > 0 
                ? variantTotalStock 
                : (sizeStockSum > 0 ? sizeStockSum : (formData.stock ? Math.max(0, parseInt(formData.stock)) : 0));

            const finalSizeStock = variantTotalStock > 0 ? variantSizeStockAgg : cleanSizeStock;

            const variantImages = colorVariants.flatMap(v => v.images || (v.image ? [v.image] : [])).filter(Boolean);
            const allImages = (formData.images && formData.images.length > 0)
                ? Array.from(new Set([...formData.images.filter(Boolean), ...variantImages]))
                : Array.from(new Set([...(formData.image ? [formData.image] : []), ...variantImages]));
            const primaryImage = formData.image || colorVariants[0]?.image || allImages[0] || "";
            const orderedImages = primaryImage 
                ? [primaryImage, ...allImages.filter(img => img !== primaryImage)] 
                : allImages;

            const variantColorNames = colorVariants.map(v => v.color_name).filter(Boolean);
            const finalColors = variantColorNames.length > 0 ? variantColorNames : parsedColors;

            const productData = {
                name: formData.title || "",
                description: formData.description || "",
                price: formData.price ? parseFloat(formData.price) : 0.0,
                original_price: formData.original_price ? parseFloat(formData.original_price) : null,
                discount: formData.discount ? parseInt(formData.discount) : null,
                stock_quantity: totalStock,
                category: formData.category || "",
                sub_category: formData.sub_category || null,
                sub_categories: Array.isArray(formData.sub_categories) && formData.sub_categories.length > 0
                    ? formData.sub_categories
                    : (formData.sub_category ? formData.sub_category.split(",").map(s => s.trim()).filter(Boolean) : []),
                department: formData.department || (categoriesList.find(c => c.name === formData.category)?.department || "Women"),
                image: primaryImage,
                images: orderedImages,
                color_variants: colorVariants,
                brand: formData.brand || "Nari Pehnawa",
                on_sale: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") && formData.offer_type !== "none",
                is_new: true,
                in_stock: totalStock > 0,
                sizes: parsedSizes.length > 0 ? parsedSizes : ["Free Size"],
                size_stock: finalSizeStock,
                size_pricing: formData.size_pricing || {},
                variants: Array.isArray(formData.variants) ? formData.variants : [],
                colors: finalColors,
                fabric: formData.fabric || null,
                pattern: formData.pattern || null,
                sleeve_type: formData.sleeve_type || null,
                fit_type: formData.fit_type || "Regular Fit",
                occasion: formData.occasion || null,
                country_of_origin: formData.country_of_origin || "India",
                hsn_code: formData.hsn_code || "",
                wash_care: formData.wash_care || null,
                is_returnable: formData.is_returnable !== false,
                return_policy: formData.return_policy || "Easy 3-Day Returns",
                return_days: Number(formData.return_days) || 3,
                offer_type: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") ? "megasale" : (formData.offer_type === "coupon" ? "coupon" : "none"),
                sale_title: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") ? (formData.sale_title || "Mega Festive Sale") : null,
                deal_type: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") ? (formData.deal_type || "bogo") : null,
                deal_text: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") ? (formData.deal_text || "BUY 1 GET 1 FREE (BOGO)") : null,
                buy_qty: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") ? (parseInt(formData.buy_qty) || 1) : null,
                get_free_qty: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") ? (parseInt(formData.get_free_qty) || 1) : null,
                mega_sale_price: (formData.offer_type === "megasale" || formData.offer_type === "flash_sale") && formData.mega_sale_price ? parseFloat(formData.mega_sale_price) : null,
                offer_code: formData.offer_type === "coupon" && formData.offer_code ? formData.offer_code : null,
                offer_text: formData.offer_type === "coupon" && formData.offer_text ? formData.offer_text : null,
                highlights: formData.highlights
                    ? formData.highlights.split("\n").map(h => h.trim()).filter(Boolean)
                    : [],
                style_tip: formData.style_tip ? formData.style_tip.trim() : null,
                is_customizable: formData.is_customizable !== false,
                customization_type: formData.customization_type || (formData.customization_scope === "top_only" ? "Top" : formData.customization_scope === "bottom_only" ? "Bottom" : "Top & Bottom"),
                customization_scope: formData.customization_scope || (formData.customization_type === "Top" ? "top_only" : formData.customization_type === "Bottom" ? "bottom_only" : "both"),
                tailoring_price: formData.tailoring_price !== undefined && formData.tailoring_price !== null && formData.tailoring_price !== "" ? parseInt(formData.tailoring_price) : 0,
                delivery_charge: formData.delivery_charge !== "" ? parseFloat(formData.delivery_charge) : 0.0,
                pickup_location: formData.pickup_location || null,
                size_chart_image: formData.size_chart_image || null,
                size_chart_text: formData.size_chart_text || null,
                size_chart_data: formData.size_chart_data || null,
                warehouse_stock: { "All": totalStock },
                warehouse_size_stock: { "Default": cleanSizeStock }
            };

            let res;
            if (showEditModal && editingProductId) {
                res = await fetch(`${API_BASE_URL}/products/${editingProductId}`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(productData),
                });
            } else {
                res = await fetch(`${API_BASE_URL}/products/`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(productData),
                });
            }

            if (!res.ok) {
                const errJson = await res.json().catch(() => ({}));
                const errMsg = errJson.detail || (typeof errJson === "string" ? errJson : "Failed to save product");
                throw new Error(typeof errMsg === "object" ? JSON.stringify(errMsg) : errMsg);
            }

            setShowAddModal(false);
            setShowEditModal(false);
            setEditingProductId(null);
            setFormData(emptyForm);
            fetchProducts();
            broadcastCacheInvalidation(["products", "deals", "all"]);
        } catch (err) {
            alert(`Error saving product: ${err.message}`);
        }
    };

    const handleImageFileUpload = async (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        setUploadingImage(true);
        try {
            const token = getAuthToken();
            const fd = new FormData();
            files.forEach(f => fd.append("files", f));

            let uploadedUrls = [];
            try {
                const res = await fetch(`${API_BASE_URL}/upload/images`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                    body: fd,
                });
                if (res.ok) {
                    const data = await res.json();
                    uploadedUrls = (data.urls || []).map(u => u.startsWith("http") ? u : `${API_BASE_URL}${u}`);
                }
            } catch (err) {
                console.warn("Batch upload failed, fallback to individual:", err);
            }

            if (uploadedUrls.length === 0) {
                for (const file of files) {
                    const singleFd = new FormData();
                    singleFd.append("file", file);
                    const singleRes = await fetch(`${API_BASE_URL}/upload/image`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                        body: singleFd,
                    });
                    if (singleRes.ok) {
                        const sData = await singleRes.json();
                        uploadedUrls.push(sData.url.startsWith("http") ? sData.url : `${API_BASE_URL}${sData.url}`);
                    }
                }
            }

            if (uploadedUrls.length === 0) {
                throw new Error("No images were uploaded. Please verify file type and size.");
            }

            setFormData(prev => {
                const existing = prev.images || (prev.image ? [prev.image] : []);
                const combined = [...existing, ...uploadedUrls];
                const primary = prev.image || combined[0] || "";
                return {
                    ...prev,
                    image: primary,
                    images: combined
                };
            });
        } catch (err) {
            alert(`Image upload error: ${err.message}`);
        } finally {
            setUploadingImage(false);
            if (e.target) e.target.value = "";
        }
    };

    const handleSetPrimaryImage = (imgUrl) => {
        setFormData(prev => {
            const currentList = prev.images && prev.images.length > 0 ? prev.images : (prev.image ? [prev.image] : []);
            const filtered = currentList.filter(img => img !== imgUrl);
            const reordered = [imgUrl, ...filtered];
            return {
                ...prev,
                image: imgUrl,
                images: reordered
            };
        });
    };

    const handleSizeChartUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingSizeChart(true);
        try {
            const token = getAuthToken();
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch(`${API_BASE_URL}/upload/image`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                body: fd,
            });
            if (res.ok) {
                const data = await res.json();
                const url = data.url.startsWith("http") ? data.url : `${API_BASE_URL}${data.url}`;
                setFormData(prev => ({
                    ...prev,
                    size_chart_image: url
                }));
            } else {
                throw new Error("Failed to upload size chart image");
            }
        } catch (err) {
            alert(`Size chart upload error: ${err.message}`);
        } finally {
            setUploadingSizeChart(false);
            if (e.target) e.target.value = "";
        }
    };

    const handleRemoveImage = (indexToRemove) => {
        setFormData(prev => {
            const currentList = prev.images || (prev.image ? [prev.image] : []);
            const updated = currentList.filter((_, idx) => idx !== indexToRemove);
            const primaryStillExists = updated.includes(prev.image);
            const newPrimary = primaryStillExists ? prev.image : (updated[0] || "");
            return {
                ...prev,
                image: newPrimary,
                images: updated
            };
        });
    };

    // ── Color Variants Management Helpers ──
    const PRESET_COLOR_OPTIONS = [
        { name: "Maroon", hex: "#800000" },
        { name: "Emerald Green", hex: "#046A38" },
        { name: "Royal Blue", hex: "#4169E1" },
        { name: "Blush Pink", hex: "#FFB6C1" },
        { name: "Mustard Yellow", hex: "#E1AD01" },
        { name: "Wine Red", hex: "#722F37" },
        { name: "Navy Blue", hex: "#000080" },
        { name: "Teal", hex: "#008080" },
        { name: "Black", hex: "#1A1A1A" },
        { name: "White", hex: "#FFFFFF" }
    ];

    const handleAddColorVariant = (colorName, colorHex = "#800000") => {
        const cleanName = (colorName || "").trim();
        if (!cleanName) return;
        setFormData(prev => {
            let currentVariants = Array.isArray(prev.color_variants) ? [...prev.color_variants] : [];

            // If variant already exists (case-insensitive), just switch active tab to it
            const exists = currentVariants.find(v => v.color_name?.toLowerCase() === cleanName.toLowerCase());
            if (exists) {
                const idx = currentVariants.indexOf(exists);
                return { ...prev, active_color_idx: idx };
            }

            const parsedSizes = prev.sizes ? prev.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["XS", "S", "M", "L", "XL", "XXL", "Free Size"];
            const initialSizeStock = {};
            parsedSizes.forEach(s => { initialSizeStock[s] = 0; });

            // If this is the FIRST color variant and there were already generic photos uploaded in single mode,
            // migrate those photos into this first color variant so no user uploads are lost
            let initialImages = [];
            let initialImage = "";
            if (currentVariants.length === 0 && ((prev.images && prev.images.length > 0) || prev.image)) {
                initialImages = prev.images && prev.images.length > 0 ? [...prev.images] : (prev.image ? [prev.image] : []);
                initialImage = prev.image || initialImages[0] || "";
            }

            const newVariant = {
                color_name: cleanName,
                color_code: colorHex,
                image: initialImage,
                images: initialImages,
                size_stock: initialSizeStock,
                sku: `${cleanName.slice(0, 3).toUpperCase()}`
            };
            const updated = [...currentVariants, newVariant];
            const updatedColors = updated.map(v => v.color_name).filter(Boolean).join(", ");
            return {
                ...prev,
                color_variants: updated,
                colors: updatedColors,
                active_color_idx: updated.length - 1
            };
        });
    };

    const handleRemoveColorVariant = (indexToRemove) => {
        setFormData(prev => {
            const currentVariants = Array.isArray(prev.color_variants) ? prev.color_variants.filter((_, idx) => idx !== indexToRemove) : [];
            const newActive = Math.max(0, (prev.active_color_idx || 0) >= currentVariants.length ? currentVariants.length - 1 : (prev.active_color_idx || 0));
            const updatedColors = currentVariants.map(v => v.color_name).filter(Boolean).join(", ");

            let total = 0;
            const globalSizeStock = {};
            currentVariants.forEach(vr => {
                if (vr.size_stock) {
                    Object.entries(vr.size_stock).forEach(([s, q]) => {
                        const num = Number(q) || 0;
                        globalSizeStock[s] = (globalSizeStock[s] || 0) + num;
                        total += num;
                    });
                }
            });

            return {
                ...prev,
                color_variants: currentVariants,
                colors: updatedColors,
                active_color_idx: newActive,
                size_stock: currentVariants.length > 0 ? globalSizeStock : prev.size_stock,
                stock: currentVariants.length > 0 ? total.toString() : prev.stock
            };
        });
    };

    const handleVariantImageUpload = async (e, variantIdx) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        setUploadingImage(true);
        try {
            const token = getAuthToken();
            const fd = new FormData();
            files.forEach(f => fd.append("files", f));

            let uploadedUrls = [];
            try {
                const res = await fetch(`${API_BASE_URL}/upload/images`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                    body: fd,
                });
                if (res.ok) {
                    const data = await res.json();
                    uploadedUrls = (data.urls || []).map(u => u.startsWith("http") ? u : `${API_BASE_URL}${u}`);
                }
            } catch (err) {
                console.warn("Batch upload fallback:", err);
            }

            if (uploadedUrls.length === 0) {
                for (const file of files) {
                    const singleFd = new FormData();
                    singleFd.append("file", file);
                    const singleRes = await fetch(`${API_BASE_URL}/upload/image`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                        body: singleFd,
                    });
                    if (singleRes.ok) {
                        const sData = await singleRes.json();
                        uploadedUrls.push(sData.url.startsWith("http") ? sData.url : `${API_BASE_URL}${sData.url}`);
                    }
                }
            }

            if (uploadedUrls.length === 0) throw new Error("No images were uploaded.");

            setFormData(prev => {
                const variants = [...(prev.color_variants || [])];
                if (!variants[variantIdx]) return prev;
                const v = { ...variants[variantIdx] };
                const currentImgs = Array.isArray(v.images) ? v.images : (v.image ? [v.image] : []);
                const combined = [...currentImgs, ...uploadedUrls];
                v.images = combined;
                v.image = v.image || combined[0] || "";
                variants[variantIdx] = v;

                return {
                    ...prev,
                    image: prev.image || (variantIdx === 0 ? v.image : prev.image),
                    color_variants: variants
                };
            });
        } catch (err) {
            alert(`Image upload error: ${err.message}`);
        } finally {
            setUploadingImage(false);
            if (e.target) e.target.value = "";
        }
    };

    const handleSetVariantPrimaryImage = (variantIdx, imgUrl) => {
        setFormData(prev => {
            const variants = [...(prev.color_variants || [])];
            if (!variants[variantIdx]) return prev;
            const v = { ...variants[variantIdx] };
            const currentImgs = Array.isArray(v.images) ? v.images : [];
            const reordered = [imgUrl, ...currentImgs.filter(i => i !== imgUrl)];
            v.image = imgUrl;
            v.images = reordered;
            variants[variantIdx] = v;
            return {
                ...prev,
                color_variants: variants,
                ...(variantIdx === 0 ? { image: imgUrl } : {})
            };
        });
    };

    const handleRemoveVariantImage = (variantIdx, imgIdx) => {
        setFormData(prev => {
            const variants = [...(prev.color_variants || [])];
            if (!variants[variantIdx]) return prev;
            const v = { ...variants[variantIdx] };
            const currentImgs = Array.isArray(v.images) ? v.images.filter((_, i) => i !== imgIdx) : [];
            v.images = currentImgs;
            v.image = currentImgs.includes(v.image) ? v.image : (currentImgs[0] || "");
            variants[variantIdx] = v;
            return {
                ...prev,
                color_variants: variants
            };
        });
    };

    const handleVariantSizeStockChange = (variantIdx, size, qty) => {
        const val = qty === "" ? "" : Math.max(0, parseInt(qty) || 0);
        setFormData(prev => {
            const variants = [...(prev.color_variants || [])];
            if (!variants[variantIdx]) return prev;
            const v = { ...variants[variantIdx] };
            v.size_stock = { ...(v.size_stock || {}), [size]: val };
            variants[variantIdx] = v;

            let total = 0;
            const globalSizeStock = {};
            variants.forEach(vr => {
                if (vr.size_stock) {
                    Object.entries(vr.size_stock).forEach(([s, q]) => {
                        const num = Number(q) || 0;
                        globalSizeStock[s] = (globalSizeStock[s] || 0) + num;
                        total += num;
                    });
                }
            });

            return {
                ...prev,
                color_variants: variants,
                size_stock: globalSizeStock,
                stock: total.toString()
            };
        });
    };

    const handleEdit = (product) => {
        fetchCategories();
        fetchPickupLocations();
        setEditingProductId(product.id || product._id);

        let initialSizeStock = { ...(product.size_stock || {}) };
        if (Object.keys(initialSizeStock).length === 0 && product.warehouse_size_stock) {
            Object.values(product.warehouse_size_stock).forEach(whSizes => {
                if (whSizes && typeof whSizes === "object") {
                    Object.entries(whSizes).forEach(([sz, q]) => {
                        const num = Number(q) || 0;
                        if (num > 0) {
                            initialSizeStock[sz] = (initialSizeStock[sz] || 0) + num;
                        }
                    });
                }
            });
        }

        const parsedSizes = Array.isArray(product.sizes)
            ? product.sizes
            : (product.sizes ? product.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["S", "M", "L", "XL"]);

        parsedSizes.forEach(sz => {
            if (initialSizeStock[sz] === undefined) {
                initialSizeStock[sz] = 0;
            }
        });

        const rawImages = Array.isArray(product.images) && product.images.length > 0
            ? product.images
            : (product.image ? [product.image] : []);
        const primaryImg = product.image || rawImages[0] || "";
        const allImgs = [...rawImages];
        if (primaryImg && !allImgs.includes(primaryImg)) {
            allImgs.unshift(primaryImg);
        }

        setFormData({
            title: product.title || product.name || "",
            description: product.description || "",
            price: product.price || "",
            original_price: product.original_price || "",
            discount: product.discount || "",
            stock: (product.stock ?? product.stock_quantity ?? 0).toString(),
            category: product.category || "",
            sub_category: product.sub_category || "",
            sub_categories: Array.isArray(product.sub_categories) && product.sub_categories.length > 0
                ? product.sub_categories
                : (product.sub_category ? product.sub_category.split(",").map(s => s.trim()).filter(Boolean) : []),
            department: product.department || (categoriesList.find(c => c.name === product.category)?.department || "Women"),
            image: primaryImg,
            images: allImgs,
            sku: product.sku || "",
            sizes: parsedSizes.join(","),
            size_stock: initialSizeStock,
            size_pricing: product.size_pricing || {},
            variants: Array.isArray(product.variants) ? product.variants : [],
            colors: Array.isArray(product.colors) ? product.colors.join(",") : (product.colors || ""),
            fabric: product.fabric || "",
            brand: product.brand || "Nari Pehnawa",
            delivery_charge: product.delivery_charge !== undefined && product.delivery_charge !== null ? product.delivery_charge : "",
            pickup_location: product.pickup_location || "",
            warehouse_stock: product.warehouse_stock || {},
            warehouse_size_stock: product.warehouse_size_stock || {},
            is_returnable: product.is_returnable !== false,
            return_policy: product.return_policy || "Easy 3-Day Returns",
            return_days: product.return_days || 3,
            color_variants: Array.isArray(product.color_variants) ? product.color_variants : [],
            active_color_idx: 0,
            pattern: product.pattern || "",
            sleeve_type: product.sleeve_type || "",
            fit_type: product.fit_type || "Regular Fit",
            occasion: product.occasion || "Festive, Casual, Office Wear",
            country_of_origin: product.country_of_origin || "India",
            hsn_code: product.hsn_code || "",
            wash_care: product.wash_care || "Hand Wash or Gentle Machine Wash in Cold Water",
            offer_type: ((product.offer_type === "megasale" || product.offer_type === "flash_sale" || Boolean(product.deal_text)) && product.offer_type !== "none")
                ? "megasale"
                : (product.offer_code ? "coupon" : "none"),
            sale_title: product.sale_title || "Mega Festive Sale",
            deal_type: product.deal_type || (product.deal_text ? "custom" : "bogo"),
            deal_text: product.deal_text || "",
            buy_qty: product.buy_qty || 1,
            get_free_qty: product.get_free_qty || 1,
            on_sale: ((product.offer_type === "megasale" || product.offer_type === "flash_sale" || Boolean(product.deal_text)) && product.offer_type !== "none") || false,
            mega_sale_price: product.mega_sale_price || "",
            offer_code: product.offer_code || "",
            offer_text: product.offer_text || "",
            highlights: Array.isArray(product.highlights) ? product.highlights.join("\n") : (product.highlights || ""),
            style_tip: product.style_tip || "",
            is_customizable: product.is_customizable !== false,
            customization_type: product.customization_type || (product.customization_scope === "top_only" ? "Top" : product.customization_scope === "bottom_only" ? "Bottom" : "Top & Bottom"),
            customization_scope: product.customization_scope || (product.customization_type === "Top" ? "top_only" : product.customization_type === "Bottom" ? "bottom_only" : "both"),
            tailoring_price: product.tailoring_price ?? 0,
            size_chart_image: product.size_chart_image || "",
            size_chart_text: product.size_chart_text || "",
            size_chart_data: product.size_chart_data || null
        });
        setShowEditModal(true);
    };

    const handleDelete = async (productId) => {
        if (!window.confirm("Are you sure you want to delete this product?")) return;
        try {
            const token = getAuthToken();
            const res = await fetch(`${API_BASE_URL}/products/${productId}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok && res.status !== 404) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || "Failed to delete product");
            }
            // Remove from state immediately and refresh product list
            setProducts(prev => prev.filter(p => p.id !== productId && p._id !== productId));
            fetchProducts();
            broadcastCacheInvalidation(["products", "deals", "all"]);
        } catch (err) {
            alert(`Error: ${err.message}`);
        }
    };

    // Brand form submissions (Live CRUD with Backend API)
    const handleAddBrand = async (e) => {
        e.preventDefault();
        if (!newBrand.name.trim()) return;
        try {
            const token = getAuthToken();
            const res = await fetch(`${API_BASE_URL}/brands/`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    name: newBrand.name.trim(),
                    country: newBrand.country || "India",
                    status: newBrand.status || "Active"
                }),
            });
            if (res.ok) {
                const createdBrand = await res.json();
                setBrands(prev => [...prev, createdBrand]);
                setNewBrand({ name: "", country: "", status: "Active" });
                setShowAddBrandModal(false);
            } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.detail || "Failed to create brand");
            }
        } catch (err) {
            console.error("Error adding brand:", err);
            alert("Network error creating brand");
        }
    };

    const handleEditBrand = (b) => {
        setEditingBrand(b);
        setNewBrand({ name: b.name, country: b.country || "India", status: b.status || "Active" });
        setShowEditBrandModal(true);
    };

    const handleUpdateBrandSubmit = async (e) => {
        e.preventDefault();
        if (!newBrand.name.trim() || !editingBrand) return;
        const brandId = editingBrand.id || editingBrand._id;
        const oldName = editingBrand.name;
        const newName = newBrand.name.trim();

        try {
            const token = getAuthToken();
            const res = await fetch(`${API_BASE_URL}/brands/${brandId}`, {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    name: newName,
                    country: newBrand.country || "India",
                    status: newBrand.status || "Active"
                }),
            });
            if (res.ok) {
                const updated = await res.json();
                setBrands(prev => prev.map(b => (b.id === brandId || b._id === brandId) ? updated : b));
                if (oldName !== newName) {
                    setProducts(prev => prev.map(p => p.brand === oldName ? { ...p, brand: newName } : p));
                }
                setShowEditBrandModal(false);
                setEditingBrand(null);
                setNewBrand({ name: "", country: "", status: "Active" });
            } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.detail || "Failed to update brand");
            }
        } catch (err) {
            console.error("Error updating brand:", err);
            alert("Network error updating brand");
        }
    };

    const handleDeleteBrand = async (brandItem) => {
        const brandId = typeof brandItem === "object" ? (brandItem.id || brandItem._id) : brandItem;
        const brandName = typeof brandItem === "object" ? brandItem.name : "this brand";
        if (!window.confirm(`Are you sure you want to delete brand "${brandName}"?`)) return;

        try {
            const token = getAuthToken();
            const res = await fetch(`${API_BASE_URL}/brands/${brandId}`, {
                method: "DELETE",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
            });
            if (res.ok) {
                setBrands(prev => prev.filter(b => (b.id !== brandId && b._id !== brandId)));
            } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.detail || "Failed to delete brand");
            }
        } catch (err) {
            console.error("Error deleting brand:", err);
            alert("Network error deleting brand");
        }
    };

    const availableDepartments = departmentsList.length > 0
        ? departmentsList.map(d => d.name)
        : Array.from(
            new Set([
                "Clothing",
                "Jewellery",
                "Footwear",
                "Accessories",
                ...categoriesList.map((c) => c.department).filter(Boolean),
                ...products.map((p) => p.department).filter(Boolean),
            ])
        );

    // Filter, Sort, Pagination computation
    const filteredProducts = products.filter((product) => {
        const q = searchQuery.toLowerCase().trim();
        const prodDept = product.department || (categoriesList.find(c => c.name?.toLowerCase() === product.category?.toLowerCase())?.department || "Clothing");
        const matchesDepartment = filterDepartment === "all" || prodDept.toLowerCase() === filterDepartment.toLowerCase();
        const matchesCategory = filterCategory === "all" || product.category === filterCategory;

        if (!matchesDepartment || !matchesCategory) return false;
        if (filterOnlyDeals && !product.deal_text && !product.on_sale && product.offer_type !== "megasale") return false;
        const stNum = parseInt(product.stock ?? product.stock_quantity ?? 0, 10) || 0;
        if (filterStockStatus === "in_stock" && stNum <= 0) return false;
        if (filterStockStatus === "out_of_stock" && stNum > 0) return false;
        if (filterStockStatus === "low_stock" && (stNum <= 0 || stNum > 5)) return false;
        if (filterSize !== "all") {
            const pSizes = Array.isArray(product.sizes) ? product.sizes : String(product.sizes || "").split(",").map(s => s.trim());
            if (!pSizes.some(s => s.toLowerCase() === filterSize.toLowerCase())) return false;
        }
        if (filterColor !== "all") {
            const pCols = [
                ...(Array.isArray(product.colors) ? product.colors : []),
                ...((product.color_variants || []).map(cv => cv.color_name)),
            ];
            if (!pCols.some(c => String(c || "").toLowerCase() === filterColor.toLowerCase())) return false;
        }
        if (!q) return true;

        const matchesSearch = 
            (product.title || "").toLowerCase().includes(q) || 
            (product.sku || "").toLowerCase().includes(q) ||
            (product.category || "").toLowerCase().includes(q) ||
            prodDept.toLowerCase().includes(q) ||
            (product.brand || "").toLowerCase().includes(q) ||
            (product.fabric || "").toLowerCase().includes(q) ||
            (product.pickup_location || "").toLowerCase().includes(q) ||
            (product.tags || []).some(t => String(t).toLowerCase().includes(q));

        return matchesSearch;
    });

    const sortedProducts = [...filteredProducts].sort((a, b) => {
        if (sortBy === "name_asc" || sortBy === "name") return (a.title || "").localeCompare(b.title || "");
        if (sortBy === "name_desc") return (b.title || "").localeCompare(a.title || "");
        if (sortBy === "price_asc" || sortBy === "price") return (a.price || 0) - (b.price || 0);
        if (sortBy === "price_desc") return (b.price || 0) - (a.price || 0);
        if (sortBy === "stock_asc" || sortBy === "stock") return (a.stock || 0) - (b.stock || 0);
        if (sortBy === "stock_desc") return (b.stock || 0) - (a.stock || 0);
        if (sortBy === "newest") return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        return 0;
    });

    // Pagination items slices
    const totalPages = Math.ceil(sortedProducts.length / itemsPerPage);
    const paginatedProducts = sortedProducts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    const getStockBadge = (stock) => {
        if (stock <= 0) return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">Out of Stock</span>;
        if (stock <= 5) return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">Low Stock</span>;
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">In Stock</span>;
    };

    // Export capabilities
    const handleExportCSV = () => {
        let csvContent = "data:text/csv;charset=utf-8,";
        if (activeTab === "brands") {
            csvContent += "Brand ID,Brand Name,Slug,Country,Status\n";
            brands.forEach(b => {
                csvContent += `"${b.id}","${b.name}","${b.slug}","${b.country}","${b.status}"\n`;
            });
        } else {
            csvContent += "SKU,Product Name,Category,Price,Original Price,Stock,Brand\n";
            filteredProducts.forEach(p => {
                csvContent += `"${p.sku}","${p.title}","${p.category}",${p.price},${p.original_price || p.price},${p.stock},"${p.brand}"\n`;
            });
        }
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `products_${activeTab}_export.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const totalStockUnits = filteredProducts.reduce((acc, p) => acc + (parseInt(p.stock || 0) || 0), 0);
    const totalStockValuation = filteredProducts.reduce((acc, p) => acc + ((parseFloat(p.price) || 0) * (parseInt(p.stock || 0) || 0)), 0);
    const lowStockCount = filteredProducts.filter(p => (parseInt(p.stock || 0) || 0) <= 5).length;

    const handlePrintFullCatalog = () => {
        const printWindow = window.open('', '_blank');
        const todayStr = formatIndianDate(new Date());
        
        const rowsHtml = products.map((p, idx) => {
            const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=80x80&data=${encodeURIComponent('https://naripehnawa.com/product/' + p.id)}`;
            const stockVal = (parseFloat(p.price) || 0) * (parseInt(p.stock || 0) || 0);
            return `
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: center;">${idx + 1}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: center;">
                        ${p.image ? `<img src="${p.image}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 4px;" />` : ''}
                    </td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; font-family: monospace;">${p.sku || 'N/A'}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; font-weight: bold;">
                        ${p.title}
                        ${p.pickup_location ? `<div style="font-size: 10px; color: #555;">Warehouse: ${p.pickup_location}</div>` : ''}
                    </td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd;">${p.category || 'N/A'}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right; font-family: monospace;">₹${(p.price || 0).toLocaleString('en-IN')}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: center; font-family: monospace;">${p.stock || 0}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right; font-family: monospace; font-weight: bold;">₹${stockVal.toLocaleString('en-IN')}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: center;">
                        <img src="${qrUrl}" alt="QR" style="width: 50px; height: 50px;" />
                    </td>
                </tr>
            `;
        }).join('');

        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Nari Pehnawa - Product Inventory & QR Catalog</title>
                <style>
                    body { font-family: Arial, sans-serif; margin: 20px; color: #111; }
                    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 16px; }
                    .title { font-size: 20px; font-weight: bold; }
                    .stats { display: flex; gap: 20px; margin-bottom: 20px; background: #f8f9fa; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0; font-size: 13px; }
                    .stat-box { flex: 1; }
                    .stat-box span { display: block; font-size: 11px; color: #64748b; text-transform: uppercase; }
                    .stat-box strong { font-size: 16px; font-family: monospace; color: #0f172a; }
                    table { width: 100%; border-collapse: collapse; font-size: 12px; }
                    th { background: #f1f5f9; padding: 8px; border-bottom: 2px solid #cbd5e1; text-align: left; font-size: 11px; text-transform: uppercase; }
                    @media print {
                        @page { size: A4 landscape; margin: 10mm; }
                        body { margin: 0; }
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div>
                        <div class="title">NARI PEHNAWA — PRODUCT CATALOG & INVENTORY</div>
                        <div style="font-size: 11px; color: #64748b;">Generated on ${todayStr}</div>
                    </div>
                </div>
                <div class="stats">
                    <div class="stat-box">
                        <span>Total Listings</span>
                        <strong>${products.length} Products</strong>
                    </div>
                    <div class="stat-box">
                        <span>Total Stock Quantity</span>
                        <strong>${totalStockUnits.toLocaleString('en-IN')} Units</strong>
                    </div>
                    <div class="stat-box">
                        <span>Total Inventory Valuation</span>
                        <strong>₹${totalStockValuation.toLocaleString('en-IN')}</strong>
                    </div>
                </div>
                <table>
                    <thead>
                        <tr>
                            <th style="text-align: center;">#</th>
                            <th style="text-align: center;">Image</th>
                            <th>SKU</th>
                            <th>Product Name</th>
                            <th>Category</th>
                            <th style="text-align: right;">Price</th>
                            <th style="text-align: center;">Stock</th>
                            <th style="text-align: right;">Total Value</th>
                            <th style="text-align: center;">Scan QR</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                </table>
                <script>
                    window.onload = function() {
                        setTimeout(function() { window.print(); }, 500);
                    };
                </script>
            </body>
            </html>
        `);
        printWindow.document.close();
    };

    const handlePrintSingleQRLabel = (p) => {
        const printWindow = window.open('', '_blank');
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent('https://naripehnawa.com/product/' + p.id)}`;
        
        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>QR Label - ${p.title}</title>
                <style>
                    body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f1f5f9; }
                    .label-box { width: 320px; border: 2px solid #000; padding: 16px; background: #fff; text-align: center; border-radius: 8px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); }
                    .brand { font-size: 14px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: #8b0000; }
                    .title { font-size: 15px; font-weight: bold; margin: 8px 0 4px 0; color: #0f172a; }
                    .sku { font-family: monospace; font-size: 12px; color: #475569; }
                    .qr-img { width: 160px; height: 160px; margin: 12px auto; }
                    .price { font-size: 20px; font-weight: 800; color: #0f172a; font-family: monospace; }
                    .warehouse { font-size: 11px; background: #f8fafc; padding: 4px 8px; border-radius: 4px; display: inline-block; margin-top: 6px; border: 1px solid #e2e8f0; color: #334155; }
                    @media print {
                        body { background: #fff; }
                        .label-box { border: 2px solid #000; box-shadow: none; }
                    }
                </style>
            </head>
            <body>
                <div class="label-box">
                    <div class="brand">NARI PEHNAWA</div>
                    <div class="title">${p.title}</div>
                    <div class="sku">SKU: ${p.sku || 'N/A'}</div>
                    <img src="${qrUrl}" class="qr-img" alt="QR Code" />
                    <div class="price">₹${(p.price || 0).toLocaleString('en-IN')}</div>
                    ${p.pickup_location ? `<div class="warehouse">Warehouse: <strong>${p.pickup_location}</strong></div>` : ''}
                </div>
                <script>
                    window.onload = function() {
                        setTimeout(function() { window.print(); }, 500);
                    };
                </script>
            </body>
            </html>
        `);
        printWindow.document.close();
    };

    return (
        <div className="space-y-6">
            
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
                <div>
                    <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">Products Management</h1>
                    <p className="text-sm text-slate-500 mt-1">Manage catalog listings, active inventory warning stocks, and brands.</p>
                </div>
                
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setShowPrintCatalogModal(true)}
                        className="p-2.5 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition text-xs font-semibold text-slate-700 flex items-center gap-2 shadow-xs cursor-pointer"
                        title="Open printable product catalog with QR codes"
                    >
                        <Printer className="w-4 h-4 text-slate-600" /> Print Catalog & QR
                    </button>
                    <button
                        onClick={handleExportCSV}
                        className="p-2.5 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition text-xs font-semibold text-slate-700 flex items-center gap-2 shadow-xs cursor-pointer"
                    >
                        <Download className="w-4 h-4 text-slate-600" /> Export CSV
                    </button>
                    {activeTab === "brands" ? (
                        <button
                            onClick={() => setShowAddBrandModal(true)}
                            className="flex items-center gap-2 bg-[#0891b2] hover:bg-[#0e7490] text-white font-extrabold px-4 py-2.5 rounded-xl text-xs shadow-sm transition duration-200 cursor-pointer"
                        >
                            <Plus className="w-4 h-4 text-white stroke-[2.5]" /> Add Brand
                        </button>
                    ) : (
                        <button
                            onClick={handleOpenAddModal}
                            className="flex items-center gap-2 bg-[#0891b2] hover:bg-[#0e7490] text-white font-extrabold px-4 py-2.5 rounded-xl text-xs shadow-sm transition duration-200 cursor-pointer"
                        >
                            <Plus className="w-4 h-4 text-white stroke-[2.5]" /> Add Product
                        </button>
                    )}
                </div>
            </div>

            {/* Inventory Overview Stats Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div
                    onClick={() => { setActiveTab("products"); setFilterCategory("all"); setSearchQuery(""); setCurrentPage(1); }}
                    className="bg-white border border-slate-200 p-4 rounded-2xl flex items-center gap-3 shadow-xs cursor-pointer hover:border-[#0891b2]/50 hover:shadow-sm transition transform hover:-translate-y-0.5 group"
                    title="Click to view all product listings"
                >
                    <div className="p-3 bg-cyan-50 rounded-xl text-[#0891b2] border border-cyan-100 group-hover:bg-cyan-100">
                        <Package className="w-6 h-6" />
                    </div>
                    <div>
                        <span className="text-[11px] text-slate-500 font-medium block uppercase tracking-wider">Total Listings</span>
                        <span className="text-xl font-extrabold text-slate-900 font-mono">{filteredProducts.length} Products</span>
                    </div>
                </div>

                <div
                    onClick={() => { setActiveTab("inventory"); setShowOnlyLowStock(false); setCurrentPage(1); }}
                    className="bg-white border border-slate-200 p-4 rounded-2xl flex items-center gap-3 shadow-xs cursor-pointer hover:border-blue-400 hover:shadow-sm transition transform hover:-translate-y-0.5 group"
                    title="Click to view full inventory stock"
                >
                    <div className="p-3 bg-blue-50 rounded-xl text-blue-600 border border-blue-100 group-hover:bg-blue-100">
                        <Layers className="w-6 h-6" />
                    </div>
                    <div>
                        <span className="text-[11px] text-slate-500 font-medium block uppercase tracking-wider">Total Inventory Stock</span>
                        <span className="text-xl font-extrabold text-slate-900 font-mono">{totalStockUnits.toLocaleString("en-IN")} Units</span>
                    </div>
                </div>

                <div
                    onClick={() => { setActiveTab("inventory"); setShowOnlyLowStock(false); setCurrentPage(1); }}
                    className="bg-white border border-slate-200 p-4 rounded-2xl flex items-center gap-3 shadow-xs cursor-pointer hover:border-emerald-400 hover:shadow-sm transition transform hover:-translate-y-0.5 group"
                    title="Click to view inventory asset valuation"
                >
                    <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600 border border-emerald-100 group-hover:bg-emerald-100">
                        <IndianRupee className="w-6 h-6" />
                    </div>
                    <div>
                        <span className="text-[11px] text-slate-500 font-medium block uppercase tracking-wider">Stock Valuation</span>
                        <span className="text-xl font-extrabold text-emerald-700 font-mono">₹{totalStockValuation.toLocaleString("en-IN")}</span>
                    </div>
                </div>

                <div
                    onClick={() => { setActiveTab("inventory"); setShowOnlyLowStock(true); setCurrentPage(1); }}
                    className="bg-white border border-amber-200 hover:border-amber-400 p-4 rounded-2xl flex items-center gap-3 shadow-xs cursor-pointer transition transform hover:-translate-y-0.5 group relative overflow-hidden"
                    title="Click to view & restock all low stock products"
                >
                    <div className="p-3 bg-amber-50 rounded-xl text-amber-700 border border-amber-200 group-hover:bg-amber-100">
                        <ShieldAlert className="w-6 h-6" />
                    </div>
                    <div>
                        <span className="text-[11px] text-slate-500 font-medium block uppercase tracking-wider">Low Stock Alerts</span>
                        <span className="text-xl font-extrabold text-amber-800 font-mono">{lowStockCount} Items</span>
                        <span className="text-[10px] text-amber-700 block mt-0.5 font-bold underline">Click to view & restock &rarr;</span>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200 gap-6">
                <button
                    onClick={() => { setActiveTab("products"); setCurrentPage(1); }}
                    className={`pb-3 text-sm font-bold relative transition cursor-pointer ${activeTab === "products" ? "text-[#0891b2]" : "text-slate-600 hover:text-slate-900"}`}
                >
                    Product Catalog
                    {activeTab === "products" && <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#0891b2] rounded-full"></span>}
                </button>
                <button
                    onClick={() => { setActiveTab("inventory"); setCurrentPage(1); }}
                    className={`pb-3 text-sm font-bold relative transition cursor-pointer ${activeTab === "inventory" ? "text-[#0891b2]" : "text-slate-600 hover:text-slate-900"}`}
                >
                    Inventory Warnings
                    {activeTab === "inventory" && <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#0891b2] rounded-full"></span>}
                </button>
                <button
                    onClick={() => { setActiveTab("brands"); setCurrentPage(1); }}
                    className={`pb-3 text-sm font-bold relative transition cursor-pointer ${activeTab === "brands" ? "text-[#0891b2]" : "text-slate-600 hover:text-slate-900"}`}
                >
                    Brands Manager
                    {activeTab === "brands" && <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#0891b2] rounded-full"></span>}
                </button>
                <button
                    onClick={() => { setActiveTab("seller_products"); fetchSellerProducts(); }}
                    className={`pb-3 text-sm font-bold relative transition cursor-pointer flex items-center gap-2 ${activeTab === "seller_products" ? "text-[#0891b2]" : "text-slate-600 hover:text-slate-900"}`}
                >
                    <PackageCheck className="w-4 h-4 text-[#0891b2]" />
                    <span>Seller Submissions</span>
                    {sellerProducts.filter(p => p.approval_status === "pending" || !p.is_approved).length > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200 animate-pulse">
                            {sellerProducts.filter(p => p.approval_status === "pending" || !p.is_approved).length} Pending
                        </span>
                    )}
                    {activeTab === "seller_products" && <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#0891b2] rounded-full"></span>}
                </button>
            </div>

            {/* TAB: PRODUCTS */}
            {activeTab === "products" && (
                <div className="space-y-4">
                    {/* Department Filter Pills */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                        <button
                            type="button"
                            onClick={() => { setFilterDepartment("all"); setFilterCategory("all"); setCurrentPage(1); }}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                                filterDepartment === "all"
                                    ? "bg-[#0891b2] text-white shadow-xs font-bold"
                                    : "bg-white text-slate-700 hover:bg-slate-100 border border-slate-300"
                            }`}
                        >
                            All Departments ({products.length})
                        </button>

                        {/* Mega Sale & BOGO Quick Filter */}
                        {(() => {
                            const dealCount = products.filter(p => p.deal_text || p.on_sale || p.offer_type === "megasale").length;
                            return (
                                <button
                                    type="button"
                                    onClick={() => { setFilterOnlyDeals(prev => !prev); setCurrentPage(1); }}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                                        filterOnlyDeals
                                            ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs font-extrabold ring-2 ring-amber-300"
                                            : "bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300"
                                    }`}
                                >
                                    <Zap className={`w-3.5 h-3.5 ${filterOnlyDeals ? "fill-white text-white" : "fill-amber-500 text-amber-600"}`} />
                                    <span>Mega Sale &amp; BOGO ({dealCount})</span>
                                </button>
                            );
                        })()}
                        <select
                            value={filterStockStatus}
                            onChange={(e) => { setFilterStockStatus(e.target.value); setCurrentPage(1); }}
                            className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                            <option value="all">Stock: All</option>
                            <option value="in_stock">In Stock</option>
                            <option value="low_stock">Low Stock (≤5)</option>
                            <option value="out_of_stock">Out of Stock</option>
                        </select>
                        <select
                            value={filterSize}
                            onChange={(e) => { setFilterSize(e.target.value); setCurrentPage(1); }}
                            className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                            <option value="all">Size: All</option>
                            {["XS", "S", "M", "L", "XL", "XXL", "3XL"].map(sz => (
                                <option key={sz} value={sz}>{sz}</option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={async () => {
                                try {
                                    const res = await fetch(`${API_BASE_URL}/products/variants/export-csv`, {
                                        headers: { Authorization: `Bearer ${getAuthToken()}` },
                                    });
                                    if (!res.ok) throw new Error("Export failed");
                                    const blob = await res.blob();
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement("a");
                                    a.href = url;
                                    a.download = "nari_pehnawa_variant_inventory.csv";
                                    a.click();
                                    URL.revokeObjectURL(url);
                                } catch (err) {
                                    alert(err.message || "Failed to export CSV");
                                }
                            }}
                            className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                            <Download className="w-3.5 h-3.5 text-cyan-700" />
                            <span>Variant CSV</span>
                        </button>
                        {(departmentsList.length > 0 ? departmentsList : availableDepartments.map(d => ({ name: d, icon: "" }))).map((dept) => {
                            const deptName = dept.name || dept;
                            const count = products.filter((p) => {
                                const d = p.department || (categoriesList.find(c => c.name?.toLowerCase() === p.category?.toLowerCase())?.department || "Clothing");
                                return d.toLowerCase() === deptName.toLowerCase();
                            }).length;
                            const isSelected = filterDepartment.toLowerCase() === deptName.toLowerCase();
                            return (
                                <button
                                    key={dept.id || dept._id || deptName}
                                    type="button"
                                    onClick={() => { setFilterDepartment(deptName); setFilterCategory("all"); setCurrentPage(1); }}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                                        isSelected
                                            ? "bg-[#0891b2] text-white shadow-xs font-bold"
                                            : "bg-white text-slate-700 hover:bg-slate-100 border border-slate-300"
                                    }`}
                                >
                                    <Folder className={`w-3.5 h-3.5 ${isSelected ? "text-white" : "text-[#0891b2]"}`} />
                                    <span>{deptName}</span>
                                    <span className="text-[10px] opacity-75">({count})</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Filters */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder="Search products by SKU or Name..."
                                    value={searchQuery}
                                    onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#0891b2] transition"
                                />
                            </div>

                            <div className="relative">
                                <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <select
                                    value={filterCategory}
                                    onChange={(e) => { setFilterCategory(e.target.value); setCurrentPage(1); }}
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#0891b2] cursor-pointer"
                                >
                                    <option value="all">
                                        {filterDepartment === "all" ? `All Categories (${totalProducts})` : `All ${filterDepartment} Categories`}
                                    </option>
                                    {categoriesList && categoriesList.length > 0 ? (
                                        (() => {
                                            const groups = {};
                                            const relevantCats = filterDepartment === "all" 
                                                ? categoriesList 
                                                : categoriesList.filter(c => (c.department || "Clothing").toLowerCase() === filterDepartment.toLowerCase());

                                            relevantCats.forEach((cat) => {
                                                const dept = cat.department || "Clothing";
                                                if (!groups[dept]) groups[dept] = [];
                                                groups[dept].push(cat);
                                            });
                                            return Object.entries(groups).map(([dept, cats]) => (
                                                <optgroup key={dept} label={dept.toUpperCase()} className="font-bold text-slate-700">
                                                    {cats.map((cat) => {
                                                        const count = products.filter(p => (p.category || "").toLowerCase() === (cat.name || "").toLowerCase()).length;
                                                        return (
                                                            <option key={cat._id || cat.id} value={cat.name} className="font-normal text-slate-900">
                                                                {cat.name} ({count})
                                                            </option>
                                                        );
                                                    })}
                                                </optgroup>
                                            ));
                                        })()
                                    ) : null}
                                </select>
                            </div>

                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#0891b2] cursor-pointer"
                            >
                                <option value="newest">Sort by Newest First (Date)</option>
                                <option value="stock_asc">Sort by Lowest Stock First (Restock Alert)</option>
                                <option value="stock_desc">Sort by Highest Stock First</option>
                                <option value="price_asc">Sort by Price (Low to High)</option>
                                <option value="price_desc">Sort by Price (High to Low)</option>
                                <option value="name_asc">Sort by Name (A - Z)</option>
                                <option value="name_desc">Sort by Name (Z - A)</option>
                            </select>
                        </div>
                    </div>

                    {/* Product Table */}
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs min-w-[950px]">
                                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                                    <tr>
                                        <th className="py-4 px-6">Product</th>
                                        <th className="py-4 px-6">SKU</th>
                                        <th className="py-4 px-6">Category</th>
                                        <th className="py-4 px-6">Price</th>
                                        <th className="py-4 px-6">Stock</th>
                                        <th className="py-4 px-6">Status</th>
                                        <th className="py-4 px-6 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-slate-800">
                                    {paginatedProducts.map((p, idx) => (
                                        <tr key={p.id || p._id || idx} className="hover:bg-slate-50/80 transition">
                                            {/* 1. Product */}
                                            <td className="py-3.5 px-6">
                                                <div className="flex items-center gap-3 min-w-[200px]">
                                                    <div className="w-10 h-10 bg-slate-100 border border-slate-200 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center">
                                                        {p.image ? (
                                                            <SmartImage src={p.image} alt={p.title} sizes="64px" className="w-full h-full object-cover" />
                                                        ) : (
                                                            <Package className="w-5 h-5 text-slate-400" />
                                                        )}
                                                    </div>
                                                    <div>
                                                        <div className="font-bold text-slate-900 truncate max-w-[220px]" title={p.title}>{p.title}</div>
                                                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px]">
                                                            <span className="text-slate-500 font-medium">{p.brand || "Nari Pehnawa"}</span>
                                                            {p.deal_text && (
                                                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 text-[9px] font-bold inline-flex items-center gap-1">
                                                                    <Zap className="w-2.5 h-2.5 text-amber-600 fill-amber-600" />
                                                                    {p.deal_text}
                                                                </span>
                                                            )}
                                                            {p.offer_code && !p.deal_text && (
                                                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300 text-[9px] font-bold inline-flex items-center gap-1">
                                                                    <Tag className="w-2.5 h-2.5 text-emerald-600" />
                                                                    {p.offer_code}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* 2. SKU */}
                                            <td className="py-3.5 px-6 font-mono text-xs text-slate-500 font-medium whitespace-nowrap">
                                                {p.sku || "—"}
                                            </td>

                                            {/* 3. Category & Department */}
                                            <td className="py-3.5 px-6">
                                                <div className="flex flex-col gap-1 items-start min-w-[120px]">
                                                    <span className="text-slate-900 font-semibold">{p.category || "Uncategorized"}</span>
                                                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                                                        {p.department || (categoriesList.find(c => c.name?.toLowerCase() === p.category?.toLowerCase())?.department || "Clothing")}
                                                    </span>
                                                    {(() => {
                                                        const subs = (Array.isArray(p.sub_categories) && p.sub_categories.length > 0)
                                                            ? p.sub_categories
                                                            : (p.sub_category ? p.sub_category.split(",").map(s => s.trim()).filter(Boolean) : []);
                                                        if (subs.length === 0) return null;
                                                        return (
                                                            <div className="flex flex-wrap gap-1 mt-0.5 max-w-[180px]">
                                                                {subs.slice(0, 2).map((sub, sIdx) => (
                                                                    <span key={sIdx} className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 truncate max-w-[110px]">
                                                                        {sub}
                                                                    </span>
                                                                ))}
                                                                {subs.length > 2 && (
                                                                    <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-slate-100 text-slate-600">
                                                                        +{subs.length - 2}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            </td>

                                            {/* 4. Price */}
                                            <td className="py-3.5 px-6 whitespace-nowrap font-mono">
                                                <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                                                    <span>₹{Number(p.price || 0).toLocaleString()}</span>
                                                    <span className="text-[9px] font-sans font-medium text-slate-400 bg-slate-100 px-1 py-0.5 rounded border border-slate-200">Regular</span>
                                                </div>
                                                {p.original_price && Number(p.original_price) > Number(p.price) && (
                                                    <div className="text-[10px] text-slate-400 line-through">
                                                        ₹{Number(p.original_price).toLocaleString()}
                                                    </div>
                                                )}
                                                {p.on_sale && (p.mega_sale_price || p.deal_text) ? (
                                                    <div className="mt-1 flex flex-col gap-0.5 font-sans">
                                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-500 to-rose-500 text-white text-[10px] font-extrabold shadow-2xs w-fit">
                                                            <Zap className="w-2.5 h-2.5 fill-white text-white" />
                                                            Mega Sale Live
                                                        </span>
                                                        {p.deal_text && (
                                                            <span className="text-[9px] text-amber-800 font-bold truncate max-w-[140px]" title={p.deal_text}>
                                                                {p.deal_text}
                                                            </span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-[9px] text-slate-400 font-medium block mt-1">Catalog Only</span>
                                                )}
                                            </td>

                                            {/* 5. Stock */}
                                            <td className="py-3.5 px-6 font-mono whitespace-nowrap">
                                                <div className="font-extrabold text-slate-900 text-sm">
                                                    {p.stock ?? 0} <span className="text-xs font-semibold text-slate-500">units</span>
                                                </div>
                                                <div className="text-[11px] font-sans mt-0.5">
                                                    {Number(p.stock) > 0 ? (
                                                        <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> In Stock
                                                        </span>
                                                    ) : (
                                                        <span className="text-rose-600 font-bold inline-flex items-center gap-1">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span> Out of Stock
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* 6. Status */}
                                            <td className="py-3.5 px-6 whitespace-nowrap">
                                                {getStockBadge(p.stock)}
                                            </td>

                                            {/* 7. Actions */}
                                            <td className="py-3.5 px-6 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-2">
                                                    {(() => {
                                                        const pid = String(p.id || p._id || "");
                                                        const isDealActive = Boolean(
                                                            (p.deal_type === "bogo" || p.deal_text || (p.on_sale && p.offer_type === "megasale")) &&
                                                            p.offer_visibility !== false
                                                        );
                                                        const isToggling = togglingDealId === pid;
                                                        return (
                                                            <button
                                                                onClick={() => isDealActive ? handleImmediateDeactivateDeal(p) : handleOpenDealModal(p)}
                                                                disabled={isToggling}
                                                                className={`px-2.5 py-1.5 rounded-xl transition cursor-pointer shadow-2xs flex items-center gap-1.5 font-bold text-[11px] disabled:opacity-60 ${
                                                                    isDealActive
                                                                        ? "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-400 ring-1 ring-amber-300"
                                                                        : "bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-800 border border-slate-300"
                                                                }`}
                                                                title={isDealActive ? `Active Deal: ${p.deal_text || "BOGO"} — Click to immediately deactivate` : "Inactive Deal — Click to configure & activate BOGO deal"}
                                                            >
                                                                <Zap className={`w-3.5 h-3.5 ${isDealActive ? "fill-amber-500 text-amber-700" : "text-slate-400"}`} />
                                                                <span className="hidden xl:inline">{isToggling ? "Updating..." : isDealActive ? "Active Deal" : "Inactive Deal"}</span>
                                                            </button>
                                                        );
                                                    })()}
                                                    <button
                                                        onClick={() => setSharingProduct(p)}
                                                        className="p-2 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded-xl transition cursor-pointer shadow-2xs"
                                                        title="Share Product & QR Code"
                                                    >
                                                        <Share2 className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => setViewingProduct(p)}
                                                        className="p-2 bg-white hover:bg-slate-100 text-slate-600 hover:text-cyan-700 border border-slate-300 rounded-xl transition cursor-pointer shadow-2xs"
                                                        title="View Product Details"
                                                    >
                                                        <Eye className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleEdit(p)}
                                                        className="p-2 bg-[#0891b2] hover:bg-[#0e7490] text-white rounded-xl transition cursor-pointer font-bold shadow-2xs"
                                                        title="Edit Product"
                                                    >
                                                        <Edit2 className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(p.id || p._id)}
                                                        className="p-2 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-300 rounded-xl transition cursor-pointer shadow-2xs"
                                                        title="Delete Product"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {filteredProducts.length === 0 && (
                            <div className="p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
                                <Package className="w-12 h-12 opacity-40 animate-pulse text-slate-400" />
                                <span>No products matching query found.</span>
                            </div>
                        )}
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <div className="flex justify-between items-center bg-white border border-slate-200 p-4 rounded-2xl text-xs">
                            <span className="text-slate-500">Showing page {currentPage} of {totalPages}</span>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                    disabled={currentPage === 1}
                                    className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                                >
                                    Previous
                                </button>
                                <button
                                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                    disabled={currentPage === totalPages}
                                    className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* TAB: INVENTORY */}
            {activeTab === "inventory" && (
                <div className="space-y-6">
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                        <div className="flex items-center gap-4">
                            <ShieldAlert className="w-8 h-8 text-amber-700 flex-shrink-0" />
                            <div>
                                <h4 className="font-bold text-slate-900 text-base">Critical Stock Alerts & Restock Center</h4>
                                <p className="text-xs text-slate-600 mt-0.5">Showing products with low stock (5 or fewer units). Edit stock directly to restock inventory.</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setShowOnlyLowStock(prev => !prev)}
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border cursor-pointer ${showOnlyLowStock ? "bg-amber-200 border-amber-400 text-amber-900" : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                            >
                                {showOnlyLowStock ? "Filter: Low Stock (5 or fewer Units)" : "Filter: Showing All Stock"}
                            </button>
                        </div>
                    </div>

                    {/* Inventory Table */}
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                                    <tr>
                                        <th className="py-4 px-6">Product</th>
                                        <th className="py-4 px-6">SKU</th>
                                        <th className="py-4 px-6">Available Stock</th>
                                        <th className="py-4 px-6">Total Asset Value</th>
                                        <th className="py-4 px-6">Stock Status</th>
                                        <th className="py-4 px-6 text-right">Quick Restock</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-slate-800">
                                    {(showOnlyLowStock ? filteredProducts.filter(p => (parseInt(p.stock || 0) || 0) <= 5) : paginatedProducts).map((p, idx) => {
                                        const assetValue = p.price * p.stock;
                                        return (
                                            <tr key={idx} className="hover:bg-slate-50/80 transition">
                                                <td className="py-3.5 px-6 font-bold text-slate-900">{p.title}</td>
                                                <td className="py-3.5 px-6 font-mono text-slate-500">{p.sku}</td>
                                                <td className="py-3.5 px-6 font-mono font-medium text-slate-800">{p.stock} units</td>
                                                <td className="py-3.5 px-6 font-mono text-slate-600">₹{assetValue.toLocaleString()}</td>
                                                <td className="py-3.5 px-6">{getStockBadge(p.stock)}</td>
                                                <td className="py-3.5 px-6 text-right">
                                                    <div className="flex items-center justify-end gap-2">
                                                        <input 
                                                            type="number"
                                                            defaultValue={p.stock}
                                                            onBlur={(e) => handleUpdateStock(p.id, e.target.value)}
                                                            className="w-16 px-2 py-1 text-center bg-white border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:border-[#0891b2] focus:outline-none"
                                                            title="Press tab or click out to trigger stock update"
                                                        />
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <div className="flex justify-between items-center bg-white border border-slate-200 p-4 rounded-2xl text-xs">
                            <span className="text-slate-500">Showing page {currentPage} of {totalPages}</span>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                    disabled={currentPage === 1}
                                    className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                                >
                                    Previous
                                </button>
                                <button
                                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                    disabled={currentPage === totalPages}
                                    className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* TAB: BRANDS */}
            {activeTab === "brands" && (
                <div className="space-y-6">
                    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                                    <tr>
                                        <th className="py-4 px-6">Brand Name</th>
                                        <th className="py-4 px-6">Slug</th>
                                        <th className="py-4 px-6">Total Products</th>
                                        <th className="py-4 px-6">Country Origin</th>
                                        <th className="py-4 px-6">Status</th>
                                        <th className="py-4 px-6 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-slate-800">
                                    {brandsLoading && brands.length === 0 ? (
                                        <tr>
                                            <td colSpan="6" className="py-8 text-center text-slate-500">
                                                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#0891b2]" />
                                                Loading brands...
                                            </td>
                                        </tr>
                                    ) : brands.length === 0 ? (
                                        <tr>
                                            <td colSpan="6" className="py-8 text-center text-slate-500">
                                                No brands found. Click "Add Brand" above to register your brand.
                                            </td>
                                        </tr>
                                    ) : (
                                        brands.map((b, idx) => {
                                            const liveCount = products.filter(p => (p.brand || "").toLowerCase() === (b.name || "").toLowerCase()).length;
                                            return (
                                                <tr key={b.id || b._id || idx} className="hover:bg-slate-50/80 transition">
                                                    <td className="py-3.5 px-6 font-bold text-slate-900 flex items-center gap-2">
                                                        <Tag className="w-4 h-4 text-[#0891b2]" /> {b.name}
                                                    </td>
                                                    <td className="py-3.5 px-6 font-mono text-slate-500">{b.slug}</td>
                                                    <td className="py-3.5 px-6 font-mono text-slate-800">{liveCount || b.count || 0} listings</td>
                                                    <td className="py-3.5 px-6 text-slate-600">{b.country}</td>
                                                    <td className="py-3.5 px-6">
                                                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                                            b.status === "Active" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-slate-100 text-slate-600 border border-slate-200"
                                                        }`}>
                                                            {b.status}
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 px-6 text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            <button
                                                                onClick={() => handleEditBrand(b)}
                                                                className="p-2 bg-[#0891b2] hover:bg-[#0e7490] text-white rounded-xl transition cursor-pointer font-bold shadow-2xs"
                                                                title="Edit Brand"
                                                            >
                                                                <Edit2 className="w-4 h-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteBrand(b)}
                                                                className="p-2 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-300 rounded-xl transition cursor-pointer shadow-2xs"
                                                                title="Delete Brand"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB: SELLER PRODUCTS APPROVAL QUEUE */}
            {activeTab === "seller_products" && (
                <div className="space-y-4 text-left">
                    {/* Header Banner */}
                    <div className="bg-gradient-to-r from-cyan-50 via-sky-50 to-white p-5 rounded-2xl border border-cyan-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-2 mb-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#0891b2] text-white uppercase tracking-wider">
                                    Marketplace Catalog
                                </span>
                                <span className="text-xs text-slate-400">•</span>
                                <span className="text-xs font-semibold text-slate-600">Admin Verification Center</span>
                            </div>
                            <h2 className="text-lg font-bold text-slate-900">
                                Seller Product Submissions & Live Approvals
                            </h2>
                            <p className="text-xs text-slate-600 mt-0.5">
                                Review merchant products before they appear on the homepage, category collections, and PDP. Approving a product makes it instantly live on the storefront.
                            </p>
                        </div>
                        <div className="flex items-center gap-2 self-start sm:self-auto">
                            <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs">
                                {sellerProducts.filter(p => p.approval_status === "pending" || !p.is_approved).length} Pending Review
                            </span>
                        </div>
                    </div>

                    {sellerProductApprovalMsg && (
                        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 font-semibold flex items-center gap-2 shadow-xs">
                            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
                            <span>{sellerProductApprovalMsg}</span>
                        </div>
                    )}

                    {/* Filter Bar */}
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">Filter By Status:</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {[
                                    { id: "all", label: "All Products" },
                                    { id: "pending", label: "Pending Verification" },
                                    { id: "approved", label: "Live on Store" },
                                    { id: "rejected", label: "Rejected" },
                                ].map((f) => (
                                    <button
                                        key={f.id}
                                        type="button"
                                        onClick={() => setSellerProductFilter(f.id)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                            sellerProductFilter === f.id
                                                ? "bg-[#0891b2] text-white shadow-2xs"
                                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={sellerProductSearch}
                                    onChange={(e) => setSellerProductSearch(e.target.value)}
                                    placeholder="Search title, shop name, category..."
                                    className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2] w-52 sm:w-64"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={fetchSellerProducts}
                                className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition shadow-xs cursor-pointer"
                                title="Refresh Catalog"
                            >
                                <RefreshCw className={`w-4 h-4 ${loadingSellerProducts ? "animate-spin" : ""}`} />
                            </button>
                        </div>
                    </div>

                    {/* Table */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                        {loadingSellerProducts ? (
                            <div className="p-12 text-center text-slate-500">
                                <div className="w-8 h-8 border-4 border-[#0891b2] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                                <p className="text-sm font-medium">Loading seller product submissions...</p>
                            </div>
                        ) : (() => {
                            const filtered = sellerProducts.filter((p) => {
                                const matchesFilter =
                                    sellerProductFilter === "all" ||
                                    (sellerProductFilter === "pending" && (p.approval_status === "pending" || !p.is_approved)) ||
                                    (sellerProductFilter === "approved" && (p.approval_status === "approved" || p.is_approved)) ||
                                    (sellerProductFilter === "rejected" && p.approval_status === "rejected");

                                const query = sellerProductSearch.trim().toLowerCase();
                                const matchesSearch =
                                    !query ||
                                    (p.name || "").toLowerCase().includes(query) ||
                                    (p.seller_name || "").toLowerCase().includes(query) ||
                                    (p.brand || "").toLowerCase().includes(query) ||
                                    (p.category || "").toLowerCase().includes(query);

                                return matchesFilter && matchesSearch;
                            });

                            if (filtered.length === 0) {
                                return (
                                    <div className="p-12 text-center text-slate-500">
                                        <PackageCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                                        <h3 className="text-base font-bold text-slate-800">No seller products match your filter</h3>
                                        <p className="text-xs text-slate-400 mt-1">
                                            When sellers upload new ethnic products from their Seller Hub, they appear here for Admin review and 1-click verification.
                                        </p>
                                    </div>
                                );
                            }

                            return (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                                                <th className="py-3.5 px-4">Product Details</th>
                                                <th className="py-3.5 px-4">Merchant Seller</th>
                                                <th className="py-3.5 px-4">Category & Sub-Type</th>
                                                <th className="py-3.5 px-4">Pricing Breakdown</th>
                                                <th className="py-3.5 px-4">Sizes & Stock</th>
                                                <th className="py-3.5 px-4">Status</th>
                                                <th className="py-3.5 px-4 text-right">Verification Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 text-xs">
                                            {filtered.map((p) => {
                                                const pId = p.id || p._id;
                                                const img = (p.images && p.images[0]) || p.image || p.image_url || "/placeholder.png";
                                                const isPending = p.approval_status === "pending" || !p.is_approved;
                                                const isApproved = p.approval_status === "approved" || p.is_approved;
                                                const isRejected = p.approval_status === "rejected";
                                                const isLoadingThis = actionLoadingId === pId;

                                                return (
                                                    <tr key={pId} className="hover:bg-slate-50/70 transition">
                                                        <td className="py-3.5 px-4">
                                                            <div className="flex items-center gap-3">
                                                                <img
                                                                    src={img}
                                                                    alt={p.name}
                                                                    className="w-12 h-14 object-cover rounded-lg border border-slate-200 flex-shrink-0 bg-slate-100"
                                                                />
                                                                <div className="max-w-xs">
                                                                    <span className="font-bold text-slate-900 block truncate leading-tight">
                                                                        {p.name}
                                                                    </span>
                                                                    <span className="text-[11px] text-slate-400 block mt-0.5">
                                                                        ID: {pId?.slice(-8)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </td>

                                                        <td className="py-3.5 px-4">
                                                            <span className="font-bold text-slate-800 block">
                                                                {p.seller_name || p.brand || "Vendor"}
                                                            </span>
                                                            <span className="text-[11px] text-slate-500">
                                                                {p.seller_city || "City N/A"}
                                                            </span>
                                                        </td>

                                                        <td className="py-3.5 px-4">
                                                            <span className="font-semibold text-slate-800 block">
                                                                {p.category}
                                                            </span>
                                                            <span className="text-[11px] text-slate-400 block">
                                                                {p.sub_category || p.fabric || "Ethnic Wear"}
                                                            </span>
                                                        </td>

                                                        <td className="py-3.5 px-4">
                                                            <span className="font-bold text-slate-900 block">
                                                                ₹{p.price} <span className="text-[10px] text-slate-400 font-normal">(Customer)</span>
                                                            </span>
                                                            <span className="text-[11px] text-emerald-700 font-semibold block">
                                                                Payout: ₹{p.seller_price || Math.max(0, p.price - 95)}
                                                            </span>
                                                        </td>

                                                        <td className="py-3.5 px-4">
                                                            <span className="font-bold text-slate-800 block">
                                                                {p.stock !== undefined ? p.stock : (p.stock_quantity || 0)} Units
                                                            </span>
                                                            <span className="text-[10px] text-slate-400 block truncate max-w-[120px]">
                                                                {Array.isArray(p.sizes) ? p.sizes.join(", ") : (p.sizes || "Free Size")}
                                                            </span>
                                                        </td>

                                                        <td className="py-3.5 px-4">
                                                            {isApproved ? (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                                                    <span>Live on Store</span>
                                                                </span>
                                                            ) : isRejected ? (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                                                                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                                                                    <span>Rejected</span>
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                                                    <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                                                                    <span>Pending Approval</span>
                                                                </span>
                                                            )}
                                                        </td>

                                                        <td className="py-3.5 px-4 text-right">
                                                            <div className="inline-flex items-center gap-2">
                                                                {isPending ? (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            disabled={isLoadingThis}
                                                                            onClick={() => handleApproveRejectSellerProduct(pId, "approved")}
                                                                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition shadow-2xs cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                                                        >
                                                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                                                            <span>Approve & Make Live</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={isLoadingThis}
                                                                            onClick={() => {
                                                                                const reason = prompt("Enter rejection reason for seller:", "Catalog details or image quality do not meet ethnic wear guidelines");
                                                                                if (reason) handleApproveRejectSellerProduct(pId, "rejected", reason);
                                                                            }}
                                                                            className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold border border-red-200 transition cursor-pointer disabled:opacity-50"
                                                                        >
                                                                            Reject
                                                                        </button>
                                                                    </>
                                                                ) : isApproved ? (
                                                                    <button
                                                                        type="button"
                                                                        disabled={isLoadingThis}
                                                                        onClick={() => handleApproveRejectSellerProduct(pId, "rejected", "Delisted by Admin")}
                                                                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer disabled:opacity-50"
                                                                    >
                                                                        Delist
                                                                    </button>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        disabled={isLoadingThis}
                                                                        onClick={() => handleApproveRejectSellerProduct(pId, "approved")}
                                                                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 transition cursor-pointer disabled:opacity-50"
                                                                    >
                                                                        Re-Approve
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            );
                        })()}
                    </div>
                </div>
            )}

            {/* Add / Edit Brand Modal */}
            {(showAddBrandModal || showEditBrandModal) && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl text-left overflow-hidden">
                        <div className="flex items-center justify-between p-4 border-b border-slate-200 bg-slate-50/50">
                            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400"></span>
                                {showEditBrandModal ? "Edit Brand Details" : "Add New Partner Brand"}
                            </h3>
                            <button
                                onClick={() => { setShowAddBrandModal(false); setShowEditBrandModal(false); setEditingBrand(null); }}
                                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 transition cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <form onSubmit={showEditBrandModal ? handleUpdateBrandSubmit : handleAddBrand} className="p-5 space-y-4 text-xs">
                            <div>
                                <label className="block text-slate-700 font-bold mb-1.5">Brand Name <span className="text-cyan-600 font-extrabold">*</span></label>
                                <input
                                    type="text"
                                    required
                                    value={newBrand.name}
                                    onChange={(e) => setNewBrand({ ...newBrand, name: e.target.value })}
                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 text-xs transition"
                                    placeholder="e.g. Nari Pehnawa, Bunaai"
                                />
                            </div>
                            <div>
                                <label className="block text-slate-700 font-bold mb-1.5">Country Origin</label>
                                <input
                                    type="text"
                                    value={newBrand.country}
                                    onChange={(e) => setNewBrand({ ...newBrand, country: e.target.value })}
                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 text-xs transition"
                                    placeholder="e.g. India"
                                />
                            </div>
                            <div>
                                <label className="block text-slate-700 font-bold mb-1.5">Status</label>
                                <select
                                    value={newBrand.status}
                                    onChange={(e) => setNewBrand({ ...newBrand, status: e.target.value })}
                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-cyan-400 cursor-pointer"
                                >
                                    <option value="Active" className="bg-white text-slate-900">Active</option>
                                    <option value="Inactive" className="bg-white text-slate-900">Inactive</option>
                                </select>
                            </div>
                            <div className="flex gap-3 pt-2">
                                <button type="submit" className="flex-1 py-2.5 px-4 bg-cyan-400 hover:bg-cyan-300 text-black font-extrabold rounded-xl shadow-md transition duration-200 cursor-pointer text-xs">
                                    {showEditBrandModal ? "Update Brand" : "Save Brand"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setShowAddBrandModal(false); setShowEditBrandModal(false); setEditingBrand(null); }}
                                    className="flex-1 py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 font-bold rounded-xl transition cursor-pointer text-xs"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Add/Edit Product Modal */}
            {(showAddModal || showEditModal) && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
                    <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl my-auto max-h-[92vh] flex flex-col shadow-2xl text-left overflow-hidden">
                        {/* Modal Header */}
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50/50 flex-shrink-0">
                            <div className="flex items-center gap-2.5">
                                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 ring-4 ring-cyan-400/20"></span>
                                <h3 className="text-base font-bold text-slate-900 tracking-wide">
                                    {showEditModal ? "Edit Product Listing" : "Add New Product"}
                                </h3>
                            </div>
                            <button
                                onClick={() => {
                                    setShowAddModal(false);
                                    setShowEditModal(false);
                                    setEditingProductId(null);
                                    setFormData(emptyForm);
                                }}
                                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 transition cursor-pointer"
                                title="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 text-xs overflow-y-auto flex-1 text-slate-900">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-slate-700 font-bold mb-1.5">Product Title <span className="text-cyan-600 font-extrabold">*</span></label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.title}
                                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 text-xs transition"
                                        placeholder="e.g. Royal Embroidered Anarkali Kurti"
                                    />
                                </div>

                                <div>
                                    <label className="block text-slate-700 font-bold mb-1.5">Brand Name</label>
                                    <select
                                        value={formData.brand || "Nari Pehnawa"}
                                        onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 cursor-pointer"
                                    >
                                        {(brands || []).map((b, idx) => (
                                            <option key={b.id || idx} value={b.name} className="bg-white text-slate-900">{b.name}</option>
                                        ))}
                                        {(!brands || brands.length === 0) && (
                                            <option value="Nari Pehnawa" className="bg-white text-slate-900">Nari Pehnawa</option>
                                        )}
                                    </select>
                                </div>

                                {/* ── Category Dropdown (Clean select, no small buttons) ── */}
                                <div>
                                    <label className="block text-slate-700 font-bold mb-1.5 flex items-center justify-between">
                                        <span className="flex items-center gap-1.5">
                                            <Folder className="w-3.5 h-3.5 text-[#0891b2]" />
                                            <span>Category <span className="text-cyan-600 font-extrabold">*</span></span>
                                        </span>
                                        <span className="text-[10px] text-cyan-700 font-semibold">Primary Section</span>
                                    </label>
                                    <select
                                        value={formData.department || "Women"}
                                        onChange={(e) => {
                                            const targetDept = e.target.value;
                                            const currentDept = (formData.department || "Women").toLowerCase();
                                            const isSameDept = currentDept === targetDept.toLowerCase() || 
                                                ((currentDept === "women" || currentDept === "clothing") && (targetDept.toLowerCase() === "women" || targetDept.toLowerCase() === "clothing"));
                                            setFormData({
                                                ...formData,
                                                department: targetDept,
                                                category: isSameDept ? formData.category : "",
                                                sub_categories: isSameDept ? (formData.sub_categories || []) : [],
                                                sub_category: isSameDept ? (formData.sub_category || "") : ""
                                            });
                                        }}
                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-cyan-400 cursor-pointer shadow-xs"
                                    >
                                        {(departmentsList.length > 0 ? departmentsList : PRESET_DEPARTMENTS.map(p => ({ id: p.id, name: p.label }))).map((dept) => {
                                            const deptName = dept.name || dept.id;
                                            return (
                                                <option key={dept.id || dept._id || deptName} value={deptName} className="font-medium text-slate-800">
                                                    {deptName}
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>

                                {/* ── Sub-Category Dropdown with Multi-Checkboxes ── */}
                                <div ref={subCatDropdownRef} className="relative">
                                    {(() => {
                                        const currentDept = (formData.department || "Women").toLowerCase();
                                        const availableSubCats = categoriesList.filter(c => {
                                            const cd = (c.department || "Women").toLowerCase();
                                            if (currentDept === "women" || currentDept === "clothing") return cd === "women" || cd === "clothing";
                                            return cd === currentDept;
                                        });

                                        const selectedSubs = Array.isArray(formData.sub_categories) && formData.sub_categories.length > 0
                                            ? formData.sub_categories
                                            : (formData.sub_category ? formData.sub_category.split(",").map(s => s.trim()).filter(Boolean) : (formData.category ? [formData.category] : []));

                                        const toggleSub = (subName) => {
                                            const clean = subName.trim();
                                            if (!clean) return;
                                            let next;
                                            if (selectedSubs.includes(clean)) {
                                                next = selectedSubs.filter(s => s !== clean);
                                            } else {
                                                next = [...selectedSubs, clean];
                                            }
                                            setFormData(prev => ({
                                                ...prev,
                                                category: next[0] || "",
                                                sub_categories: next,
                                                sub_category: next.join(", ")
                                            }));
                                        };

                                        const selectAllSubs = () => {
                                            const allNames = availableSubCats.map(c => c.name);
                                            const combined = Array.from(new Set([...selectedSubs, ...allNames]));
                                            setFormData(prev => ({
                                                ...prev,
                                                category: combined[0] || "",
                                                sub_categories: combined,
                                                sub_category: combined.join(", ")
                                            }));
                                        };

                                        const clearAllSubs = () => {
                                            setFormData(prev => ({
                                                ...prev,
                                                category: "",
                                                sub_categories: [],
                                                sub_category: ""
                                            }));
                                        };

                                        const handleQuickAddSubCatOnTheFly = async (name) => {
                                            const trimmed = name?.trim();
                                            if (!trimmed) return;
                                            try {
                                                const targetDept = formData.department || "Women";
                                                const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
                                                const res = await fetch(`${API_BASE_URL}/categories/`, {
                                                    method: "POST",
                                                    headers: {
                                                        "Content-Type": "application/json",
                                                        Authorization: `Bearer ${getAuthToken()}`
                                                    },
                                                    body: JSON.stringify({
                                                        name: trimmed,
                                                        department: targetDept,
                                                        category_type: "regular",
                                                        link: `/category/${slug}`,
                                                        image: "/placeholder.jpg",
                                                        is_active: true
                                                    })
                                                });
                                                if (res.ok) {
                                                    const newCat = await res.json();
                                                    await fetchCategories();
                                                    const next = [...selectedSubs, newCat.name];
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        category: next[0] || newCat.name,
                                                        sub_categories: next,
                                                        sub_category: next.join(", ")
                                                    }));
                                                }
                                            } catch (err) {
                                                console.error("Error adding subcategory on the fly:", err);
                                            }
                                        };

                                        return (
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 flex items-center justify-between">
                                                    <span className="flex items-center gap-1.5">
                                                        <Tag className="w-3.5 h-3.5 text-[#0891b2]" />
                                                        <span>Sub-Category <span className="text-cyan-600 font-extrabold">*</span></span>
                                                    </span>
                                                    {selectedSubs.length > 0 && (
                                                        <span className="text-[10px] text-[#0891b2] font-bold bg-cyan-50 px-2 py-0.5 rounded-full border border-cyan-200">
                                                            {selectedSubs.length} Selected
                                                        </span>
                                                    )}
                                                </label>

                                                {/* Dropdown Toggle Field */}
                                                <div
                                                    onClick={() => setSubCatDropdownOpen(!subCatDropdownOpen)}
                                                    className="w-full bg-slate-50 border border-slate-300 hover:border-cyan-400 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold flex items-center justify-between cursor-pointer transition shadow-xs"
                                                >
                                                    <span className="truncate">
                                                        {selectedSubs.length > 0
                                                            ? `${selectedSubs.length} selected: ${selectedSubs.join(", ")}`
                                                            : `Select Sub-Categories under ${formData.department || 'Women'}...`}
                                                    </span>
                                                    <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${subCatDropdownOpen ? "rotate-180 text-cyan-600" : ""}`} />
                                                </div>

                                                {/* Selected Tag Pills Below */}
                                                {selectedSubs.length > 0 && (
                                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                                        {selectedSubs.map(sub => (
                                                            <span
                                                                key={sub}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-50 text-[#0891b2] border border-cyan-200"
                                                            >
                                                                <span>{sub}</span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => toggleSub(sub)}
                                                                    className="text-cyan-600 hover:text-red-500 cursor-pointer"
                                                                >
                                                                    <X className="w-3 h-3" />
                                                                </button>
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}

                                                {/* Dropdown Popup Menu */}
                                                {subCatDropdownOpen && (
                                                    <div className="absolute z-30 mt-1.5 left-0 right-0 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 space-y-2.5">
                                                        <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-xs">
                                                            <span className="font-bold text-slate-700">
                                                                Sub-Categories under {formData.department || 'Women'} ({availableSubCats.length})
                                                            </span>
                                                            {availableSubCats.length > 0 && (
                                                                <div className="flex items-center gap-2 text-[11px]">
                                                                    <button
                                                                        type="button"
                                                                        onClick={selectAllSubs}
                                                                        className="text-[#0891b2] font-bold hover:underline cursor-pointer"
                                                                    >
                                                                        Select All
                                                                    </button>
                                                                    <span className="text-slate-300">•</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={clearAllSubs}
                                                                        className="text-slate-400 hover:text-red-600 font-bold cursor-pointer"
                                                                    >
                                                                        Clear
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Checkboxes List */}
                                                        <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                                                            {availableSubCats.length > 0 ? (
                                                                availableSubCats.map(cat => {
                                                                    const isChecked = selectedSubs.includes(cat.name);
                                                                    return (
                                                                        <label
                                                                            key={cat._id || cat.id || cat.name}
                                                                            className={`flex items-center gap-2.5 p-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                                                                                isChecked
                                                                                    ? "bg-cyan-50 text-cyan-950 font-bold border border-cyan-200"
                                                                                    : "hover:bg-slate-50 text-slate-700"
                                                                            }`}
                                                                        >
                                                                            <input
                                                                                type="checkbox"
                                                                                checked={isChecked}
                                                                                onChange={() => toggleSub(cat.name)}
                                                                                className="w-4 h-4 rounded text-[#0891b2] focus:ring-0 cursor-pointer accent-[#0891b2]"
                                                                            />
                                                                            <span className="truncate">{cat.name}</span>
                                                                        </label>
                                                                    );
                                                                })
                                                            ) : (
                                                                <div className="p-4 text-center text-xs text-slate-400 italic">
                                                                    No sub-categories in {formData.department || 'Women'} yet. Type below to create.
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Quick Add Sub-Category Input */}
                                                        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                                                            <input
                                                                type="text"
                                                                id="admin-quick-add-subcat"
                                                                placeholder={`+ New sub-category...`}
                                                                className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-cyan-500 font-medium"
                                                                onKeyDown={(e) => {
                                                                    if (e.key === "Enter") {
                                                                        e.preventDefault();
                                                                        handleQuickAddSubCatOnTheFly(e.target.value);
                                                                        e.target.value = "";
                                                                    }
                                                                }}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const el = document.getElementById("admin-quick-add-subcat");
                                                                    if (el && el.value.trim()) {
                                                                        handleQuickAddSubCatOnTheFly(el.value);
                                                                        el.value = "";
                                                                    }
                                                                }}
                                                                className="px-2.5 py-1.5 bg-[#0891b2] hover:bg-[#06b6d4] text-white rounded-lg text-xs font-bold transition cursor-pointer"
                                                            >
                                                                Add
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}
                                </div>
                            </div>

                            {/* ── Pricing & Material 4-Column Grid ── */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50/80 border border-slate-200 p-3.5 rounded-2xl shadow-2xs">
                                <div>
                                    <label className="block text-slate-700 font-bold mb-1 text-xs">
                                        Selling Price (₹) <span className="text-cyan-600 font-extrabold">*</span>
                                    </label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        required
                                        value={formData.price}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            const org = parseFloat(formData.original_price);
                                            const sp = parseFloat(val);
                                            let disc = formData.discount;
                                            if (org && sp && org > sp) {
                                                disc = Math.round(((org - sp) / org) * 100);
                                            }
                                            setFormData({ ...formData, price: val, discount: disc });
                                        }}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-cyan-500 text-xs font-mono font-bold transition shadow-2xs"
                                        placeholder="1299"
                                    />
                                </div>

                                <div>
                                    <label className="block text-slate-700 font-bold mb-1 text-xs">
                                        Original MRP (₹)
                                    </label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={formData.original_price}
                                        onChange={(e) => {
                                            const orgVal = e.target.value;
                                            const org = parseFloat(orgVal);
                                            const sp = parseFloat(formData.price);
                                            let disc = formData.discount;
                                            if (org && sp && org > sp) {
                                                disc = Math.round(((org - sp) / org) * 100);
                                            }
                                            setFormData({ ...formData, original_price: orgVal, discount: disc });
                                        }}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-cyan-500 text-xs font-mono font-bold transition shadow-2xs"
                                        placeholder="1999"
                                    />
                                </div>

                                <div>
                                    <label className="block text-slate-700 font-bold mb-1 text-xs">
                                        Discount %
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        value={formData.discount}
                                        onChange={(e) => {
                                            const discVal = e.target.value;
                                            const disc = parseInt(discVal);
                                            let sp = formData.price;
                                            const org = parseFloat(formData.original_price);
                                            if (org && !isNaN(disc) && disc > 0 && disc < 100) {
                                                sp = Math.round(org * (1 - disc / 100));
                                            }
                                            setFormData({ ...formData, discount: discVal, price: sp });
                                        }}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-cyan-500 text-xs font-mono font-bold transition shadow-2xs"
                                        placeholder="20"
                                    />
                                </div>

                                <div>
                                    <label className="block text-slate-700 font-bold mb-1 text-xs">
                                        Fabric / Material <span className="text-cyan-600 font-extrabold">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.fabric}
                                        onChange={(e) => setFormData({ ...formData, fabric: e.target.value })}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-cyan-500 text-xs font-bold transition shadow-2xs"
                                        placeholder="e.g. Pure Cotton, Rayon"
                                    />
                                </div>
                            </div>

                            {/* ── Delivery & Return Policy 3-Column Row ── */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50/60 border border-slate-200 p-3.5 rounded-2xl shadow-2xs">
                                <div>
                                    <label className="block text-slate-700 font-bold mb-1.5">Delivery Charge (INR)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={formData.delivery_charge}
                                        onChange={(e) => setFormData({ ...formData, delivery_charge: e.target.value })}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0891b2] text-xs transition"
                                        placeholder="0 (or leave empty for default)"
                                    />
                                </div>

                                <div>
                                    <label className="block text-slate-700 font-bold mb-1.5">Returnable Product?</label>
                                    <select
                                        value={formData.is_returnable ? "yes" : "no"}
                                        onChange={(e) => setFormData({ ...formData, is_returnable: e.target.value === "yes" })}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-[#0891b2] cursor-pointer"
                                    >
                                        <option value="yes">Yes — Returnable</option>
                                        <option value="no">No — Non-Returnable (Final Sale)</option>
                                    </select>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="block text-slate-700 font-bold text-xs">Return Policy & Window</label>
                                        <span className="text-[10px] text-slate-500 font-semibold">Standard: 3-5 days</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 mb-2">
                                        {[3, 4, 5, 7].map((days) => (
                                            <button
                                                key={days}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, return_days: days, return_policy: `Easy ${days}-Day Returns` })}
                                                className={`px-2 py-0.5 rounded text-[11px] font-bold transition border cursor-pointer ${
                                                    Number(formData.return_days || 4) === days
                                                        ? "bg-[#0891b2] text-white border-[#0891b2]"
                                                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                                                }`}
                                            >
                                                {days} Days
                                            </button>
                                        ))}
                                    </div>
                                    <input
                                        type="text"
                                        value={formData.return_policy}
                                        onChange={(e) => setFormData({ ...formData, return_policy: e.target.value })}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0891b2] text-xs transition"
                                        placeholder="e.g. Easy 4-Day Returns"
                                    />
                                </div>
                            </div>

                            {/* ── Unified Size & Stock Inventory Card ── */}
                            {(() => {
                                const parsedSizeList = formData.sizes ? formData.sizes.split(",").map(s => s.trim()).filter(Boolean) : [];
                                const hasColorVariants = Array.isArray(formData.color_variants) && formData.color_variants.length > 0;
                                const activeColorIdx = Math.min(formData.active_color_idx || 0, Math.max(0, (formData.color_variants?.length || 1) - 1));
                                const activeColorVariant = hasColorVariants ? formData.color_variants[activeColorIdx] : null;

                                return (
                                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-slate-900 font-extrabold text-sm uppercase tracking-wide flex items-center gap-1.5">
                                                        <Layers className="w-4 h-4 text-[#0891b2]" /> Size &amp; Stock Inventory
                                                    </span>
                                                    <span className="text-[11px] bg-emerald-50 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                        Auto-Synced Total
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-500 mt-0.5">
                                                    {hasColorVariants
                                                        ? `Select a color below to enter stock per size. All color stocks automatically sum into Total Stock (${formData.stock || 0} units).`
                                                        : "Select sizes and enter stock for each. Total inventory is calculated automatically."}
                                                </p>
                                            </div>
                                            <div className="text-right bg-white px-3.5 py-1.5 rounded-xl border border-slate-200 shadow-2xs self-stretch sm:self-auto flex sm:flex-col justify-between items-center sm:items-end">
                                                <span className="text-[10px] text-slate-500 block uppercase font-bold tracking-wider">Total Product Stock</span>
                                                <span className="text-base font-extrabold text-[#0891b2] font-mono">
                                                    {Number(formData.stock || 0).toLocaleString()} <span className="text-xs font-semibold text-slate-500">units</span>
                                                </span>
                                            </div>
                                        </div>

                                        {/* Size Chips (Removed 3XL) */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <label className="block text-slate-700 font-bold text-xs">Active Sizes (Click to toggle)</label>
                                                <span className="text-[11px] text-slate-400">Custom size? Type below</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {["XS", "S", "M", "L", "XL", "XXL", "Free Size"].map((sz) => {
                                                    const isSelected = parsedSizeList.includes(sz);
                                                    return (
                                                        <button
                                                            key={sz}
                                                            type="button"
                                                            onClick={() => handleToggleSizePreset(sz)}
                                                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                                                                isSelected
                                                                    ? "bg-[#0891b2] text-white border-[#0891b2] shadow-xs"
                                                                    : "bg-white text-slate-700 hover:bg-slate-100 border-slate-300"
                                                            }`}
                                                        >
                                                            {isSelected ? `✓ ${sz}` : `+ ${sz}`}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <input
                                                type="text"
                                                value={formData.sizes}
                                                onChange={(e) => {
                                                    const newSizesStr = e.target.value;
                                                    const parsed = newSizesStr.split(",").map(s => s.trim()).filter(Boolean);
                                                    const updatedSizeStock = { ...(formData.size_stock || {}) };
                                                    parsed.forEach(sz => {
                                                        if (updatedSizeStock[sz] === undefined) updatedSizeStock[sz] = 0;
                                                    });
                                                    setFormData({ ...formData, sizes: newSizesStr, size_stock: updatedSizeStock });
                                                }}
                                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0891b2] text-xs transition"
                                                placeholder="e.g. S,M,L,XL,XXL or Free Size"
                                            />
                                        </div>

                                        {/* Notice when no color variants exist yet */}
                                        {!hasColorVariants && (
                                            <div className="flex items-center justify-between p-3 rounded-xl bg-cyan-50/70 border border-cyan-200 flex-wrap gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Palette className="w-4 h-4 text-[#0891b2]" />
                                                    <span className="text-xs text-slate-700 font-medium">
                                                        Selling multiple colors (e.g. Maroon, Green) with separate inventory?
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const el = document.getElementById("admin-color-name-input");
                                                        if (el) {
                                                            el.focus();
                                                            el.scrollIntoView({ behavior: "smooth", block: "center" });
                                                        }
                                                    }}
                                                    className="px-3 py-1.5 bg-white hover:bg-cyan-50 border border-cyan-300 text-[#0891b2] font-bold text-xs rounded-xl transition shadow-2xs cursor-pointer flex items-center gap-1 active:scale-95"
                                                >
                                                    <Plus className="w-3.5 h-3.5" />
                                                    <span>Add Color Variants &amp; Photos Below</span>
                                                </button>
                                            </div>
                                        )}

                                        {/* Color Variant Selector (When multiple colors exist) */}
                                        {hasColorVariants && (
                                            <div className="bg-white p-3.5 rounded-2xl border border-cyan-200 shadow-2xs space-y-2.5">
                                                <div className="flex items-center justify-between flex-wrap gap-2">
                                                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                        <Palette className="w-4 h-4 text-[#0891b2]" />
                                                        <span>Select Color Variant for Size Stock:</span>
                                                    </span>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[11px] text-slate-500 font-medium">Quick switch:</span>
                                                        <select
                                                            value={activeColorIdx}
                                                            onChange={(e) => setFormData(prev => ({ ...prev, active_color_idx: Number(e.target.value) }))}
                                                            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-cyan-500 cursor-pointer shadow-2xs"
                                                        >
                                                            {formData.color_variants.map((v, idx) => {
                                                                const vStock = Object.values(v.size_stock || {}).reduce((a, b) => a + Number(b || 0), 0);
                                                                return (
                                                                    <option key={idx} value={idx}>
                                                                        {v.color_name} ({vStock} units)
                                                                    </option>
                                                                );
                                                            })}
                                                        </select>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                                                    {formData.color_variants.map((v, idx) => {
                                                        const isCur = activeColorIdx === idx;
                                                        const vStock = Object.values(v.size_stock || {}).reduce((a, b) => a + Number(b || 0), 0);
                                                        return (
                                                            <button
                                                                key={idx}
                                                                type="button"
                                                                onClick={() => setFormData(prev => ({ ...prev, active_color_idx: idx }))}
                                                                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer select-none shrink-0 ${
                                                                    isCur
                                                                        ? "bg-cyan-50 border-[#0891b2] text-[#0891b2] shadow-xs ring-2 ring-[#0891b2]/20 scale-102"
                                                                        : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                                                                }`}
                                                            >
                                                                <span
                                                                    className="w-3 h-3 rounded-full border border-black/25 shrink-0 shadow-2xs"
                                                                    style={{ backgroundColor: v.color_code || "#800000" }}
                                                                />
                                                                <span>{v.color_name}</span>
                                                                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isCur ? "bg-[#0891b2] text-white" : "bg-white text-slate-600 border border-slate-200"}`}>
                                                                    {vStock} pcs
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* Quantities per Size Grid */}
                                        {parsedSizeList.length > 0 && !parsedSizeList.includes("Free Size") ? (
                                            <div className="space-y-3 pt-2 border-t border-slate-200">
                                                <div className="flex items-center justify-between flex-wrap gap-2">
                                                    <span className="text-xs text-slate-700 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                                        <Package className="w-3.5 h-3.5 text-cyan-600" />
                                                        <span>
                                                            Stock Quantity by Size {hasColorVariants && activeColorVariant ? `(for ${activeColorVariant.color_name}):` : ":"}
                                                        </span>
                                                    </span>
                                                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                                                        <span className="text-slate-400 text-[11px] font-medium mr-1">Quick add:</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleQuickAddAllSizes(5)}
                                                            className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-bold text-[11px] transition shadow-2xs cursor-pointer active:scale-95"
                                                        >
                                                            +5 all
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleQuickAddAllSizes(10)}
                                                            className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-bold text-[11px] transition shadow-2xs cursor-pointer active:scale-95"
                                                        >
                                                            +10 all
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (hasColorVariants) {
                                                                    const reset = {};
                                                                    parsedSizeList.forEach(s => reset[s] = 0);
                                                                    setFormData(prev => {
                                                                        const variants = [...prev.color_variants];
                                                                        if (variants[activeColorIdx]) {
                                                                            variants[activeColorIdx] = { ...variants[activeColorIdx], size_stock: reset };
                                                                        }
                                                                        let total = 0;
                                                                        const globalSizeStock = {};
                                                                        variants.forEach(vr => {
                                                                            if (vr.size_stock) {
                                                                                Object.entries(vr.size_stock).forEach(([s, q]) => {
                                                                                    const num = Number(q) || 0;
                                                                                    globalSizeStock[s] = (globalSizeStock[s] || 0) + num;
                                                                                    total += num;
                                                                                });
                                                                            }
                                                                        });
                                                                        return {
                                                                            ...prev,
                                                                            color_variants: variants,
                                                                            size_stock: globalSizeStock,
                                                                            stock: total.toString()
                                                                        };
                                                                    });
                                                                } else {
                                                                    const reset = {};
                                                                    parsedSizeList.forEach(s => reset[s] = 0);
                                                                    setFormData(prev => ({
                                                                        ...prev,
                                                                        stock: 0,
                                                                        size_stock: reset,
                                                                        warehouse_stock: { "All": 0 }
                                                                    }));
                                                                }
                                                            }}
                                                            className="px-2 py-0.5 bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 rounded-lg font-bold text-[11px] transition shadow-2xs cursor-pointer active:scale-95"
                                                        >
                                                            Reset 0
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
                                                    {parsedSizeList.map((sz) => {
                                                        const qty = hasColorVariants && activeColorVariant
                                                            ? (activeColorVariant.size_stock?.[sz] ?? 0)
                                                            : (formData.size_stock?.[sz] ?? 0);
                                                        return (
                                                            <div
                                                                key={sz}
                                                                className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs hover:border-cyan-400 transition"
                                                            >
                                                                <div className="flex items-center justify-between mb-1.5">
                                                                    <span className="text-xs font-extrabold text-slate-800 font-mono bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                                                        {sz}
                                                                    </span>
                                                                    <span className={`text-[10px] font-bold ${Number(qty) > 0 ? "text-emerald-600" : "text-slate-400"}`}>
                                                                        {Number(qty) > 0 ? `${qty} in stock` : "0 stock"}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-1">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const nextVal = Math.max(0, Number(qty || 0) - 1);
                                                                            if (hasColorVariants) {
                                                                                handleVariantSizeStockChange(activeColorIdx, sz, nextVal);
                                                                            } else {
                                                                                handleSizeStockChange(sz, nextVal);
                                                                            }
                                                                        }}
                                                                        className="w-7 h-7 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-xs cursor-pointer select-none transition"
                                                                    >
                                                                        -
                                                                    </button>
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        value={qty}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value;
                                                                            if (hasColorVariants) {
                                                                                handleVariantSizeStockChange(activeColorIdx, sz, val);
                                                                            } else {
                                                                                handleSizeStockChange(sz, val);
                                                                            }
                                                                        }}
                                                                        className="w-full bg-slate-50 border border-slate-300 rounded-lg py-1 text-center text-xs text-slate-900 font-extrabold font-mono focus:outline-none focus:border-cyan-500 focus:bg-white"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const nextVal = Number(qty || 0) + 1;
                                                                            if (hasColorVariants) {
                                                                                handleVariantSizeStockChange(activeColorIdx, sz, nextVal);
                                                                            } else {
                                                                                handleSizeStockChange(sz, nextVal);
                                                                            }
                                                                        }}
                                                                        className="w-7 h-7 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-xs cursor-pointer select-none transition"
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>

                                                {/* Size-Wise Pricing & Color+Size Variant Matrix */}
                                                <div className="pt-3 border-t border-slate-200">
                                                    <SizePricingMatrix
                                                        sizes={parsedSizeList}
                                                        colorVariants={formData.color_variants || []}
                                                        basePrice={formData.price}
                                                        baseOriginalPrice={formData.original_price}
                                                        baseSku={formData.sku}
                                                        sizePricing={formData.size_pricing || {}}
                                                        sizeStock={formData.size_stock || {}}
                                                        variants={formData.variants || []}
                                                        onChange={({ variants, size_pricing, size_stock, color_variants }) => {
                                                            const total = Object.values(size_stock || {}).reduce((a, b) => a + Number(b || 0), 0);
                                                            setFormData((prev) => ({
                                                                ...prev,
                                                                variants,
                                                                size_pricing,
                                                                size_stock,
                                                                color_variants,
                                                                stock: total.toString(),
                                                            }));
                                                        }}
                                                    />
                                                </div>

                                                {/* Cross-Variant Stock Summary Matrix Table */}
                                                {hasColorVariants && formData.color_variants.length > 0 && (
                                                    <div className="space-y-2 pt-3 border-t border-slate-200">
                                                        <div className="flex items-center justify-between text-xs">
                                                            <span className="font-bold text-slate-800 flex items-center gap-1.5">
                                                                <Layers className="w-3.5 h-3.5 text-cyan-600" />
                                                                <span>All Color Variants &amp; Sizes Stock Summary <span className="text-[11px] font-normal text-slate-500">(Directly edit stock in table)</span></span>
                                                            </span>
                                                            <span className="text-[11px] text-slate-500 font-mono">
                                                                {formData.color_variants.length} colors • {formData.stock || 0} total units
                                                            </span>
                                                        </div>
                                                        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                                                            <table className="w-full text-xs text-left">
                                                                <thead className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                                                                    <tr>
                                                                        <th className="p-2.5 sm:px-3">Color Variant</th>
                                                                        {parsedSizeList.map(sz => (
                                                                            <th key={sz} className="p-2 text-center font-mono">{sz}</th>
                                                                        ))}
                                                                        <th className="p-2.5 sm:px-3 text-right">Color Total</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody className="divide-y divide-slate-100 font-mono">
                                                                    {formData.color_variants.map((v, vIdx) => {
                                                                        const isCur = activeColorIdx === vIdx;
                                                                        const vTotal = Object.values(v.size_stock || {}).reduce((a, b) => a + Number(b || 0), 0);
                                                                        return (
                                                                            <tr
                                                                                key={vIdx}
                                                                                onClick={() => setFormData(prev => ({ ...prev, active_color_idx: vIdx }))}
                                                                                className={`transition ${isCur ? "bg-cyan-50/70 font-bold" : "hover:bg-slate-50"}`}
                                                                            >
                                                                                <td className="p-2.5 sm:px-3 font-sans font-semibold flex items-center gap-2 cursor-pointer">
                                                                                    <span
                                                                                        className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0 shadow-2xs"
                                                                                        style={{ backgroundColor: v.color_code || "#800000" }}
                                                                                    />
                                                                                    <span className="truncate">{v.color_name}</span>
                                                                                    {isCur && <span className="text-[10px] text-[#0891b2] font-bold">(active)</span>}
                                                                                </td>
                                                                                {parsedSizeList.map(sz => (
                                                                                    <td key={sz} className="p-1.5 text-center">
                                                                                        <input
                                                                                            type="number"
                                                                                            min="0"
                                                                                            value={v.size_stock?.[sz] ?? 0}
                                                                                            onChange={(e) => {
                                                                                                e.stopPropagation();
                                                                                                handleVariantSizeStockChange(vIdx, sz, e.target.value);
                                                                                            }}
                                                                                            onClick={(e) => e.stopPropagation()}
                                                                                            className="w-14 bg-white border border-slate-300 focus:border-cyan-500 rounded px-1.5 py-0.5 text-center font-mono font-bold text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-cyan-500 shadow-2xs"
                                                                                        />
                                                                                    </td>
                                                                                ))}
                                                                                <td className="p-2.5 sm:px-3 text-right font-bold text-[#0891b2]">
                                                                                    {vTotal} units
                                                                                </td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                                <tfoot className="bg-slate-50 font-bold text-slate-900 border-t border-slate-200">
                                                                    <tr>
                                                                        <td className="p-2.5 sm:px-3 font-sans uppercase text-[11px]">Total Units</td>
                                                                        {parsedSizeList.map(sz => {
                                                                            const sum = formData.color_variants.reduce((acc, v) => acc + (Number(v.size_stock?.[sz]) || 0), 0);
                                                                            return (
                                                                                <td key={sz} className="p-2 text-center font-mono text-[#0891b2]">
                                                                                    {sum}
                                                                                </td>
                                                                            );
                                                                        })}
                                                                        <td className="p-2.5 sm:px-3 text-right font-mono text-sm text-cyan-700">
                                                                            {formData.stock || 0} units
                                                                        </td>
                                                                    </tr>
                                                                </tfoot>
                                                            </table>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="bg-white p-3.5 rounded-xl border border-slate-200 pt-2">
                                                <div className="max-w-xs">
                                                    <label className="text-xs text-slate-700 font-bold block mb-1.5 uppercase tracking-wider">
                                                        Total Inventory Units (Free Size / Standard)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        placeholder="0"
                                                        value={formData.stock || ""}
                                                        onChange={(e) => {
                                                            const val = Math.max(0, parseInt(e.target.value) || 0);
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                stock: val,
                                                                warehouse_stock: { "All": val }
                                                            }));
                                                        }}
                                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 font-bold font-mono focus:outline-none focus:border-cyan-500 focus:bg-white transition"
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {/* ── Product Specific Size Chart (Image & Custom Notes) ── */}
                                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3 pt-3">
                                            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-2.5">
                                                <div className="flex items-center gap-2">
                                                    <Ruler className="w-4 h-4 text-[#0891b2]" />
                                                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                                                        Product Size Chart / Size Guide
                                                    </span>
                                                    <span className="text-[10px] bg-cyan-100 text-cyan-800 font-bold px-2 py-0.5 rounded-full">
                                                        Custom Per Product
                                                    </span>
                                                </div>
                                                <span className="text-[11px] text-slate-500 font-medium">
                                                    Upload custom size chart image or enter measurement notes
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                                                {/* Left: Size Chart Image Upload (Primary option requested by user) */}
                                                <div className="md:col-span-7 space-y-2">
                                                    <label className="block text-[11px] font-bold text-slate-700">
                                                        Size Chart Image <span className="text-cyan-600 font-normal">(Shown in popup when customer clicks "Size Chart")</span>
                                                    </label>

                                                    {formData.size_chart_image ? (
                                                        <div className="flex items-center gap-3 p-3 bg-cyan-50/50 rounded-xl border border-cyan-200">
                                                            <img
                                                                src={formData.size_chart_image}
                                                                alt="Size Chart"
                                                                className="w-16 h-16 object-contain rounded-lg border border-slate-300 bg-white p-1 shrink-0"
                                                            />
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-xs font-bold text-slate-900 truncate">Size Chart Image Active</p>
                                                                <a
                                                                    href={formData.size_chart_image}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="text-[11px] text-[#0891b2] font-bold underline hover:text-cyan-800 flex items-center gap-1 mt-0.5"
                                                                >
                                                                    <Maximize2 className="w-3 h-3" /> Preview Full Image
                                                                </a>
                                                            </div>
                                                            <div className="flex items-center gap-2 shrink-0">
                                                                <label className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs">
                                                                    <span>Replace</span>
                                                                    <input
                                                                        type="file"
                                                                        accept="image/*"
                                                                        onChange={handleSizeChartUpload}
                                                                        className="hidden"
                                                                        disabled={uploadingSizeChart}
                                                                    />
                                                                </label>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setFormData(prev => ({ ...prev, size_chart_image: "" }))}
                                                                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
                                                                    title="Remove size chart image"
                                                                >
                                                                    Remove
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <label className="border-2 border-dashed border-slate-300 hover:border-cyan-400 bg-slate-50/70 hover:bg-cyan-50/20 rounded-xl p-4 text-center cursor-pointer transition flex flex-col sm:flex-row items-center justify-center gap-3 group">
                                                            {uploadingSizeChart ? (
                                                                <Loader2 className="w-5 h-5 text-[#0891b2] animate-spin shrink-0" />
                                                            ) : (
                                                                <Upload className="w-5 h-5 text-[#0891b2] group-hover:scale-110 transition-transform shrink-0" />
                                                            )}
                                                            <div className="text-center sm:text-left">
                                                                <span className="text-xs font-bold text-slate-800 block">
                                                                    {uploadingSizeChart ? "Uploading Size Chart..." : "Click to Upload Size Chart Image (PNG, JPG, WebP)"}
                                                                </span>
                                                                <span className="text-[10px] text-slate-500">
                                                                    Upload brand size chart, vendor chart graphic, or tailored measurement sheet
                                                                </span>
                                                            </div>
                                                            <input
                                                                type="file"
                                                                accept="image/*"
                                                                onChange={handleSizeChartUpload}
                                                                className="hidden"
                                                                disabled={uploadingSizeChart}
                                                            />
                                                        </label>
                                                    )}
                                                </div>

                                                {/* Right: Custom Text / Measurement Notes */}
                                                <div className="md:col-span-5 space-y-2">
                                                    <label className="block text-[11px] font-bold text-slate-700">
                                                        Measurement Notes / Text Guide <span className="text-slate-400 font-normal">(Optional)</span>
                                                    </label>
                                                    <textarea
                                                        rows={3}
                                                        value={formData.size_chart_text || ""}
                                                        onChange={(e) => setFormData({ ...formData, size_chart_text: e.target.value })}
                                                        placeholder="e.g. S: Bust 36, Waist 34 | M: Bust 38, Waist 36&#10;Fit tip: Model is 5'7 wearing size S."
                                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-500 focus:bg-white transition"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* ── Bespoke Tailoring & Customization Settings ── */}
                            <div className="bg-amber-50/70 border border-amber-300/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[#8B0000] text-sm font-bold flex items-center gap-1.5">
                                            <Scissors className="w-4 h-4" /> Bespoke Customization &amp; Tailoring Settings
                                        </span>
                                        <span className="text-[10px] bg-amber-200 text-amber-900 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider">
                                            Product Page Option
                                        </span>
                                    </div>
                                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                                        <input
                                            type="checkbox"
                                            checked={formData.is_customizable !== false}
                                            onChange={(e) => setFormData({ ...formData, is_customizable: e.target.checked })}
                                            className="w-4 h-4 text-[#8B0000] rounded focus:ring-0 cursor-pointer accent-[#8B0000]"
                                        />
                                        <span>Enable "Customize" Option on Product Page</span>
                                    </label>
                                </div>

                                {formData.is_customizable !== false && (
                                    <div className="space-y-3 pt-2.5 border-t border-amber-200">
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div className="sm:col-span-2">
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                                                    Customization Scope / Type *
                                                </label>
                                                <div className="grid grid-cols-3 gap-2">
                                                    {[
                                                        { id: "Top & Bottom", scope: "both", label: "Top & Bottom", desc: "Kurti Set, Co-ord, Suit Set" },
                                                        { id: "Top", scope: "top_only", label: "Top Only", desc: "Kurti, Top, Dress, Blouse" },
                                                        { id: "Bottom", scope: "bottom_only", label: "Bottom Only", desc: "Palazzo, Pant, Salwar, Skirt" }
                                                    ].map((item) => {
                                                        const isSelected = (formData.customization_type === item.id) ||
                                                            (item.id === "Top" && formData.customization_scope === "top_only") ||
                                                            (item.id === "Bottom" && formData.customization_scope === "bottom_only") ||
                                                            (item.id === "Top & Bottom" && (formData.customization_scope === "both" || !formData.customization_scope));
                                                        return (
                                                            <button
                                                                key={item.id}
                                                                type="button"
                                                                onClick={() => {
                                                                    setFormData({
                                                                        ...formData,
                                                                        customization_type: item.id,
                                                                        customization_scope: item.scope
                                                                    });
                                                                }}
                                                                className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                                                                    isSelected
                                                                        ? "bg-amber-100 border-[#8B0000] text-[#8B0000] font-bold ring-1 ring-[#8B0000] shadow-xs"
                                                                        : "bg-white border-slate-200 text-slate-700 hover:bg-amber-50/50"
                                                                }`}
                                                            >
                                                                <span className="text-xs font-bold">{item.label}</span>
                                                                <span className="text-[10px] text-slate-500 font-normal mt-0.5">{item.desc}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                                                    Tailoring Fee / Surcharge (₹)
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={formData.tailoring_price ?? 0}
                                                    onChange={(e) => setFormData({ ...formData, tailoring_price: Math.max(0, parseInt(e.target.value) || 0) })}
                                                    placeholder="0"
                                                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#8B0000] font-mono font-bold"
                                                />
                                                <span className="text-[10px] text-slate-500 block mt-1">₹0 = Free Bespoke Fitting</span>
                                            </div>
                                        </div>

                                        <div className="p-3 rounded-xl bg-white/95 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shadow-2xs">
                                            <div>
                                                <span className="font-bold text-[#8B0000]">Measurement Scope Rules:</span>
                                                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                                                    • <strong>Top Only:</strong> Bust, Waist, Hip, Top Length, Shoulder, Sleeve Length<br />
                                                    • <strong>Bottom Only:</strong> Waist, Hip, Bottom Length / Inseam, Thigh, Ankle<br />
                                                    • <strong>Top &amp; Bottom:</strong> Complete full-outfit measurement matrix
                                                </p>
                                            </div>
                                            <div className="flex-shrink-0 text-right">
                                                <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 rounded-full font-bold">
                                                    Live on Store
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* ── Product Photos & Color Variants (100% FULL WIDTH - BELOW CUSTOMIZATION) ── */}
                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-slate-900 font-extrabold text-sm uppercase tracking-wide flex items-center gap-1.5">
                                                <ImageIcon className="w-4 h-4 text-[#0891b2]" /> Product Photos &amp; Color Variants
                                            </span>
                                            <span className="text-[10px] bg-cyan-100 text-cyan-800 font-bold px-2.5 py-0.5 rounded-full border border-cyan-200">
                                                100% Full Width
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            Upload photos. Type a color name (e.g. Green, Maroon, Red) to create dedicated photo galleries and size inventory for each color.
                                        </p>
                                    </div>
                                </div>

                                {/* Prominent Add Color Variant Bar */}
                                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                            <Palette className="w-4 h-4 text-[#0891b2]" />
                                            <span>Add Color Variant (Type Name &amp; Color Code)</span>
                                        </label>
                                        <span className="text-[11px] text-slate-500 font-medium">
                                            Type name and code, then press Enter or click Add
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                                        <div className="sm:col-span-6">
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                Color Name <span className="text-cyan-600 font-normal">(Type e.g. Maroon, Green)</span>
                                            </label>
                                            <input
                                                type="text"
                                                id="admin-color-name-input"
                                                value={newColorInputName}
                                                onChange={(e) => handleColorNameInputChange(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter") {
                                                        e.preventDefault();
                                                        handleAddNewColorVariant();
                                                    }
                                                }}
                                                placeholder="e.g. Maroon, Green, Red, Navy Blue..."
                                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 font-bold placeholder-slate-400 focus:outline-none focus:border-cyan-500 focus:bg-white transition"
                                            />
                                        </div>

                                        <div className="sm:col-span-4">
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                Color Code <span className="text-cyan-600 font-normal">(Type Hex or Pick Tone)</span>
                                            </label>
                                            <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5">
                                                <input
                                                    type="color"
                                                    value={newColorInputHex?.startsWith("#") && newColorInputHex.length === 7 ? newColorInputHex : "#800000"}
                                                    onChange={(e) => {
                                                        setNewColorInputHex(e.target.value);
                                                        const clean = e.target.value.toLowerCase();
                                                        if (REVERSE_COLOR_MAP[clean] && !newColorInputName.trim()) {
                                                            setNewColorInputName(REVERSE_COLOR_MAP[clean]);
                                                        }
                                                    }}
                                                    className="w-7 h-7 rounded-lg border border-slate-300 cursor-pointer p-0 bg-transparent shrink-0"
                                                    title="Pick color swatch"
                                                />
                                                <input
                                                    type="text"
                                                    value={newColorInputHex}
                                                    onChange={(e) => handleColorCodeInputChange(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") {
                                                            e.preventDefault();
                                                            handleAddNewColorVariant();
                                                        }
                                                    }}
                                                    placeholder="#800000"
                                                    className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-mono font-bold text-slate-800 uppercase focus:outline-none focus:border-cyan-500"
                                                    title="Type Hex Code (e.g. #800000, #15803d)"
                                                />
                                            </div>
                                        </div>

                                        <div className="sm:col-span-2">
                                            <button
                                                type="button"
                                                onClick={handleAddNewColorVariant}
                                                className="w-full py-2 bg-[#0891b2] hover:bg-[#06b6d4] text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 shadow-xs cursor-pointer active:scale-95 h-[38px]"
                                            >
                                                <Plus className="w-4 h-4" />
                                                <span>Add Color</span>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Popular Ethnic Wear Color Presets */}
                                    <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-slate-100">
                                        <span className="text-[11px] text-slate-400 font-medium mr-1">Quick Select:</span>
                                        {[
                                            { name: "Green", hex: "#15803d" },
                                            { name: "Maroon", hex: "#800000" },
                                            { name: "Red", hex: "#dc2626" },
                                            { name: "Navy Blue", hex: "#1e3a8a" },
                                            { name: "Royal Blue", hex: "#1d4ed8" },
                                            { name: "Pink", hex: "#db2777" },
                                            { name: "Yellow", hex: "#eab308" },
                                            { name: "Black", hex: "#1a1a1a" },
                                            { name: "White", hex: "#ffffff" },
                                            { name: "Teal", hex: "#0d9488" }
                                        ].map((c) => (
                                            <button
                                                key={c.name}
                                                type="button"
                                                onClick={() => {
                                                    setNewColorInputName(c.name);
                                                    setNewColorInputHex(c.hex);
                                                    handleAddColorVariant(c.name, c.hex);
                                                }}
                                                className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 hover:bg-cyan-50 border border-slate-200 hover:border-cyan-300 text-slate-700 transition flex items-center gap-1 cursor-pointer"
                                            >
                                                <span className="w-2.5 h-2.5 rounded-full border border-black/20" style={{ backgroundColor: c.hex }} />
                                                <span>{c.name}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Color Tabs Bar (If color variants exist) */}
                                {Array.isArray(formData.color_variants) && formData.color_variants.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                                                Active Color Variants ({formData.color_variants.length})
                                            </span>
                                            <span className="text-[11px] text-[#0891b2] font-semibold">
                                                Click a tab to upload photos &amp; manage size stock for that color
                                            </span>
                                        </div>

                                        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                                            {formData.color_variants.map((v, vIdx) => {
                                                const isActive = (formData.active_color_idx || 0) === vIdx;
                                                const vStock = v.size_stock ? Object.values(v.size_stock).reduce((a, b) => a + Number(b || 0), 0) : 0;
                                                return (
                                                    <div
                                                        key={vIdx}
                                                        onClick={() => setFormData(prev => ({ ...prev, active_color_idx: vIdx }))}
                                                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer select-none shrink-0 ${
                                                            isActive
                                                                ? "bg-white border-[#0891b2] text-[#0891b2] shadow-sm ring-2 ring-[#0891b2]/20 scale-102"
                                                                : "bg-white/70 hover:bg-white border-slate-200 text-slate-700"
                                                        }`}
                                                    >
                                                        <span
                                                            className="w-3.5 h-3.5 rounded-full border border-black/25 shrink-0 shadow-xs"
                                                            style={{ backgroundColor: v.color_code || "#800000" }}
                                                        />
                                                        <span>{v.color_name}</span>
                                                        <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded-full font-mono">
                                                            {v.images?.length || 0} pics • {vStock} left
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleRemoveColorVariant(vIdx);
                                                            }}
                                                            className="text-slate-400 hover:text-red-500 ml-1 p-0.5 cursor-pointer"
                                                            title="Delete this color variant"
                                                        >
                                                            <X className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* ACTIVE COLOR VARIANT PANEL OR SINGLE-VARIANT UPLOADER */}
                                {(() => {
                                    const hasVariants = Array.isArray(formData.color_variants) && formData.color_variants.length > 0;
                                    const activeIdx = Math.min(formData.active_color_idx || 0, Math.max(0, (formData.color_variants?.length || 1) - 1));
                                    const curVariant = hasVariants ? formData.color_variants[activeIdx] : null;

                                    const curImages = hasVariants
                                        ? (curVariant?.images || (curVariant?.image ? [curVariant.image] : []))
                                        : (formData.images && formData.images.length > 0 ? formData.images : (formData.image ? [formData.image] : []));
                                    const curPrimary = hasVariants
                                        ? (curVariant?.image || curImages[0] || "")
                                        : (formData.image || curImages[0] || "");

                                    return (
                                        <div className="space-y-4 pt-1">
                                            {/* Active Color Info Header (When variants exist) */}
                                            {hasVariants && curVariant && (
                                                <div className="p-3.5 rounded-2xl bg-cyan-50/80 border border-cyan-200 space-y-2.5 shadow-2xs">
                                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                        <div className="flex items-center gap-3">
                                                            <span
                                                                className="w-9 h-9 rounded-full border-2 border-white shadow-sm shrink-0"
                                                                style={{ backgroundColor: curVariant.color_code || "#800000" }}
                                                            />
                                                            <div className="flex flex-wrap items-center gap-2.5">
                                                                <div>
                                                                    <span className="block text-[10px] font-bold text-cyan-900 uppercase tracking-wider">Color Variant Name</span>
                                                                    <input
                                                                        type="text"
                                                                        value={curVariant.color_name || ""}
                                                                        onChange={(e) => handleUpdateVariantName(activeIdx, e.target.value)}
                                                                        className="bg-white border border-cyan-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:border-cyan-600 shadow-2xs w-36 sm:w-44"
                                                                        placeholder="Color Name (e.g. Green)"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <span className="block text-[10px] font-bold text-cyan-900 uppercase tracking-wider">Color Code (Hex)</span>
                                                                    <div className="flex items-center gap-1.5">
                                                                        <input
                                                                            type="color"
                                                                            value={curVariant.color_code?.startsWith("#") && curVariant.color_code.length === 7 ? curVariant.color_code : "#800000"}
                                                                            onChange={(e) => handleUpdateVariantCode(activeIdx, e.target.value)}
                                                                            className="w-7 h-7 rounded-lg border border-slate-300 cursor-pointer p-0 bg-transparent shrink-0"
                                                                            title="Pick visual color tone"
                                                                        />
                                                                        <input
                                                                            type="text"
                                                                            value={curVariant.color_code || ""}
                                                                            onChange={(e) => handleUpdateVariantCode(activeIdx, e.target.value)}
                                                                            className="w-24 bg-white border border-cyan-300 rounded-lg px-2 py-1 text-xs font-mono font-bold text-slate-900 uppercase focus:outline-none focus:border-cyan-600 shadow-2xs"
                                                                            placeholder="#800000"
                                                                        />
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-2 self-end sm:self-center">
                                                            <span className="text-[11px] font-bold text-cyan-900 bg-white px-2.5 py-1 rounded-xl border border-cyan-200 shadow-2xs">
                                                                📸 {curImages.length} photo(s)
                                                            </span>
                                                            <span className="text-[11px] font-bold text-cyan-900 bg-white px-2.5 py-1 rounded-xl border border-cyan-200 shadow-2xs">
                                                                📦 {Object.values(curVariant.size_stock || {}).reduce((a, b) => a + Number(b || 0), 0)} in stock
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <p className="text-[11px] text-cyan-800">
                                                        Customers will see these exact photos and size stock when clicking the <strong>{curVariant.color_name}</strong> swatch on the storefront.
                                                    </p>
                                                </div>
                                            )}

                                            {/* Full Width Drag & Drop Upload Area */}
                                            <label className="border-2 border-dashed border-slate-300 hover:border-cyan-400 bg-white hover:bg-cyan-50/30 rounded-2xl p-6 text-center cursor-pointer transition flex flex-col sm:flex-row items-center justify-center gap-3.5 group shadow-2xs">
                                                {uploadingImage ? (
                                                    <Loader2 className="w-7 h-7 text-[#0891b2] animate-spin flex-shrink-0" />
                                                ) : (
                                                    <div className="w-12 h-12 rounded-2xl bg-cyan-100 flex items-center justify-center text-[#0891b2] group-hover:scale-105 transition-transform flex-shrink-0">
                                                        <Upload className="w-6 h-6" />
                                                    </div>
                                                )}
                                                <div className="text-center sm:text-left">
                                                    <div className="text-xs text-slate-900 font-extrabold">
                                                        {uploadingImage
                                                            ? "Uploading images to high-speed CDN..."
                                                            : hasVariants
                                                            ? `Click or Drag to Upload Photos for ${curVariant?.color_name || 'this color'}`
                                                            : "Click or Drag to Upload Multiple Product Photos"}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                                        PNG, JPG, WebP (Max 10MB each) • Select multiple files • First photo is Primary Cover
                                                    </div>
                                                </div>
                                                <input
                                                    type="file"
                                                    multiple
                                                    accept="image/*"
                                                    onChange={hasVariants ? (e) => handleVariantImageUpload(e, activeIdx) : handleImageFileUpload}
                                                    className="hidden"
                                                    disabled={uploadingImage}
                                                />
                                            </label>

                                            {/* Uploaded Gallery Grid with Primary Cover Selector */}
                                            {curImages.length > 0 && (
                                                <div className="space-y-2 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                                                    <div className="flex items-center justify-between text-xs">
                                                        <span className="font-bold text-slate-800">
                                                            {hasVariants ? `${curVariant.color_name} Photos` : "Uploaded Photos"} ({curImages.length})
                                                        </span>
                                                        <span className="text-[11px] text-[#0891b2] font-semibold">
                                                            ★ Click "Make Primary" to set the main cover image
                                                        </span>
                                                    </div>

                                                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3 pt-1">
                                                        {curImages.map((imgUrl, idx) => {
                                                            const isPrimary = (curPrimary === imgUrl) || (!curPrimary && idx === 0);
                                                            return (
                                                                <div
                                                                    key={idx}
                                                                    className={`relative rounded-xl overflow-hidden group bg-white border-2 transition shadow-xs flex flex-col ${
                                                                        isPrimary
                                                                            ? "border-[#0891b2] ring-2 ring-[#0891b2]/30"
                                                                            : "border-slate-200 hover:border-slate-300"
                                                                    }`}
                                                                >
                                                                    <div className="w-full h-28 bg-slate-100 overflow-hidden relative">
                                                                        <img
                                                                            src={imgUrl}
                                                                            alt={`Product photo ${idx + 1}`}
                                                                            className="w-full h-full object-cover"
                                                                        />

                                                                        {/* Primary Badge */}
                                                                        {isPrimary && (
                                                                            <span className="absolute top-1.5 left-1.5 bg-[#0891b2] text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded shadow-sm flex items-center gap-0.5">
                                                                                <Star className="w-2.5 h-2.5 fill-white" /> Primary
                                                                            </span>
                                                                        )}

                                                                        {/* Delete Button */}
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                if (hasVariants) handleRemoveVariantImage(activeIdx, idx);
                                                                                else handleRemoveImage(idx);
                                                                            }}
                                                                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 hover:bg-slate-700 text-white flex items-center justify-center transition opacity-80 hover:opacity-100 cursor-pointer shadow-sm"
                                                                            title="Remove photo"
                                                                        >
                                                                            <Trash2 className="w-3 h-3" />
                                                                        </button>
                                                                    </div>

                                                                    {/* Card Footer: Make Primary */}
                                                                    <div className="p-1.5 text-center bg-white border-t border-slate-100">
                                                                        {isPrimary ? (
                                                                            <span className="text-[10px] font-bold text-cyan-700">
                                                                                Cover Photo
                                                                            </span>
                                                                        ) : (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (hasVariants) handleSetVariantPrimaryImage(activeIdx, imgUrl);
                                                                                    else handleSetPrimaryImage(imgUrl);
                                                                                }}
                                                                                className="w-full py-0.5 text-[10px] font-bold text-slate-700 hover:text-black hover:bg-cyan-50 rounded transition cursor-pointer"
                                                                            >
                                                                                Make Primary
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}

                                                        {/* Add More Tile */}
                                                        <label className="h-36 rounded-xl border-2 border-dashed border-slate-300 hover:border-cyan-400 bg-slate-50 hover:bg-cyan-50/30 flex flex-col items-center justify-center cursor-pointer transition text-slate-500 hover:text-cyan-600">
                                                            <Plus className="w-5 h-5" />
                                                            <span className="text-[10px] font-bold mt-1">Add More</span>
                                                            <input
                                                                type="file"
                                                                multiple
                                                                accept="image/*"
                                                                onChange={hasVariants ? (e) => handleVariantImageUpload(e, activeIdx) : handleImageFileUpload}
                                                                className="hidden"
                                                                disabled={uploadingImage}
                                                            />
                                                        </label>
                                                    </div>

                                                    {/* Saved status & add next color variant prompt */}
                                                    {hasVariants && curVariant && (
                                                        <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-100">
                                                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200">
                                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                                <span>{curImages.length} photo(s) saved for {curVariant.color_name}</span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const el = document.getElementById("admin-color-name-input");
                                                                    if (el) {
                                                                        el.focus();
                                                                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                                                                    }
                                                                }}
                                                                className="px-3 py-1 bg-white hover:bg-cyan-50 border border-slate-300 hover:border-cyan-400 text-slate-700 hover:text-[#0891b2] rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs"
                                                            >
                                                                <Plus className="w-3.5 h-3.5" />
                                                                <span>+ Add Another Color Variant</span>
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* Size-wise Stock Breakdown for this Color Variant (When variants exist) */}
                                            {hasVariants && curVariant && (
                                                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3 shadow-2xs">
                                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                            <Package className="w-3.5 h-3.5 text-[#0891b2]" /> Stock Quantity for <span className="text-[#0891b2] font-extrabold">{curVariant.color_name}</span> by Size:
                                                        </span>
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="text-slate-400 text-[11px] font-medium mr-1">Quick fill:</span>
                                                            {[2, 5, 10].map(amt => (
                                                                <button
                                                                    key={amt}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const sizes = formData.sizes ? formData.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["XS", "S", "M", "L", "XL", "XXL"];
                                                                        sizes.forEach(sz => {
                                                                            handleVariantSizeStockChange(activeIdx, sz, Number(curVariant.size_stock?.[sz] || 0) + amt);
                                                                        });
                                                                    }}
                                                                    className="px-2 py-0.5 bg-slate-50 hover:bg-cyan-50 border border-slate-200 hover:border-cyan-300 text-slate-700 font-bold text-[11px] rounded-lg transition cursor-pointer"
                                                                >
                                                                    +{amt} all
                                                                </button>
                                                            ))}
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const sizes = formData.sizes ? formData.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["XS", "S", "M", "L", "XL", "XXL"];
                                                                    sizes.forEach(sz => {
                                                                        handleVariantSizeStockChange(activeIdx, sz, 0);
                                                                    });
                                                                }}
                                                                className="px-2 py-0.5 bg-slate-50 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-rose-600 font-bold text-[11px] rounded-lg transition cursor-pointer"
                                                            >
                                                                Reset 0
                                                            </button>
                                                            <span className="text-[11px] font-mono text-cyan-800 font-bold bg-cyan-50 px-2.5 py-0.5 rounded-lg border border-cyan-200 ml-1">
                                                                Total: {Object.values(curVariant.size_stock || {}).reduce((a, b) => a + Number(b || 0), 0)} units
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                                                        {(formData.sizes ? formData.sizes.split(",").map(s => s.trim()).filter(Boolean) : ["XS", "S", "M", "L", "XL", "XXL", "Free Size"]).map((sz) => {
                                                            const qty = curVariant.size_stock?.[sz] ?? 0;
                                                            return (
                                                                <div key={sz} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-center shadow-2xs">
                                                                    <span className="text-[11px] font-bold text-slate-700 block mb-1.5">{sz}</span>
                                                                    <div className="flex items-center justify-center gap-1">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleVariantSizeStockChange(activeIdx, sz, Math.max(0, Number(qty || 0) - 1))}
                                                                            className="w-6 h-6 flex items-center justify-center bg-white hover:bg-slate-200 border border-slate-300 rounded text-slate-700 font-bold text-xs cursor-pointer select-none active:scale-95"
                                                                        >
                                                                            -
                                                                        </button>
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            value={qty}
                                                                            onChange={(e) => handleVariantSizeStockChange(activeIdx, sz, e.target.value)}
                                                                            className="w-12 bg-white border border-slate-300 focus:border-cyan-500 rounded py-0.5 text-center text-xs font-mono font-bold text-slate-900 focus:outline-none"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleVariantSizeStockChange(activeIdx, sz, Number(qty || 0) + 1)}
                                                                            className="w-6 h-6 flex items-center justify-center bg-white hover:bg-slate-200 border border-slate-300 rounded text-slate-700 font-bold text-xs cursor-pointer select-none active:scale-95"
                                                                        >
                                                                            +
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>

                            {/* ── Product Specifications Matrix ── */}
                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
                                <div>
                                    <span className="text-cyan-700 font-extrabold text-sm uppercase tracking-wide flex items-center gap-1.5">
                                        Specifications Matrix (Detailed Attributes)
                                    </span>
                                    <p className="text-xs text-slate-500 mt-1">
                                        These attributes power the specifications table on the live product detail page.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-slate-700 font-bold text-xs">Pattern / Work</label>
                                        </div>
                                        <input
                                            type="text"
                                            value={formData.pattern}
                                            onChange={(e) => setFormData({ ...formData, pattern: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition mb-1.5"
                                            placeholder="e.g. Floral Print, Embroidered"
                                        />
                                        <div className="flex items-center gap-1 flex-wrap">
                                            {["Floral Print", "Embroidered", "Solid / Plain", "Hand Block", "Zari Work"].map((pat) => (
                                                <button
                                                    key={pat}
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, pattern: pat })}
                                                    className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer"
                                                >
                                                    {pat}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-slate-700 font-bold text-xs">Sleeve Style</label>
                                        </div>
                                        <input
                                            type="text"
                                            value={formData.sleeve_type}
                                            onChange={(e) => setFormData({ ...formData, sleeve_type: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition mb-1.5"
                                            placeholder="e.g. Sleeveless, 3/4 Sleeves"
                                        />
                                        <div className="flex items-center gap-1 flex-wrap">
                                            {["Sleeveless", "3/4 Sleeves", "Full Sleeve", "Short Sleeves"].map((slv) => (
                                                <button
                                                    key={slv}
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, sleeve_type: slv })}
                                                    className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer"
                                                >
                                                    {slv}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-slate-700 font-bold text-xs">Fit Type</label>
                                        </div>
                                        <input
                                            type="text"
                                            value={formData.fit_type}
                                            onChange={(e) => setFormData({ ...formData, fit_type: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition mb-1.5"
                                            placeholder="e.g. Regular Fit, Straight, A-Line"
                                        />
                                        <div className="flex items-center gap-1 flex-wrap">
                                            {["Regular Fit", "Straight", "A-Line", "Flared", "Anarkali", "Relaxed Fit"].map((ft) => (
                                                <button
                                                    key={ft}
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, fit_type: ft })}
                                                    className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer"
                                                >
                                                    {ft}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">Occasion</label>
                                        <input
                                            type="text"
                                            value={formData.occasion}
                                            onChange={(e) => setFormData({ ...formData, occasion: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                                            placeholder="e.g. Festive, Casual, Office Wear"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">Country of Origin</label>
                                        <input
                                            type="text"
                                            value={formData.country_of_origin}
                                            onChange={(e) => setFormData({ ...formData, country_of_origin: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                                            placeholder="e.g. India"
                                        />
                                    </div>
                                    <div className="sm:col-span-2 lg:col-span-3">
                                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">Wash & Care Instructions</label>
                                        <input
                                            type="text"
                                            value={formData.wash_care}
                                            onChange={(e) => setFormData({ ...formData, wash_care: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                                            placeholder="e.g. Hand Wash or Gentle Machine Wash in Cold Water"
                                        />
                                    </div>
                                    <div className="sm:col-span-2 lg:col-span-3">
                                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                                            Key Highlights (Optional — enter each bullet on a new line)
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={formData.highlights}
                                            onChange={(e) => setFormData({ ...formData, highlights: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                                            placeholder={"100% Pure Premium Cotton with Artisanal Handcrafting\nBreathable & Comfortable Silhouette for All-Day Wear\nPre-Shrunk Material with Vivid Color Fastness"}
                                        />
                                    </div>
                                    <div className="sm:col-span-2 lg:col-span-3">
                                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                                            Styling Tip (Optional)
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.style_tip}
                                            onChange={(e) => setFormData({ ...formData, style_tip: e.target.value })}
                                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                                            placeholder="e.g. Pair with oxidized silver jhumkas and ethnic mojaris for a royal look"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* ── Unified Offer & Promotion Scheme (Mega Sale, Flash Sale, BOGO, Buy X Get Y, Coupons) ── */}
                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                                <div>
                                    <span className="text-slate-900 font-extrabold text-sm uppercase tracking-wide flex items-center gap-1.5">
                                        Product Listing Category & Mega Sale Settings
                                    </span>
                                    <p className="text-xs text-slate-500 mt-1">
                                        Select whether this product is a regular catalog item or an active Mega Sale deal. Standard MRP discounts (e.g. 30% off) will stay in regular catalog only and will NOT appear in Mega Sale.
                                    </p>
                                </div>

                                {/* Offer Type Selector */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ 
                                            ...formData, 
                                            offer_type: "none", 
                                            on_sale: false, 
                                            deal_type: "", 
                                            deal_text: "", 
                                            sale_title: "",
                                            mega_sale_price: "",
                                            offer_code: "", 
                                            offer_text: "" 
                                        })}
                                        className={`p-3 rounded-xl border text-left text-xs font-bold transition flex flex-col gap-1 cursor-pointer ${
                                            (formData.offer_type === "none" || !formData.offer_type)
                                                ? "bg-white border-[#0891b2] text-slate-900 ring-2 ring-[#0891b2]/20 shadow-xs"
                                                : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm">Standard Catalog</span>
                                            <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-semibold">Default</span>
                                        </div>
                                        <span className="text-[11px] font-normal text-slate-500">Regular catalog listing with standard MRP discount (Not in Mega Sale)</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setFormData({ 
                                            ...formData, 
                                            offer_type: "megasale", 
                                            on_sale: true, 
                                            sale_title: formData.sale_title || "Mega Festive Sale",
                                            deal_type: formData.deal_type || "bogo",
                                            buy_qty: formData.buy_qty || 1,
                                            get_free_qty: formData.get_free_qty || 1,
                                            deal_text: formData.deal_text || "BUY 1 GET 1 FREE (BOGO)"
                                        })}
                                        className={`p-3 rounded-xl border text-left text-xs font-bold transition flex flex-col gap-1 cursor-pointer ${
                                            formData.offer_type === "megasale"
                                                ? "bg-amber-50/70 border-amber-500 text-amber-950 ring-2 ring-amber-400/30 shadow-xs"
                                                : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm flex items-center gap-1.5">🔥 Live in Mega Sale</span>
                                            <span className="text-[10px] bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded font-extrabold animate-pulse">Sale Live</span>
                                        </div>
                                        <span className="text-[11px] font-normal text-slate-500">Live on /category/sale with BOGO, Buy 2 Get 1, etc.</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, offer_type: "coupon", on_sale: false })}
                                        className={`p-3 rounded-xl border text-left text-xs font-bold transition flex flex-col gap-1 cursor-pointer ${
                                            formData.offer_type === "coupon"
                                                ? "bg-white border-[#0891b2] text-slate-900 ring-2 ring-[#0891b2]/20 shadow-xs"
                                                : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                                        }`}
                                    >
                                        <span className="text-sm">Promo Coupon</span>
                                        <span className="text-[11px] font-normal text-slate-500">Specific voucher code to copy & apply at checkout</span>
                                    </button>
                                </div>

                                {/* Standard Catalog Active Notice */}
                                {(formData.offer_type === "none" || !formData.offer_type) && (
                                    <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-xs text-emerald-900">
                                        <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                                        <div>
                                            <span className="font-bold">Standard Catalog Listing: </span>
                                            <span>This product will appear in regular categories ({formData.category || "Selected Category"}) with MRP discount ({formData.discount || 0}% OFF). It will <strong>NOT</strong> appear in Mega Sale.</span>
                                        </div>
                                    </div>
                                )}

                                {/* Mega / Flash Sale Details */}
                                {formData.offer_type === "megasale" && (
                                    <div className="p-4 bg-white border border-amber-300 rounded-xl space-y-4 shadow-2xs">
                                        {/* Quick Deal Presets */}
                                        <div>
                                            <label className="block text-slate-700 font-bold mb-1.5 text-xs uppercase tracking-wide">
                                                Quick Offer Deal Presets (1-Click Selection)
                                            </label>
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                {[
                                                    { id: "bogo", label: "Buy 1 Get 1 Free", b: 1, g: 1, text: "BUY 1 GET 1 FREE (BOGO)" },
                                                    { id: "buy2get1", label: "Buy 2 Get 1 Free", b: 2, g: 1, text: "BUY 2 GET 1 FREE" },
                                                    { id: "buy3get1", label: "Buy 3 Get 1 Free", b: 3, g: 1, text: "BUY 3 GET 1 FREE" },
                                                    { id: "buy5get1", label: "Buy 5 Get 1 Free", b: 5, g: 1, text: "BUY 5 GET 1 FREE" }
                                                ].map(preset => (
                                                    <button
                                                        key={preset.id}
                                                        type="button"
                                                        onClick={() => setFormData({
                                                            ...formData,
                                                            deal_type: preset.id,
                                                            buy_qty: preset.b,
                                                            get_free_qty: preset.g,
                                                            deal_text: preset.text
                                                        })}
                                                        className={`p-2 rounded-lg border text-xs font-bold text-center transition cursor-pointer ${
                                                            formData.deal_type === preset.id
                                                                ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-400"
                                                                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                                        }`}
                                                    >
                                                        {preset.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">Event / Sale Title</label>
                                                <input
                                                    type="text"
                                                    value={formData.sale_title || ""}
                                                    onChange={(e) => setFormData({ ...formData, sale_title: e.target.value })}
                                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-[#0891b2] transition"
                                                    placeholder="e.g. Mega Festive Sale, Flash Sale Deal"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">Deal Format / Structure</label>
                                                <select
                                                    value={formData.deal_type || "bogo"}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        let b = formData.buy_qty || 1;
                                                        let g = formData.get_free_qty || 1;
                                                        let text = "";
                                                        if (val === "bogo") { b = 1; g = 1; text = "BUY 1 GET 1 FREE (BOGO)"; }
                                                        else if (val === "buy2get1") { b = 2; g = 1; text = "BUY 2 GET 1 FREE"; }
                                                        else if (val === "buy3get1") { b = 3; g = 1; text = "BUY 3 GET 1 FREE"; }
                                                        else if (val === "buy5get1") { b = 5; g = 1; text = "BUY 5 GET 1 FREE"; }
                                                        else if (val === "buy5get2") { b = 5; g = 2; text = "BUY 5 GET 2 FREE"; }
                                                        else if (val === "percent") { text = "FLASH SALE DISCOUNT"; }
                                                        else { text = `BUY ${b} GET ${g} FREE`; }
                                                        setFormData({ ...formData, deal_type: val, buy_qty: b, get_free_qty: g, deal_text: text });
                                                    }}
                                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-[#0891b2] cursor-pointer"
                                                >
                                                    <option value="bogo">Buy 1 Get 1 Free (BOGO)</option>
                                                    <option value="buy2get1">Buy 2 Get 1 Free</option>
                                                    <option value="buy3get1">Buy 3 Get 1 Free</option>
                                                    <option value="buy5get1">Buy 5 Get 1 Free</option>
                                                    <option value="buy5get2">Buy 5 Get 2 Free</option>
                                                    <option value="custom">Custom Buy X Get Y Free</option>
                                                    <option value="percent">Percentage Flash Discount</option>
                                                </select>
                                            </div>
                                        </div>

                                        {(formData.deal_type === "custom" || formData.deal_type?.startsWith("buy") || formData.deal_type === "bogo") && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                                                <div>
                                                    <label className="block text-slate-700 font-bold mb-1.5 text-xs">Buy Quantity (X)</label>
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        value={formData.buy_qty ?? 1}
                                                        onChange={(e) => {
                                                            const val = parseInt(e.target.value) || 1;
                                                            const g = formData.get_free_qty || 1;
                                                            setFormData({ ...formData, buy_qty: val, deal_text: val === 1 && g === 1 ? "BUY 1 GET 1 FREE (BOGO)" : `BUY ${val} GET ${g} FREE` });
                                                        }}
                                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-[#0891b2] transition"
                                                        placeholder="e.g. 1"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-slate-700 font-bold mb-1.5 text-xs">Get Free Quantity (Y)</label>
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        value={formData.get_free_qty ?? 1}
                                                        onChange={(e) => {
                                                            const val = parseInt(e.target.value) || 1;
                                                            const b = formData.buy_qty || 1;
                                                            setFormData({ ...formData, get_free_qty: val, deal_text: b === 1 && val === 1 ? "BUY 1 GET 1 FREE (BOGO)" : `BUY ${b} GET ${val} FREE` });
                                                        }}
                                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-[#0891b2] transition"
                                                        placeholder="e.g. 1"
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">Deal Badge / Banner Text (Shown on Storefront & Cart)</label>
                                                <input
                                                    type="text"
                                                    value={formData.deal_text || ""}
                                                    onChange={(e) => setFormData({ ...formData, deal_text: e.target.value })}
                                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs font-bold focus:outline-none focus:border-[#0891b2] transition"
                                                    placeholder="e.g. BUY 1 GET 1 FREE (BOGO)"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">Special Mega Sale Deal Price (₹) <span className="font-normal text-slate-500">(Optional)</span></label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={formData.mega_sale_price || ""}
                                                    onChange={(e) => setFormData({ ...formData, mega_sale_price: e.target.value })}
                                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs font-mono focus:outline-none focus:border-[#0891b2] transition"
                                                    placeholder={`Leave blank to use ₹${formData.price || 0}`}
                                                />
                                            </div>
                                        </div>

                                        <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl flex items-center justify-between gap-3 text-xs">
                                            <div className="flex items-center gap-2">
                                                <Zap className="w-4 h-4 text-amber-600 fill-amber-600 flex-shrink-0" />
                                                <div>
                                                    <span className="font-extrabold text-amber-900 block">🟢 LIVE IN MEGA SALE: {formData.deal_text || "BUY 1 GET 1 FREE (BOGO)"}</span>
                                                    <span className="text-[11px] text-amber-700">This product will be LIVE on the Mega Sale page (/category/sale). Normal % OFF is replaced with this promotional deal.</span>
                                                </div>
                                            </div>
                                            <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 font-extrabold text-[10px] whitespace-nowrap">Sale Active</span>
                                        </div>
                                    </div>
                                )}

                                {/* Coupon Code Details */}
                                {formData.offer_type === "coupon" && (
                                    <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">Offer / Coupon Code</label>
                                                <input
                                                    type="text"
                                                    value={formData.offer_code || ""}
                                                    onChange={(e) => setFormData({ ...formData, offer_code: e.target.value.toUpperCase() })}
                                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs font-mono font-bold focus:outline-none focus:border-[#0891b2] transition"
                                                    placeholder="e.g. FESTIVE10, SALE20"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-slate-700 font-bold mb-1.5 text-xs">Offer Banner Description</label>
                                                <input
                                                    type="text"
                                                    value={formData.offer_text || ""}
                                                    onChange={(e) => setFormData({ ...formData, offer_text: e.target.value })}
                                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 text-xs focus:outline-none focus:border-[#0891b2] transition"
                                                    placeholder="e.g. Use Coupon FESTIVE10 for extra 10% OFF"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="block text-slate-700 font-bold mb-1.5">Description</label>
                                <textarea
                                    value={formData.description}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 text-xs h-24 resize-none transition"
                                    placeholder="Enter detailed product description, fabric details, styling notes..."
                                />
                            </div>

                            <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-2 border-t border-slate-200 flex gap-3 z-20">
                                <button
                                    type="submit"
                                    className="flex-1 py-3 px-4 bg-cyan-400 hover:bg-cyan-300 text-black font-extrabold rounded-xl shadow-md transition duration-200 text-xs flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    {showEditModal ? "Update Product Listing" : "Publish Product Listing"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAddModal(false);
                                        setShowEditModal(false);
                                        setEditingProductId(null);
                                        setFormData(emptyForm);
                                    }}
                                    className="flex-1 py-3 px-4 bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 font-bold rounded-xl transition duration-200 text-xs cursor-pointer"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {dealToast && (
                <div
                    className={`fixed bottom-5 right-5 z-[60] px-4 py-3 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2 ${
                        dealToast.type === "error"
                            ? "bg-red-50 border-red-300 text-red-800"
                            : "bg-emerald-50 border-emerald-300 text-emerald-900"
                    }`}
                >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>{dealToast.text}</span>
                </div>
            )}
            {/* ── QUICK MEGA SALE & BOGO MANAGER MODAL ── */}
            {dealModalProduct && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto">
                    <div className="bg-white border border-slate-200 text-slate-900 rounded-3xl w-full max-w-lg p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                        <button
                            onClick={() => { setDealModalProduct(null); setDealSuccessMsg(""); }}
                            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-black rounded-full bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>

                        <div className="flex items-center gap-3 border-b border-slate-200 pb-3.5">
                            <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-700 shadow-2xs">
                                <Zap className="w-5 h-5 fill-amber-500 text-amber-600" />
                            </div>
                            <div>
                                <h3 className="font-extrabold text-slate-900 text-base leading-tight">Mega Sale & BOGO Offer Manager</h3>
                                <p className="text-xs text-slate-500">Attach Buy 1 Get 1 Free, custom deal & price without re-uploading photos!</p>
                            </div>
                        </div>

                        {/* Product Summary */}
                        <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                            <div className="w-14 h-14 bg-white rounded-xl overflow-hidden border border-slate-300 shadow-2xs flex-shrink-0">
                                <img src={dealModalProduct.image} alt={dealModalProduct.title} className="w-full h-full object-cover" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="font-bold text-slate-900 text-xs truncate">{dealModalProduct.title}</div>
                                <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                                    Current Price: <span className="font-bold text-slate-900">₹{Number(dealModalProduct.price || 0).toLocaleString()}</span>
                                    {dealModalProduct.original_price && ` (MRP: ₹${Number(dealModalProduct.original_price).toLocaleString()})`}
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                    SKU: <span className="font-mono">{dealModalProduct.sku || "N/A"}</span> • Stock: {dealModalProduct.stock || 0} units
                                </div>
                            </div>
                        </div>

                        {/* Protection Tip */}
                        <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-2.5 flex items-start gap-2 text-xs text-amber-950">
                            <Zap className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                                <p className="font-bold">Catalog Regular Price is 100% Protected!</p>
                                <p className="text-[11px] text-amber-800 leading-relaxed">
                                    Setting a Mega Sale deal stores a dedicated offer price without overwriting your ₹{dealModalForm.regular_price || dealModalProduct.price} base price. Normal customers can still buy 1 piece at regular price.
                                </p>
                            </div>
                        </div>

                        {dealSuccessMsg && (
                            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold rounded-xl text-center">
                                {dealSuccessMsg}
                            </div>
                        )}

                        {/* Deal Format Selection */}
                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                                    Select Promotion / Deal Format
                                </label>
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                    {[
                                        { id: "bogo", label: "Buy 1 Get 1 Free", sub: "BOGO Offer", b: 1, g: 1, text: "BUY 1 GET 1 FREE (BOGO)" },
                                        { id: "buy2get1", label: "Buy 2 Get 1 Free", sub: "Buy 2 Get 1", b: 2, g: 1, text: "BUY 2 GET 1 FREE" },
                                        { id: "buy3get1", label: "Buy 3 Get 1 Free", sub: "Buy 3 Get 1", b: 3, g: 1, text: "BUY 3 GET 1 FREE" },
                                        { id: "buy5get1", label: "Buy 5 Get 1 Free", sub: "Buy 5 Get 1", b: 5, g: 1, text: "BUY 5 GET 1 FREE" },
                                        { id: "buy5get2", label: "Buy 5 Get 2 Free", sub: "Buy 5 Get 2", b: 5, g: 2, text: "BUY 5 GET 2 FREE" },
                                        { id: "none", label: "Regular Price Only", sub: "Remove Offer", b: 0, g: 0, text: "" }
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setDealModalForm(prev => ({
                                                ...prev,
                                                deal_type: opt.id,
                                                buy_qty: opt.b,
                                                get_free_qty: opt.g,
                                                deal_text: opt.text
                                            }))}
                                            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                dealModalForm.deal_type === opt.id
                                                    ? "bg-amber-50 border-amber-500 text-amber-950 ring-2 ring-amber-400/30 font-extrabold shadow-2xs"
                                                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5">
                                                {opt.id === "none" ? <Tag className="w-3 h-3 text-slate-500" /> : <Zap className="w-3 h-3 text-amber-500 fill-amber-500" />}
                                                <span className="text-xs">{opt.label}</span>
                                            </div>
                                            <span className="text-[10px] text-slate-400 block mt-0.5">{opt.sub}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Price Inputs */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Regular Single Price (₹)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={dealModalForm.regular_price}
                                        onChange={(e) => setDealModalForm(prev => ({ ...prev, regular_price: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                                        placeholder="e.g. 549"
                                    />
                                    <span className="text-[10px] text-slate-400 block mt-0.5">Base single unit price</span>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Mega Sale Deal Price (₹)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={dealModalForm.sale_price}
                                        onChange={(e) => setDealModalForm(prev => ({ ...prev, sale_price: e.target.value }))}
                                        className="w-full bg-amber-50/50 border border-amber-400 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                                        placeholder="e.g. 799"
                                    />
                                    <span className="text-[10px] text-amber-700 font-medium block mt-0.5">Special Mega Sale price</span>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Original MRP (₹)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={dealModalForm.original_price}
                                        onChange={(e) => setDealModalForm(prev => ({ ...prev, original_price: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                                        placeholder="e.g. 1499"
                                    />
                                    <span className="text-[10px] text-slate-400 block mt-0.5">Strikethrough MRP price</span>
                                </div>
                            </div>

                            {dealModalForm.deal_type !== "none" && (
                                <>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Deal Badge Text (Displayed on Product Card & Cart)
                                        </label>
                                        <input
                                            type="text"
                                            value={dealModalForm.deal_text}
                                            onChange={(e) => setDealModalForm(prev => ({ ...prev, deal_text: e.target.value }))}
                                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                                            placeholder="e.g. BUY 1 GET 1 FREE (BOGO)"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Event Title
                                        </label>
                                        <input
                                            type="text"
                                            value={dealModalForm.sale_title}
                                            onChange={(e) => setDealModalForm(prev => ({ ...prev, sale_title: e.target.value }))}
                                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                                            placeholder="e.g. Mega Festive Sale"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Offer Description
                                        </label>
                                        <textarea
                                            rows={2}
                                            value={dealModalForm.offer_description}
                                            onChange={(e) => setDealModalForm(prev => ({ ...prev, offer_description: e.target.value }))}
                                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white"
                                            placeholder="e.g. Buy 1 Kurta Set and get 1 of equal or lesser value free!"
                                        />
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Buy Quantity</label>
                                            <input
                                                type="number"
                                                min="1"
                                                value={dealModalForm.buy_qty}
                                                onChange={(e) => setDealModalForm(prev => ({ ...prev, buy_qty: Math.max(1, Number(e.target.value) || 1) }))}
                                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Free Quantity</label>
                                            <input
                                                type="number"
                                                min="1"
                                                value={dealModalForm.get_free_qty}
                                                onChange={(e) => setDealModalForm(prev => ({ ...prev, get_free_qty: Math.max(1, Number(e.target.value) || 1) }))}
                                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Start Date</label>
                                            <input
                                                type="date"
                                                value={dealModalForm.start_date}
                                                onChange={(e) => setDealModalForm(prev => ({ ...prev, start_date: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">End Date (Auto-Expires)</label>
                                            <input
                                                type="date"
                                                value={dealModalForm.end_date}
                                                onChange={(e) => setDealModalForm(prev => ({ ...prev, end_date: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Offer Status</label>
                                            <select
                                                value={dealModalForm.offer_status}
                                                onChange={(e) => setDealModalForm(prev => ({ ...prev, offer_status: e.target.value }))}
                                                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                                            >
                                                <option value="active">Active</option>
                                                <option value="inactive">Inactive</option>
                                            </select>
                                        </div>
                                        <label className="flex items-center gap-2 cursor-pointer pt-4">
                                            <input
                                                type="checkbox"
                                                checked={dealModalForm.offer_visibility !== false}
                                                onChange={(e) => setDealModalForm(prev => ({ ...prev, offer_visibility: e.target.checked }))}
                                                className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                            />
                                            <span className="text-xs font-bold text-slate-700">Visible on Storefront</span>
                                        </label>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Applicable Products ({(dealModalForm.applicable_product_ids || []).length} selected)
                                        </label>
                                        <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-xl p-2 bg-slate-50 space-y-1">
                                            {products.slice(0, 60).map((item) => {
                                                const itemId = String(item.id || item._id);
                                                const checked = (dealModalForm.applicable_product_ids || []).includes(itemId);
                                                return (
                                                    <label key={itemId} className="flex items-center gap-2 text-xs text-slate-700 hover:bg-white px-2 py-1 rounded-lg cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={(e) => {
                                                                setDealModalForm((prev) => {
                                                                    const cur = prev.applicable_product_ids || [];
                                                                    const next = e.target.checked
                                                                        ? Array.from(new Set([...cur, itemId]))
                                                                        : cur.filter((x) => x !== itemId);
                                                                    return { ...prev, applicable_product_ids: next };
                                                                });
                                                            }}
                                                            className="rounded border-slate-300 text-amber-600"
                                                        />
                                                        <span className="truncate flex-1">{item.title || item.name}</span>
                                                        <span className="text-[10px] font-mono text-slate-400">₹{item.price}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Action Buttons */}
                        <div className="pt-3 border-t border-slate-200 space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    disabled={savingDeal}
                                    onClick={() => handleSaveDealOffer(false)}
                                    className="py-3 px-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
                                >
                                    <Zap className="w-4 h-4 fill-slate-950 text-slate-950" />
                                    <span>{savingDeal ? "Saving..." : (dealModalForm.offer_status === "inactive" || dealModalForm.deal_type === "none" ? "Deactivate Deal" : "Activate Deal")}</span>
                                </button>

                                <button
                                    type="button"
                                    disabled={savingDeal}
                                    onClick={() => handleSaveDealOffer(true)}
                                    className="py-3 px-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-extrabold rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
                                    title="Clones product with same photos, sizes & description into a new BOGO listing"
                                >
                                    <Copy className="w-4 h-4 text-cyan-300" />
                                    <span>Duplicate as New Listing</span>
                                </button>
                            </div>
                            <p className="text-[10px] text-slate-400 text-center">
                                Tip: "Duplicate" creates a separate BOGO listing keeping all original photos & descriptions with 0 re-uploading!
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* ── PRODUCT DETAILS & INVENTORY QUICK-VIEW MODAL ── */}
            {viewingProduct && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto">
                    <div className="bg-white border border-slate-200 text-slate-900 rounded-3xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl relative flex flex-col">
                        {/* Modal Header */}
                        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-md px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-cyan-50 border border-cyan-200 flex items-center justify-center text-cyan-600">
                                    <Eye className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="font-extrabold text-slate-900 text-base leading-tight">Product Specifications & Inventory</h3>
                                    <p className="text-xs text-slate-500 font-medium">SKU: <span className="font-mono font-bold text-slate-700">{viewingProduct.sku || "N/A"}</span> • ID: <span className="font-mono text-slate-400">{viewingProduct.id || viewingProduct._id}</span></p>
                                </div>
                            </div>
                            <button
                                onClick={() => setViewingProduct(null)}
                                className="p-2 text-slate-400 hover:text-black rounded-full bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                                title="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="p-5 sm:p-6 space-y-5 flex-1">
                            {/* Product Hero Info */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5">
                                <div className="md:col-span-4 flex flex-col items-center justify-center">
                                    <div className="w-full aspect-square max-w-[200px] bg-white rounded-xl overflow-hidden border border-slate-200 shadow-sm flex items-center justify-center">
                                        <img
                                            src={viewingProduct.image}
                                            alt={viewingProduct.title}
                                            className="w-full h-full object-cover"
                                            onError={(e) => { e.target.src = "https://placehold.co/400x400?text=No+Image"; }}
                                        />
                                    </div>
                                    {viewingProduct.images && viewingProduct.images.length > 0 && (
                                        <div className="flex items-center gap-1.5 mt-2.5 overflow-x-auto max-w-[200px] pb-1">
                                            {viewingProduct.images.slice(0, 4).map((img, i) => (
                                                <img key={i} src={img} alt="" className="w-10 h-10 object-cover rounded-lg border border-slate-200" />
                                            ))}
                                            {viewingProduct.images.length > 4 && (
                                                <span className="text-[10px] text-slate-500 font-bold px-1.5 py-1 bg-slate-200 rounded">
                                                    +{viewingProduct.images.length - 4}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="md:col-span-8 flex flex-col justify-between space-y-3">
                                    <div>
                                        <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                                            <span className="px-2.5 py-0.5 rounded-full bg-cyan-100 text-cyan-800 border border-cyan-300 text-[10px] font-extrabold uppercase">
                                                {viewingProduct.category || "Uncategorized"}
                                            </span>
                                            <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                                                {viewingProduct.department || "Clothing"}
                                            </span>
                                            <span className="px-2 py-0.5 rounded bg-white text-slate-600 border border-slate-200 text-[10px] font-medium">
                                                {viewingProduct.brand || "Nari Pehnawa"}
                                            </span>
                                            {viewingProduct.deal_text && (
                                                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                                                    <Zap className="w-2.5 h-2.5 text-amber-600 fill-amber-600" />
                                                    {viewingProduct.deal_text}
                                                </span>
                                            )}
                                            {viewingProduct.offer_code && !viewingProduct.deal_text && (
                                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] font-bold inline-flex items-center gap-1">
                                                    <Tag className="w-2.5 h-2.5 text-emerald-600" />
                                                    {viewingProduct.offer_code}
                                                </span>
                                            )}
                                        </div>
                                        <h2 className="text-lg font-extrabold text-slate-900 leading-snug">{viewingProduct.title}</h2>
                                    </div>

                                    {/* Pricing & Stock Banner */}
                                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex items-center justify-between flex-wrap gap-3">
                                        <div>
                                            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Selling Price</span>
                                            <div className="flex items-baseline gap-2">
                                                <span className="text-xl font-extrabold text-slate-900 font-mono">
                                                    ₹{Number(viewingProduct.price || 0).toLocaleString()}
                                                </span>
                                                {viewingProduct.original_price && Number(viewingProduct.original_price) > Number(viewingProduct.price) && (
                                                    <span className="text-xs text-slate-400 line-through font-mono">
                                                        ₹{Number(viewingProduct.original_price).toLocaleString()}
                                                    </span>
                                                )}
                                                {viewingProduct.discount_percentage ? (
                                                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                                        {viewingProduct.discount_percentage}% OFF
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="text-right">
                                            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Inventory Status</span>
                                            <div className="flex items-center gap-1.5 justify-end">
                                                <span className="text-base font-extrabold font-mono text-cyan-700">
                                                    {viewingProduct.stock ?? 0} units
                                                </span>
                                                {getStockBadge(viewingProduct.stock)}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Shipping & Return Details */}
                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                        <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                                            <span className="text-slate-400 text-[10px] block font-bold uppercase">Delivery</span>
                                            <span className="font-bold text-slate-800">
                                                {Number(viewingProduct.delivery_charge || 0) > 0 ? `₹${viewingProduct.delivery_charge}` : "Free Delivery"}
                                            </span>
                                        </div>
                                        <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                                            <span className="text-slate-400 text-[10px] block font-bold uppercase">Return Policy</span>
                                            <span className="font-bold text-slate-800">
                                                {viewingProduct.return_policy || viewingProduct.return_policy_badge || (viewingProduct.is_returnable ? "Returnable (4-Day)" : "Non-Returnable")}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* ── Size-Wise Inventory Matrix Breakdown ── */}
                            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
                                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                    <div className="flex items-center gap-2">
                                        <Package className="w-4 h-4 text-cyan-600" />
                                        <h4 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
                                            Size-Wise Inventory Allocation
                                        </h4>
                                    </div>
                                    <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                                        Total: {viewingProduct.stock || 0} Units
                                    </span>
                                </div>

                                {viewingProduct.size_stock && Object.keys(viewingProduct.size_stock).length > 0 ? (
                                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                                        {Object.entries(viewingProduct.size_stock).map(([sz, qty]) => {
                                            const count = Number(qty || 0);
                                            return (
                                                <div
                                                    key={sz}
                                                    className={`p-3 rounded-xl border text-center transition ${count > 0 ? "bg-slate-50 border-slate-200" : "bg-rose-50/50 border-rose-200"}`}
                                                >
                                                    <span className="text-xs font-mono font-extrabold text-slate-800 block mb-1">
                                                        Size: {sz}
                                                    </span>
                                                    <div className="text-base font-extrabold font-mono text-slate-900">
                                                        {count} <span className="text-[10px] text-slate-500 font-sans font-normal">units</span>
                                                    </div>
                                                    <span className={`text-[10px] font-bold mt-1 inline-block ${count > 0 ? "text-emerald-700" : "text-rose-600"}`}>
                                                        {count > 0 ? "In Stock" : "Out of Stock"}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-center">
                                        <p className="text-xs text-slate-600">Standard / Free Size Product: <span className="font-bold text-slate-900 font-mono">{viewingProduct.stock || 0} units</span> available.</p>
                                    </div>
                                )}
                            </div>

                            {/* ── Specifications Matrix ── */}
                            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
                                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                                    <Tag className="w-4 h-4 text-cyan-600" />
                                    <h4 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
                                        Specifications Matrix
                                    </h4>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                                        <span className="text-slate-400 text-[10px] block font-bold uppercase">Fabric</span>
                                        <span className="font-bold text-slate-800">{viewingProduct.fabric || "—"}</span>
                                    </div>
                                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                                        <span className="text-slate-400 text-[10px] block font-bold uppercase">Pattern / Work</span>
                                        <span className="font-bold text-slate-800">{viewingProduct.pattern || "—"}</span>
                                    </div>
                                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                                        <span className="text-slate-400 text-[10px] block font-bold uppercase">Sleeve Style</span>
                                        <span className="font-bold text-slate-800">{viewingProduct.sleeve_style || "—"}</span>
                                    </div>
                                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                                        <span className="text-slate-400 text-[10px] block font-bold uppercase">Fit Type</span>
                                        <span className="font-bold text-slate-800">{viewingProduct.fit_type || "—"}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Description */}
                            {viewingProduct.description && (
                                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2 shadow-2xs">
                                    <h4 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">Description & Details</h4>
                                    <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                                        {viewingProduct.description}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Modal Footer Actions */}
                        <div className="sticky bottom-0 bg-white/95 backdrop-blur-md px-6 py-3.5 border-t border-slate-200 flex items-center justify-between flex-wrap gap-2.5">
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => {
                                        const p = viewingProduct;
                                        setViewingProduct(null);
                                        setSharingProduct(p);
                                    }}
                                    className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                >
                                    <Share2 className="w-3.5 h-3.5" /> Share & QR
                                </button>
                                <button
                                    onClick={() => window.open(`/product/${viewingProduct.id || viewingProduct._id}`, "_blank")}
                                    className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                >
                                    <ExternalLink className="w-3.5 h-3.5" /> Live Store View
                                </button>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => {
                                        const p = viewingProduct;
                                        setViewingProduct(null);
                                        handleEdit(p);
                                    }}
                                    className="px-4 py-2 bg-cyan-400 hover:bg-cyan-300 text-black font-extrabold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer shadow-md"
                                >
                                    <Edit2 className="w-3.5 h-3.5 text-black" /> Edit Listing
                                </button>
                                <button
                                    onClick={() => setViewingProduct(null)}
                                    className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl text-xs transition cursor-pointer"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── REDESIGNED SHARE PRODUCT & QR CODE MODAL ── */}
            {sharingProduct && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto">
                    <div className="bg-white border border-slate-200 text-slate-900 rounded-3xl w-full max-w-lg p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                        <button
                            onClick={() => { setSharingProduct(null); setCopiedLink(false); setEmailStatusMsg(""); }}
                            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-black rounded-full bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>

                        <div className="flex items-center gap-3 border-b border-slate-200 pb-3.5">
                            <div className="w-10 h-10 rounded-2xl bg-cyan-100 border border-cyan-300 flex items-center justify-center text-cyan-700 shadow-2xs">
                                <QrCode className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="font-extrabold text-slate-900 text-base">Share & Print QR Hub</h3>
                                <p className="text-xs text-slate-500">Instant QR scan, WhatsApp share & sticker label printing</p>
                            </div>
                        </div>

                        {/* Product Summary Card */}
                        <div className="flex items-center gap-3.5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                            <div className="w-14 h-14 bg-white rounded-xl overflow-hidden border border-slate-300 shadow-2xs flex-shrink-0">
                                <img src={sharingProduct.image} alt={sharingProduct.title} className="w-full h-full object-cover" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="font-bold text-slate-900 text-sm truncate">{sharingProduct.title}</div>
                                <div className="text-xs text-cyan-700 font-mono font-bold mt-0.5">
                                    ₹{Number(sharingProduct.price || 0).toLocaleString()} <span className="text-slate-400 font-normal">| SKU:</span> {sharingProduct.sku || "N/A"}
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                    {sharingProduct.category || "Ethnic"} • {sharingProduct.stock || 0} units total
                                </div>
                            </div>
                        </div>

                        {/* QR Code Container */}
                        <div className="flex flex-col items-center bg-slate-50 p-4 rounded-2xl border border-slate-200 gap-2.5">
                            <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200">
                                <img
                                    src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent('https://naripehnawa.com/product/' + (sharingProduct.id || sharingProduct._id))}`}
                                    alt="QR Code"
                                    className="w-36 h-36 object-contain"
                                />
                            </div>
                            <p className="text-[11px] text-slate-500 text-center font-medium">
                                Point mobile camera at QR code to open live product listing directly
                            </p>
                        </div>

                        {/* Direct Link & Copy */}
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    readOnly
                                    value={`https://naripehnawa.com/product/${sharingProduct.id || sharingProduct._id}`}
                                    className="w-full text-xs bg-slate-50 border border-slate-300 text-slate-800 rounded-xl px-3 py-2.5 font-mono focus:outline-none select-all"
                                />
                                <button
                                    onClick={() => {
                                        navigator.clipboard.writeText(`https://naripehnawa.com/product/${sharingProduct.id || sharingProduct._id}`);
                                        setCopiedLink(true);
                                        setTimeout(() => setCopiedLink(false), 2000);
                                    }}
                                    className="px-4 py-2.5 bg-cyan-400 hover:bg-cyan-300 text-black rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 flex-shrink-0 shadow-sm cursor-pointer active:scale-95"
                                >
                                    {copiedLink ? <Check className="w-4 h-4 text-emerald-800" /> : <Copy className="w-4 h-4 text-black" />}
                                    {copiedLink ? "Copied!" : "Copy URL"}
                                </button>
                            </div>

                            {/* Share Action Buttons */}
                            <div className="grid grid-cols-2 gap-2.5 pt-1">
                                <a
                                    href={`https://wa.me/?text=${encodeURIComponent(`Check out ${sharingProduct.title} on Nari Pehnawa: https://naripehnawa.com/product/${sharingProduct.id || sharingProduct._id}`)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm text-center"
                                >
                                    <Share2 className="w-4 h-4" /> WhatsApp
                                </a>

                                <button
                                    onClick={() => handlePrintSingleQRLabel(sharingProduct)}
                                    className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm text-center cursor-pointer"
                                >
                                    <Printer className="w-4 h-4 text-cyan-300" /> Print Sticker Label
                                </button>
                            </div>

                            {/* Email Recommendation Section */}
                            <div className="border-t border-slate-200 pt-3 space-y-2">
                                <label className="block text-[11px] font-bold text-slate-800">Direct Email to Customer</label>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="email"
                                        placeholder="customer@email.com"
                                        value={shareEmail}
                                        onChange={(e) => setShareEmail(e.target.value)}
                                        className="w-full text-xs bg-slate-50 border border-slate-300 text-slate-900 rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-400"
                                    />
                                    <button
                                        disabled={sendingEmail || !shareEmail}
                                        onClick={async () => {
                                            if (!shareEmail) return;
                                            setSendingEmail(true);
                                            setEmailStatusMsg("");
                                            try {
                                                const token = localStorage.getItem("token") || localStorage.getItem("admin_token");
                                                const res = await fetch(`${API_BASE_URL}/products/${sharingProduct.id || sharingProduct._id}/share-email`, {
                                                    method: "POST",
                                                    headers: {
                                                        "Content-Type": "application/json",
                                                        "Authorization": `Bearer ${token}`
                                                    },
                                                    body: JSON.stringify({ email: shareEmail })
                                                });
                                                const data = await res.json();
                                                if (res.ok) {
                                                    setEmailStatusMsg("Email sent successfully to customer!");
                                                    setShareEmail("");
                                                } else {
                                                    setEmailStatusMsg(data.detail || "Failed to send email");
                                                }
                                            } catch (err) {
                                                setEmailStatusMsg("Network error sending email");
                                            } finally {
                                                setSendingEmail(false);
                                            }
                                        }}
                                        className="px-3.5 py-2 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-black rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 flex-shrink-0 shadow-sm cursor-pointer"
                                    >
                                        <Mail className="w-4 h-4 text-black" />
                                        {sendingEmail ? "Sending..." : "Send"}
                                    </button>
                                </div>
                                {emailStatusMsg && (
                                    <p className="text-[11px] font-medium text-cyan-700 mt-1">{emailStatusMsg}</p>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {/* IN-PAGE PRINT PREVIEW MODAL */}
            {showPrintCatalogModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-6 overflow-y-auto">
                    <style>{`
                        @media print {
                            body * { visibility: hidden !important; }
                            #printable-catalog-root, #printable-catalog-root * { visibility: visible !important; }
                            #printable-catalog-root { position: absolute; left: 0; top: 0; width: 100%; color: #000 !important; background: #fff !important; }
                        }
                    `}</style>
                    <div id="printable-catalog-root" className="bg-white text-gray-900 rounded-2xl sm:rounded-3xl w-full max-w-5xl p-4 sm:p-8 relative shadow-2xl space-y-5 max-h-[95vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b border-gray-200 pb-4 print:hidden">
                            <div className="flex items-center gap-3">
                                <Printer className="w-6 h-6 text-cyan-600" />
                                <div>
                                    <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">Product Inventory & QR Catalog</h2>
                                    <p className="text-xs text-gray-500">Live printable inventory report with QR codes</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 sm:gap-3">
                                <button
                                    onClick={() => window.print()}
                                    className="px-3 sm:px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md transition"
                                >
                                    <Printer className="w-4 h-4" /> Print Catalog Now
                                </button>
                                <button
                                    onClick={() => setShowPrintCatalogModal(false)}
                                    className="p-2 text-gray-500 hover:text-black rounded-full bg-gray-100 hover:bg-gray-200 transition"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        <div className="printable-catalog space-y-4 text-left">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-200 pb-3 gap-2">
                                <div>
                                    <h1 className="text-lg sm:text-xl font-black text-red-950 tracking-tight">NARI PEHNAWA — CATALOG & INVENTORY REPORT</h1>
                                    <p className="text-xs text-gray-500">Generated on {formatIndianDate(new Date())}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-gray-50 p-3 sm:p-4 rounded-xl border border-gray-200 text-xs">
                                <div>
                                    <span className="text-gray-500 uppercase block font-semibold text-[10px]">Total Products</span>
                                    <strong className="text-sm font-mono">{filteredProducts.length} Items</strong>
                                </div>
                                <div>
                                    <span className="text-gray-500 uppercase block font-semibold text-[10px]">Total Stock Units</span>
                                    <strong className="text-sm font-mono">{totalStockUnits.toLocaleString('en-IN')} Units</strong>
                                </div>
                                <div>
                                    <span className="text-gray-500 uppercase block font-semibold text-[10px]">Total Stock Valuation</span>
                                    <strong className="text-sm font-mono text-amber-700">₹{totalStockValuation.toLocaleString('en-IN')}</strong>
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-gray-100 border-b border-gray-300 text-gray-600 uppercase text-[10px] font-bold">
                                            <th className="p-2 text-center">#</th>
                                            <th className="p-2 text-center">Image</th>
                                            <th className="p-2">SKU</th>
                                            <th className="p-2">Product Name</th>
                                            <th className="p-2">Category</th>
                                            <th className="p-2 text-right">Price</th>
                                            <th className="p-2 text-center">Stock</th>
                                            <th className="p-2 text-right">Total Value</th>
                                            <th className="p-2 text-center">Scan QR</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {filteredProducts.map((p, idx) => (
                                            <tr key={idx} className="hover:bg-gray-50">
                                                <td className="p-2 text-center text-gray-500 font-mono">{idx + 1}</td>
                                                <td className="p-2 text-center">
                                                    {p.image ? (
                                                        <img src={p.image} alt={p.title} className="w-10 h-10 object-cover rounded mx-auto border" />
                                                    ) : (
                                                        <div className="w-10 h-10 bg-gray-200 rounded mx-auto" />
                                                    )}
                                                </td>
                                                <td className="p-2 font-mono text-gray-600">{p.sku || 'N/A'}</td>
                                                <td className="p-2 font-bold text-gray-900">
                                                    {p.title}
                                                    {p.pickup_location && <div className="text-[10px] text-gray-500 font-normal">Warehouse: {p.pickup_location}</div>}
                                                </td>
                                                <td className="p-2 text-gray-600">{p.category}</td>
                                                <td className="p-2 text-right font-mono font-semibold">₹{(p.price || 0).toLocaleString('en-IN')}</td>
                                                <td className="p-2 text-center font-mono">{p.stock || 0}</td>
                                                <td className="p-2 text-right font-mono font-bold">₹{((p.price || 0) * (p.stock || 0)).toLocaleString('en-IN')}</td>
                                                <td className="p-2 text-center">
                                                    <img
                                                        src={`https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent('https://naripehnawa.com/product/' + p.id)}`}
                                                        alt="QR"
                                                        className="w-12 h-12 mx-auto"
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Products;
