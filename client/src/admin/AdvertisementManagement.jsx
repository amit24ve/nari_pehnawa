import React, { useState, useEffect, useRef } from "react";
import { broadcastCacheInvalidation } from "../utils/cacheSync";
import {
  Plus,
  Trash2,
  Edit,
  Eye,
  EyeOff,
  Save,
  X,
  Loader2,
  Upload,
  Link2,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Sliders,
  Layers,
  Search,
  Filter,
  Package,
  Calendar,
  CheckSquare,
  Square,
  RefreshCw,
  Monitor,
  Smartphone,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Lock,
  ArrowUp,
  ArrowDown,
  BarChart3,
  Video,
  Type,
  Image as ImageIcon,
  Globe,
} from "lucide-react";
import { resolveImageUrl } from "../utils/imageUrl";

const API_BASE = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const getToken = () =>
  localStorage.getItem("neel_token") || localStorage.getItem("token") || "";

const authHeaders = () => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${getToken()}`,
});

const DEFAULT_AD_FORM = {
  name: "",
  advertisement_type: "image_text",
  media_type: "image",
  image: "",
  mobile_image: "",
  video_url: "",
  video_poster_url: "",
  autoplay: true,
  muted: true,
  loop: true,
  controls: false,
  title: "",
  subtitle: "",
  promo_message: "",
  badge: "SPECIAL DEAL",
  cta_text: "Shop Now",
  price: "",
  original_price: "",
  link: "/category/sale",
  open_in_new_tab: false,
  placement: "below_hero",
  campaign_name: "",
  advertiser_name: "",
  is_sponsored: false,
  text_align: "left",
  bg_color: "#1c1917",
  text_color: "#ffffff",
  accent_color: "#780016",
  device_visibility: "all",
  priority: 0,
  order: 0,
  is_active: true,
  status: "active",
  start_date: "",
  end_date: "",
  slide_duration_ms: 4500,
  transition_effect: "slide",
  utm_source: "",
  utm_medium: "",
  utm_campaign: "",
  ad_source: "external",
  product_ids: [],
  variant_ids: [],
};

const DEFAULT_CAMPAIGN_CONFIG = {
  is_enabled: true,
  campaign_title: "Trending Festive Collection",
  display_mode: "slider", // "slider" | "fixed"
  fixed_ad_id: null,
  mode: "selected", // "selected" (Strict Admin Selection - single source of truth)
  selected_product_ids: [],
  category_filter: "all",
  deal_type_filter: "all",
  min_price: "",
  max_price: "",
  only_in_stock: true,
  auto_slide_speed: 3500,
  start_date: "",
  end_date: "",
};

const AdvertisementManagement = () => {
  const [adStatusFilter, setAdStatusFilter] = useState("all"); // "all" | "active" | "scheduled" | "paused" | "expired"
  const [adSearch, setAdSearch] = useState("");
  const [adProductSearch, setAdProductSearch] = useState("");
  const [showSliderConfig, setShowSliderConfig] = useState(false);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Campaign State
  const [campaign, setCampaign] = useState(DEFAULT_CAMPAIGN_CONFIG);
  const [campaignLoading, setCampaignLoading] = useState(true);
  const [campaignSaving, setCampaignSaving] = useState(false);

  // Live Preview Modal State (Desktop & Mobile view)
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewDevice, setPreviewDevice] = useState("desktop"); // "desktop" | "mobile"
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0);

  // Products for Campaign Selection
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productDealFilter, setProductDealFilter] = useState("all");
  const [productStockFilter, setProductStockFilter] = useState("all"); // "all" | "in_stock" | "out_of_stock"

  // Custom Cards State
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Modal states for Custom Cards
  const [showModal, setShowModal] = useState(false);
  const [editingAd, setEditingAd] = useState(null);
  const [formData, setFormData] = useState(DEFAULT_AD_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef(null);

  // Load Custom Ads
  const fetchAds = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/advertisements/?active_only=false`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAds(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.warn("Failed to fetch custom ads:", e);
    } finally {
      setLoading(false);
    }
  };

  // Load Dynamic Campaign Config & Catalog Products
  const fetchCampaignData = async () => {
    setCampaignLoading(true);
    try {
      const [cfgRes, prodRes] = await Promise.all([
        fetch(`${API_BASE}/advertisements/campaign-config`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        }).catch(() => null),
        fetch(`${API_BASE}/products/?limit=100&_t=${Date.now()}`).catch(() => null),
      ]);

      if (cfgRes && cfgRes.ok) {
        const cfgData = await cfgRes.json();
        setCampaign(prev => ({
          ...prev,
          ...cfgData,
          selected_product_ids: cfgData.selected_product_ids || [],
          min_price: cfgData.min_price ?? "",
          max_price: cfgData.max_price ?? "",
        }));
      }

      if (prodRes && prodRes.ok) {
        const prodData = await prodRes.json();
        const list = Array.isArray(prodData) ? prodData : (prodData.products || []);
        setCatalogProducts(list.filter(p => p.is_active !== false));
      }
    } catch (e) {
      console.warn("Error fetching campaign data:", e);
    } finally {
      setCampaignLoading(false);
    }
  };

  const fetchAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/advertisements/analytics`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        setAnalyticsData(await res.json());
      }
    } catch (e) {
      console.warn("Failed to fetch ad analytics:", e);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaignData();
    fetchAds();
    fetchAnalytics();
  }, []);

  const handleSaveCampaign = async (e) => {
    if (e) e.preventDefault();
    if (campaignSaving) return;

    const minP = campaign.min_price !== "" && campaign.min_price !== null ? Number(campaign.min_price) : null;
    const maxP = campaign.max_price !== "" && campaign.max_price !== null ? Number(campaign.max_price) : null;
    if (minP !== null && (Number.isNaN(minP) || minP < 0)) {
      alert("Minimum price must be a non-negative number.");
      return;
    }
    if (maxP !== null && (Number.isNaN(maxP) || maxP < 0)) {
      alert("Maximum price must be a non-negative number.");
      return;
    }
    if (minP !== null && maxP !== null && minP > maxP) {
      alert("Minimum price cannot be greater than maximum price.");
      return;
    }

    setCampaignSaving(true);
    setError(null);
    try {
      const payload = {
        is_enabled: campaign.is_enabled !== false,
        campaign_title: (campaign.campaign_title || "Trending Boutique Styles").trim(),
        display_mode: campaign.display_mode === "fixed" ? "fixed" : "slider",
        fixed_ad_id: campaign.fixed_ad_id || null,
        mode: campaign.mode || "selected",
        selected_product_ids: Array.isArray(campaign.selected_product_ids) ? campaign.selected_product_ids : [],
        category_filter: campaign.category_filter || "all",
        deal_type_filter: campaign.deal_type_filter || "all",
        min_price: minP,
        max_price: maxP,
        only_in_stock: campaign.only_in_stock !== false,
        auto_slide_speed: Math.max(500, parseInt(campaign.auto_slide_speed, 10) || 3500),
        start_date: campaign.start_date ? String(campaign.start_date).trim() : null,
        end_date: campaign.end_date ? String(campaign.end_date).trim() : null,
      };

      const res = await fetch(`${API_BASE}/advertisements/campaign-config`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setSuccess("Dynamic advertisement slider campaign updated successfully!");
        window.dispatchEvent(new Event("np_announcements_updated"));
        setTimeout(() => setSuccess(null), 3500);
      } else {
        const data = await res.json().catch(() => ({}));
        const detailMsg = Array.isArray(data.detail)
          ? data.detail.map((d) => `${(d.loc || []).slice(-1)[0]}: ${d.msg}`).join("; ")
          : data.detail;
        alert(detailMsg || "Failed to update campaign configuration");
      }
    } catch (err) {
      alert("Network error updating campaign: " + err.message);
    } finally {
      setCampaignSaving(false);
    }
  };

  const handleToggleProductSelection = (productId) => {
    setCampaign(prev => {
      const exists = prev.selected_product_ids.includes(productId);
      const updated = exists
        ? prev.selected_product_ids.filter(id => id !== productId)
        : [...prev.selected_product_ids, productId];
      return {
        ...prev,
        mode: "selected",
        selected_product_ids: updated,
      };
    });
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredCatalog.map(p => p.id || p._id);
    setCampaign(prev => ({
      ...prev,
      mode: "selected",
      selected_product_ids: Array.from(new Set([...prev.selected_product_ids, ...allFilteredIds])),
    }));
  };

  const handleClearSelection = () => {
    setCampaign(prev => ({
      ...prev,
      selected_product_ids: [],
    }));
  };

  // Filter Catalog Products
  const filteredCatalog = catalogProducts.filter(p => {
    const nameMatch = (p.name || "").toLowerCase().includes(productSearch.toLowerCase());
    const catMatch = productCategoryFilter === "all" || (p.category || "") === productCategoryFilter;
    const dealMatch = productDealFilter === "all" || (p.deal_type || "") === productDealFilter;

    let stockMatch = true;
    const inStock = (p.stock || 0) > 0 || (p.sizes && p.sizes.length > 0);
    if (productStockFilter === "in_stock") stockMatch = inStock;
    if (productStockFilter === "out_of_stock") stockMatch = !inStock;

    return nameMatch && catMatch && dealMatch && stockMatch;
  });

  const categories = Array.from(new Set(catalogProducts.map(p => p.category).filter(Boolean)));

  // Custom Ads Handlers
  const openCreateModal = () => {
    setEditingAd(null);
    setFormData({ ...DEFAULT_AD_FORM, order: ads.length + 1 });
    setShowModal(true);
  };

  const openEditModal = (ad) => {
    setEditingAd(ad);
    setFormData({
      ...DEFAULT_AD_FORM,
      ...ad,
      image: ad.image || "",
      mobile_image: ad.mobile_image || "",
      video_url: ad.video_url || "",
      video_poster_url: ad.video_poster_url || "",
      title: ad.title || ad.products?.[0]?.name || "",
      subtitle: ad.subtitle || ad.products?.[0]?.category || "",
      promo_message: ad.promo_message || "",
      badge: ad.badge || "",
      cta_text: ad.cta_text ?? "",
      price: ad.price ?? ad.products?.[0]?.price ?? "",
      original_price: ad.original_price ?? ad.products?.[0]?.original_price ?? "",
      link: ad.link || "/category/sale",
      order: ad.order || 0,
      priority: ad.priority || 0,
      is_active: ad.is_active !== false,
      status: ad.status || (ad.is_active === false ? "paused" : "active"),
      accent_color: ad.accent_color || "#780016",
      start_date: ad.start_date || "",
      end_date: ad.end_date || "",
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingAd(null);
    setFormData(DEFAULT_AD_FORM);
  };

  const handleImageUpload = async (e, targetField = "image") => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    try {
      const uploadData = new FormData();
      uploadData.append("file", file);

      const res = await fetch(`${API_BASE}/upload/image`, {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` },
        body: uploadData,
      });

      if (res.ok) {
        const json = await res.json();
        const url = json.url || json.image_url || json.path;
        if (url) {
          setFormData(prev => ({ ...prev, [targetField]: url }));
          setSuccess("Image uploaded successfully!");
          setTimeout(() => setSuccess(null), 3000);
        }
      } else {
        alert("Failed to upload image. Please try again.");
      }
    } catch (err) {
      alert("Network error uploading image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleReorderCustomAd = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= ads.length) return;
    const reordered = [...ads];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(newIndex, 0, moved);
    setAds(reordered);
    try {
      const res = await fetch(`${API_BASE}/advertisements/reorder`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ ordered_ids: reordered.map((a) => a.id) }),
      });
      if (res.ok) {
        setSuccess("Slide order updated!");
        setTimeout(() => setSuccess(null), 2000);
      }
    } catch (err) {
      console.error("Reorder error:", err);
    }
  };

  const handleStatusChange = async (adId, newStatus) => {
    try {
      const res = await fetch(`${API_BASE}/advertisements/${adId}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        await Promise.all([fetchAds(), fetchAnalytics()]);
        setSuccess(`Advertisement status updated to ${newStatus}.`);
        setTimeout(() => setSuccess(null), 2500);
      }
    } catch (err) {
      console.error("Status patch error:", err);
    }
  };

  const handleSubmitCustomAd = async (e) => {
    e.preventDefault();
    const adSource = formData.ad_source || "external";
    const adType = formData.advertisement_type || "image_text";
    if (adSource === "product") {
      if (!Array.isArray(formData.product_ids) || formData.product_ids.length === 0) {
        alert("Please select at least one product from the catalog.");
        return;
      }
    } else {
      if ((adType === "image" || adType === "custom_creative") && !String(formData.image || "").trim()) {
        alert("Please provide an image for this advertisement.");
        return;
      }
      if ((adType === "video" || adType === "video_text") && !String(formData.video_url || "").trim()) {
        alert("Please provide a video URL or upload a video.");
        return;
      }
      if (adType === "text" && !String(formData.title || "").trim() && !String(formData.subtitle || "").trim()) {
        alert("Please enter a heading or description for the text advertisement.");
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const url = editingAd
        ? `${API_BASE}/advertisements/${editingAd.id}`
        : `${API_BASE}/advertisements/`;
      const method = editingAd ? "PUT" : "POST";

      const parsedPrice = formData.price !== "" && formData.price !== null && formData.price !== undefined ? Number(formData.price) : null;
      const parsedOrigPrice = formData.original_price !== "" && formData.original_price !== null && formData.original_price !== undefined ? Number(formData.original_price) : null;

      const payload = {
        ...formData,
        price: Number.isFinite(parsedPrice) ? parsedPrice : null,
        original_price: Number.isFinite(parsedOrigPrice) ? parsedOrigPrice : null,
        media_type:
          adType === "video" ? "video" :
          adType === "text" ? "text" :
          adType === "video_text" ? "mixed" : "image",
        is_active: formData.status !== "draft" && formData.status !== "paused" && formData.status !== "archived",
      };

      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setSuccess(
          formData.ad_source === "product" && formData.status === "active"
            ? "Internal product advertisement saved & synced to Homepage Slider!"
            : editingAd
            ? "Advertisement updated!"
            : "Advertisement created!"
        );
        setTimeout(() => setSuccess(null), 3500);
        closeModal();
        fetchAds();
        fetchCampaignData();
        fetchAnalytics();
        window.dispatchEvent(new Event("np_cache_invalidated"));
        broadcastCacheInvalidation(["advertisements", "all"]);
      } else {
        const data = await res.json().catch(() => ({}));
        const msg = Array.isArray(data.detail) ? data.detail.map(d => d.msg).join("; ") : data.detail;
        alert(msg || "Failed to save advertisement.");
      }
    } catch (err) {
      alert("Network error saving advertisement.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCustomAd = async (adId) => {
    if (!window.confirm("Are you sure you want to delete this advertisement?")) return;
    try {
      const res = await fetch(`${API_BASE}/advertisements/${adId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        setSuccess("Advertisement deleted.");
        setTimeout(() => setSuccess(null), 3000);
        fetchAds();
      }
    } catch (e) {
      alert("Network error deleting advertisement.");
    }
  };

  const handleToggleCustomAd = async (adId) => {
    try {
      const res = await fetch(`${API_BASE}/advertisements/${adId}/toggle`, {
        method: "PATCH",
        headers: authHeaders(),
      });
      if (res.ok) fetchAds();
    } catch (e) {
      console.error("Toggle error:", e);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 text-left">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 tracking-wide flex items-center gap-2">
            <span>Advertisement Management</span>
            <span className="text-xs bg-[#780016]/10 text-[#780016] px-2.5 py-0.5 rounded-full font-sans font-bold">
              Dynamic Slider & Promotions
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-1">
            Configure the dynamic homepage advertisement slider, choose eligible catalog products, or publish custom promotional cards.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 rounded-xl font-bold text-xs uppercase tracking-wider shadow-xs transition cursor-pointer"
          >
            <Eye className="w-4 h-4 text-[#780016]" />
            <span>Live Preview</span>
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#780016] hover:bg-[#8B0000] text-white rounded-xl font-bold text-xs uppercase tracking-wider shadow-md hover:shadow-lg transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Advertisement</span>
          </button>
        </div>
      </div>

      {/* Compact Real Stats Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-emerald-700 uppercase">Active</span>
          <p className="text-xl font-black text-emerald-700 mt-0.5">
            {analyticsData?.status_counts?.active ?? ads.filter((a) => (a.effective_status || (a.is_active ? "active" : "paused")) === "active").length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-sky-700 uppercase">Scheduled</span>
          <p className="text-xl font-black text-sky-700 mt-0.5">{analyticsData?.status_counts?.scheduled ?? 0}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-amber-700 uppercase">Paused</span>
          <p className="text-xl font-black text-amber-700 mt-0.5">{analyticsData?.status_counts?.paused ?? 0}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-stone-500 uppercase">Total Ads</span>
          <p className="text-xl font-black text-stone-900 mt-0.5">{analyticsData?.total_ads ?? ads.length}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-stone-500 uppercase">Impressions</span>
          <p className="text-xl font-black text-stone-900 mt-0.5">{(analyticsData?.total_impressions ?? 0).toLocaleString()}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-stone-500 uppercase">Clicks</span>
          <p className="text-xl font-black text-stone-900 mt-0.5">{(analyticsData?.total_clicks ?? 0).toLocaleString()}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs">
          <span className="text-[10px] font-bold text-[#780016] uppercase">CTR</span>
          <p className="text-xl font-black text-[#780016] mt-0.5">{analyticsData?.ctr ?? 0}%</p>
        </div>
      </div>

      {/* Notifications */}
      {success && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* ── INLINE DYNAMIC HOMEPAGE ADVERTISEMENT SLIDER CONTROLS ── */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setShowSliderConfig((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-stone-50 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-[#780016]" />
            <div>
              <span className="text-sm font-bold text-stone-900">Homepage Advertisement Slider Controls</span>
              <span className="ml-2 text-[11px] text-stone-500">
                ({campaign.is_enabled ? "Slider Active" : "Disabled"} • {campaign.display_mode === "fixed" ? "Fixed Mode" : "Auto-Slider"} • {campaign.selected_product_ids?.length || 0} selected products)
              </span>
            </div>
          </div>
          <span className="text-xs font-bold text-[#780016]">{showSliderConfig ? "Collapse ▲" : "Configure Slider ▼"}</span>
        </button>
        {showSliderConfig && (
          <div className="p-5 border-t border-stone-200 space-y-6">
            {campaignLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-7 h-7 text-[#780016] animate-spin" />
              </div>
            ) : (
              <form onSubmit={handleSaveCampaign} className="space-y-6">
              {/* Campaign Master Card */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#8B0000] flex items-center justify-center font-bold">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-stone-900">Campaign Overview & Visibility</h3>
                      <p className="text-xs text-stone-500">Controls whether the continuous dynamic slider is active on the homepage.</p>
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <span className="text-xs font-bold text-stone-700">Slider Status:</span>
                    <input
                      type="checkbox"
                      checked={campaign.is_enabled}
                      onChange={(e) => setCampaign({ ...campaign, is_enabled: e.target.checked })}
                      className="w-5 h-5 accent-[#780016] rounded cursor-pointer"
                    />
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${campaign.is_enabled ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-500"}`}>
                      {campaign.is_enabled ? "Active" : "Disabled"}
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Campaign Title</label>
                    <input
                      type="text"
                      value={campaign.campaign_title}
                      onChange={(e) => setCampaign({ ...campaign, campaign_title: e.target.value })}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium focus:outline-none focus:border-[#780016]"
                      placeholder="e.g. Trending Festive Collection"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Product Inclusion Policy</label>
                    <select
                      value={campaign.mode || "selected"}
                      onChange={(e) => setCampaign({ ...campaign, mode: e.target.value })}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium focus:outline-none focus:border-[#780016]"
                    >
                      <option value="selected">Strict Admin Selection ({campaign.selected_product_ids.length} Active)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Auto-Slide Interval (ms)</label>
                    <input
                      type="number"
                      step="500"
                      min="1500"
                      max="10000"
                      disabled={campaign.display_mode === "fixed"}
                      value={campaign.auto_slide_speed}
                      onChange={(e) => setCampaign({ ...campaign, auto_slide_speed: parseInt(e.target.value) || 3500 })}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium focus:outline-none focus:border-[#780016] disabled:opacity-40"
                    />
                  </div>
                </div>

                {/* Display Mode Selection: Slider Mode vs Fixed / Permanent Mode */}
                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-stone-800 uppercase tracking-wide flex items-center gap-1.5">
                        <Sliders className="w-4 h-4 text-[#780016]" />
                        Advertisement Display Mode
                      </span>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Choose whether to automatically rotate advertisements in a smooth carousel or display a single permanent pinned banner.
                      </p>
                    </div>

                    <div className="flex items-center bg-white p-1 rounded-xl border border-stone-200 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCampaign({ ...campaign, display_mode: "slider" })}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          campaign.display_mode !== "fixed"
                            ? "bg-[#780016] text-white shadow-xs"
                            : "text-stone-600 hover:text-stone-900"
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        Slider Mode
                      </button>
                      <button
                        type="button"
                        onClick={() => setCampaign({ ...campaign, display_mode: "fixed" })}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          campaign.display_mode === "fixed"
                            ? "bg-[#780016] text-white shadow-xs"
                            : "text-stone-600 hover:text-stone-900"
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Fixed Mode
                      </button>
                    </div>
                  </div>

                  {campaign.display_mode === "fixed" ? (
                    <div className="pt-2 border-t border-stone-200">
                      <label className="block font-bold text-stone-700 text-xs mb-1">
                        Select Permanent Pinned Advertisement / Product *
                      </label>
                      <select
                        value={campaign.fixed_ad_id || ""}
                        onChange={(e) => setCampaign({ ...campaign, fixed_ad_id: e.target.value })}
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900 text-xs font-medium focus:outline-none focus:border-[#780016]"
                      >
                        <option value="">— Auto (First Active Product) —</option>
                        <optgroup label="Catalog Products">
                          {catalogProducts.map((p) => (
                            <option key={p.id || p._id} value={p.id || p._id}>
                              [Product] {p.name} — ₹{p.price} ({p.category || "Ethnic"})
                            </option>
                          ))}
                        </optgroup>
                        {ads.length > 0 && (
                          <optgroup label="Custom Graphic Ads">
                            {ads.map((ad) => (
                              <option key={ad.id} value={ad.id}>
                                [Custom Ad] {ad.title} ({ad.badge || "SPECIAL"})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      <p className="text-[11px] text-stone-400 mt-1">
                        In Fixed Mode, this single advertisement will remain permanently showcased on the homepage without auto-rotation.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pt-1 text-[11px] text-stone-500">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Slider Mode rotates active advertisements automatically, pauses on mouse hover, and includes manual arrow controls.</span>
                    </div>
                  )}
                </div>

                {/* Filter Criteria */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Category Filter</label>
                    <select
                      value={campaign.category_filter}
                      onChange={(e) => setCampaign({ ...campaign, category_filter: e.target.value })}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium"
                    >
                      <option value="all">All Categories</option>
                      {categories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Deal / Offer Filter</label>
                    <select
                      value={campaign.deal_type_filter}
                      onChange={(e) => setCampaign({ ...campaign, deal_type_filter: e.target.value })}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium"
                    >
                      <option value="all">All Offers & Standard</option>
                      <option value="bogo">Buy 1 Get 1 Free (BOGO) Only</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Price Range (₹ Min / Max)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        placeholder="Min ₹"
                        value={campaign.min_price}
                        onChange={(e) => setCampaign({ ...campaign, min_price: e.target.value })}
                        className="w-1/2 bg-stone-50 border border-stone-300 rounded-xl px-2 py-2 text-stone-900 text-xs"
                      />
                      <span className="text-stone-400">-</span>
                      <input
                        type="number"
                        placeholder="Max ₹"
                        value={campaign.max_price}
                        onChange={(e) => setCampaign({ ...campaign, max_price: e.target.value })}
                        className="w-1/2 bg-stone-50 border border-stone-300 rounded-xl px-2 py-2 text-stone-900 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Stock Availability</label>
                    <label className="flex items-center gap-2 mt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={campaign.only_in_stock}
                        onChange={(e) => setCampaign({ ...campaign, only_in_stock: e.target.checked })}
                        className="w-4 h-4 accent-[#780016] rounded"
                      />
                      <span className="text-stone-700 font-medium">Only Show In-Stock Items</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end pt-3 border-t border-stone-100">
                  <button
                    type="submit"
                    disabled={campaignSaving}
                    className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#780016] hover:bg-[#8B0000] text-white rounded-xl font-bold text-xs uppercase tracking-wider shadow-md transition cursor-pointer disabled:opacity-50"
                  >
                    {campaignSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save Campaign Configuration
                  </button>
                </div>
              </div>

              {/* Product Picker & Selection Table */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
                  <div>
                    <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                      <Package className="w-4 h-4 text-[#780016]" />
                      Eligible Catalog Products ({filteredCatalog.length} Matching)
                    </h3>
                    <p className="text-xs text-stone-500">
                      {campaign.mode === "all_eligible"
                        ? "Currently in 'All Eligible' mode: all active matching products appear automatically."
                        : `Custom Selection active: ${campaign.selected_product_ids.length} products manually pinned.`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold transition flex items-center gap-1.5"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      Select All Filtered
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold transition flex items-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Clear Selection
                    </button>
                  </div>
                </div>

                {/* Filter Toolbar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search product name..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl pl-9 pr-3 py-2 text-stone-900 font-medium"
                    />
                  </div>

                  <select
                    value={productCategoryFilter}
                    onChange={(e) => setProductCategoryFilter(e.target.value)}
                    className="bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium"
                  >
                    <option value="all">Category: All</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  <select
                    value={productDealFilter}
                    onChange={(e) => setProductDealFilter(e.target.value)}
                    className="bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium"
                  >
                    <option value="all">Offer: All Types</option>
                    <option value="bogo">Buy 1 Get 1 Free (BOGO)</option>
                  </select>
                </div>

                {/* Products Table */}
                <div className="overflow-x-auto border border-stone-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-stone-50 text-stone-700 font-bold border-b border-stone-200">
                      <tr>
                        <th className="py-2.5 px-4 w-12 text-center">Pin</th>
                        <th className="py-2.5 px-4">Product Details</th>
                        <th className="py-2.5 px-4">Category</th>
                        <th className="py-2.5 px-4">Price</th>
                        <th className="py-2.5 px-4">Deal Tag</th>
                        <th className="py-2.5 px-4">Stock Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-stone-800">
                      {filteredCatalog.map((prod) => {
                        const pid = String(prod.id || prod._id);
                        const isSelected = campaign.selected_product_ids.includes(pid);
                        const img = prod.images?.[0] || prod.image || "/placeholder.png";
                        const inStock = (prod.stock || 0) > 0 || (prod.sizes && prod.sizes.length > 0);

                        return (
                          <tr
                            key={pid}
                            className={`hover:bg-stone-50 transition cursor-pointer ${isSelected ? "bg-amber-50/50" : ""}`}
                            onClick={() => handleToggleProductSelection(pid)}
                          >
                            <td className="py-3 px-4 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}} // handled by row onClick
                                className="w-4 h-4 accent-[#780016] rounded cursor-pointer"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <img
                                  src={resolveImageUrl(img, "")}
                                  alt={prod.name}
                                  className="w-10 h-10 object-cover rounded-lg border border-stone-200"
                                />
                                <div>
                                  <div className="font-bold text-stone-900 line-clamp-1">{prod.name}</div>
                                  <div className="text-[10px] text-stone-400 font-mono">ID: {pid.slice(-8)}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-stone-600 font-medium">
                              {prod.category || "Ethnic"}
                            </td>
                            <td className="py-3 px-4 font-mono font-bold text-stone-900">
                              ₹{Number(prod.price || 0).toLocaleString("en-IN")}
                              {prod.original_price && prod.original_price > prod.price && (
                                <span className="ml-1.5 text-[10px] text-stone-400 line-through">
                                  ₹{Number(prod.original_price).toLocaleString("en-IN")}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {prod.deal_type === "bogo" ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                                  BOGO FREE
                                </span>
                              ) : (
                                <span className="text-stone-400 text-[11px]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {inStock ? (
                                <span className="text-emerald-700 font-bold flex items-center gap-1">
                                  In Stock
                                </span>
                              ) : (
                                <span className="text-red-600 font-bold">Out of Stock</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </form>
          )}
          </div>
        )}
      </div>

      {/* ── EXISTING ADVERTISEMENT LIST (SINGLE PAGE) ── */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {["all", "active", "scheduled", "paused", "expired"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setAdStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition cursor-pointer ${
                  adStatusFilter === st
                    ? "bg-[#780016] text-white shadow-xs"
                    : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-50"
                }`}
              >
                {st === "all" ? `All (${ads.length})` : st}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={adSearch}
              onChange={(e) => setAdSearch(e.target.value)}
              placeholder="Search advertisements..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#780016]"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 text-[#780016] animate-spin" />
          </div>
        ) : ads.length === 0 ? (
          <div className="text-center py-16 bg-white border border-dashed border-stone-300 rounded-2xl p-8 space-y-3">
            <p className="text-stone-600 font-medium text-sm">
              No advertisements created yet.
            </p>
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#780016] text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create Advertisement
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ads
              .filter((ad) => {
                const eff = ad.effective_status || (ad.is_active ? "active" : "paused");
                if (adStatusFilter !== "all" && eff !== adStatusFilter) return false;
                if (adSearch.trim()) {
                  const q = adSearch.toLowerCase();
                  return (
                    (ad.name || "").toLowerCase().includes(q) ||
                    (ad.title || "").toLowerCase().includes(q) ||
                    (ad.advertiser_name || "").toLowerCase().includes(q)
                  );
                }
                return true;
              })
              .map((ad, idx) => {
                const effStatus = ad.effective_status || (ad.is_active ? "active" : "paused");
                return (
                  <div
                    key={ad.id}
                    className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition flex flex-col justify-between"
                  >
                    <div className="relative h-40 bg-stone-900">
                      {ad.image ? (
                        <img
                          src={resolveImageUrl(ad.image, "", ad.updated_at)}
                          alt={ad.title || ad.name || "Advertisement"}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-stone-400 px-4 text-center">
                          {ad.ad_source === "product"
                            ? `Product Ad (${ad.product_ids?.length || 0} catalog items)`
                            : ad.title || "Text / Video Ad"}
                        </div>
                      )}
                      <div className="absolute top-2 left-2 flex items-center gap-1 flex-wrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#780016] text-white">
                          {ad.ad_source === "product" ? `Catalog (${ad.product_ids?.length || 0})` : ad.badge || "External"}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/75 text-white uppercase">
                          {effStatus}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-serif font-bold text-stone-900 text-sm line-clamp-1">
                          {ad.name || ad.title || ad.products?.[0]?.name || "Untitled Advertisement"}
                        </h4>
                        <span className="text-[10px] font-mono text-stone-400 shrink-0">{ad.placement}</span>
                      </div>
                      {(ad.subtitle || ad.products?.[0]?.category) && (
                        <p className="text-xs text-stone-500 line-clamp-2">{ad.subtitle || ad.products?.[0]?.category}</p>
                      )}
                      {(() => {
                        const displayPrice = Number(ad.price ?? ad.products?.[0]?.price ?? 0);
                        const displayOrig = Number(ad.original_price ?? ad.products?.[0]?.original_price ?? 0);
                        if (displayPrice <= 0) return null;
                        return (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-[#780016]">
                              ₹{displayPrice.toLocaleString("en-IN")}
                            </span>
                            {displayOrig > displayPrice && (
                              <span className="font-mono text-stone-400 line-through text-[11px]">
                                ₹{displayOrig.toLocaleString("en-IN")}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      <div className="flex items-center justify-between text-[11px] text-stone-500">
                        <span>{ad.impressions || 0} views • {ad.clicks || 0} clicks</span>
                        <span className="font-mono font-bold text-[#780016]">
                          {ad.impressions > 0 ? `${((ad.clicks / ad.impressions) * 100).toFixed(1)}%` : "0%"} CTR
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-stone-100 gap-1 flex-wrap">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStatusChange(ad.id, effStatus === "active" ? "paused" : "active")}
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg cursor-pointer ${
                              effStatus === "active" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {effStatus === "active" ? "Pause" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(ad.id, "archived")}
                            className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-stone-100 text-stone-600 hover:bg-stone-200 cursor-pointer"
                          >
                            Archive
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => { setPreviewSlideIdx(0); setShowPreviewModal(true); }}
                            title="Preview"
                            className="p-1.5 rounded-lg border border-stone-200 hover:border-[#780016] text-stone-600 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReorderCustomAd(idx, -1)}
                            disabled={idx === 0}
                            title="Move Earlier"
                            className="p-1.5 rounded-lg border border-stone-200 hover:border-stone-400 text-stone-600 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(ad)}
                            title="Edit"
                            className="p-1.5 rounded-lg border border-stone-200 hover:border-[#780016] text-stone-600 hover:text-[#780016] cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomAd(ad.id)}
                            title="Delete"
                            className="p-1.5 rounded-lg border border-stone-200 hover:border-red-600 text-stone-600 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Modal for Creating / Editing Unified Advertisement */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-stone-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h3 className="text-base font-bold text-stone-900">
                {editingAd ? "Edit Advertisement" : "Create Advertisement"}
              </h3>
              <button onClick={closeModal} className="p-1 text-stone-400 hover:text-stone-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomAd} className="mt-4 space-y-3.5 text-xs">
              {/* Advertisement Source Selector: External vs Internal Product-Based */}
              <div className="bg-stone-50 p-3 rounded-xl border border-stone-200">
                <label className="block font-bold text-stone-700 mb-2">Advertisement Source</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, ad_source: "external" })}
                    className={`px-3 py-2 rounded-xl font-bold border text-left transition cursor-pointer ${
                      (formData.ad_source || "external") === "external"
                        ? "bg-[#780016] text-white border-[#780016]"
                        : "bg-white text-stone-700 border-stone-300"
                    }`}
                  >
                    External Company / Brand Ad
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, ad_source: "product" })}
                    className={`px-3 py-2 rounded-xl font-bold border text-left transition cursor-pointer ${
                      formData.ad_source === "product"
                        ? "bg-[#780016] text-white border-[#780016]"
                        : "bg-white text-stone-700 border-stone-300"
                    }`}
                  >
                    Internal Product-Based Ad
                  </button>
                </div>
              </div>

              {formData.ad_source === "product" && (
                <div className="bg-amber-50/50 p-3 rounded-xl border border-amber-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="font-bold text-stone-800 block">
                        Select Products From Live Catalog ({formData.product_ids?.length || 0} selected)
                      </label>
                      <span className="text-[10px] text-emerald-700 font-medium">
                        Auto-fetches primary images &amp; syncs selected products into Homepage Slider (no duplicates).
                      </span>
                    </div>
                    <input
                      type="text"
                      value={adProductSearch}
                      onChange={(e) => setAdProductSearch(e.target.value)}
                      placeholder="Search catalog..."
                      className="bg-white border border-stone-300 rounded-lg px-2.5 py-1 text-xs w-44"
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-stone-200 bg-white rounded-xl border border-stone-200">
                    {catalogProducts
                      .filter((p) => !adProductSearch.trim() || (p.name || "").toLowerCase().includes(adProductSearch.toLowerCase()))
                      .map((p) => {
                        const pid = String(p.id || p._id);
                        const checked = (formData.product_ids || []).includes(pid);
                        const sizes = Array.isArray(p.sizes) ? p.sizes : [];
                        const primaryImg = p.images?.[0] || p.image || "";
                        const inStock = (p.stock || 0) > 0 || sizes.length > 0;
                        const hasDiscount = p.original_price && p.original_price > p.price;
                        return (
                          <div key={pid} className="p-2 flex flex-col gap-1.5">
                            <label className="flex items-center gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const prev = formData.product_ids || [];
                                  const next = checked ? prev.filter((id) => id !== pid) : [...prev, pid];
                                  const prevFirst = catalogProducts.find((cp) => String(cp.id || cp._id) === prev[0]);
                                  const firstProd = catalogProducts.find((cp) => String(cp.id || cp._id) === next[0]);
                                  const autoImg = firstProd ? (firstProd.images?.[0] || firstProd.image || "") : "";
                                  const autoLink = next[0] ? `/product/${next[0]}` : "/category/sale";
                                  const autoTitle = firstProd ? (firstProd.name || "") : "";
                                  const autoSub = firstProd
                                    ? ([firstProd.category, firstProd.fabric, firstProd.deal_text].filter(Boolean).join(" • ") || firstProd.short_description || "")
                                    : "";
                                  const firstPrice = firstProd ? Number(firstProd.price || 0) : 0;
                                  const firstOrig = firstProd ? Number(firstProd.original_price || 0) : 0;
                                  const discPct = firstOrig > firstPrice && firstPrice > 0
                                    ? Math.round(((firstOrig - firstPrice) / firstOrig) * 100)
                                    : 0;
                                  const autoBadge = firstProd
                                    ? (firstProd.deal_type === "bogo"
                                        ? "BUY 1 GET 1 FREE"
                                        : discPct > 0
                                        ? `${discPct}% OFF`
                                        : "FEATURED")
                                    : "SPECIAL DEAL";
                                  setFormData((fd) => {
                                    const shouldSyncTitle = !fd.title || (prevFirst && fd.title === prevFirst.name) || next.length === 0;
                                    const prevAutoSub = prevFirst
                                      ? ([prevFirst.category, prevFirst.fabric, prevFirst.deal_text].filter(Boolean).join(" • ") || prevFirst.short_description || "")
                                      : "";
                                    const shouldSyncSub = !fd.subtitle || fd.subtitle === prevAutoSub || next.length === 0;
                                    const shouldSyncImg = !fd.image || (prevFirst && fd.image === (prevFirst.images?.[0] || prevFirst.image || "")) || next.length === 0;
                                    const shouldSyncPrice = fd.price === "" || fd.price === null || fd.price === undefined || (prevFirst && Number(fd.price) === Number(prevFirst.price || 0)) || next.length === 0;
                                    const shouldSyncOrig = fd.original_price === "" || fd.original_price === null || fd.original_price === undefined || (prevFirst && Number(fd.original_price) === Number(prevFirst.original_price || 0)) || next.length === 0;
                                    return {
                                      ...fd,
                                      product_ids: next,
                                      title: shouldSyncTitle ? autoTitle : fd.title,
                                      subtitle: shouldSyncSub ? autoSub : fd.subtitle,
                                      badge: firstProd && (!fd.badge || fd.badge === "SPECIAL DEAL" || fd.badge === "FEATURED") ? autoBadge : fd.badge,
                                      price: shouldSyncPrice ? (firstProd ? (firstProd.price ?? "") : "") : fd.price,
                                      original_price: shouldSyncOrig ? (firstProd ? (firstProd.original_price ?? "") : "") : fd.original_price,
                                      image: shouldSyncImg ? autoImg : fd.image,
                                      link: !fd.link || fd.link === "/category/sale" || fd.link.startsWith("/product/") ? autoLink : fd.link,
                                    };
                                  });
                                }}
                                className="accent-[#780016]"
                              />
                              {primaryImg ? (
                                <img
                                  src={resolveImageUrl(primaryImg, "", p.updated_at)}
                                  alt={p.name}
                                  className="w-9 h-9 rounded object-cover border border-stone-200 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded bg-stone-100 border border-stone-200 flex items-center justify-center text-[9px] text-stone-400 shrink-0">
                                  No img
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <div className="font-semibold text-stone-900 line-clamp-1">{p.name}</div>
                                <div className="text-[10px] text-stone-500 flex items-center gap-2">
                                  <span className="font-mono">SKU: {p.sku || pid.slice(-8)}</span>
                                  <span className={inStock ? "text-emerald-700 font-semibold" : "text-red-600 font-semibold"}>
                                    {inStock ? "In Stock" : "Out of Stock"}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-mono font-bold text-[#780016]">₹{Number(p.price || 0).toLocaleString("en-IN")}</div>
                                {hasDiscount && (
                                  <div className="text-[10px] text-stone-400 line-through">₹{Number(p.original_price).toLocaleString("en-IN")}</div>
                                )}
                              </div>
                            </label>
                            {checked && Array.isArray(p.images) && p.images.length > 1 && (
                              <div className="pl-7 flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] text-stone-500 font-semibold">Gallery:</span>
                                {p.images.slice(0, 5).map((gImg, gIdx) => (
                                  <button
                                    key={gIdx}
                                    type="button"
                                    onClick={() => setFormData((fd) => ({ ...fd, image: gImg }))}
                                    className={`w-7 h-7 rounded overflow-hidden border cursor-pointer ${
                                      formData.image === gImg ? "border-[#780016] ring-1 ring-[#780016]" : "border-stone-200"
                                    }`}
                                    title="Use as primary ad image"
                                  >
                                    <img src={resolveImageUrl(gImg, "", p.updated_at)} alt="" className="w-full h-full object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                            {checked && sizes.length > 0 && (
                              <div className="pl-7 flex flex-wrap gap-1.5">
                                {sizes.map((sz, sIdx) => {
                                  const vid = String(sz?.id || sz?.sku || sz?.size || sIdx);
                                  const vKey = `${pid}:${vid}`;
                                  const vChecked = (formData.variant_ids || []).includes(vKey);
                                  return (
                                    <label key={vKey} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 text-[10px] cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={vChecked}
                                        onChange={() => {
                                          const prevV = formData.variant_ids || [];
                                          const nextV = vChecked ? prevV.filter((v) => v !== vKey) : [...prevV, vKey];
                                          setFormData({ ...formData, variant_ids: nextV });
                                        }}
                                        className="accent-[#780016]"
                                      />
                                      <span>{sz?.size || sz?.label || vid}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>

                  {/* Live Multi-Card Product Advertisement Preview */}
                  {(formData.product_ids || []).length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold text-stone-700">
                        Live Slider Preview ({formData.product_ids.length} product {formData.product_ids.length === 1 ? "card" : "cards"}):
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {(formData.product_ids || []).map((selId, cIdx) => {
                          const sp = catalogProducts.find((cp) => String(cp.id || cp._id) === selId);
                          if (!sp) return null;
                          const cImg = sp.images?.[0] || sp.image || "";
                          const discPct = sp.original_price && sp.original_price > sp.price
                            ? Math.round(((sp.original_price - sp.price) / sp.original_price) * 100)
                            : 0;
                          return (
                            <div key={selId} className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-2xs">
                              <div className="relative h-24 bg-stone-100">
                                {cImg ? (
                                  <img
                                    src={resolveImageUrl(cImg, "", sp.updated_at)}
                                    alt={sp.name}
                                    className="w-full h-full object-cover object-top"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-[10px] text-stone-400">No image</div>
                                )}
                                {discPct > 0 && (
                                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#780016] text-white text-[9px] font-bold">
                                    {discPct}% OFF
                                  </span>
                                )}
                                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px]">
                                  Card {cIdx + 1}
                                </span>
                              </div>
                              <div className="p-2">
                                <div className="font-bold text-stone-900 text-[11px] line-clamp-1">{sp.name}</div>
                                <div className="text-[11px] font-mono font-bold text-[#780016]">
                                  ₹{Number(sp.price || 0).toLocaleString("en-IN")}
                                </div>
                                <div className="text-[9px] text-stone-400 truncate">/product/{selId}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Advertisement Type</label>
                  <select
                    value={formData.advertisement_type || "image_text"}
                    onChange={(e) => setFormData({ ...formData, advertisement_type: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-semibold"
                  >
                    <option value="image">Image Only Advertisement</option>
                    <option value="video">Video Only Advertisement</option>
                    <option value="text">Text Only Advertisement</option>
                    <option value="image_text">Image + Text Advertisement</option>
                    <option value="video_text">Video + Text Advertisement</option>
                    <option value="external">Third-Party / External Sponsored Ad</option>
                    <option value="custom_creative">Custom Promotional Creative (Full Graphic)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Placement</label>
                  <select
                    value={formData.placement || "below_hero"}
                    onChange={(e) => setFormData({ ...formData, placement: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-semibold"
                  >
                    <option value="below_hero">Below Hero Slider</option>
                    <option value="homepage_slider">Homepage Advertisement Slider</option>
                    <option value="between_sections">Between Homepage Sections</option>
                    <option value="category_page">Category Page</option>
                    <option value="product_listing">Product Listing Page</option>
                    <option value="product_detail">Product Detail Page</option>
                    <option value="landing_page">Promotional Landing Page</option>
                    <option value="hero">Homepage Hero Area (Explicit Override)</option>
                    <option value="custom">Custom Advertisement Section</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Advertisement Name / Internal Label</label>
                  <input
                    type="text"
                    value={formData.name || ""}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                    placeholder="e.g. Festive Video Banner"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Status</label>
                  <select
                    value={formData.status || "active"}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value, is_active: e.target.value === "active" })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-semibold"
                  >
                    <option value="active">Active (Publish)</option>
                    <option value="draft">Draft</option>
                    <option value="paused">Paused</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              {formData.advertisement_type !== "text" && formData.advertisement_type !== "video" && (
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Desktop Image URL</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.image || ""}
                      onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                      className="flex-1 bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      placeholder="https://... or /api/uploads/..."
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-2 border border-stone-300 rounded-xl hover:bg-stone-50 font-bold"
                    >
                      {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload(e, "image")}
                      className="hidden"
                    />
                  </div>
                </div>
              )}

              {(formData.advertisement_type === "video" || formData.advertisement_type === "video_text") && (
                <div className="space-y-2 bg-stone-50 p-3 rounded-xl border border-stone-200">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Video URL (MP4/WebM)</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={formData.video_url || ""}
                        onChange={(e) => setFormData({ ...formData, video_url: e.target.value })}
                        className="flex-1 bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                        placeholder="/api/uploads/promo.mp4"
                      />
                      <label className="px-3 py-2 border border-stone-300 bg-white rounded-xl hover:bg-stone-100 font-bold cursor-pointer flex items-center">
                        <Upload className="w-3.5 h-3.5" />
                        <input type="file" accept="video/mp4,video/webm" onChange={(e) => handleImageUpload(e, "video_url")} className="hidden" />
                      </label>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={formData.autoplay !== false} onChange={(e) => setFormData({ ...formData, autoplay: e.target.checked })} /> Autoplay (Muted)</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={formData.loop !== false} onChange={(e) => setFormData({ ...formData, loop: e.target.checked })} /> Loop</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={Boolean(formData.controls)} onChange={(e) => setFormData({ ...formData, controls: e.target.checked })} /> Show Controls</label>
                  </div>
                </div>
              )}

              {formData.advertisement_type === "external" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-amber-50/70 p-3 rounded-xl border border-amber-200">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">Advertiser / Brand Name</label>
                    <input type="text" value={formData.advertiser_name || ""} onChange={(e) => setFormData({ ...formData, advertiser_name: e.target.value })} className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2" placeholder="Partner Brand" />
                  </div>
                  <div className="flex items-center gap-4 pt-5">
                    <label className="flex items-center gap-1.5 font-bold"><input type="checkbox" checked={Boolean(formData.is_sponsored)} onChange={(e) => setFormData({ ...formData, is_sponsored: e.target.checked })} /> Sponsored Label</label>
                    <label className="flex items-center gap-1.5 font-bold"><input type="checkbox" checked={Boolean(formData.open_in_new_tab)} onChange={(e) => setFormData({ ...formData, open_in_new_tab: e.target.checked })} /> Open New Tab</label>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-stone-700 mb-1">Mobile Banner Image URL (Optional)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formData.mobile_image || ""}
                    onChange={(e) => setFormData({ ...formData, mobile_image: e.target.value })}
                    className="flex-1 bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                    placeholder="Optional mobile-aspect image URL"
                  />
                  <label className="px-3 py-2 border border-stone-300 rounded-xl hover:bg-stone-50 font-bold cursor-pointer flex items-center">
                    {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload(e, "mobile_image")}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Title {formData.ad_source === "product" || ["image", "video", "custom_creative"].includes(formData.advertisement_type) ? "(Optional — auto-filled from selected product)" : ""}
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-medium"
                  placeholder={formData.ad_source === "product" ? "Auto-filled from selected product (editable)" : "Optional heading"}
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Subtitle / Details</label>
                <input
                  type="text"
                  value={formData.subtitle}
                  onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  placeholder={formData.ad_source === "product" ? "Auto-filled product category & details (editable)" : "Optional subtitle or offer details"}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Sale / Display Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.price ?? ""}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-mono"
                    placeholder="Auto from product (editable)"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Original / MRP Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.original_price ?? ""}
                    onChange={(e) => setFormData({ ...formData, original_price: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-mono"
                    placeholder="Auto MRP (editable)"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Badge Text</label>
                  <input
                    type="text"
                    value={formData.badge}
                    onChange={(e) => setFormData({ ...formData, badge: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">CTA Button Text</label>
                  <input
                    type="text"
                    value={formData.cta_text || "Shop Now"}
                    onChange={(e) => setFormData({ ...formData, cta_text: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                    placeholder="Shop Now"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Target Link</label>
                  <input
                    type="text"
                    value={formData.link}
                    onChange={(e) => setFormData({ ...formData, link: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Display Order</label>
                  <input
                    type="number"
                    value={formData.order ?? 0}
                    onChange={(e) => setFormData({ ...formData, order: Number(e.target.value) || 0 })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Start Date (Optional)</label>
                  <input
                    type="date"
                    value={formData.start_date || ""}
                    onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">End Date (Optional)</label>
                  <input
                    type="date"
                    value={formData.end_date || ""}
                    onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 border border-stone-300 rounded-xl text-stone-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[#780016] text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save Card
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── LIVE PREVIEW MODAL (Desktop & Mobile View) ── */}
      {showPreviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setShowPreviewModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#780016]/10 text-[#780016] flex items-center justify-center font-bold">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">
                    Storefront Live Preview
                  </h3>
                  <p className="text-xs text-stone-500">
                    Mode:{" "}
                    <strong className="text-stone-800 uppercase">
                      {campaign.display_mode === "fixed" ? "Fixed / Permanent" : "Interactive Slider"}
                    </strong>{" "}
                    • Campaign: {campaign.campaign_title}
                  </p>
                </div>
              </div>

              {/* Device Toggle: Desktop vs Mobile */}
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("desktop")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      previewDevice === "desktop"
                        ? "bg-white text-stone-800 shadow-xs"
                        : "text-stone-500 hover:text-stone-800"
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Desktop View
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("mobile")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      previewDevice === "mobile"
                        ? "bg-white text-stone-800 shadow-xs"
                        : "text-stone-500 hover:text-stone-800"
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Mobile View
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  className="p-1.5 text-stone-400 hover:text-stone-600 rounded-lg hover:bg-stone-100 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Preview Viewport Container */}
            <div className="flex-1 overflow-y-auto py-6 flex items-center justify-center bg-stone-100/60 rounded-xl my-4 p-4 border border-stone-200">
              {/* Preview Content Frame */}
              <div
                className={`transition-all duration-300 ${
                  previewDevice === "desktop"
                    ? "w-full max-w-3xl"
                    : "w-[360px] bg-white p-3 rounded-3xl border-4 border-stone-800 shadow-2xl"
                }`}
              >
                {previewDevice === "mobile" && (
                  <div className="w-20 h-1 bg-stone-800 rounded-full mx-auto mb-3" />
                )}

                {/* ── Fixed Mode Preview ── */}
                {campaign.display_mode === "fixed" ? (
                  <div>
                    {(() => {
                      const chosenItem =
                        catalogProducts.find((p) => (p.id || p._id) === campaign.fixed_ad_id) ||
                        ads.find((a) => a.id === campaign.fixed_ad_id) ||
                        catalogProducts[0] ||
                        ads[0];

                      const img =
                        (previewDevice === "mobile" ? chosenItem?.mobile_image : null) ||
                        chosenItem?.image ||
                        chosenItem?.images?.[0] ||
                        "";
                      const title =
                        chosenItem?.title || chosenItem?.name || "Boutique Collection";
                      const price = chosenItem?.price;
                      const badge =
                        chosenItem?.badge ||
                        (chosenItem?.deal_type === "bogo" ? "BUY 1 GET 1 FREE" : "SPECIAL DEAL");

                      return (
                        <div className="relative w-full h-[150px] sm:h-[180px] rounded-2xl overflow-hidden shadow-md bg-stone-900 border border-stone-300">
                          {img && (
                            <img
                              src={resolveImageUrl(img, "")}
                              alt={title}
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/20" />
                          <div className="absolute inset-0 p-4 flex flex-col justify-between text-white">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase bg-[#8B0000] border border-white/20">
                                <Sparkles className="w-2.5 h-2.5" />
                                {badge}
                              </span>
                              <span className="text-xs text-white/90 font-medium flex items-center gap-1">
                                Shop Now <ArrowRight className="w-3.5 h-3.5" />
                              </span>
                            </div>

                            <div>
                              <h4 className="text-base sm:text-lg font-bold font-serif line-clamp-1">
                                {title}
                              </h4>
                              <div className="flex items-center gap-2.5 mt-0.5">
                                {Number(price) > 0 && (
                                  <span className="text-sm font-bold text-amber-300 font-mono">
                                    ₹{Number(price).toLocaleString("en-IN")}
                                  </span>
                                )}
                                {Number(chosenItem?.original_price) > Number(price) && (
                                  <span className="text-xs text-stone-300 line-through font-mono">
                                    ₹{Number(chosenItem.original_price).toLocaleString("en-IN")}
                                  </span>
                                )}
                                {chosenItem?.subtitle && (
                                  <span className="text-xs text-stone-300 line-clamp-1">
                                    • {chosenItem.subtitle}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  /* ── Slider Mode Preview ── */
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-2xl bg-stone-900 h-[150px] sm:h-[180px] shadow-md border border-stone-300">
                      {(() => {
                        const items =
                          filteredCatalog.length > 0 ? filteredCatalog : catalogProducts;
                        const curr =
                          items[previewSlideIdx % (items.length || 1)] || {};
                        const img =
                          (previewDevice === "mobile" ? curr.mobile_image : null) ||
                          curr.image ||
                          curr.images?.[0] ||
                          "";
                        const title = curr.name || curr.title || "Festive Kurti Style";
                        const price = curr.price;
                        const badge =
                          curr.badge || (curr.deal_type === "bogo" ? "BUY 1 GET 1 FREE" : "FEATURED");

                        return (
                          <>
                            {img && (
                              <img
                                src={resolveImageUrl(img, "")}
                                alt={title}
                                className="absolute inset-0 w-full h-full object-cover transition-all duration-500"
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/20" />
                            <div className="absolute inset-0 p-4 flex flex-col justify-between text-white">
                              <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase bg-[#8B0000] border border-white/20">
                                  <Sparkles className="w-2.5 h-2.5" />
                                  {badge}
                                </span>
                                <span className="text-xs text-white/90 font-medium flex items-center gap-1">
                                  Shop Now <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                              </div>

                              <div>
                                <h4 className="text-base sm:text-lg font-bold font-serif line-clamp-1">
                                  {title}
                                </h4>
                                <div className="flex items-center gap-2.5 mt-0.5">
                                  {Number(price) > 0 && (
                                    <span className="text-sm font-bold text-amber-300 font-mono">
                                      ₹{Number(price).toLocaleString("en-IN")}
                                    </span>
                                  )}
                                  {Number(curr.original_price) > Number(price) && (
                                    <span className="text-xs text-stone-300 line-through font-mono">
                                      ₹{Number(curr.original_price).toLocaleString("en-IN")}
                                    </span>
                                  )}
                                  {curr.subtitle && (
                                    <span className="text-xs text-stone-300 line-clamp-1">
                                      • {curr.subtitle}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </>
                        );
                      })()}

                      {/* Slider Navigation Arrows in Preview */}
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSlideIdx((prev) => Math.max(0, prev - 1))
                        }
                        className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-stone-800 flex items-center justify-center shadow transition"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewSlideIdx((prev) => prev + 1)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-stone-800 flex items-center justify-center shadow transition"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-center text-[11px] text-stone-500">
                      Slides rotating at interval of{" "}
                      <strong>{campaign.auto_slide_speed}ms</strong>. Pauses on user mouse hover.
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-stone-200">
              <span className="text-xs text-stone-500">
                Preview matches storefront styles at{" "}
                <code className="text-stone-700 font-mono">https://naripehnawa.com/</code>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  className="px-4 py-2 border border-stone-300 rounded-xl text-stone-700 font-bold text-xs"
                >
                  Close Preview
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    handleSaveCampaign(e);
                    setShowPreviewModal(false);
                  }}
                  className="px-5 py-2 bg-[#780016] hover:bg-[#8B0000] text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm"
                >
                  <Save className="w-3.5 h-3.5" /> Save &amp; Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdvertisementManagement;
