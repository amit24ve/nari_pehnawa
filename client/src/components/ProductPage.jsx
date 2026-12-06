import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useNavigate, Link, useSearchParams } from "react-router-dom";
import { SectionHeading } from "./NariHeadingDecoration";
import SmartImage from "./SmartImage";
import { formatIndianDate } from "../utils/dateTime";
import {
  Star,
  Heart,
  ShoppingCart,
  Zap,
  Pencil,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  RotateCcw,
  CreditCard,
  Truck,
  X,
  Loader2,
  ChevronRight,
  ChevronLeft,
  ZoomIn,
  ZoomOut,
  Share2,
  Copy,
  Check,
  MapPin,
  Sparkles,
  Flame,
  Clock,
  Eye,
  ShoppingBag,
  HelpCircle,
  ThumbsUp,
  MessageSquare,
  Play,
  Award,
  CheckCircle2,
  Tag,
  ArrowRight,
  Camera,
  Package,
  Scissors,
  Layers,
  Ruler,
  Maximize2,
} from "lucide-react";
import { useWishlist } from "../context/WishlistProvider";
import { useCart } from "../context/CartProvider";
import { useAuth } from "../context/AuthProvider";
import ProductCard from "./ProductCard";
import ProductShareModal from "./ProductShareModal";
import ImageZoomModal from "./ImageZoomModal";
import CheckoutModal from "./CheckoutModal";
import useSEO from "../hooks/useSEO";
import { resolveImageUrl, DEFAULT_FALLBACK_IMAGE } from "../utils/imageUrl";
import { getMetaCatalogId } from "../utils/metaPixel";
import { trackViewItem, trackAddToCart } from "../utils/ecommerceAnalytics";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";
const FALLBACK_IMG = DEFAULT_FALLBACK_IMAGE;
const RECENTLY_VIEWED_KEY = "nari_recently_viewed";

const slugify = (name = "") =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* ── Collapsible Accordion Component ── */
const Accordion = ({ title, defaultOpen = false, icon: Icon, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-gray-100 first:border-t-0">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between py-4 text-left group transition-colors"
      >
        <span className="text-xs font-bold uppercase tracking-wider text-gray-900 flex items-center gap-2 group-hover:text-[#8B0000]">
          {Icon && <Icon className="w-4 h-4 text-[#8B0000]" />}
          {title}
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-gray-400 group-hover:text-[#8B0000]" />
        ) : (
          <ChevronDown className="w-4 h-4 text-gray-400 group-hover:text-[#8B0000]" />
        )}
      </button>
      {open && <div className="pb-5 text-sm text-gray-600 leading-relaxed">{children}</div>}
    </div>
  );
};

const ProductPage = () => {
  const { productId } = useParams();
  const navigate = useNavigate();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { addToCart } = useCart();
  const { user, openLoginModal, pendingCheckout, clearPendingCheckout } = useAuth();

  // Core Product State
  const [product, setProduct] = useState(null);
  const trackedProductRef = useRef(null);

  // Reset tracking ref when route changes to another product
  useEffect(() => {
    trackedProductRef.current = null;
  }, [productId]);

  // Dedicated dynamic Meta Pixel ViewContent event tracker for ALL products
  useEffect(() => {
    if (!product) return;

    const catalogProductId =
      product.meta_catalog_id ||
      product.sku ||
      product.id ||
      product._id ||
      productId;

    if (!catalogProductId) {
      console.warn("⚠️ [Meta Pixel] Missing Meta Catalog ID for product:", product);
      return;
    }

    const cleanId = String(catalogProductId).trim();
    if (!cleanId || cleanId === "undefined" || cleanId === "null") {
      console.warn("⚠️ [Meta Pixel] Invalid Meta Catalog ID for product:", product);
      return;
    }

    // Deduplicate across re-renders so it fires once per unique product view
    if (trackedProductRef.current === cleanId) return;
    trackedProductRef.current = cleanId;

    trackViewItem(product);
  }, [product, productId]);

  useSEO(
    product ? `${product.name} | Nari Pehnawa` : "Luxury Women Ethnic Wear | Nari Pehnawa",
    product ? `${product.description || product.name}. Shop original handcrafted Indian ethnic wear at Nari Pehnawa.` : "Handcrafted Women's Floral Kurtis, Sleeveless Tops & Designer Ethnic Wear at Nari Pehnawa."
  );

  // Inject Meta Microdata & Schema.org JSON-LD for Meta Commerce Manager
  useEffect(() => {
    if (!product) return;
    const catalogId = getMetaCatalogId(product);
    if (!catalogId) return;

    const setMetaTag = (attr, key, content) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    setMetaTag("property", "og:type", "product");
    setMetaTag("property", "og:title", product.name || "Nari Pehnawa");
    setMetaTag("property", "og:description", product.description || product.name || "");
    setMetaTag("property", "og:image", resolveImageUrl(product.image, FALLBACK_IMG));
    setMetaTag("property", "product:retailer_item_id", catalogId);
    setMetaTag("property", "product:price:amount", String(product.price || 0));
    setMetaTag("property", "product:price:currency", "INR");
    setMetaTag("property", "product:availability", product.in_stock !== false ? "in stock" : "out of stock");
    setMetaTag("property", "product:condition", "new");
    setMetaTag("property", "product:brand", product.brand || "Nari Pehnawa");
  }, [product]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [related, setRelated] = useState([]);
  const [dbReviews, setDbReviews] = useState([]);
  const [reviewStats, setReviewStats] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeImg, setActiveImg] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });
  const [isHovered, setIsHovered] = useState(false);
  const [sliderPaused, setSliderPaused] = useState(false);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);
  const [selectedSize, setSelectedSize] = useState(null);
  const [selectedColor, setSelectedColor] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [addedMsg, setAddedMsg] = useState("");

  const [searchParams] = useSearchParams();
  // Sale mode is strictly activated when arrived via Mega Sale page (or explicit ?sale=1 param)
  const isSaleMode = Boolean(
    product?.mega_sale_price &&
    (searchParams.get("sale") === "1" || searchParams.get("sale") === "mega" || searchParams.get("from") === "sale")
  );

  // Selected variant for the currently selected color
  const activeVariant = useMemo(() => {
    if (!product?.color_variants || product.color_variants.length === 0) return null;
    return (
      product.color_variants.find(
        (v) => v.color_name?.toLowerCase() === selectedColor?.toLowerCase()
      ) || product.color_variants[0]
    );
  }, [product?.color_variants, selectedColor]);

  // Match size/color-level variant pricing when available
  const activePricingVariant = useMemo(() => {
    if (!product) return null;
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      const exact = product.variants.find(
        (v) =>
          (!selectedSize || String(v.size || "").toLowerCase() === String(selectedSize).toLowerCase()) &&
          (!selectedColor || !v.color || v.color.toLowerCase() === selectedColor.toLowerCase())
      );
      if (exact) return exact;
      if (selectedSize) {
        const bySize = product.variants.find((v) => String(v.size || "").toLowerCase() === String(selectedSize).toLowerCase());
        if (bySize) return bySize;
      }
    }
    if (selectedSize && activeVariant?.size_pricing?.[selectedSize]) {
      return activeVariant.size_pricing[selectedSize];
    }
    if (selectedSize && product.size_pricing && product.size_pricing[selectedSize]) {
      return product.size_pricing[selectedSize];
    }
    return null;
  }, [product, activeVariant, selectedSize, selectedColor]);

  // Price range across sizes/variants (when no size is selected or sizes have varying prices)
  const priceRange = useMemo(() => {
    if (!product) return { min: 0, max: 0, varies: false };
    const vals = [];
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      product.variants.forEach((v) => {
        if (v.is_active === false) return;
        const p = Number(v.sale_price ?? v.selling_price ?? 0);
        if (p > 0) vals.push(p);
      });
    } else if (product.size_pricing && typeof product.size_pricing === "object") {
      Object.values(product.size_pricing).forEach((sp) => {
        if (sp && sp.is_active !== false) {
          const p = Number(sp.sale_price ?? sp.selling_price ?? 0);
          if (p > 0) vals.push(p);
        }
      });
    }
    if (vals.length === 0) return { min: Number(product.price || 0), max: Number(product.price || 0), varies: false };
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { min, max, varies: max > min };
  }, [product]);

  // Pricing: When in sale mode use mega_sale_price, otherwise use variant/size price or standard catalog price
  const baseCatalogPrice = Number(
    activePricingVariant?.sale_price ?? activePricingVariant?.selling_price ?? product?.price ?? product?.mega_sale_price ?? 0
  );
  const currentPrice = isSaleMode
    ? (Number(product?.mega_sale_price) || baseCatalogPrice)
    : baseCatalogPrice;
  const currentMRP = isSaleMode
    ? (Number(activePricingVariant?.regular_price || activePricingVariant?.mrp || product?.original_price) || Math.round(currentPrice * 1.5))
    : (Number(activePricingVariant?.regular_price || activePricingVariant?.mrp || product?.original_price) || 0);

  // Gallery images strictly belonging to this product / active color variant
  const images = useMemo(() => {
    const rawList =
      activeVariant?.images && activeVariant.images.length > 0
        ? activeVariant.images
        : activeVariant?.image
        ? [activeVariant.image]
        : Array.isArray(product?.images) && product.images.length > 0
        ? product.images
        : [product?.image].filter(Boolean);

    // Resolve images; do not fallback to another product!
    const resolved = rawList
      .map((img) => resolveImageUrl(img, null))
      .filter(Boolean);

    // If empty, try product.image
    if (resolved.length === 0 && product?.image) {
      const pImg = resolveImageUrl(product.image, null);
      if (pImg) resolved.push(pImg);
    }

    // Ultimate fallback is neutral placeholder, NEVER another product
    if (resolved.length === 0) {
      resolved.push(FALLBACK_IMG);
    }
    return resolved;
  }, [activeVariant, product?.images, product?.image]);

  // Reset activeImg to 0 whenever color variant or product ID changes to prevent out-of-bounds index
  useEffect(() => {
    setActiveImg(0);
  }, [selectedColor, product?.id]);

  // Safety guard: Ensure activeImg is always strictly in range [0, images.length - 1]
  useEffect(() => {
    if (activeImg >= images.length && images.length > 0) {
      setActiveImg(0);
    }
  }, [images.length, activeImg]);

  const handlePrevImg = useCallback((e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (images.length <= 1) return;
    setActiveImg((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length]);

  const handleNextImg = useCallback((e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (images.length <= 1) return;
    setActiveImg((prev) => (prev + 1) % images.length);
  }, [images.length]);

  const didSwipe = useRef(false);

  // Auto-slide product images gently every 6.5s (pauses on hover, touch, or when zoomed in)
  useEffect(() => {
    if (images.length <= 1 || sliderPaused || isZoomed || isHovered) return;

    const interval = setInterval(() => {
      setActiveImg((prev) => (prev + 1) % images.length);
    }, 6500);

    return () => clearInterval(interval);
  }, [images.length, sliderPaused, isZoomed, isHovered]);

  const handleImgMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomPos({ x, y });
  };

  const handleImgTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    didSwipe.current = false;
    setSliderPaused(true);
  };
  const handleImgTouchMove = (e) => {
    touchEndX.current = e.touches[0].clientX;
  };
  const handleImgTouchEnd = () => {
    setSliderPaused(false);
    const diff = touchStartX.current - touchEndX.current;
    if (Math.abs(diff) > 35 && touchEndX.current !== 0) {
      didSwipe.current = true;
      if (diff > 0) handleNextImg();
      else handlePrevImg();
    }
    touchStartX.current = 0;
    touchEndX.current = 0;
  };

  // Modals & Sliders
  const [showSizeChart, setShowSizeChart] = useState(false);
  const [sizeChartTab, setSizeChartTab] = useState("garment"); // garment | body | measure
  const [showZoom, setShowZoom] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Customization Modal State
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);
  const [customizeSubmitting, setCustomizeSubmitting] = useState(false);
  const [customizeSubmitted, setCustomizeSubmitted] = useState(false);
  const [customizeSuccessData, setCustomizeSuccessData] = useState(null);
  const [customizeForm, setCustomizeForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
    email: user?.email || "",
    bust: "36",
    height_length: "Calf Length (42-44\")",
    custom_color: "",
    additional_instructions: "",
    shipping_city: "",
    shipping_state: "Uttar Pradesh",
    shipping_pincode: "",
    delivery_address: ""
  });

  const getCustomizationType = () => {
    if (product?.customization_type) return product.customization_type;
    if (product?.customization_scope === "top_only") return "Top";
    if (product?.customization_scope === "bottom_only") return "Bottom";
    return "Top & Bottom";
  };

  const handleOpenCustomize = () => {
    if (!user) {
      openLoginModal(
        `🔐 Please sign in or create an account to customize "${product?.name || "this outfit"}" with your measurements.`,
        {
          type: "customize",
          action: () => setShowCustomizeModal(true)
        }
      );
      return;
    }

    setCustomizeForm((prev) => ({
      ...prev,
      name: user?.name || user?.full_name || prev.name,
      phone: user?.phone || user?.mobile || prev.phone,
      email: user?.email || prev.email,
      delivery_address: user?.address || user?.shipping_address || prev.delivery_address || "",
      shipping_city: user?.city || user?.shipping_city || prev.shipping_city || "",
      shipping_state: user?.state || user?.shipping_state || prev.shipping_state || "Uttar Pradesh",
      shipping_pincode: user?.pincode || user?.shipping_pincode || prev.shipping_pincode || ""
    }));
    setCustomizeSubmitted(false);
    setShowCustomizeModal(true);
  };

  const handleCustomizeSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!user) {
      openLoginModal(`🔐 Please sign in to submit your customization request.`, {
        type: "customize",
        action: () => setShowCustomizeModal(true)
      });
      return;
    }

    if (!customizeForm.name.trim() || !customizeForm.phone.trim()) {
      alert("Please enter your name and 10-digit mobile number.");
      return;
    }

    if (!customizeForm.delivery_address?.trim()) {
      alert("Please enter your complete delivery address.");
      return;
    }

    setCustomizeSubmitting(true);

    const activeCustomType = getCustomizationType();
    const fullAddr = [
      customizeForm.delivery_address?.trim(),
      customizeForm.shipping_city?.trim(),
      customizeForm.shipping_state?.trim(),
      customizeForm.shipping_pincode?.trim() ? `PIN: ${customizeForm.shipping_pincode.trim()}` : null
    ].filter(Boolean).join(", ");

    const payload = {
      name: customizeForm.name.trim(),
      phone: customizeForm.phone.trim(),
      email: customizeForm.email?.trim() || null,
      subject: `Bespoke Customization: ${product?.name || "Outfit"}`,
      message: `Chest/Bust: ${customizeForm.bust || '36'}" | Height/Length: ${customizeForm.height_length || 'Standard'} | Color: ${customizeForm.custom_color || 'As Shown'}${customizeForm.additional_instructions ? ` | Instructions: ${customizeForm.additional_instructions.trim()}` : ''}`,
      additional_instructions: customizeForm.additional_instructions?.trim() || "",
      inquiry_type: "customization",
      product_id: String(product?.id || product?._id || ""),
      product_name: product?.name || "",
      product_image: product?.images?.[0] || product?.image || "",
      product_price: currentPrice || product?.price || 0,
      product_url: window.location.href,
      customization_type: activeCustomType,
      custom_color: customizeForm.custom_color?.trim() || "",
      bust: customizeForm.bust || "36",
      height_length: customizeForm.height_length || "Calf Length (42-44\")",
      delivery_address: fullAddr,
      shipping_address: customizeForm.delivery_address?.trim() || "",
      shipping_city: customizeForm.shipping_city?.trim() || "",
      shipping_state: customizeForm.shipping_state?.trim() || "",
      shipping_pincode: customizeForm.shipping_pincode?.trim() || "",
      user_id: user?.id || ""
    };

    try {
      const res = await fetch(`${API_BASE_URL}/inquiries/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCustomizeSuccessData(data);
        setCustomizeSubmitted(true);
      } else {
        alert(data.detail || data.message || "Failed to submit customization inquiry.");
      }
    } catch (err) {
      console.error("Customize submission error:", err);
      alert("Submission failed. Please check your internet connection.");
    } finally {
      setCustomizeSubmitting(false);
    }
  };

  const [deliveryRules, setDeliveryRules] = useState({
    free_delivery_order_count: 3,
    default_delivery_charge: 99
  });

  useEffect(() => {
    fetch(`${API_BASE_URL}/admin/settings/delivery`)
      .then((res) => res.json())
      .then((data) => {
        setDeliveryRules({
          free_delivery_order_count: data.free_delivery_order_count ?? 3,
          default_delivery_charge: data.default_delivery_charge ?? 99
        });
      })
      .catch(() => {});
  }, []);

  // Delivery Pincode Checker State
  const [pincode, setPincode] = useState("");
  const [pincodeStatus, setPincodeStatus] = useState(null); // null | checking | valid | invalid
  const [pincodeMsg, setPincodeMsg] = useState("");

  // Interactive Reviews & Q&A
  const [reviewFilter, setReviewFilter] = useState("all");
  const [helpfulVotes, setHelpfulVotes] = useState({});
  const [askQModalOpen, setAskQModalOpen] = useState(false);
  const [qaList, setQaList] = useState([]);
  const [qText, setQText] = useState("");
  const [qName, setQName] = useState("");
  const [qContact, setQContact] = useState("");
  const [qSubmitting, setQSubmitting] = useState(false);
  const [qSuccessMsg, setQSuccessMsg] = useState("");

  // Dynamic viewers & Urgency counters
  const [viewersCount, setViewersCount] = useState(null);

  // Dynamic Wishlist count on product
  const [productWishlistCount, setProductWishlistCount] = useState(0);

  // Write a Customer Review Modal
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewHoverRating, setReviewHoverRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewAuthor, setReviewAuthor] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewImages, setReviewImages] = useState([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState(null);

  // Dynamic coupons
  const [activeCoupon, setActiveCoupon] = useState(null);
  const [copiedCoupon, setCopiedCoupon] = useState(false);

  // Frequently Bought Together Dynamic Bundle
  const [bundleProducts, setBundleProducts] = useState([]);
  const [selectedBundleMap, setSelectedBundleMap] = useState({});
  const [bundleSizes, setBundleSizes] = useState({});

  // Recently Viewed Products
  const [recentlyViewed, setRecentlyViewed] = useState([]);

  // Auto-resume checkout popup after successful login/signup
  useEffect(() => {
    if (user && pendingCheckout && pendingCheckout.type === "buy_now") {
      setShowCheckout(true);
    }
  }, [user, pendingCheckout]);

  /* ── Load Product Data, Reviews & Urgency Counters ── */
  useEffect(() => {
    setLoading(true);
    setError(null);
    setActiveImg(0);
    setQuantity(1);
    setAddedMsg("");
    setPincodeStatus(null);
    window.scrollTo({ top: 0, behavior: "smooth" });

    // Fetch product details
    fetch(`${API_BASE_URL}/products/${productId}`)
      .then((r) => {
        if (!r.ok) throw new Error("Product not found");
        return r.json();
      })
      .then((data) => {
        const normalized = { ...data, id: data._id || data.id, meta_catalog_id: data.meta_catalog_id || data.sku || data._id || data.id };
        setProduct(normalized);
        trackViewItem(normalized);
        setProductWishlistCount(normalized.wishlist_count || 0);
        
        // Auto select first in-stock size
        if (normalized.sizes?.length > 0) {
          const firstAvailable = normalized.sizes.find(
            (s) => (normalized.size_stock?.[s] !== undefined ? normalized.size_stock[s] : 10) > 0
          );
          setSelectedSize(firstAvailable || normalized.sizes[0]);
        }
        if (normalized.color_variants && normalized.color_variants.length > 0) {
          setSelectedColor(normalized.color_variants[0].color_name);
        } else if (normalized.colors?.length > 0) {
          setSelectedColor(normalized.colors[0]);
        }

        // Save to Recently Viewed in localStorage (with clean real data)
        try {
          const rawRV = localStorage.getItem(RECENTLY_VIEWED_KEY);
          let list = rawRV ? JSON.parse(rawRV) : [];
          list = (Array.isArray(list) ? list : []).filter((item) => item && item.id !== normalized.id);
          list.unshift({
            id: normalized.id,
            name: normalized.name,
            price: normalized.price,
            original_price: normalized.original_price,
            discount: normalized.discount,
            image: normalized.image || (normalized.images && normalized.images[0]) || FALLBACK_IMG,
            category: normalized.category,
            rating: normalized.rating || 0.0,
            review_count: normalized.review_count || 0
          });
          localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(list.slice(0, 10)));
        } catch (e) {}
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));

    // Record view & fetch dynamic live viewers count from DB
    fetch(`${API_BASE_URL}/products/${productId}/view`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.viewers_count !== undefined) {
          setViewersCount(data.viewers_count);
        }
      })
      .catch(() => {});

    // Fetch active coupons dynamically for promotion banner
    fetch(`${API_BASE_URL}/coupons/public-active`)
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        const top = Array.isArray(c) ? c[0] : c;
        if (top && top.code) setActiveCoupon(top);
      })
      .catch(() => {});

    // Fetch catalog products for Frequently Bought Together bundle
    fetch(`${API_BASE_URL}/products/?limit=12`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        const list = (Array.isArray(data) ? data : [])
          .map((p) => ({ ...p, id: p._id || p.id }))
          .filter((p) => p.id !== productId);
        const topBundleItems = list.slice(0, 2);
        setBundleProducts(topBundleItems);
        const initialMap = {};
        const initialSizes = {};
        topBundleItems.forEach((p) => {
          initialMap[p.id] = true;
          initialSizes[p.id] = (p.sizes && p.sizes.length > 0) ? p.sizes[0] : "Free Size";
        });
        setSelectedBundleMap(initialMap);
        setBundleSizes(initialSizes);
      })
      .catch(() => {});

    // Fetch approved customer reviews for product dynamically from backend API
    fetch(`${API_BASE_URL}/reviews/product/${productId}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((revs) => {
        setDbReviews(Array.isArray(revs) ? revs : []);
      })
      .catch(() => setDbReviews([]));

    // Fetch aggregated review stats & customer uploaded photos
    fetch(`${API_BASE_URL}/reviews/product/${productId}/stats`)
      .then((r) => (r.ok ? r.json() : null))
      .then((stats) => {
        if (stats) setReviewStats(stats);
      })
      .catch(() => {});

    // Fetch answered Q&A for this product
    fetch(`${API_BASE_URL}/products/${productId}/questions`)
      .then((r) => (r.ok ? r.json() : []))
      .then((qa) => {
        if (Array.isArray(qa)) setQaList(qa);
      })
      .catch(() => setQaList([]));
  }, [productId]);

  // Load Recently Viewed list from localStorage and validate against real active database products
  useEffect(() => {
    fetch(`${API_BASE_URL}/products/?limit=50`)
      .then((r) => (r.ok ? r.json() : []))
      .then((allProds) => {
        const prodList = (Array.isArray(allProds) ? allProds : []).map((p) => ({
          ...p,
          id: p._id || p.id,
        }));
        const validMap = new Map();
        prodList.forEach((p) => validMap.set(String(p.id), p));

        try {
          const rawRV = localStorage.getItem(RECENTLY_VIEWED_KEY);
          if (rawRV) {
            const parsed = JSON.parse(rawRV);
            // Retain ONLY products that actually exist in the current store database
            const valid = (Array.isArray(parsed) ? parsed : [])
              .filter(
                (item) =>
                  item &&
                  item.id &&
                  validMap.has(String(item.id)) &&
                  String(item.id) !== String(productId)
              )
              .map((item) => {
                // Sync with latest catalog details (image, price, rating, review_count)
                const live = validMap.get(String(item.id));
                return {
                  ...item,
                  name: live.name || item.name,
                  image: live.image || item.image,
                  price: live.price ?? item.price,
                  original_price: live.original_price ?? item.original_price,
                  discount: live.discount ?? item.discount,
                  rating: live.rating ?? 0.0,
                  review_count: live.review_count ?? 0,
                };
              });

            setRecentlyViewed(valid);
            localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(valid.slice(0, 10)));
          }
        } catch (e) {}
      })
      .catch(() => {});
  }, [productId]);

  /* ── Fetch Related Products ── */
  useEffect(() => {
    if (!product?.category) return;
    fetch(
      `${API_BASE_URL}/products/?category=${encodeURIComponent(product.category)}&limit=13`
    )
      .then((r) => r.json())
      .then((data) => {
        const list = (Array.isArray(data) ? data : [])
          .map((p) => ({ ...p, id: p._id || p.id }))
          .filter((p) => p.id !== product.id)
          .slice(0, 12);
        setRelated(list);
      })
      .catch(() => {});
  }, [product?.category, product?.id]);

  /* ── Wishlist Toggle with Live Counter Sync ── */
  const handleWishlistToggle = useCallback(() => {
    if (!product) return;
    const isCurrentlyIn = isInWishlist(product.id);
    toggleWishlist(product);
    setProductWishlistCount((prev) => (isCurrentlyIn ? Math.max(0, prev - 1) : prev + 1));
  }, [product, isInWishlist, toggleWishlist]);

  /* ── Open Review Modal ── */
  const handleOpenReviewModal = () => {
    if (!user) {
      setAddedMsg("Please log in to review this kurti.");
      setTimeout(() => setAddedMsg(""), 3000);
      if (openLoginModal) openLoginModal();
      return;
    }
    setReviewRating(5);
    setReviewHoverRating(0);
    setReviewTitle("");
    setReviewAuthor(user?.name || "");
    setReviewComment("");
    setReviewImages([]);
    setReviewFeedback(null);
    setShowReviewModal(true);
  };

  /* ── Review Photo Upload & Removal Handlers ── */
  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (reviewImages.length + files.length > 4) {
      setReviewFeedback({ type: "error", message: "You can upload a maximum of 4 photos." });
      return;
    }

    setUploadingImage(true);
    setReviewFeedback(null);
    const token = localStorage.getItem("neel_token") || localStorage.getItem("token") || "";

    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(`${API_BASE_URL}/upload/review-image`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.url) {
            const fullUrl = data.url.startsWith("http") ? data.url : `${API_BASE_URL}${data.url}`;
            setReviewImages((prev) => [...prev, fullUrl]);
          }
        } else {
          throw new Error("Failed to upload image");
        }
      }
    } catch (err) {
      console.error("Image upload error:", err);
      setReviewFeedback({ type: "error", message: "Failed to upload photo. Please ensure it is JPG or PNG under 15MB." });
    } finally {
      setUploadingImage(false);
    }
  };

  const removeReviewImage = (indexToRemove) => {
    setReviewImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  /* ── Submit Customer Review (Submits as Pending for Admin Approval) ── */
  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!product) return;
    if (!user) {
      setReviewFeedback({ type: "error", message: "Please log in to submit your review." });
      if (openLoginModal) openLoginModal();
      return;
    }

    setReviewSubmitting(true);
    setReviewFeedback(null);
    try {
      const authorName = user?.full_name || user?.name || (user?.email ? user.email.split("@")[0] : "Verified Customer");
      const token = localStorage.getItem("neel_token") || localStorage.getItem("token") || "";
      const headers = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/reviews/`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          product_id: product.id,
          product_name: product.name,
          rating: Number(reviewRating),
          user_name: authorName,
          comment: reviewComment.trim() || undefined,
          images: reviewImages,
        }),
      });
      if (res.ok) {
        setReviewComment("");
        setReviewImages([]);
        setShowReviewModal(false);
        setAddedMsg("Thank you! Your review has been submitted for admin verification.");
        setTimeout(() => setAddedMsg(""), 4000);
      } else {
        const errData = await res.json().catch(() => ({}));
        setReviewFeedback({
          type: "error",
          message: errData.detail || "Could not submit review. Please try again.",
        });
      }
    } catch (err) {
      setReviewFeedback({ type: "error", message: "Error submitting review. Please check your network connection." });
    } finally {
      setReviewSubmitting(false);
    }
  };

  /* ── Submit Customer Question (Ask a Question Modal) ── */
  const handleAskQuestionSubmit = async (e) => {
    e?.preventDefault();
    if (!qText.trim() || !product?.id) return;
    setQSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/products/${product.id}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: qText.trim(),
          customer_name: qName.trim() || user?.name || "Customer",
          customer_email: qContact.includes("@") ? qContact.trim() : (user?.email || ""),
          customer_phone: !qContact.includes("@") ? qContact.trim() : (user?.phone || "")
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setQSuccessMsg(data.message || "Thank you! Your question has been submitted.");
        setQText("");
        setTimeout(() => {
          setQSuccessMsg("");
          setAskQModalOpen(false);
          // Refetch answered Q&A
          fetch(`${API_BASE_URL}/products/${product.id}/questions`)
            .then((r) => (r.ok ? r.json() : []))
            .then((qa) => { if (Array.isArray(qa)) setQaList(qa); })
            .catch(() => {});
        }, 2200);
      } else {
        alert(data.detail || "Failed to submit question");
      }
    } catch (err) {
      console.error("Ask question error:", err);
      alert("Network error. Please try again.");
    } finally {
      setQSubmitting(false);
    }
  };

  /* ── Add to Cart & Buy Now Handlers ── */
  const handleAddToCart = useCallback(
    async (goToCart = false) => {
      if (!product) return;
      const isBogo = product.deal_type === "bogo" || (product.deal_text && product.deal_text.toLowerCase().includes("bogo"));
      const dealLabel = isBogo
        ? (product.deal_text || "BUY 1 GET 1 FREE (BOGO)")
        : isSaleMode
        ? (product.deal_text || "Mega Sale Deal")
        : null;
      const matchedVariant = product.color_variants?.find(v => v.color_name?.toLowerCase() === selectedColor?.toLowerCase());
      const variantImg = matchedVariant?.image || matchedVariant?.images?.[0] || product.image;
      const resolvedSku = activePricingVariant?.sku || product.sku || "";
      const resolvedVid = activePricingVariant?.variant_id || "";
      const ok = await addToCart({
        product_id: product.id,
        name: isSaleMode && dealLabel ? `${product.name} [${dealLabel}]` : product.name,
        price: currentPrice,
        regular_price: currentMRP || currentPrice,
        sale_price: currentPrice,
        variant_id: resolvedVid,
        sku: resolvedSku,
        image: variantImg,
        size: selectedSize,
        color: selectedColor || matchedVariant?.color_name || "",
        quantity,
        deal_type: isBogo ? "bogo" : product.deal_type || (isSaleMode ? "megasale" : null),
        deal_text: dealLabel,
        offer_type: isBogo ? "megasale" : isSaleMode ? "megasale" : "standard",
      });
      if (ok) {
        trackAddToCart(product, quantity, selectedSize);
        setAddedMsg(goToCart ? "" : "Added to cart!");
        if (goToCart) navigate("/cart");
        else setTimeout(() => setAddedMsg(""), 2000);
      }
    },
    [product, isSaleMode, currentPrice, selectedSize, selectedColor, quantity, addToCart, navigate]
  );

  const handleBuyNow = useCallback(() => {
    if (!product) return;
    const isBogo = product.deal_type === "bogo" || (product.deal_text && product.deal_text.toLowerCase().includes("bogo"));
    const dealLabel = isBogo
      ? (product.deal_text || "BUY 1 GET 1 FREE (BOGO)")
      : isSaleMode
      ? (product.deal_text || "Mega Sale Deal")
      : null;
    const matchedVariant = product.color_variants?.find(v => v.color_name?.toLowerCase() === selectedColor?.toLowerCase());
    const variantImg = matchedVariant?.image || matchedVariant?.images?.[0] || product.image;
    const buyItem = {
      product_id: product.id,
      name: isSaleMode && dealLabel ? `${product.name} [${dealLabel}]` : product.name,
      image: variantImg,
      price: currentPrice,
      regular_price: currentMRP || currentPrice,
      sale_price: currentPrice,
      variant_id: activePricingVariant?.variant_id || "",
      sku: activePricingVariant?.sku || product.sku || "",
      quantity,
      size: selectedSize || "",
      color: selectedColor || matchedVariant?.color_name || "",
      productUrl: window.location.pathname,
      deal_type: isBogo ? "bogo" : product.deal_type || (isSaleMode ? "megasale" : null),
      deal_text: dealLabel,
      offer_type: isBogo ? "megasale" : isSaleMode ? "megasale" : "standard",
    };
    // Frictionless Buy Now: guest users can proceed directly to checkout
    trackBeginCheckout([buyItem], currentPrice * quantity, null);
    setShowCheckout(true);
  }, [product, isSaleMode, currentPrice, user, quantity, selectedSize, selectedColor]);

  const isBogoItem = product?.deal_type === "bogo" || (product?.deal_text && product?.deal_text.toLowerCase().includes("bogo"));
  const dealLabel = isBogoItem
    ? (product?.deal_text || "BUY 1 GET 1 FREE (BOGO)")
    : isSaleMode
    ? (product?.deal_text || "Mega Sale Deal")
    : null;
  const currentMatchedVariant = product?.color_variants?.find(v => v.color_name?.toLowerCase() === selectedColor?.toLowerCase());
  const currentVariantImg = currentMatchedVariant?.image || currentMatchedVariant?.images?.[0] || product?.image;
  const buyNowItem = pendingCheckout?.item
    ? [pendingCheckout.item]
    : product
    ? [
        {
          product_id: product.id,
          name: isSaleMode && dealLabel ? `${product.name} [${dealLabel}]` : product.name,
          image: currentVariantImg,
          price: currentPrice,
          quantity,
          size: selectedSize || "",
          color: selectedColor || currentMatchedVariant?.color_name || "",
          deal_type: isBogoItem ? "bogo" : product.deal_type || (isSaleMode ? "megasale" : null),
          deal_text: dealLabel,
          offer_type: isBogoItem ? "megasale" : isSaleMode ? "megasale" : "standard",
        },
      ]
    : [];
  const buyNowSubtotal = buyNowItem[0] ? buyNowItem[0].price * buyNowItem[0].quantity : 0;
  const buyNowBogoDiscount =
    isBogoItem && buyNowItem[0] && buyNowItem[0].quantity >= 2
      ? Math.floor(buyNowItem[0].quantity / 2) * Number(buyNowItem[0].price || 0)
      : 0;
  const buyNowAfterDiscount = Math.max(0, buyNowSubtotal - buyNowBogoDiscount);
  const userOrderCount = user?.orders_count || 0;
  const isFreeDeliveryForUser = Boolean(user) && userOrderCount < (deliveryRules?.free_delivery_order_count ?? 3);
  const buyNowShipping = isFreeDeliveryForUser || buyNowAfterDiscount >= 799 || buyNowAfterDiscount === 0 ? 0 : (deliveryRules?.default_delivery_charge ?? 99);
  const buyNowTotal = buyNowAfterDiscount + buyNowShipping;

  /* ── PIN Code Servicability Check (Shiprocket Only) ── */
  const handlePincodeCheck = async (e, forceRefresh = false) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanPin = (pincode || "").trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      setPincodeStatus("invalid");
      setPincodeMsg("Please enter a valid 6-digit Indian PIN code.");
      return;
    }
    setPincodeStatus("checking");
    try {
      const pidParam = product?._id || product?.id || productId || "";
      const qs = new URLSearchParams({ pincode: cleanPin });
      if (pidParam) qs.set("product_id", pidParam);
      if (forceRefresh) qs.set("force_refresh", "true");
      const res = await fetch(`${API_BASE_URL}/shipping/check-pincode?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPincodeStatus("error");
        setPincodeMsg(data.detail || "Unable to check delivery availability right now. Please try again.");
        return;
      }
      if (data.serviceable) {
        const parts = ["Delivery Available"];
        if (data.estimated_delivery_date) parts.push(`Est. Delivery: ${data.estimated_delivery_date}`);
        else if (data.etd_days) parts.push(`Est. Delivery: ${data.etd_days} days`);
        parts.push(data.cod_available ? "COD & Prepaid Available" : "Prepaid Only (COD unavailable)");
        setPincodeStatus("valid");
        setPincodeMsg(parts.join(" • "));
      } else {
        setPincodeStatus("invalid");
        setPincodeMsg(data.message || "Currently, delivery is not available at this pincode.");
      }
    } catch {
      setPincodeStatus("error");
      setPincodeMsg("Unable to check delivery availability right now. Please try again.");
    }
  };

  /* ── Canonical Product Link Copy ── */
  const copyProductLink = async (e) => {
    if (e) e.stopPropagation();
    const canonicalId = product?._id || product?.id || productId;
    const canonicalUrl = `https://naripehnawa.com/product/${canonicalId}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(canonicalUrl);
      } else {
        const textArea = document.createElement("textarea");
        textArea.value = canonicalUrl;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      console.error("Failed to copy canonical product link:", err);
    }
  };

  /* ── Helpful Review Vote ── */
  const toggleHelpful = (reviewId) => {
    setHelpfulVotes((prev) => ({
      ...prev,
      [reviewId]: !prev[reviewId],
    }));
  };

  const activeSizeStock = activeVariant?.size_stock || product?.size_stock || {};
  const catSlug = slugify(product?.category || "");
  const discount = product?.discount || 0;
  const canonicalId = product?._id || product?.id || String(productId);
  const canonicalUrl = `https://naripehnawa.com/product/${canonicalId}`;

  /* ── JSON-LD Structured Data for Google Rich Snippets & Merchant Center ── */
  const jsonLdSchema = useMemo(() => {
    if (!product) return null;
    const prodImages = Array.isArray(images) && images.length > 0 
      ? images 
      : [resolveImageUrl(product.image, FALLBACK_IMG)];
    const priceVal = Number(currentPrice || product.price || 0);
    const inStock = product.in_stock !== false;
    const catName = product.category || "Women's Ethnic Wear";

    const productNode = {
      "@type": "Product",
      "@id": `${canonicalUrl}#product`,
      "name": product.name,
      "image": prodImages,
      "description": product.description || product.name,
      "sku": canonicalId,
      "productID": canonicalId,
      "brand": {
        "@type": "Brand",
        "name": product.brand || "Nari Pehnawa"
      },
      "category": `Women's Ethnic Wear > ${catName}`,
      "offers": {
        "@type": "Offer",
        "url": canonicalUrl,
        "priceCurrency": "INR",
        "price": priceVal,
        "itemCondition": "https://schema.org/NewCondition",
        "availability": inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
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
            "value": priceVal >= 799 ? 0.0 : 99.0,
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
    };

    // Include AggregateRating strictly when authentic customer reviews exist
    if (reviewStats?.total_reviews > 0 && reviewStats?.average_rating > 0) {
      productNode.aggregateRating = {
        "@type": "AggregateRating",
        "ratingValue": Number(reviewStats.average_rating),
        "reviewCount": Number(reviewStats.total_reviews),
        "bestRating": 5,
        "worstRating": 1
      };
    } else if (Array.isArray(dbReviews) && dbReviews.length > 0) {
      const avg = dbReviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / dbReviews.length;
      productNode.aggregateRating = {
        "@type": "AggregateRating",
        "ratingValue": Number(avg.toFixed(1)),
        "reviewCount": dbReviews.length,
        "bestRating": 5,
        "worstRating": 1
      };
    }

    const breadcrumbNode = {
      "@type": "BreadcrumbList",
      "@id": `${canonicalUrl}#breadcrumb`,
      "itemListElement": [
        {
          "@type": "ListItem",
          "position": 1,
          "name": "Home",
          "item": "https://naripehnawa.com/"
        },
        {
          "@type": "ListItem",
          "position": 2,
          "name": catName,
          "item": `https://naripehnawa.com/category/${catSlug}`
        },
        {
          "@type": "ListItem",
          "position": 3,
          "name": product.name,
          "item": canonicalUrl
        }
      ]
    };

    return {
      "@context": "https://schema.org",
      "@graph": [productNode, breadcrumbNode]
    };
  }, [product, images, canonicalId, canonicalUrl, catSlug, reviewStats, dbReviews]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 bg-white min-h-[60vh]">
        <Loader2 className="w-10 h-10 text-[#8B0000] animate-spin mb-3" />
        <p className="text-sm font-medium text-gray-500">Loading kurti details…</p>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center px-4 bg-white min-h-[60vh]">
        <p className="text-xl font-bold text-gray-800 mb-2">Product Not Found</p>
        <p className="text-sm text-gray-500 mb-6">{error || "The product you are looking for does not exist."}</p>
        <Link
          to="/"
          className="px-6 py-3 bg-[#8B0000] text-white rounded-full text-sm font-semibold hover:bg-[#6B0000] transition-colors shadow-md"
        >
          Explore Collection
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen">
      {/* ── JSON-LD Structured Data ── */}
      {jsonLdSchema && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }} />
      )}

      {/* ── Breadcrumb Navigation ── */}
      <div className="bg-gray-50 border-b border-gray-100">
        <div className="max-w-[1300px] mx-auto px-4 xl:px-8 py-2.5 flex items-center justify-between gap-4 text-xs text-gray-500 overflow-x-auto whitespace-nowrap">
          <div className="flex items-center gap-1.5">
            <Link to="/" className="hover:text-[#8B0000] transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3 flex-shrink-0" />
            <Link to={`/category/${catSlug}`} className="hover:text-[#8B0000] transition-colors">{product.category}</Link>
            <ChevronRight className="w-3 h-3 flex-shrink-0" />
            <span className="text-gray-800 font-medium truncate max-w-[200px] sm:max-w-[350px]">{product.name}</span>
          </div>

          <button
            onClick={() => setShowShareModal(true)}
            className="flex items-center gap-1.5 text-gray-600 hover:text-[#8B0000] transition-colors font-medium ml-auto flex-shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" /> Share
          </button>
        </div>
      </div>

      {/* ── Main Product Grid Section ── */}
      <div className="max-w-[1300px] mx-auto px-4 xl:px-8 py-6 md:py-8 pb-28 sm:pb-12 w-full">
        <div className="flex flex-col lg:grid lg:grid-cols-2 gap-8 lg:gap-12 items-start w-full">
          
          {/* ═══════ LEFT: Sticky Image Gallery & Video Preview ═══════ */}
          <div className="w-full lg:sticky lg:top-24 space-y-3.5">
            <div
              className="relative w-full rounded-2xl overflow-hidden bg-gray-50 border border-gray-100 flex items-center justify-center min-h-[340px] sm:min-h-[480px] max-h-[580px] shadow-sm select-none"
              style={{ cursor: isZoomed ? "zoom-out" : "zoom-in" }}
              onMouseEnter={() => {
                setIsHovered(true);
                setSliderPaused(true);
              }}
              onMouseLeave={() => {
                setIsHovered(false);
                setIsZoomed(false);
                setSliderPaused(false);
                setZoomPos({ x: 50, y: 50 });
              }}
              onMouseMove={handleImgMouseMove}
              onClick={() => {
                if (didSwipe.current) {
                  didSwipe.current = false;
                  return;
                }
                setIsZoomed((prev) => !prev);
              }}
              onTouchStart={handleImgTouchStart}
              onTouchMove={handleImgTouchMove}
              onTouchEnd={handleImgTouchEnd}
            >
              {discount > 0 && (
                <span className="absolute top-3.5 left-3.5 z-10 bg-red-600 text-white text-xs font-extrabold px-3 py-1 rounded-md shadow-md uppercase tracking-wider pointer-events-none">
                  {discount}% OFF
                </span>
              )}
              {product.is_new && !discount && (
                <span className="absolute top-3.5 left-3.5 z-10 bg-emerald-600 text-white text-xs font-extrabold px-3 py-1 rounded-md shadow-md uppercase tracking-wider pointer-events-none">
                  NEW ARRIVAL
                </span>
              )}

              {/* Floating Overlay Action Buttons on Mobile (Share & Wishlist) */}
              <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowShareModal(true);
                  }}
                  className="w-9 h-9 flex items-center justify-center rounded-full bg-white/90 shadow-md text-gray-700 hover:text-[#8B0000] hover:bg-white transition-all cursor-pointer"
                  title="Share product"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleWishlistToggle();
                  }}
                  className="w-9 h-9 flex items-center justify-center rounded-full bg-white/90 shadow-md text-gray-700 hover:bg-white transition-all cursor-pointer"
                  title="Wishlist product"
                >
                  <Heart className={`w-4 h-4 ${isInWishlist(product.id) ? "fill-red-500 text-red-500" : "text-gray-700"}`} />
                </button>
              </div>

              {/* Left Arrow Button for Image Slider */}
              {images.length > 1 && !isZoomed && (
                <button
                  onClick={handlePrevImg}
                  className="absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/85 hover:bg-white text-gray-800 shadow-md flex items-center justify-center backdrop-blur-sm transition-all hover:scale-105 cursor-pointer opacity-90 hover:opacity-100"
                  aria-label="Previous image"
                  title="Previous image"
                >
                  <ChevronLeft className="w-5 h-5 text-gray-800" />
                </button>
              )}

              {/* Right Arrow Button for Image Slider */}
              {images.length > 1 && !isZoomed && (
                <button
                  onClick={handleNextImg}
                  className="absolute right-2.5 sm:right-3.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/85 hover:bg-white text-gray-800 shadow-md flex items-center justify-center backdrop-blur-sm transition-all hover:scale-105 cursor-pointer opacity-90 hover:opacity-100"
                  aria-label="Next image"
                  title="Next image"
                >
                  <ChevronRight className="w-5 h-5 text-gray-800" />
                </button>
              )}

              {/* Main Image with In-Place Zoom Magnifier & Skeleton Loader */}
              <SmartImage
                src={images[activeImg] || images[0] || product?.image}
                version={product?.updated_at || product?.id}
                alt={product.name}
                loading="eager"
                decoding="sync"
                wrapperClassName="w-full h-full max-h-[580px] flex items-center justify-center"
                className="w-full h-full max-h-[580px] object-cover sm:object-contain will-change-transform pointer-events-none select-none"
                style={{
                  transform: isZoomed ? "scale(2.3)" : (isHovered ? "scale(1.05)" : "scale(1)"),
                  transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                  transition: isZoomed ? "transform 0.08s ease-out" : "transform 0.3s ease-out",
                }}
              />

              {/* Counter Indicator Badge */}
              {images.length > 1 && (
                <div className="absolute bottom-3.5 left-3.5 z-10 bg-black/60 backdrop-blur-md text-white text-[11px] font-semibold px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1.5 pointer-events-none">
                  <span>{Math.min(activeImg + 1, images.length)}</span>
                  <span className="text-white/50">/</span>
                  <span>{images.length}</span>
                </div>
              )}

              {/* In-Place Zoom Toggle Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsZoomed((prev) => !prev);
                }}
                className={`absolute bottom-3.5 right-3.5 z-20 w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-full shadow-lg transition-all cursor-pointer ${
                  isZoomed
                    ? "bg-[#8B0000] text-white ring-2 ring-white"
                    : "bg-white/90 text-gray-700 hover:bg-white hover:text-black"
                }`}
                title={isZoomed ? "Zoom out" : "Zoom in (in-place magnifier)"}
                aria-label="Toggle zoom"
              >
                {isZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
              </button>
            </div>

            {/* Thumbnail Strip (Spans 100% full width matching main image with zero right gap) */}
            {images.length > 1 && (
              <div
                className={`w-full gap-2 pb-2 ${
                  images.length <= 5
                    ? "grid"
                    : "flex items-center overflow-x-auto scrollbar-thin scrollbar-thumb-gray-300"
                }`}
                style={
                  images.length <= 5
                    ? { gridTemplateColumns: `repeat(${images.length}, minmax(0, 1fr))` }
                    : {}
                }
              >
                {images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImg(i)}
                    className={`relative rounded-xl overflow-hidden border-2 transition-all shadow-xs h-20 sm:h-24 ${
                      images.length > 5 ? "flex-shrink-0 w-16 sm:w-20" : "w-full"
                    } ${
                      activeImg === i
                        ? "border-[#8B0000] ring-2 ring-[#8B0000]/20 scale-[1.02] shadow-md"
                        : "border-gray-200 opacity-70 hover:opacity-100 hover:border-gray-300"
                    }`}
                  >
                    <img
                      src={img}
                      alt={`${product.name} preview ${i + 1}`}
                      className="w-full h-full object-cover"
                      onError={(e) => (e.target.style.display = "none")}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Social Proof & Urgency Bar (Clean Text, No Card) */}
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-amber-900 font-medium py-1.5 w-full">
              <div className="flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-600 animate-pulse" />
                <span><strong>{viewersCount ?? (product.viewers_count || 14)} people</strong> viewing right now</span>
              </div>
              {(product.sold_24h && product.sold_24h > 0) ? (
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span><strong>{product.sold_24h} sold</strong> in last 24 hrs</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span><strong>Trending</strong> in festive ethnic wear</span>
                </div>
              )}
            </div>
          </div>

          {/* ═══════ RIGHT: Product Info & Buy Controls ═══════ */}
          <div className="w-full space-y-6">
            
            {/* Header info */}
            <div>
              <div className="flex items-center justify-end gap-2 mb-1">
                <span className="text-[11px] font-mono text-gray-400">SKU: {product.sku || product.id}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-gray-900 leading-snug mb-3">
                {product.name}
              </h1>

              {/* Ratings & Wishlist count */}
              <div className="flex items-center gap-3 flex-wrap text-xs">
                <div className={`flex items-center gap-1 font-bold px-2 py-0.5 rounded ${
                  (reviewStats?.total_reviews > 0 || (product.review_count || 0) > 0)
                    ? "bg-emerald-700 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}>
                  <span>
                    {(reviewStats?.total_reviews > 0
                      ? reviewStats.average_rating
                      : (product.rating || 0.0)
                    ).toFixed(1)}
                  </span>
                  <Star className="w-3 h-3 fill-current" />
                </div>
                <span className="text-gray-500 font-medium">
                  {(reviewStats?.total_reviews > 0
                    ? reviewStats.total_reviews
                    : (product.review_count || product.reviews_count || 0)
                  ).toLocaleString("en-IN")}{" "}
                  {(reviewStats?.total_reviews > 0 || (product.review_count || 0) > 0)
                    ? "Verified Ratings"
                    : "Reviews • Be the first to review"}
                </span>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={handleWishlistToggle}
                  className="text-gray-500 hover:text-red-600 flex items-center gap-1 transition-colors cursor-pointer"
                  title={isInWishlist(product.id) ? "Remove from wishlist" : "Add to wishlist"}
                >
                  <Heart className={`w-3.5 h-3.5 ${isInWishlist(product.id) ? "text-red-500 fill-red-500" : "text-gray-400"}`} />
                  <span>{productWishlistCount} Wishlisted</span>
                </button>
              </div>
            </div>

            {/* Live Flash Sale Event Banner (Shown ONLY when arrived via Mega Sale offer) */}
            {isSaleMode && (product.sale_title || product.deal_text) && (
              <div className="py-2.5 px-3 border-l-2 border-[#8B0000] bg-rose-50/40 flex items-center justify-between gap-3 flex-wrap text-gray-900">
                <div className="flex items-center gap-2.5">
                  <Flame className="w-4 h-4 text-[#8B0000] animate-pulse shrink-0" />
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-widest text-[#8B0000] block">
                      {product.sale_title || "Special Festive Offer"}
                    </span>
                    <p className="font-bold text-sm text-gray-900 leading-tight">
                      {product.deal_text || "Special Promotional Deal"}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-medium text-gray-500 block">⚡ Limited Period Offer</span>
                  <span className="text-xs font-bold text-[#8B0000]">IST Live</span>
                </div>
              </div>
            )}

            {/* Dynamic Price & Coupon Badges (Clean Typography, No Heavy Card) */}
            <div className="py-2.5 border-y border-gray-100 space-y-2">
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl font-extrabold text-gray-900 font-mono">
                  {!selectedSize && priceRange.varies
                    ? `₹${priceRange.min.toLocaleString("en-IN")} – ₹${priceRange.max.toLocaleString("en-IN")}`
                    : `₹${(currentPrice || 0).toLocaleString("en-IN")}`}
                </span>
                {selectedSize && activePricingVariant?.sku && (
                  <span className="text-[11px] font-mono text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                    SKU: {activePricingVariant.sku}
                  </span>
                )}
                {currentMRP > currentPrice && (
                  <>
                    <span className="text-lg text-gray-400 line-through font-mono">
                      MRP ₹{currentMRP.toLocaleString("en-IN")}
                    </span>
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                      SAVE ₹{(currentMRP - currentPrice).toLocaleString("en-IN")} ({discount}% OFF)
                    </span>
                  </>
                )}
                {isBogoItem ? (
                  <span className="text-xs font-black text-white bg-gradient-to-r from-[#8B0000] via-rose-700 to-amber-600 px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5 animate-pulse">
                    <span>🎁</span>
                    <span>{product.deal_text || "BUY 1 GET 1 FREE (BOGO)"}</span>
                  </span>
                ) : isSaleMode && product.deal_text ? (
                  <span className="text-xs font-black text-white bg-gradient-to-r from-amber-600 to-rose-700 px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1">
                    <span>⚡</span>
                    <span>{product.deal_text} Active</span>
                  </span>
                ) : null}
              </div>

              {/* Dedicated BOGO Campaign Callout */}
              {isBogoItem && (
                <div className="bg-gradient-to-r from-rose-50 via-amber-50 to-orange-50 border border-rose-200/90 rounded-2xl p-3.5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#8B0000] to-rose-600 flex items-center justify-center text-white shrink-0 shadow-sm text-sm">
                      🎁
                    </div>
                    <div>
                      <h4 className="font-bold text-xs sm:text-sm text-rose-950 flex items-center gap-1.5">
                        Buy 1 Get 1 Free (BOGO Promotion)
                        <span className="bg-rose-200 text-rose-900 text-[10px] font-black px-1.5 py-0.5 rounded uppercase">Active Deal</span>
                      </h4>
                      <p className="text-[11px] text-rose-900/80 mt-0.5 leading-snug">
                        Add any 2 BOGO styles to your cart — the matching or lower-priced item is automatically 100% FREE at checkout!
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/bogo"
                    className="shrink-0 px-3 py-1.5 bg-[#8B0000] hover:bg-[#6B0000] text-white text-xs font-bold rounded-xl transition flex items-center gap-1 shadow-xs"
                  >
                    Explore BOGO Styles <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}

              {/* Dynamic Active Coupon Banner */}
              {(() => {
                const couponCode = product.offer_code || activeCoupon?.code;
                const couponDesc =
                  product.offer_text ||
                  (activeCoupon
                    ? `Use Coupon ${activeCoupon.code} for extra ${
                        activeCoupon.discount_type === "percentage"
                          ? `${activeCoupon.discount_value}%`
                          : `₹${activeCoupon.discount_value}`
                      } OFF`
                    : null);
                if (!couponCode) return null;
                return (
                  <div className="pt-1.5 border-t border-gray-100 flex items-center justify-between gap-2 text-xs flex-wrap">
                    <div className="flex items-center gap-1.5 text-amber-900 font-medium">
                      <Tag className="w-3.5 h-3.5 text-amber-600" />
                      <span>{couponDesc || <>Use Coupon <strong>{couponCode}</strong> for special discount</>}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(couponCode);
                        setCopiedCoupon(true);
                        setTimeout(() => setCopiedCoupon(false), 2000);
                      }}
                      className="text-[11px] text-[#8B0000] font-bold underline hover:text-[#6B0000] cursor-pointer"
                    >
                      {copiedCoupon ? "Copied!" : "Copy Code"}
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Color Variants Swatches (When multiple colors are available) */}
            {((product.color_variants && product.color_variants.length > 0) || (product.colors && product.colors.length > 1)) && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                    <span className="text-[#8B0000]">●</span> Color: <span className="font-extrabold text-[#8B0000] normal-case">{selectedColor || "Select"}</span>
                  </span>
                  {activeVariant && (
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      ✓ Available in Stock
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {(product.color_variants && product.color_variants.length > 0
                    ? product.color_variants
                    : (product.colors || []).map(c => ({ color_name: c, color_code: "#800000" }))
                  ).map((variant, vIdx) => {
                    const isSelected = (selectedColor?.toLowerCase() === variant.color_name?.toLowerCase()) || (!selectedColor && vIdx === 0);
                    const swatchImg = variant.image || (variant.images && variant.images[0]);
                    return (
                      <button
                        key={vIdx}
                        type="button"
                        onClick={() => {
                          setSelectedColor(variant.color_name);
                          setActiveImg(0);
                          // Auto pick in-stock size for this variant
                          if (product.sizes?.length > 0) {
                            const vStock = variant.size_stock || product.size_stock || {};
                            const currentSizeValid = (vStock[selectedSize] !== undefined ? vStock[selectedSize] : 10) > 0;
                            if (!currentSizeValid) {
                              const firstAvailable = product.sizes.find(sz => (vStock[sz] !== undefined ? vStock[sz] : 10) > 0);
                              if (firstAvailable) setSelectedSize(firstAvailable);
                            }
                          }
                        }}
                        className={`group relative flex items-center gap-2 p-1.5 pr-3 rounded-xl border-2 transition-all cursor-pointer ${
                          isSelected
                            ? "border-[#8B0000] bg-rose-50/60 shadow-sm ring-2 ring-[#8B0000]/20 scale-102"
                            : "border-gray-200 hover:border-gray-300 bg-white"
                        }`}
                        title={variant.color_name}
                      >
                        {swatchImg ? (
                          <img
                            src={resolveImageUrl(swatchImg, FALLBACK_IMG)}
                            alt={variant.color_name}
                            className="w-7 h-7 rounded-lg object-cover border border-black/10 shrink-0"
                            onError={(e) => {
                              e.target.style.display = "none";
                            }}
                          />
                        ) : (
                          <span
                            className="w-5 h-5 rounded-full border border-black/20 shrink-0 shadow-xs"
                            style={{ backgroundColor: variant.color_code || "#800000" }}
                          />
                        )}
                        <span className={`text-xs font-bold ${isSelected ? "text-[#8B0000]" : "text-gray-800"}`}>
                          {variant.color_name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Size Selector with Stock Badges & Size Chart Popup Link */}
            {product.sizes?.length > 0 && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-800">
                    Select Size
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowSizeChart(true)}
                      className="flex items-center gap-1.5 text-xs text-[#8B0000] font-bold hover:underline cursor-pointer bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200/80 transition hover:bg-rose-100"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>Size Chart</span>
                    </button>
                  </div>
                </div>

                <div className="flex gap-2.5 flex-wrap items-center">
                  {product.sizes.map((s) => {
                    const st = activeSizeStock?.[s] !== undefined ? activeSizeStock[s] : (product.size_stock?.[s] !== undefined ? product.size_stock[s] : 10);
                    const isOutOfStock = st <= 0;
                    const isLowStock = st > 0 && st <= 5;
                    return (
                      <button
                        key={s}
                        disabled={isOutOfStock}
                        onClick={() => setSelectedSize(s)}
                        className={`relative px-4 py-2.5 text-sm font-semibold rounded-xl border transition-all ${
                          isOutOfStock
                            ? "bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed line-through opacity-60"
                            : selectedSize === s
                            ? "bg-[#8B0000] border-[#8B0000] text-white shadow-md scale-105"
                            : "bg-white border-gray-300 text-gray-800 hover:border-[#8B0000]"
                        }`}
                      >
                        {s}
                        {isLowStock && !isOutOfStock && (
                          <span className="absolute -top-2 -right-1 bg-amber-500 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-full shadow-xs">
                            {st} Left
                          </span>
                        )}
                        {isOutOfStock && (
                          <span className="absolute -top-2 -right-1 bg-gray-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-xs">
                            Sold Out
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {product.is_customizable !== false && (
                    <button
                      type="button"
                      onClick={handleOpenCustomize}
                      className="px-4 py-2.5 text-sm font-bold rounded-xl border-2 border-dashed border-[#8B0000] text-[#8B0000] bg-rose-50/70 hover:bg-[#8B0000] hover:text-white transition-all flex items-center gap-1.5 shadow-xs cursor-pointer hover:scale-105"
                      title="Order with custom measurements"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>Customize</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Quantity Selector */}
            <div className="space-y-1.5 pt-1">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-800">Quantity</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 flex items-center justify-center border border-gray-300 rounded-lg text-gray-700 hover:border-[#8B0000] transition-colors cursor-pointer"
                >
                  −
                </button>
                <span className="w-8 text-center font-bold text-gray-900">{quantity}</span>
                <button
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-9 h-9 flex items-center justify-center border border-gray-300 rounded-lg text-gray-700 hover:border-[#8B0000] transition-colors cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* Primary Action Buttons: Add to Cart & Buy Now */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2 w-full">
              <button
                onClick={() => handleAddToCart(false)}
                className="flex-1 flex items-center justify-center gap-2 py-4 px-4 rounded-xl border-2 border-[#8B0000] text-[#8B0000] font-bold text-sm uppercase tracking-wider hover:bg-[#8B0000] hover:text-white transition-all shadow-sm active:scale-98 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" /> Add to Cart
              </button>
              <button
                onClick={handleBuyNow}
                className="flex-1 flex items-center justify-center gap-2 py-4 px-4 rounded-xl bg-[#8B0000] text-white font-bold text-sm uppercase tracking-wider hover:bg-[#6B0000] transition-all shadow-md active:scale-98 cursor-pointer"
              >
                <Zap className="w-4 h-4" /> Buy Now
              </button>
            </div>

            {/* Utility Actions: Wishlist & Share Link (Clean Text Buttons, No Heavy Boxes) */}
            <div className="flex items-center justify-between text-xs text-gray-600 pt-1 border-t border-gray-100 flex-wrap gap-3">
              <button
                type="button"
                onClick={handleWishlistToggle}
                className="flex items-center gap-1.5 font-semibold hover:text-[#8B0000] transition-colors cursor-pointer"
              >
                <Heart className={`w-4 h-4 ${isInWishlist(product.id) ? "fill-[#8B0000] text-[#8B0000]" : "text-gray-400"}`} />
                <span>{isInWishlist(product.id) ? `In Wishlist (${productWishlistCount})` : `Save to Wishlist (${productWishlistCount})`}</span>
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="flex items-center gap-1 hover:text-[#8B0000] transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={copyProductLink}
                  className="flex items-center gap-1 hover:text-[#8B0000] transition-colors cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span className={copiedLink ? "text-emerald-600 font-semibold" : ""}>{copiedLink ? "Copied!" : "Copy Link"}</span>
                </button>
              </div>
            </div>

            {addedMsg && <p className="text-xs text-emerald-600 font-bold">✓ {addedMsg}</p>}

            {/* Clean Trust & Delivery Highlights (Minimalist Editorial, No Heavy Cards) */}
            <div className="grid grid-cols-3 gap-2 py-3 border-y border-gray-100 text-center text-xs text-gray-600">
              <div className="flex flex-col items-center gap-1">
                <Truck className="w-4 h-4 text-[#8B0000]" />
                <span className="font-semibold text-gray-900">Free Delivery</span>
                <span className="text-[10px] text-gray-400">Orders above ₹999</span>
              </div>
              <div className="flex flex-col items-center gap-1 border-x border-gray-100">
                <Award className="w-4 h-4 text-[#8B0000]" />
                <span className="font-semibold text-gray-900">100% Handcrafted</span>
                <span className="text-[10px] text-gray-400">Authentic Indian Wear</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <Clock className="w-4 h-4 text-[#8B0000]" />
                <span className="font-semibold text-gray-900">{product.return_policy || "Easy Returns"}</span>
                <span className="text-[10px] text-gray-400">{product.is_returnable === false ? "Final Sale" : "Doorstep Pickup"}</span>
              </div>
            </div>

            {/* Pincode Servicability Checker (Clean Text, No Heavy Card) */}
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#8B0000]" /> Check Delivery in Your City
              </span>
              <form onSubmit={handlePincodeCheck} className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Enter 6-digit PIN Code"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-[#8B0000]"
                />
                <button
                  type="submit"
                  disabled={pincodeStatus === "checking"}
                  className="px-4 py-2 bg-gray-900 text-white text-xs font-bold rounded-xl hover:bg-black transition-colors cursor-pointer"
                >
                  {pincodeStatus === "checking" ? "Checking…" : "Check"}
                </button>
              </form>

              {pincodeStatus === "valid" && (
                <div className="text-xs text-emerald-700 space-y-0.5 pt-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Delivery Available
                    </p>
                    <button
                      type="button"
                      onClick={() => handlePincodeCheck(null, true)}
                      className="text-[11px] font-bold text-[#8B0000] underline cursor-pointer"
                    >
                      Recheck
                    </button>
                  </div>
                  <p className="text-gray-600">{pincodeMsg}</p>
                </div>
              )}
              {(pincodeStatus === "invalid" || pincodeStatus === "error") && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <p className={`text-xs font-semibold ${pincodeStatus === "error" ? "text-amber-700" : "text-red-600"}`}>
                    {pincodeMsg}
                  </p>
                  <button
                    type="button"
                    onClick={() => handlePincodeCheck(null, true)}
                    className="text-[11px] font-bold text-[#8B0000] underline shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ═══════ PRODUCT DETAILS & SPECIFICATIONS (CENTERED HEADING, FULL-WIDTH CONTENT) ═══════ */}
        <div className="mt-12 pt-8 border-t border-gray-200 w-full space-y-8">
          <div className="text-center w-full border-b border-gray-200 pb-4">
            <h2 className="text-xl sm:text-2xl font-serif font-bold tracking-tight text-gray-900 flex items-center justify-center gap-2">
              <span className="text-[#8B0000]">✦</span> Product Overview &amp; Specifications
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              Detailed craftsmanship, fabric composition, and silhouette guide
            </p>
          </div>

          <div className="w-full space-y-8">
            {/* 1. About The Product (Description, Highlights & Stylist's Note - Full Width) */}
            <div className="w-full space-y-4 text-left">
              <h3 className="text-xs font-bold uppercase tracking-widest text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#8B0000]"></span>
                About The Product
              </h3>
              <p className="text-sm sm:text-base text-gray-700 leading-relaxed whitespace-pre-wrap font-normal w-full text-left">
                {product.description ||
                  `Elevate your ethnic fashion quotient with the stunning ${product.name} from Nari Pehnawa. Crafted with precision craftsmanship and rich color tones, this piece combines Indian elegance with day-long comfort.`}
              </p>

              {/* Key Highlights (Admin Added Highlights - 100% visible, clean bullets, full width) */}
              {product.highlights && product.highlights.length > 0 && (
                <div className="space-y-2.5 pt-2 w-full text-left">
                  <h4 className="text-xs font-bold uppercase tracking-widest text-gray-800">
                    Key Highlights
                  </h4>
                  <ul className="text-xs sm:text-sm text-gray-800 space-y-2 leading-relaxed w-full">
                    {product.highlights.map((hl, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="text-[#8B0000] font-bold text-sm leading-none mt-0.5">•</span>
                        <span className="text-gray-900 font-medium">{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Stylist's Note / Tip (Full Width Accent) */}
              {product.style_tip && (
                <div className="pt-2 border-l-2 border-[#8B0000] pl-4 space-y-1 bg-amber-50/40 p-3 rounded-r-xl w-full text-left">
                  <h4 className="text-xs font-bold text-gray-900 uppercase tracking-widest flex items-center gap-1.5">
                    💡 Stylist’s Note
                  </h4>
                  <p className="text-xs sm:text-sm text-gray-700 leading-relaxed italic">
                    "{product.style_tip}"
                  </p>
                </div>
              )}
            </div>

            {/* 2. Complete Specifications Matrix (Directly Below About The Product - Full Width Grid) */}
            <div className="space-y-4 pt-6 border-t border-gray-200 w-full text-left">
              <h3 className="text-xs font-bold uppercase tracking-widest text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#8B0000]"></span>
                Specification Matrix
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-1 text-xs sm:text-sm w-full">
                {product.fabric && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Fabric</span>
                    <span className="font-semibold text-gray-900 text-right">{product.fabric}</span>
                  </div>
                )}
                {product.pattern && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Pattern / Work</span>
                    <span className="font-semibold text-gray-900 text-right">{product.pattern}</span>
                  </div>
                )}
                {product.sleeve_type && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Sleeve Style</span>
                    <span className="font-semibold text-gray-900 text-right">{product.sleeve_type}</span>
                  </div>
                )}
                {product.fit_type && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Fit Type</span>
                    <span className="font-semibold text-gray-900 text-right">{product.fit_type}</span>
                  </div>
                )}
                {product.occasion && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Occasion</span>
                    <span className="font-semibold text-gray-900 text-right">{product.occasion}</span>
                  </div>
                )}
                {product.country_of_origin && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Country of Origin</span>
                    <span className="font-semibold text-gray-900 text-right">{product.country_of_origin}</span>
                  </div>
                )}
                {product.hsn_code && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">HSN Code</span>
                    <span className="font-semibold text-gray-900 text-right">{product.hsn_code}</span>
                  </div>
                )}
                {product.wash_care && (
                  <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">Wash &amp; Care</span>
                    <span className="font-semibold text-gray-900 text-right">{product.wash_care}</span>
                  </div>
                )}
                <div className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                  <span className="text-gray-500 font-medium w-40 shrink-0">Return &amp; Exchange</span>
                  <span className="font-semibold text-gray-900 text-right">
                    {product.is_returnable === false
                      ? (product.return_policy || "Non-Returnable (Final Sale)")
                      : (product.return_policy || "Easy 3-Day Returns")}
                  </span>
                </div>
                {Array.isArray(product.specifications) && product.specifications.map((spec, idx) => (
                  <div key={idx} className="py-2.5 flex justify-between gap-4 border-b border-gray-100">
                    <span className="text-gray-500 font-medium w-40 shrink-0">{spec.name || spec.key || spec.title}</span>
                    <span className="font-semibold text-gray-900 text-right">{spec.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

          {/* Frequently Bought Together Bundle */}
          {bundleProducts.length > 0 && (
            <div className="pt-8 border-t border-gray-200 space-y-4">
              <div className="border-b border-gray-100 pb-2.5 flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-[#8B0000]" /> Frequently Bought Together
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">Complement your look with matching handcrafted pieces</p>
                </div>
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                  🎉 Special 10% Bundle Discount
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4 items-stretch pt-1">
                {/* Main Product */}
                <div className="flex items-center gap-3 p-3 bg-gray-50/70 rounded-xl border border-gray-200">
                  <div className="relative shrink-0">
                    <img
                      src={images[0] || FALLBACK_IMG}
                      alt={product.name}
                      className="w-16 h-20 object-cover rounded-lg"
                    />
                    <span className="absolute -top-1 -left-1 bg-[#8B0000] text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs">
                      Main Item
                    </span>
                  </div>
                  <div className="text-xs min-w-0 flex-1">
                    <p className="font-bold text-gray-900 truncate">{product.name}</p>
                    <p className="text-[#8B0000] font-extrabold mt-0.5">₹{currentPrice}</p>
                    <div className="mt-1 text-[11px] text-gray-600 flex items-center gap-1.5">
                      <span>Size: <strong className="text-gray-900">{selectedSize || "Standard"}</strong></span>
                      {selectedColor && <span>• Color: <strong className="text-gray-900">{selectedColor}</strong></span>}
                    </div>
                  </div>
                </div>

                {/* Companion Products from Store */}
                {bundleProducts.map((bundleItem) => {
                  const isChecked = selectedBundleMap[bundleItem.id] !== false;
                  const itemSizes = bundleItem.sizes || [];
                  const activeSize = bundleSizes[bundleItem.id] || (itemSizes.length > 0 ? itemSizes[0] : "Free Size");

                  return (
                    <div
                      key={bundleItem.id}
                      className={`flex items-start gap-3 p-3 rounded-xl border transition-all ${
                        isChecked
                          ? "bg-white border-[#8B0000]/40 shadow-xs"
                          : "bg-gray-50/50 border-gray-200 opacity-60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() =>
                          setSelectedBundleMap((prev) => ({
                            ...prev,
                            [bundleItem.id]: !isChecked,
                          }))
                        }
                        className="rounded text-[#8B0000] focus:ring-[#8B0000] h-4 w-4 shrink-0 mt-1 cursor-pointer accent-[#8B0000]"
                      />
                      <img
                        src={bundleItem.image || (bundleItem.images && bundleItem.images[0]) || FALLBACK_IMG}
                        alt={bundleItem.name}
                        className="w-16 h-20 object-cover rounded-lg shrink-0"
                      />
                      <div className="text-xs min-w-0 flex-1 space-y-1">
                        <p className="font-bold text-gray-900 truncate" title={bundleItem.name}>{bundleItem.name}</p>
                        <p className="text-[#8B0000] font-extrabold">₹{bundleItem.price}</p>
                        
                        {/* Companion Size Selector */}
                        {isChecked && itemSizes.length > 0 && (
                          <div className="pt-0.5">
                            <label className="text-[10px] text-gray-500 font-semibold block mb-0.5">Select Size:</label>
                            <select
                              value={activeSize}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBundleSizes((prev) => ({ ...prev, [bundleItem.id]: val }));
                              }}
                              className="w-full bg-white border border-gray-300 rounded-md px-2 py-1 text-[11px] font-bold text-gray-800 focus:outline-none focus:border-[#8B0000] cursor-pointer"
                            >
                              {itemSizes.map((sz) => (
                                <option key={sz} value={sz}>{sz}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

              </div>

              {/* Bundle Pricing & Actions */}
              {(() => {
                const selectedItems = bundleProducts.filter(
                  (item) => selectedBundleMap[item.id] !== false
                );
                const companionTotal = selectedItems.reduce((sum, item) => sum + (item.price || 0), 0);
                const rawTotal = (currentPrice || product.price || 0) + companionTotal;
                const bundleSavings = selectedItems.length > 0 ? Math.round(rawTotal * 0.10) : 0;
                const bundleFinal = rawTotal - bundleSavings;

                const handleAddBundleToCart = async (redirect = false) => {
                  // Add main product
                  await handleAddToCart(false);
                  // Add companion items
                  for (const item of selectedItems) {
                    const cSize = bundleSizes[item.id] || (item.sizes?.[0]) || "Free Size";
                    await addToCart({
                      product_id: item.id,
                      name: item.name,
                      price: item.price,
                      image: item.image || (item.images && item.images[0]) || FALLBACK_IMG,
                      size: cSize,
                      color: item.colors?.[0] || "",
                      quantity: 1,
                    });
                  }
                  if (redirect) {
                    navigate("/cart");
                  } else {
                    setAddedMsg(`Added Bundle (${1 + selectedItems.length} items) to Cart!`);
                    setTimeout(() => setAddedMsg(""), 2500);
                  }
                };

                return (
                  <div className="flex items-center justify-between pt-4 border-t border-gray-100 flex-wrap gap-4">
                    <div>
                      <p className="text-xs text-gray-500">
                        Bundle Total ({1 + selectedItems.length} {1 + selectedItems.length === 1 ? "Item" : "Items"}):
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-2xl font-black text-gray-900">
                          ₹{bundleFinal.toLocaleString("en-IN")}
                        </span>
                        {bundleSavings > 0 && (
                          <>
                            <span className="text-xs text-gray-400 line-through">₹{rawTotal.toLocaleString("en-IN")}</span>
                            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              Save ₹{bundleSavings.toLocaleString("en-IN")} (10% OFF)
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleAddBundleToCart(false)}
                        className="px-5 py-2.5 bg-white border border-[#8B0000] text-[#8B0000] hover:bg-[#8B0000]/5 font-bold text-xs uppercase tracking-wider rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        Add Bundle to Cart
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddBundleToCart(true)}
                        className="px-6 py-2.5 bg-[#8B0000] hover:bg-[#6B0000] text-white font-bold text-xs uppercase tracking-wider rounded-xl transition shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        Buy Bundle Now
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Customer Reviews & Photo Gallery (Clean Text Layout, No Card) */}
          <div className="pt-8 border-t border-gray-200 space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4 border-b border-gray-100 pb-4">
              <div className="text-left">
                <SectionHeading className="text-xl md:text-2xl">
                  Hum kuch nahi bolenge, hamari gossip queen khud batayegi!
                </SectionHeading>
                <p className="text-xs text-gray-500 mt-1">
                  Based on {(reviewStats?.total_reviews > 0 ? reviewStats.total_reviews : (product.review_count || 0))} verified customer purchases
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenReviewModal}
                className="px-4 py-2 bg-[#8B0000] hover:bg-[#6B0000] text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" /> Write a Review
              </button>
            </div>

            {/* Rating Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
              <div className="text-center md:border-r border-gray-100 md:pr-6">
                <span className="text-5xl font-extrabold text-gray-900">
                  {(reviewStats?.total_reviews > 0 ? reviewStats.average_rating : (product.rating || 0.0)).toFixed(1)}
                </span>
                <div className="flex justify-center gap-1 my-2">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={`w-4 h-4 ${
                        i < Math.round(reviewStats?.total_reviews > 0 ? reviewStats.average_rating : (product.rating || 0))
                          ? "fill-yellow-400 text-yellow-400"
                          : "fill-gray-200 text-gray-200"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-gray-500 font-medium">
                  {reviewStats?.total_reviews > 0
                    ? `${Math.round(((reviewStats.distribution?.[5] || 0) + (reviewStats.distribution?.[4] || 0)) / reviewStats.total_reviews * 100)}% of customers recommend this item`
                    : "No reviews yet. Be the first verified buyer to review!"}
                </p>
              </div>

              <div className="md:col-span-2 space-y-2 text-xs">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const pct = reviewStats?.percentages
                    ? (reviewStats.percentages[stars] || 0)
                    : 0;
                  return (
                    <div key={stars} className="flex items-center gap-3">
                      <span className="w-8 text-gray-600 font-semibold">{stars} ★</span>
                      <div className="flex-1 bg-gray-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-emerald-600 h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-gray-400 font-medium">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Customer Photo Gallery (if customers uploaded wear/unbox photos) */}
            {reviewStats?.images && reviewStats.images.length > 0 && (
              <div className="pt-4 border-t border-gray-100">
                <p className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-[#8B0000]" /> Customer Photos ({reviewStats.images.length})
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {reviewStats.images.map((imgUrl, imgIdx) => (
                    <a
                      key={imgIdx}
                      href={imgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative w-16 h-16 md:w-20 md:h-20 rounded-xl overflow-hidden border border-gray-200 shadow-xs hover:opacity-90 hover:scale-105 transition group"
                    >
                      <img src={imgUrl} alt={`Customer photo ${imgIdx + 1}`} className="w-full h-full object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Verified Customer Reviews (Clean Stream, No Cards) */}
            <div className="divide-y divide-gray-100 pt-2 border-t border-gray-100">
              {dbReviews && dbReviews.length > 0 ? (
                dbReviews.map((rev) => {
                const rId = rev._id || rev.id;
                const baseHelpful = rev.helpful_count || 15;
                const currentHelpful = helpfulVotes[rId] ? baseHelpful + 1 : baseHelpful;
                const formattedDate = rev.created_at ? formatIndianDate(rev.created_at, "Recent") : "Recent";
                return (
                  <div key={rId} className="py-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-gray-900">{rev.user_name || rev.reviewer_name || "Customer"}</span>
                        {(rev.verified_buyer || rev.verified_purchase) && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-700 font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Verified Buyer
                          </span>
                        )}
                      </div>
                      <span className="text-gray-400 text-[11px]">{formattedDate}</span>
                    </div>
                    <div className="flex gap-0.5">
                      {[...Array(rev.rating || 5)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                      ))}
                    </div>
                    {rev.comment && <p className="text-gray-700 leading-relaxed">{rev.comment}</p>}

                    {/* Customer Photos in Review */}
                    {rev.images && rev.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {rev.images.map((imgUrl, imgIdx) => (
                          <a
                            key={imgIdx}
                            href={imgUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-16 h-16 rounded-xl overflow-hidden border border-gray-200 hover:scale-105 transition inline-block shadow-xs"
                          >
                            <img src={imgUrl} alt={`Review photo ${imgIdx + 1}`} className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}

                    <button
                      onClick={() => toggleHelpful(rId)}
                      className="flex items-center gap-1 text-[11px] text-gray-500 hover:text-[#8B0000] transition-colors pt-1 cursor-pointer"
                    >
                      <ThumbsUp className={`w-3 h-3 ${helpfulVotes[rId] ? "text-[#8B0000] fill-[#8B0000]" : ""}`} />
                      <span>Helpful ({currentHelpful})</span>
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="py-8 text-center space-y-2">
                <Star className="w-7 h-7 text-amber-400/70 mx-auto" />
                <p className="text-sm font-bold text-gray-800">No reviews yet for this kurti</p>
                <p className="text-xs text-gray-500 max-w-sm mx-auto">
                  Verified buyers who ordered this kurti can leave a review after logging in.
                </p>
                <button
                  type="button"
                  onClick={handleOpenReviewModal}
                  className="mt-2 px-4 py-2 bg-[#8B0000] hover:bg-[#6B0000] text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" /> {user ? "Write a Review" : "Login to Review"}
                </button>
              </div>
            )}
          </div>
        </div>

          {/* Q&A Section (Dynamic Answered Questions from Store & Admin Replies) */}
          <div className="pt-8 border-t border-gray-200 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-[#8B0000]" /> Questions &amp; Answers
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Have questions about this piece? Ask directly or view answered questions
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAskQModalOpen(true)}
                className="px-3.5 py-1.5 bg-rose-50 text-[#8B0000] hover:bg-rose-100 font-bold text-xs rounded-xl border border-rose-200 transition cursor-pointer flex items-center gap-1.5"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Ask a Question</span>
              </button>
            </div>

            <div className="divide-y divide-gray-100 text-xs">
              {(() => {
                const displayList = qaList.length > 0
                  ? qaList
                  : (product.q_and_a && product.q_and_a.length > 0
                      ? product.q_and_a
                      : [
                          { q: "Is the fabric see-through or transparent?", a: "No, it is crafted from high-density premium cotton blend and is non-transparent." },
                          { q: "Does the color bleed on first wash?", a: "All Nari Pehnawa fabrics are pre-washed and color-fast. We recommend gentle cold wash." },
                        ]
                    );

                return displayList.map((item, idx) => (
                  <div key={item.id || idx} className="py-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-bold text-gray-900 text-xs sm:text-sm flex items-start gap-2">
                        <span className="text-[#8B0000] font-black text-sm leading-none mt-0.5">Q.</span>
                        <span>{item.q || item.question}</span>
                      </p>
                      {item.customer_name && (
                        <span className="text-[10px] text-gray-400 shrink-0">
                          Asked by {item.customer_name}
                        </span>
                      )}
                    </div>
                    <div className="pl-4 border-l-2 border-[#8B0000] space-y-1">
                      <p className="text-gray-700 font-normal leading-relaxed text-xs sm:text-sm">
                        {item.a || item.answer || item.reply}
                      </p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <Check className="w-2.5 h-2.5" /> Nari Pehnawa Verified Answer
                        </span>
                        {item.replied_at && (
                          <span className="text-[10px] text-gray-400">
                            {formatIndianDate(item.replied_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          {/* Recently Viewed Products */}
          {recentlyViewed.length > 0 && (
            <div className="space-y-4">
              <div className="text-center md:text-left">
                <SectionHeading className="text-lg md:text-xl">Recently Viewed</SectionHeading>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 md:gap-4">
                {recentlyViewed.slice(0, 4).map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    onWishlistToggle={toggleWishlist}
                    isWishlisted={isInWishlist(p.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Similar Products */}
          {related.length > 0 && (
            <div className="space-y-4 pt-4 border-t border-gray-100">
              <div className="text-center md:text-left">
                <SectionHeading className="text-lg md:text-xl">Similar Kurtis You May Like</SectionHeading>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 md:gap-4">
                {related.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    onWishlistToggle={toggleWishlist}
                    isWishlisted={isInWishlist(p.id)}
                  />
                ))}
              </div>
            </div>
          )}

        </div>

      {/* ── Size Guide Modal (Product-Specific Custom Image or Custom Notes or Standard Ethnic Guide) ── */}
      {showSizeChart && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={() => setShowSizeChart(false)} />
          <div className="relative bg-white rounded-3xl max-w-3xl w-full p-5 sm:p-8 z-10 shadow-2xl max-h-[92vh] overflow-y-auto border border-gray-100">
            <button
              onClick={() => setShowSizeChart(false)}
              className="absolute top-4 right-4 sm:top-5 sm:right-5 p-2 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors cursor-pointer"
              aria-label="Close Size Chart"
            >
              <X className="w-5 h-5 text-gray-700" />
            </button>

            {/* Header */}
            <div className="text-center mb-5 sm:mb-6 pr-8">
              <div className="flex items-center justify-center gap-2 mb-1">
                <Ruler className="w-5 h-5 text-[#8B0000]" />
                <h3 className="text-xl sm:text-2xl font-serif font-bold text-[#8B0000] tracking-wide uppercase">
                  Size Chart &amp; Fit Guide
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-gray-600 font-medium truncate max-w-md mx-auto">
                {product.name}
              </p>
            </div>

            {/* CASE 1: Custom Size Chart Image Uploaded for this Product */}
            {product.size_chart_image ? (
              <div className="space-y-4">
                <div className="relative rounded-2xl overflow-hidden border border-gray-200 bg-gray-50 flex items-center justify-center p-2 sm:p-4 shadow-xs">
                  <img
                    src={resolveImageUrl(product.size_chart_image, product.size_chart_image)}
                    alt={`${product.name} Size Chart`}
                    className="w-full max-h-[65vh] object-contain rounded-xl select-none"
                  />
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                  <a
                    href={resolveImageUrl(product.size_chart_image, product.size_chart_image)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#8B0000] font-bold hover:underline"
                  >
                    <Maximize2 className="w-3.5 h-3.5" /> Open Full Resolution in New Tab
                  </a>
                  <span className="text-gray-500 text-[11px]">
                    Tap or pinch image to zoom in
                  </span>
                </div>

                {/* Optional notes below image */}
                {product.size_chart_text && (
                  <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/60 text-xs text-amber-950 space-y-1">
                    <span className="font-bold block uppercase tracking-wider text-[10px] text-amber-900">
                      Fit &amp; Sizing Notes:
                    </span>
                    <p className="whitespace-pre-wrap leading-relaxed">{product.size_chart_text}</p>
                  </div>
                )}
              </div>
            ) : (
              /* CASE 2: Custom Text / Standard Table Fallback */
              <div className="space-y-6">
                {product.size_chart_text && (
                  <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200 text-xs text-gray-900 space-y-1">
                    <span className="font-bold block uppercase tracking-wider text-[10px] text-[#8B0000]">
                      Custom Sizing &amp; Measurements for this Style:
                    </span>
                    <p className="whitespace-pre-wrap leading-relaxed font-mono">{product.size_chart_text}</p>
                  </div>
                )}

                {/* Main Content Grid: Table + Kurti Diagram */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  {/* Size Table */}
                  <div className="md:col-span-8 overflow-x-auto">
                    <table className="w-full text-center border-collapse border-2 border-gray-800 rounded-xl overflow-hidden text-xs sm:text-sm font-semibold">
                      <thead>
                        <tr className="bg-gray-50 text-[#8B0000] border-b-2 border-gray-800 uppercase tracking-tight">
                          <th className="py-3 px-2 border-r-2 border-gray-800 font-extrabold">SIZE</th>
                          <th className="py-3 px-2 border-r-2 border-gray-800 font-extrabold leading-tight">BUST<br/>SIZE</th>
                          <th className="py-3 px-2 border-r-2 border-gray-800 font-extrabold leading-tight">KURTA<br/>WAIST</th>
                          <th className="py-3 px-2 border-r-2 border-gray-800 font-extrabold leading-tight">KURTA<br/>HIP</th>
                          <th className="py-3 px-2 border-r-2 border-gray-800 font-extrabold leading-tight">SHOULDER<br/>SIZE</th>
                          <th className="py-3 px-2 font-extrabold leading-tight">KURTA<br/>LENGTH</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y-2 divide-gray-800 text-gray-900 font-bold">
                        {[
                          { size: "S", bust: "36", waist: "34", hip: "39", shoulder: "14", length: "44" },
                          { size: "M", bust: "38", waist: "36", hip: "41", shoulder: "14.5", length: "44" },
                          { size: "L", bust: "40", waist: "38", hip: "43", shoulder: "15", length: "44" },
                          { size: "XL", bust: "42", waist: "40", hip: "45", shoulder: "15.5", length: "44" },
                          { size: "2XL", bust: "44", waist: "42", hip: "47", shoulder: "16", length: "44" },
                        ].map((row, i) => (
                          <tr key={row.size} className={i % 2 === 0 ? "bg-white" : "bg-gray-50/50"}>
                            <td className="py-3 px-2 border-r-2 border-gray-800 font-extrabold text-[#8B0000] text-sm">
                              {row.size}
                            </td>
                            <td className="py-3 px-2 border-r-2 border-gray-800">{row.bust}</td>
                            <td className="py-3 px-2 border-r-2 border-gray-800">{row.waist}</td>
                            <td className="py-3 px-2 border-r-2 border-gray-800">{row.hip}</td>
                            <td className="py-3 px-2 border-r-2 border-gray-800">{row.shoulder}</td>
                            <td className="py-3 px-2">{row.length}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Kurti Diagram Illustration */}
                  <div className="md:col-span-4 flex flex-col items-center justify-center p-3">
                    <svg
                      viewBox="0 0 200 320"
                      className="w-full max-w-[160px] h-auto"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M75 25 C85 45 115 45 125 25 L155 42 L185 135 L165 140 L150 78 L148 100 Q145 150 148 290 L52 290 Q55 150 52 100 L50 78 L35 140 L15 135 L45 42 Z"
                        fill="#ffffff"
                        stroke="#1e293b"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M75 25 C85 50 115 50 125 25"
                        stroke="#1e293b"
                        strokeWidth="2.5"
                        fill="none"
                      />
                      <line x1="50" y1="88" x2="150" y2="88" stroke="#1e293b" strokeWidth="2" />
                      <path d="M57 83 L50 88 L57 93 M143 83 L150 88 L143 93" stroke="#1e293b" strokeWidth="2" fill="none" />
                      <text x="100" y="80" textAnchor="middle" fill="#1e293b" fontSize="12" fontWeight="bold">Bust</text>
                      <line x1="53" y1="145" x2="147" y2="145" stroke="#1e293b" strokeWidth="2" />
                      <path d="M60 140 L53 145 L60 150 M140 140 L147 145 L140 150" stroke="#1e293b" strokeWidth="2" fill="none" />
                      <text x="100" y="137" textAnchor="middle" fill="#1e293b" fontSize="12" fontWeight="bold">Waist</text>
                      <line x1="52" y1="195" x2="148" y2="195" stroke="#1e293b" strokeWidth="2" />
                      <path d="M59 190 L52 195 L59 200 M141 190 L148 195 L141 200" stroke="#1e293b" strokeWidth="2" fill="none" />
                      <text x="100" y="187" textAnchor="middle" fill="#1e293b" fontSize="12" fontWeight="bold">Hip</text>
                    </svg>
                    <span className="text-[11px] font-bold text-[#8B0000] mt-2 text-center">
                      Measurement Guide
                    </span>
                  </div>
                </div>

                {/* How to Measure Guidelines */}
                <div className="mt-4 pt-3 border-t border-gray-100">
                  <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wide mb-2">
                    How to Measure:
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-gray-600">
                    <div>
                      <strong className="text-gray-900">1. Bust:</strong> Measure around the fullest part of chest.
                    </div>
                    <div>
                      <strong className="text-gray-900">2. Waist:</strong> Measure around natural waistline.
                    </div>
                    <div>
                      <strong className="text-gray-900">3. Hip:</strong> Measure around the fullest part of hips.
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Mobile Sticky Bottom Action Bar (Fixed at bottom on Mobile) ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 p-2.5 px-4 sm:hidden flex items-center justify-between gap-3 shadow-[0_-4px_16px_rgba(0,0,0,0.1)]">
        <div className="min-w-0">
          <div className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">Price</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-black text-gray-900 font-mono">
              ₹{(currentPrice || 0).toLocaleString("en-IN")}
            </span>
            {currentMRP > currentPrice && (
              <span className="text-xs text-gray-400 line-through font-mono">
                ₹{currentMRP.toLocaleString("en-IN")}
              </span>
            )}
            {isSaleMode && (
              <span className="text-[9px] font-black text-amber-700 bg-amber-100 px-1 py-0.2 rounded">
                ⚡ Deal
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-[220px]">
          <button
            onClick={() => handleAddToCart(false)}
            className="flex-1 py-2.5 px-2 rounded-xl border border-[#8B0000] text-[#8B0000] font-bold text-xs uppercase tracking-wider hover:bg-[#8B0000] hover:text-white transition-all text-center flex items-center justify-center gap-1 cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" /> Cart
          </button>
          <button
            onClick={handleBuyNow}
            className="flex-1 py-2.5 px-2 rounded-xl bg-[#8B0000] text-white font-bold text-xs uppercase tracking-wider hover:bg-[#6B0000] transition-all shadow-md text-center flex items-center justify-center gap-1 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> Buy Now
          </button>
        </div>
      </div>

      {/* ── Product Share & Copy Link Modal ── */}
      <ProductShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        product={product}
      />


      {/* ── Checkout Modal ── */}
      <CheckoutModal
        isOpen={showCheckout}
        onClose={() => {
          setShowCheckout(false);
          clearPendingCheckout();
        }}
        items={buyNowItem}
        subtotal={buyNowSubtotal}
        discount={buyNowBogoDiscount}
        shipping={buyNowShipping}
        total={buyNowTotal}
        onOrderPlaced={() => {
          clearPendingCheckout();
          setShowCheckout(false);
        }}
      />

      {/* ── Rate & Write Review Modal ── */}
      {showReviewModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs animate-in fade-in" onClick={() => setShowReviewModal(false)} />
          <div className="relative bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto z-10 shadow-2xl border border-gray-100 animate-in zoom-in-95">
            {/* Modal Header (Centered Maroon Banner) */}
            <div className="bg-[#8B0000] text-white py-5 px-6 rounded-t-3xl text-center relative sticky top-0 z-20 shadow-sm">
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="absolute top-4 right-4 text-white/80 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-xl font-serif font-bold tracking-wide flex items-center justify-center gap-2">
                <Star className="w-5 h-5 text-amber-300 fill-amber-300" />
                Rate &amp; Review Kurti
              </h3>
              <p className="text-xs text-rose-100/90 mt-1">
                Share your genuine rating and feedback with other shoppers
              </p>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSubmitReview} className="p-6 md:p-8 space-y-6">
              {/* Product Info Preview (Clean Layout, No Card) */}
              <div className="flex items-center gap-4 pb-4 border-b border-gray-100">
                {product?.image ? (
                  <img src={product.image} alt={product.name} className="w-16 h-16 rounded-xl object-cover border border-gray-200 shadow-xs" />
                ) : (
                  <div className="w-16 h-16 bg-gray-100 rounded-xl flex items-center justify-center text-gray-400">
                    <Package className="w-7 h-7" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold text-[#8B0000] uppercase tracking-wider">Product</span>
                  <h4 className="font-semibold text-gray-900 text-sm truncate">{product?.name}</h4>
                  <p className="text-xs font-bold text-[#8B0000] mt-0.5">₹{product?.price?.toLocaleString() || 0}</p>
                </div>
              </div>

              {/* Overall Rating (Clean Layout, No Card Box) */}
              <div className="py-2 text-center flex flex-col items-center justify-center border-b border-gray-100 pb-5">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                  Overall Rating <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setReviewRating(star)}
                      onMouseEnter={() => setReviewHoverRating(star)}
                      onMouseLeave={() => setReviewHoverRating(0)}
                      className="p-1.5 text-gray-300 hover:scale-125 transition-transform cursor-pointer focus:outline-none"
                    >
                      <Star
                        className={`w-9 h-9 transition-colors ${
                          (reviewHoverRating || reviewRating) >= star
                            ? "text-amber-400 fill-amber-400 drop-shadow-xs"
                            : "text-gray-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <div className="mt-2 text-sm font-bold text-[#8B0000]">
                  {["", "1 Star - Poor", "2 Stars - Fair", "3 Stars - Good", "4 Stars - Very Good", "5 Stars - Excellent"][reviewHoverRating || reviewRating]}
                </div>
              </div>

              {/* Review Description (Optional) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Your Review / Feedback
                  </label>
                  <span className="text-[11px] font-normal text-gray-400">Optional</span>
                </div>
                <textarea
                  rows={4}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share details about the fitting, fabric, color, quality, and your shopping experience..."
                  className="w-full px-4 py-3 text-sm border border-gray-300 rounded-2xl focus:ring-2 focus:ring-[#8B0000] focus:border-transparent outline-none resize-none transition"
                />
              </div>

              {/* Product Photos Upload (Optional) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Product Photos (Wear / Unbox)
                  </label>
                  <span className="text-[11px] font-normal text-gray-500">{reviewImages.length}/4 photos</span>
                </div>

                <div className="space-y-3">
                  {/* Photos Preview Grid */}
                  {reviewImages.length > 0 && (
                    <div className="flex flex-wrap gap-3">
                      {reviewImages.map((imgUrl, imgIdx) => (
                        <div key={imgIdx} className="relative w-20 h-20 rounded-xl overflow-hidden border border-gray-200 group shadow-xs">
                          <img src={imgUrl} alt={`Upload ${imgIdx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => removeReviewImage(imgIdx)}
                            className="absolute top-1 right-1 w-6 h-6 bg-black/75 hover:bg-red-600 text-white rounded-full flex items-center justify-center transition cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Upload Area */}
                  {reviewImages.length < 4 && (
                    <label className={`flex flex-col sm:flex-row items-center justify-center gap-2 p-4 border-2 border-dashed border-gray-300 hover:border-[#8B0000] rounded-2xl cursor-pointer bg-gray-50 hover:bg-rose-50/30 transition ${uploadingImage ? "opacity-50 pointer-events-none" : ""}`}>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleImageUpload}
                        className="hidden"
                        disabled={uploadingImage}
                      />
                      {uploadingImage ? (
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <Loader2 className="w-5 h-5 animate-spin text-[#8B0000]" />
                          <span>Uploading photo...</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#8B0000]">
                          <Camera className="w-5 h-5" />
                          <span>Click to attach photos (Wear / Unbox)</span>
                        </div>
                      )}
                    </label>
                  )}
                </div>
              </div>

              {/* Feedback Alert */}
              {reviewFeedback && (
                <div className={`p-3.5 rounded-2xl text-xs font-medium text-center ${reviewFeedback.type === "success" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-800 border border-rose-200"}`}>
                  {reviewFeedback.message}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReviewModal(false)}
                  className="px-5 py-2.5 text-sm text-gray-600 hover:text-gray-800 rounded-xl hover:bg-gray-100 transition cursor-pointer font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewSubmitting || !reviewRating}
                  className="px-8 py-3 text-sm font-bold text-white bg-[#8B0000] hover:bg-[#6B0000] rounded-xl shadow-md hover:shadow-lg disabled:opacity-50 transition flex items-center gap-2 cursor-pointer"
                >
                  {reviewSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Submitting...
                    </>
                  ) : (
                    "Submit Review"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Ask a Customer Question Modal ── */}
      {askQModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs animate-in fade-in" onClick={() => setAskQModalOpen(false)} />
          <div className="relative bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 z-10 shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-200">
            <button
              type="button"
              onClick={() => setAskQModalOpen(false)}
              className="absolute top-4 right-4 p-2 bg-gray-100 hover:bg-gray-200 rounded-full transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4 text-gray-700" />
            </button>

            <div className="mb-4 pr-6">
              <div className="flex items-center gap-2 mb-1">
                <HelpCircle className="w-5 h-5 text-[#8B0000]" />
                <h3 className="text-lg sm:text-xl font-serif font-bold text-gray-900">
                  Ask a Question
                </h3>
              </div>
              <p className="text-xs text-gray-500 truncate">
                About: <span className="font-semibold text-gray-800">{product.name}</span>
              </p>
            </div>

            {qSuccessMsg ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-2">
                <div className="w-10 h-10 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg">
                  ✓
                </div>
                <p className="text-xs sm:text-sm font-bold text-emerald-900">{qSuccessMsg}</p>
                <p className="text-[11px] text-emerald-700">Our customer care team will review and publish the official answer.</p>
              </div>
            ) : (
              <form onSubmit={handleAskQuestionSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Your Question <span className="text-[#8B0000]">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    placeholder="e.g. Does this kurti run true to size? What is the sleeve length? Is the fabric non-transparent?"
                    className="w-full text-xs p-3 border border-gray-300 rounded-xl focus:outline-none focus:border-[#8B0000] leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Your Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={qName}
                      onChange={(e) => setQName(e.target.value)}
                      placeholder="e.g. Priya Sharma"
                      className="w-full text-xs px-3 py-2 border border-gray-300 rounded-xl focus:outline-none focus:border-[#8B0000]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Email or Phone (Optional)
                    </label>
                    <input
                      type="text"
                      value={qContact}
                      onChange={(e) => setQContact(e.target.value)}
                      placeholder="To notify when answered"
                      className="w-full text-xs px-3 py-2 border border-gray-300 rounded-xl focus:outline-none focus:border-[#8B0000]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAskQModalOpen(false)}
                    className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={qSubmitting || !qText.trim()}
                    className="px-5 py-2.5 bg-[#8B0000] hover:bg-[#6B0000] text-white font-bold text-xs uppercase tracking-wider rounded-xl transition shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {qSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <span>Submit Question</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── CUSTOMIZE OUTFIT MODAL ── */}
      {showCustomizeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-5 sm:p-7 relative border border-gray-200 max-h-[92vh] overflow-y-auto">
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setShowCustomizeModal(false)}
              className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-800 rounded-full hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* 1. Brand Header */}
            <div className="text-center mb-5">
              <img
                src="/logo.png"
                alt="Nari Pehnawa"
                className="h-10 sm:h-12 w-auto mx-auto object-contain mb-2"
              />
              <h3 className="text-xl sm:text-2xl font-serif font-bold text-[#780016] tracking-wide">
                Customize Your Outfit
              </h3>
              <p className="text-xs text-gray-600 mt-1 max-w-md mx-auto">
                Bespoke tailoring handcrafted to your exact body measurements by our generational master artisans.
              </p>

              {/* 2. Product Information */}
              {product && (
                <div className="mt-4 p-3 rounded-2xl bg-stone-50 border border-stone-200 flex items-center gap-3 text-left">
                  <img
                    src={resolveImageUrl(product.images?.[0] || product.image || FALLBACK_IMG)}
                    alt={product.name}
                    className="w-14 h-16 object-cover rounded-xl border border-stone-300 flex-shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-gray-900 truncate">{product.name}</p>
                    <p className="text-xs text-[#780016] font-extrabold mt-0.5">₹{currentPrice}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] font-bold text-[#780016] bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full uppercase">
                        Type: {getCustomizationType()}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 7. Success State Screen */}
            {customizeSubmitted ? (
              <div className="py-8 text-center space-y-4">
                <CheckCircle2 className="w-16 h-16 text-emerald-600 mx-auto" />
                <h4 className="text-xl font-serif font-bold text-gray-900">
                  Customization Request Submitted!
                </h4>
                <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 max-w-md mx-auto space-y-2 text-left leading-relaxed">
                  <p className="font-semibold text-sm text-emerald-900">
                    Your customization request has been submitted successfully!
                  </p>
                  <p className="text-xs text-emerald-800">
                    Our team will review your measurements and contact you regarding the next steps.
                  </p>
                  {customizeSuccessData?.inquiry_id && (
                    <div className="pt-2 border-t border-emerald-200/80">
                      <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-900 block">
                        Your Inquiry ID:
                      </span>
                      <strong className="text-base font-mono text-[#780016] block mt-0.5">
                        {customizeSuccessData.inquiry_id}
                      </strong>
                    </div>
                  )}
                  {customizeForm.delivery_address && (
                    <div className="pt-2 border-t border-emerald-200/80 text-[11px] text-gray-700">
                      <span className="font-bold text-emerald-900 block">Delivery Address:</span>
                      <p className="mt-0.5">{customizeForm.delivery_address}, {customizeForm.shipping_city} {customizeForm.shipping_state} - {customizeForm.shipping_pincode}</p>
                    </div>
                  )}
                </div>
                <div className="pt-2 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCustomizeModal(false);
                      setCustomizeSubmitted(false);
                    }}
                    className="px-8 py-3 bg-[#780016] text-white rounded-xl text-xs font-bold hover:bg-[#5A0010] transition cursor-pointer shadow-md"
                  >
                    Close &amp; Continue Shopping
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCustomizeSubmit} className="space-y-5">

                {/* 3. Essential Contact Information */}
                <div className="p-4 rounded-2xl bg-white border border-stone-200 space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#780016] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" /> 1. Contact & Calling Details (Store Team will Call You)
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">Your Full Name *</label>
                      <input
                        type="text"
                        required
                        value={customizeForm.name}
                        onChange={(e) => setCustomizeForm({ ...customizeForm, name: e.target.value })}
                        placeholder="e.g. Priya Sharma"
                        className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-300 rounded-xl focus:outline-none focus:border-[#780016] font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">Mobile / WhatsApp Number *</label>
                      <div className="flex items-center">
                        <span className="px-2.5 py-2 text-xs font-bold bg-stone-100 border border-r-0 border-stone-300 rounded-l-xl text-stone-600">+91</span>
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          value={customizeForm.phone}
                          onChange={(e) => setCustomizeForm({ ...customizeForm, phone: e.target.value.replace(/\D/g, "") })}
                          placeholder="9876543210"
                          className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-300 rounded-r-xl focus:outline-none focus:border-[#780016] font-medium font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">City / Town</label>
                      <input
                        type="text"
                        value={customizeForm.shipping_city}
                        onChange={(e) => setCustomizeForm({ ...customizeForm, shipping_city: e.target.value })}
                        placeholder="e.g. Lucknow, Varanasi, Delhi"
                        className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-300 rounded-xl focus:outline-none focus:border-[#780016] font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">Pincode (Optional)</label>
                      <input
                        type="text"
                        maxLength={6}
                        value={customizeForm.shipping_pincode}
                        onChange={(e) => setCustomizeForm({ ...customizeForm, shipping_pincode: e.target.value.replace(/\D/g, "") })}
                        placeholder="6-digit pincode"
                        className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-300 rounded-xl focus:outline-none focus:border-[#780016] font-medium font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* 4. Essential Tailoring & Customization Details */}
                <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/80 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-rose-200/60 pb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#780016] flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5" /> 2. Essential Fit & Custom Requirements
                    </span>
                    <span className="text-[10px] text-rose-700 font-semibold bg-rose-100 px-2 py-0.5 rounded-full">Only key details needed</span>
                  </div>

                  {/* Chest / Bust Size */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] font-bold text-gray-800">
                        Chest / Bust Size (in inches) *
                      </label>
                      <span className="text-[10px] text-gray-500 font-medium">Standard Kurti / Blouse Size</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {["32", "34", "36", "38", "40", "42", "44", "46"].map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setCustomizeForm({ ...customizeForm, bust: sz })}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                            customizeForm.bust === sz
                              ? "bg-[#780016] text-white border-[#780016] shadow-xs"
                              : "bg-white text-gray-700 hover:bg-stone-100 border-stone-300"
                          }`}
                        >
                          {sz}"
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] text-gray-500">Or type exact:</span>
                      <input
                        type="text"
                        value={customizeForm.bust}
                        onChange={(e) => setCustomizeForm({ ...customizeForm, bust: e.target.value })}
                        placeholder="e.g. 37"
                        className="w-24 px-2.5 py-1 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#780016] font-bold font-mono text-center"
                      />
                      <span className="text-xs font-semibold text-gray-500">inches</span>
                    </div>
                  </div>

                  {/* Height / Preferred Length */}
                  <div className="space-y-1.5 pt-2 border-t border-rose-200/50">
                    <label className="block text-[11px] font-bold text-gray-800">
                      Height / Desired Length
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {['Standard (44")', 'Calf Length (42")', 'Long / Floor (48")', 'Short Kurti (38")'].map((len) => (
                        <button
                          key={len}
                          type="button"
                          onClick={() => setCustomizeForm({ ...customizeForm, height_length: len })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                            customizeForm.height_length === len
                              ? "bg-[#780016] text-white border-[#780016] shadow-xs"
                              : "bg-white text-gray-700 hover:bg-stone-100 border-stone-300"
                          }`}
                        >
                          {len}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={customizeForm.height_length}
                      onChange={(e) => setCustomizeForm({ ...customizeForm, height_length: e.target.value })}
                      placeholder="e.g. My height is 5'3, want below knee length"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#780016] font-medium mt-1"
                    />
                  </div>

                  {/* Color Preference & Special Instructions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-rose-200/50">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-800 mb-1">
                        Preferred Color / Combination
                      </label>
                      <input
                        type="text"
                        value={customizeForm.custom_color}
                        onChange={(e) => setCustomizeForm({ ...customizeForm, custom_color: e.target.value })}
                        placeholder="e.g. Same as Photo / Wine Red / Bottle Green"
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#780016] font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-800 mb-1">
                        Custom Styling Notes (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={customizeForm.additional_instructions}
                        onChange={(e) => setCustomizeForm({ ...customizeForm, additional_instructions: e.target.value })}
                        placeholder="e.g. Modest neckline, 3/4 sleeves, attach cotton inner lining..."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:border-[#780016] font-medium resize-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Direct Consultation Assurance */}
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl flex items-center gap-2.5 text-xs text-amber-900">
                  <Sparkles className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <p className="leading-relaxed">
                    <strong>Direct Tailor Assistance:</strong> Once submitted, our Master Artisan will directly call / WhatsApp you on <strong>{customizeForm.phone || "your number"}</strong> to confirm all measurements and specific preferences!
                  </p>
                </div>

                {/* 6. Submit Button */}
                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={customizeSubmitting}
                    className="w-full py-3.5 bg-[#780016] hover:bg-[#5A0010] text-white font-bold text-xs sm:text-sm uppercase tracking-wider rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {customizeSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>Submitting Customization Request...</span>
                      </>
                    ) : (
                      <>
                        <Scissors className="w-4 h-4" />
                        <span>Submit Customization Inquiry</span>
                      </>
                    )}
                  </button>
                </div>

              </form>
            )}
          </div>
        </div>
      )}

    </div>
  );
};

export default ProductPage;
