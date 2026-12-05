import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { formatIndianDate, formatIndianDateTime } from "../utils/dateTime";
import {
  Store,
  Users,
  Search,
  Filter,
  Eye,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  MessageSquare,
  ShieldCheck,
  PackageCheck,
  CreditCard,
  Send,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  FileText,
  User,
  MapPin,
  FolderPlus,
  Warehouse,
  CheckCircle,
  LayoutGrid,
  Table as TableIcon,
  Plus,
  Trash2,
  Edit2,
  Building2,
  Phone,
  Mail,
  Calendar,
  X,
} from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const getAdminToken = () => {
  try {
    return localStorage.getItem("neel_token") || localStorage.getItem("token") || "";
  } catch {
    return "";
  }
};

const adminFetch = async (endpoint, options = {}) => {
  const token = getAdminToken();
  const headers = {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(options.body);
  }

  const res = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || "Admin request failed");
  }
  return data;
};

const Sellers = () => {
  const [activeTab, setActiveTab] = useState("sellers"); // "sellers" | "inquiries" | "products"

  // Sellers state
  const [sellers, setSellers] = useState([]);
  const [loadingSellers, setLoadingSellers] = useState(true);
  const [sellerSearch, setSellerSearch] = useState("");
  const [kycFilter, setKycFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [partnerTypeFilter, setPartnerTypeFilter] = useState("all"); // "all" | "seller" | "vendor"
  const [sellerViewMode, setSellerViewMode] = useState("table"); // "table" | "card"

  // Add / Edit Seller Modal State
  const [showAddPartnerModal, setShowAddPartnerModal] = useState(false);
  const [editingPartner, setEditingPartner] = useState(null);
  const [partnerSubmitting, setPartnerSubmitting] = useState(false);
  const [partnerFormError, setPartnerFormError] = useState("");
  const [partnerFormData, setPartnerFormData] = useState({
    name: "",
    shop_name: "",
    email: "",
    phone: "",
    partner_type: "seller",
    city: "",
    state: "Uttar Pradesh",
    address: "",
    pincode: "",
    gstin: "",
    pan: "",
    status: "active",
    kyc_status: "approved",
    pickup_location: "Home",
  });

  // Delete Confirmation State
  const [deleteTargetPartner, setDeleteTargetPartner] = useState(null);
  const [deletingPartner, setDeletingPartner] = useState(false);

  // Inquiries state
  const [inquiries, setInquiries] = useState([]);
  const [loadingInquiries, setLoadingInquiries] = useState(true);
  const [inquiryStatusFilter, setInquiryStatusFilter] = useState("all");
  const [inquiryCategoryFilter, setInquiryCategoryFilter] = useState("all");

  // Seller Products for Approval state
  const [sellerProducts, setSellerProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productApprovalFilter, setProductApprovalFilter] = useState("all");

  // Marketplace & Commission Settings state
  const [marketplaceConfig, setMarketplaceConfig] = useState({
    global_commission_rate: 10,
    settlement_days: 7,
    min_payout: 500,
    shipping_fee_default: 50,
    rto_fee_default: 35,
    handling_fee_default: 10,
  });
  const [savingConfig, setSavingConfig] = useState(false);

  // Change Requests state (Admin Comparison & Approval Workflow)
  const [changeRequests, setChangeRequests] = useState([]);
  const [loadingChangeRequests, setLoadingChangeRequests] = useState(false);
  const [changeRequestStatusFilter, setChangeRequestStatusFilter] = useState("all");
  const [changeRequestCategoryFilter, setChangeRequestCategoryFilter] = useState("all");
  const [changeRequestSearch, setChangeRequestSearch] = useState("");
  const [selectedChangeRequest, setSelectedChangeRequest] = useState(null);
  const [changeRequestActionLoading, setChangeRequestActionLoading] = useState(false);
  const [changeRequestRemarks, setChangeRequestRemarks] = useState("");

  // Selected seller modal
  const [selectedSeller, setSelectedSeller] = useState(null);
  const [kycRemarks, setKycRemarks] = useState("");
  const [welcomeKitStatus, setWelcomeKitStatus] = useState("not_dispatched");
  const [welcomeKitAwb, setWelcomeKitAwb] = useState("");
  const [welcomeKitNotes, setWelcomeKitNotes] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Warehouse Assignment state
  const [availableWarehouses, setAvailableWarehouses] = useState([]);
  const [selectedWarehouseCode, setSelectedWarehouseCode] = useState("Home");
  const [warehouseSaving, setWarehouseSaving] = useState(false);
  const [warehouseMsg, setWarehouseMsg] = useState("");

  const fetchWarehouses = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/warehouses/?active_only=true`);
      if (res.ok) {
        const list = await res.json();
        setAvailableWarehouses(Array.isArray(list) ? list : []);
      }
    } catch (e) {
      console.warn("Failed to load warehouses for sellers:", e);
    }
  }, []);

  useEffect(() => {
    fetchWarehouses();
  }, [fetchWarehouses]);

  const handleAssignWarehouse = async () => {
    if (!selectedSeller) return;
    setWarehouseSaving(true);
    setWarehouseMsg("");
    try {
      const sId = selectedSeller.seller_id || selectedSeller.id || selectedSeller._id;
      await adminFetch(`/warehouses/assign-seller/${sId}`, {
        method: "POST",
        body: { pickup_location: selectedWarehouseCode },
      });
      setWarehouseMsg("Warehouse assigned & products synced successfully!");
      setSelectedSeller((prev) => (prev ? { ...prev, pickup_location: selectedWarehouseCode } : null));
      loadSellers();
      showNotification(`Warehouse "${selectedWarehouseCode}" assigned to seller.`);
    } catch (err) {
      alert(err.message || "Failed to assign warehouse");
    } finally {
      setWarehouseSaving(false);
    }
  };

  // Selected inquiry reply modal
  const [selectedInquiry, setSelectedInquiry] = useState(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [replyStatus, setReplyStatus] = useState("in_progress");
  const [replyLoading, setReplyLoading] = useState(false);

  const [notification, setNotification] = useState("");

  const showNotification = (msg) => {
    setNotification(msg);
    setTimeout(() => setNotification(""), 3500);
  };

  // Partner (Seller / Vendor) CRUD Handlers
  const handleOpenAddPartner = (defaultType = "seller") => {
    setEditingPartner(null);
    setPartnerFormData({
      name: "",
      shop_name: "",
      email: "",
      phone: "",
      partner_type: defaultType,
      city: "",
      state: "Uttar Pradesh",
      address: "",
      pincode: "",
      gstin: "",
      pan: "",
      status: "active",
      kyc_status: "approved",
      pickup_location: "Home",
    });
    setPartnerFormError("");
    setShowAddPartnerModal(true);
  };

  const handleOpenEditPartner = (p) => {
    setEditingPartner(p);
    setPartnerFormData({
      name: p.name || "",
      shop_name: p.shop_name || p.store_name || "",
      email: p.email || "",
      phone: p.phone || "",
      partner_type: p.partner_type || (p.is_vendor ? "vendor" : "seller"),
      city: p.city || "",
      state: p.state || "Uttar Pradesh",
      address: p.address || "",
      pincode: p.pincode || "",
      gstin: p.gstin || "",
      pan: p.pan || "",
      status: p.status || "active",
      kyc_status: p.kyc_status || "approved",
      pickup_location: p.pickup_location || "Home",
    });
    setPartnerFormError("");
    setShowAddPartnerModal(true);
  };

  const handleSavePartner = async (e) => {
    e.preventDefault();
    setPartnerSubmitting(true);
    setPartnerFormError("");
    try {
      const url = editingPartner
        ? `/seller/admin/${editingPartner.id || editingPartner._id}`
        : `/seller/admin/add`;
      const method = editingPartner ? "PUT" : "POST";

      const res = await adminFetch(url, {
        method,
        body: partnerFormData,
      });

      showNotification(res.message || "Partner record saved successfully.");
      setShowAddPartnerModal(false);
      loadSellers();
    } catch (err) {
      setPartnerFormError(err.message || "Failed to save partner");
    } finally {
      setPartnerSubmitting(false);
    }
  };

  const confirmDeletePartner = async () => {
    if (!deleteTargetPartner) return;
    setDeletingPartner(true);
    try {
      const pid = deleteTargetPartner.id || deleteTargetPartner._id;
      const res = await adminFetch(`/seller/admin/${pid}`, {
        method: "DELETE",
      });
      showNotification(res.message || `Partner "${deleteTargetPartner.shop_name || deleteTargetPartner.name}" deleted.`);
      setDeleteTargetPartner(null);
      loadSellers();
    } catch (err) {
      alert(err.message || "Failed to delete partner");
    } finally {
      setDeletingPartner(false);
    }
  };

  // Load sellers
  const loadSellers = useCallback(async () => {
    try {
      setLoadingSellers(true);
      const params = new URLSearchParams();
      if (kycFilter !== "all") params.set("kyc_status", kycFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (sellerSearch.trim()) params.set("search", sellerSearch.trim());
      const qs = params.toString();

      const data = await adminFetch(`/seller/admin/sellers${qs ? `?${qs}` : ""}`);
      setSellers(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load sellers:", err);
    } finally {
      setLoadingSellers(false);
    }
  }, [kycFilter, statusFilter, sellerSearch]);

  // Load inquiries
  const loadInquiries = useCallback(async () => {
    try {
      setLoadingInquiries(true);
      const params = new URLSearchParams();
      if (inquiryStatusFilter !== "all") params.set("status", inquiryStatusFilter);
      if (inquiryCategoryFilter !== "all") params.set("category", inquiryCategoryFilter);
      const qs = params.toString();

      const data = await adminFetch(`/seller/admin/inquiries${qs ? `?${qs}` : ""}`);
      setInquiries(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load inquiries:", err);
    } finally {
      setLoadingInquiries(false);
    }
  }, [inquiryStatusFilter, inquiryCategoryFilter]);

  // Load seller products for approval
  const loadSellerProducts = useCallback(async () => {
    try {
      setLoadingProducts(true);
      const params = new URLSearchParams();
      if (productApprovalFilter !== "all") params.set("approval_status", productApprovalFilter);
      const qs = params.toString();
      const res = await adminFetch(`/seller/admin/products${qs ? `?${qs}` : ""}`);
      setSellerProducts(res?.products || []);
    } catch (err) {
      console.error("Failed to load seller products:", err);
    } finally {
      setLoadingProducts(false);
    }
  }, [productApprovalFilter]);

  const handleProductApproval = async (productId, status, remarks = "") => {
    try {
      await adminFetch(`/seller/admin/products/${productId}/approval`, {
        method: "PUT",
        body: { status, remarks },
      });
      showNotification(`Product status updated to ${status}.`);
      loadSellerProducts();
    } catch (err) {
      alert("Failed to update product approval: " + err.message);
    }
  };

  const loadMarketplaceConfig = useCallback(async () => {
    try {
      const data = await adminFetch("/seller/admin/marketplace-settings");
      if (data && typeof data.global_commission_rate !== "undefined") {
        setMarketplaceConfig(data);
      }
    } catch (err) {
      console.error("Failed to load marketplace settings:", err);
    }
  }, []);

  const handleSaveMarketplaceConfig = async (e) => {
    e.preventDefault();
    try {
      setSavingConfig(true);
      await adminFetch("/seller/admin/marketplace-settings", {
        method: "PUT",
        body: marketplaceConfig,
      });
      showNotification("Marketplace commission and settlement settings saved successfully!");
    } catch (err) {
      alert("Failed to save settings: " + err.message);
    } finally {
      setSavingConfig(false);
    }
  };

  const loadChangeRequests = useCallback(async () => {
    try {
      setLoadingChangeRequests(true);
      const params = new URLSearchParams();
      if (changeRequestStatusFilter !== "all") params.set("status", changeRequestStatusFilter);
      if (changeRequestCategoryFilter !== "all") params.set("category", changeRequestCategoryFilter);
      if (changeRequestSearch.trim()) params.set("search", changeRequestSearch.trim());
      const qs = params.toString();
      const data = await adminFetch(`/seller/admin/change-requests${qs ? `?${qs}` : ""}`);
      setChangeRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load change requests:", err);
    } finally {
      setLoadingChangeRequests(false);
    }
  }, [changeRequestStatusFilter, changeRequestCategoryFilter, changeRequestSearch]);

  const handleReviewChangeRequest = async (requestId, action, remarks = "") => {
    try {
      setChangeRequestActionLoading(true);
      const res = await adminFetch(`/seller/admin/change-requests/${requestId}/review`, {
        method: "PUT",
        body: { action, admin_remarks: remarks },
      });
      showNotification(res?.message || `Request ${action}ed successfully.`);
      setSelectedChangeRequest(null);
      setChangeRequestRemarks("");
      loadChangeRequests();
      loadSellers();
    } catch (err) {
      alert("Failed to review change request: " + err.message);
    } finally {
      setChangeRequestActionLoading(false);
    }
  };

  useEffect(() => {
    loadChangeRequests();
  }, []);

  useEffect(() => {
    if (activeTab === "sellers") {
      loadSellers();
    } else if (activeTab === "inquiries") {
      loadInquiries();
    } else if (activeTab === "products") {
      loadSellerProducts();
    } else if (activeTab === "commission") {
      loadMarketplaceConfig();
    } else if (activeTab === "change_requests") {
      loadChangeRequests();
    }
  }, [activeTab, loadSellers, loadInquiries, loadSellerProducts, loadMarketplaceConfig, loadChangeRequests]);

  // Handle KYC status update
  const handleUpdateKyc = async (newKycStatus) => {
    if (!selectedSeller) return;
    try {
      setActionLoading(true);
      await adminFetch(`/seller/admin/sellers/${selectedSeller.id}/kyc`, {
        method: "PUT",
        body: {
          kyc_status: newKycStatus,
          kyc_remarks: kycRemarks || undefined,
          welcome_kit_status: welcomeKitStatus,
          welcome_kit_awb: welcomeKitAwb || undefined,
          welcome_kit_notes: welcomeKitNotes || undefined,
        },
      });
      showNotification(`Seller KYC status updated to ${newKycStatus.toUpperCase()}`);
      setSelectedSeller(null);
      setKycRemarks("");
      loadSellers();
    } catch (err) {
      alert("Failed to update KYC: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Seller store active/suspended status update
  const handleToggleSellerStatus = async (currentStatus) => {
    if (!selectedSeller) return;
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    try {
      setActionLoading(true);
      await adminFetch(`/seller/admin/sellers/${selectedSeller.id}/status`, {
        method: "PUT",
        body: {
          status: nextStatus,
        },
      });
      showNotification(`Seller store status marked as ${nextStatus.toUpperCase()}`);
      setSelectedSeller((prev) => (prev ? { ...prev, status: nextStatus } : null));
      loadSellers();
    } catch (err) {
      alert("Failed to update store status: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Admin reply to seller inquiry
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedInquiry || !replyMessage.trim()) return;

    try {
      setReplyLoading(true);
      await adminFetch(`/seller/admin/inquiries/${selectedInquiry.id}/reply`, {
        method: "POST",
        body: {
          message: replyMessage.trim(),
          status: replyStatus,
        },
      });
      showNotification("Reply sent to seller successfully!");
      setSelectedInquiry(null);
      setReplyMessage("");
      loadInquiries();
    } catch (err) {
      alert("Failed to send reply: " + err.message);
    } finally {
      setReplyLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Store className="w-6 h-6 text-[#0891b2]" />
            <span>Seller Management & Support Desk</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manage vendor registrations, KYC compliance, product catalog integration, and support SLAs
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
          <button
            onClick={() => setActiveTab("sellers")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              activeTab === "sellers"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Registered Vendors ({sellers.length})
          </button>
          <button
            onClick={() => setActiveTab("inquiries")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "inquiries"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Vendor Support Tickets ({inquiries.length})</span>
          </button>
          <button
            onClick={() => setActiveTab("products")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "products"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5 text-[#0891b2]" />
            <span>Product Approvals ({sellerProducts.filter((p) => p.approval_status === "pending" || !p.is_approved).length})</span>
          </button>
          <button
            onClick={() => setActiveTab("change_requests")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "change_requests"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
            <span>Account Updates ({changeRequests.filter((r) => r.status === "pending").length})</span>
          </button>
          <button
            onClick={() => setActiveTab("commission")}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "commission"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
            <span>Commission & Payouts</span>
          </button>
          <Link
            to="/admin/inquiries?type=seller"
            className="px-3 py-2 rounded-lg text-xs font-bold text-[#0891b2] hover:bg-cyan-50 hover:text-[#0e7490] transition flex items-center gap-1 border border-cyan-200"
            title="View prospective seller inquiries submitted from website"
          >
            <User className="w-3.5 h-3.5" />
            <span>Seller Inquiries →</span>
          </Link>
        </div>
      </div>

      {notification && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{notification}</span>
        </div>
      )}



      {/* TAB 4: COMMISSION & SETTLEMENT SETTINGS */}
      {activeTab === "commission" && (
        <form onSubmit={handleSaveMarketplaceConfig} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  <span>Marketplace Commission & Settlement Engine</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure default platform commissions, T+7 payment settlement windows, and logistics buffers
                </p>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "Saving Changes..." : "Save Settings"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Global Marketplace Commission (%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={marketplaceConfig.global_commission_rate}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        global_commission_rate: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Applied to all third-party seller product sales upon successful order delivery.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Settlement Window (Days after Delivery)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={marketplaceConfig.settlement_days}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        settlement_days: parseInt(e.target.value, 10) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">Days</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Standard T+7 payout window allows customer return & dispute verification before disbursement.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Minimum Payout Threshold (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-600">₹</span>
                  <input
                    type="number"
                    step="50"
                    min="100"
                    value={marketplaceConfig.min_payout}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        min_payout: parseFloat(e.target.value) || 500,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Minimum accumulated seller balance required to initiate automated bank transfer.
                </p>
              </div>
            </div>

            {/* Pricing Formula Buffers */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Logistics & Packaging Buffers (Meesho/Amazon Model)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Forward Shipping Charge (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.shipping_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          shipping_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Estimated carrier handover fee added to seller payout.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    RTO Return Risk Buffer (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.rto_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          rto_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Covers return transit costs on un-delivered orders.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    NP Security Polybag Fee (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marketplaceConfig.handling_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          handling_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Official Nari Pehnawa tamper-evident bag fee.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 1: SELLERS & VENDORS LIST */}
      {activeTab === "sellers" && (
        <div className="space-y-4">
          {/* Controls Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={sellerSearch}
                onChange={(e) => setSellerSearch(e.target.value)}
                placeholder="Search by store name, contact person, email, or phone..."
                className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-slate-50"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Partner Type Filter (All / Sellers / Vendors) */}
              <select
                value={partnerTypeFilter}
                onChange={(e) => setPartnerTypeFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-white text-slate-700"
              >
                <option value="all">All Partners</option>
                <option value="seller">Sellers Only</option>
                <option value="vendor">Vendors Only</option>
              </select>

              <select
                value={kycFilter}
                onChange={(e) => setKycFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-white text-slate-700"
              >
                <option value="all">All KYC Statuses</option>
                <option value="pending">KYC Pending</option>
                <option value="approved">KYC Approved</option>
                <option value="rejected">KYC Rejected</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-white text-slate-700"
              >
                <option value="all">All Stores</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>

              {/* View Switcher */}
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSellerViewMode("table")}
                  className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${
                    sellerViewMode === "table"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Table View"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSellerViewMode("card")}
                  className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${
                    sellerViewMode === "card"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Card View"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cards</span>
                </button>
              </div>

              <button
                type="button"
                onClick={loadSellers}
                className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSellers ? "animate-spin" : ""}`} />
              </button>

              <button
                type="button"
                onClick={() => handleOpenAddPartner("seller")}
                className="px-3.5 py-2 bg-[#0891b2] hover:bg-[#0e7490] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Partner
              </button>
            </div>
          </div>

          {/* Listing */}
          {loadingSellers ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center shadow-xs text-slate-500">
              <div className="w-8 h-8 border-4 border-[#0891b2] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="text-xs">Loading registered partners...</p>
            </div>
          ) : sellers.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center shadow-xs">
              <Store className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-800">No partners found</h3>
              <p className="text-xs text-slate-500 mt-1">
                {sellerSearch || kycFilter !== "all"
                  ? "Try adjusting your search filters."
                  : "Click '+ Add Partner' to register a new seller or vendor."}
              </p>
            </div>
          ) : sellerViewMode === "table" ? (
            /* TABLE VIEW */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Seller / Vendor Name</th>
                      <th className="py-3 px-4">Business Name</th>
                      <th className="py-3 px-4">Contact Information</th>
                      <th className="py-3 px-4">Registration Date</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center">Total Products</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sellers
                      .filter((s) => {
                        if (partnerTypeFilter === "seller") return s.partner_type !== "vendor" && !s.is_vendor;
                        if (partnerTypeFilter === "vendor") return s.partner_type === "vendor" || s.is_vendor;
                        return true;
                      })
                      .map((s) => {
                        const isVendor = s.partner_type === "vendor" || s.is_vendor;
                        const regDate = formatIndianDate(s.created_at, "—");
                        const totalProds = s.products_count ?? s.total_products ?? 0;

                        return (
                          <tr key={s.id || s._id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                                <span>{s.name}</span>
                                <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-full ${
                                  isVendor ? "bg-purple-50 text-purple-700 border border-purple-200" : "bg-sky-50 text-sky-700 border border-sky-200"
                                }`}>
                                  {isVendor ? "Vendor" : "Seller"}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                ID: {(s.id || s._id || "").slice(-6).toUpperCase()}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-semibold text-slate-800 block text-xs">
                                {s.shop_name || s.store_name || "—"}
                              </span>
                              <span className="text-[11px] text-slate-400 block">{s.city ? `${s.city}, ${s.state || ''}` : "Location not set"}</span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-600">
                              <div className="space-y-0.5 text-[11px]">
                                <div className="text-slate-800 font-medium">{s.email || "—"}</div>
                                <div className="text-slate-500">{s.phone || "—"}</div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-600 font-medium">
                              {regDate}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  s.status === "active"
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : "bg-rose-50 text-rose-700 border border-rose-200"
                                }`}
                              >
                                {s.status === "active" ? "Active" : "Suspended"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <span className="font-mono font-bold text-slate-800 px-2 py-0.5 bg-slate-100 rounded-lg">
                                {totalProds}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSeller(s);
                                    setKycRemarks(s.kyc_remarks || "");
                                    setWelcomeKitStatus(s.welcome_kit_status || "not_dispatched");
                                    setWelcomeKitAwb(s.welcome_kit_awb || "");
                                    setWelcomeKitNotes(s.welcome_kit_notes || "");
                                    setSelectedWarehouseCode(s.pickup_location || "Home");
                                    setWarehouseMsg("");
                                  }}
                                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-[#0891b2] hover:text-white rounded-lg transition"
                                  title="View Seller Profile & KYC"
                                >
                                  Details
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditPartner(s)}
                                  className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
                                  title="Edit Partner"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTargetPartner(s)}
                                  className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition"
                                  title="Delete Partner"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* CARD VIEW */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sellers
                .filter((s) => {
                  if (partnerTypeFilter === "seller") return s.partner_type !== "vendor" && !s.is_vendor;
                  if (partnerTypeFilter === "vendor") return s.partner_type === "vendor" || s.is_vendor;
                  return true;
                })
                .map((s) => {
                  const isVendor = s.partner_type === "vendor" || s.is_vendor;
                  const regDate = formatIndianDate(s.created_at, "—");
                  const totalProds = s.products_count ?? s.total_products ?? 0;

                  return (
                    <div
                      key={s.id || s._id}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-sm transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
                              <Store className="w-4 h-4" />
                            </div>
                            <div>
                              <h3 className="font-bold text-slate-900 text-sm leading-tight">
                                {s.shop_name || s.store_name || s.name}
                              </h3>
                              <span className="text-xs text-slate-500 block">{s.name}</span>
                            </div>
                          </div>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            isVendor ? "bg-purple-50 text-purple-700 border border-purple-200" : "bg-sky-50 text-sky-700 border border-sky-200"
                          }`}>
                            {isVendor ? "Vendor" : "Seller"}
                          </span>
                        </div>

                        <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                          <div className="flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{s.email || "—"}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{s.phone || "—"}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{s.city ? `${s.city}, ${s.state || ''}` : "Location not set"}</span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Registered: {regDate}</span>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className="text-slate-500">Listed Products</span>
                          <span className="font-bold text-slate-900 font-mono bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                            {totalProds} items
                          </span>
                        </div>
                      </div>

                      <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            s.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {s.status === "active" ? "Active" : "Suspended"}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSeller(s);
                              setKycRemarks(s.kyc_remarks || "");
                              setWelcomeKitStatus(s.welcome_kit_status || "not_dispatched");
                              setWelcomeKitAwb(s.welcome_kit_awb || "");
                              setWelcomeKitNotes(s.welcome_kit_notes || "");
                              setSelectedWarehouseCode(s.pickup_location || "Home");
                              setWarehouseMsg("");
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-[#0891b2] hover:text-white rounded-lg transition"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditPartner(s)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargetPartner(s)}
                            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Partner Modal */}
      {showAddPartnerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <Store className="w-5 h-5 text-[#0891b2]" />
                <h3 className="font-bold text-slate-900 text-base">
                  {editingPartner ? "Edit Partner Details" : "Register New Partner (Seller / Vendor)"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddPartnerModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {partnerFormError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{partnerFormError}</span>
              </div>
            )}

            <form onSubmit={handleSavePartner} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Partner Type *</label>
                  <select
                    value={partnerFormData.partner_type}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, partner_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2] font-semibold"
                  >
                    <option value="seller">Seller (Boutique Designer)</option>
                    <option value="vendor">Vendor (Wholesale Fabric / Crafts)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Status</label>
                  <select
                    value={partnerFormData.status}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Business / Shop Name *</label>
                  <input
                    type="text"
                    required
                    value={partnerFormData.shop_name}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, shop_name: e.target.value })}
                    placeholder="e.g. Royal Weaves Banaras"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Contact Person Name *</label>
                  <input
                    type="text"
                    required
                    value={partnerFormData.name}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, name: e.target.value })}
                    placeholder="Full name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={partnerFormData.email}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, email: e.target.value })}
                    placeholder="partner@domain.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={partnerFormData.phone}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, phone: e.target.value })}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">City</label>
                  <input
                    type="text"
                    value={partnerFormData.city}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, city: e.target.value })}
                    placeholder="City"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">State</label>
                  <input
                    type="text"
                    value={partnerFormData.state}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, state: e.target.value })}
                    placeholder="State"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Pincode</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={partnerFormData.pincode}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, pincode: e.target.value })}
                    placeholder="Pincode"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Address</label>
                <input
                  type="text"
                  value={partnerFormData.address}
                  onChange={(e) => setPartnerFormData({ ...partnerFormData, address: e.target.value })}
                  placeholder="Street / Market Address"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={partnerFormData.gstin}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, gstin: e.target.value })}
                    placeholder="GSTIN Number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2] uppercase"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">PAN (Optional)</label>
                  <input
                    type="text"
                    value={partnerFormData.pan}
                    onChange={(e) => setPartnerFormData({ ...partnerFormData, pan: e.target.value })}
                    placeholder="PAN Number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-[#0891b2] uppercase"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddPartnerModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={partnerSubmitting}
                  className="px-4 py-2 font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] rounded-xl transition shadow-xs disabled:opacity-50"
                >
                  {partnerSubmitting ? "Saving..." : editingPartner ? "Update Partner" : "Register Partner"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTargetPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 text-left">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Delete Partner Account?</h3>
                <p className="text-xs text-slate-500">Confirm permanent deletion of partner registration.</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200 mb-5">
              Are you sure you want to delete <strong>"{deleteTargetPartner.shop_name || deleteTargetPartner.name}"</strong>?
              <br /><br />
              Associated products will be safely archived and historical orders remain intact.
            </p>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingPartner}
                onClick={() => setDeleteTargetPartner(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPartner}
                onClick={confirmDeletePartner}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition flex items-center gap-1.5 shadow-xs"
              >
                {deletingPartner ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}



      {/* TAB 4: COMMISSION & SETTLEMENT SETTINGS */}
      {activeTab === "commission" && (
        <form onSubmit={handleSaveMarketplaceConfig} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  <span>Marketplace Commission & Settlement Engine</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure default platform commissions, T+7 payment settlement windows, and logistics buffers
                </p>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "Saving Changes..." : "Save Settings"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Global Marketplace Commission (%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={marketplaceConfig.global_commission_rate}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        global_commission_rate: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Applied to all third-party seller product sales upon successful order delivery.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Settlement Window (Days after Delivery)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={marketplaceConfig.settlement_days}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        settlement_days: parseInt(e.target.value, 10) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">Days</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Standard T+7 payout window allows customer return & dispute verification before disbursement.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Minimum Payout Threshold (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-600">₹</span>
                  <input
                    type="number"
                    step="50"
                    min="100"
                    value={marketplaceConfig.min_payout}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        min_payout: parseFloat(e.target.value) || 500,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Minimum accumulated seller balance required to initiate automated bank transfer.
                </p>
              </div>
            </div>

            {/* Pricing Formula Buffers */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Logistics & Packaging Buffers (Meesho/Amazon Model)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Forward Shipping Charge (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.shipping_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          shipping_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Estimated carrier handover fee added to seller payout.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    RTO Return Risk Buffer (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.rto_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          rto_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Covers return transit costs on un-delivered orders.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    NP Security Polybag Fee (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marketplaceConfig.handling_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          handling_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Official Nari Pehnawa tamper-evident bag fee.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: INQUIRIES & SUPPORT SLA */}
      {activeTab === "inquiries" && (
        <div className="space-y-4">
          {/* Inquiries Filter Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={inquiryStatusFilter}
                onChange={(e) => setInquiryStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-white text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open (Needs Reply)</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>

              <select
                value={inquiryCategoryFilter}
                onChange={(e) => setInquiryCategoryFilter(e.target.value)}
                className="px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-white text-slate-700"
              >
                <option value="all">All Inquiry Types</option>
                <option value="Category Expansion Request">Category Expansion Request</option>
                <option value="Packaging & Polybags Request">Packaging & Polybags Request</option>
                <option value="KYC & Document Verification">KYC & Document Verification</option>
                <option value="Payment & Payout Settlements">Payment & Payout Settlements</option>
                <option value="General Inquiry">General Inquiry</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <div className="text-xs text-slate-500 bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Target SLA: Respond within 24-48 Hours</span>
              </div>
              <button
                onClick={loadInquiries}
                className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loadingInquiries ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {/* Inquiries Cards */}
          {loadingInquiries ? (
            <div className="p-12 text-center text-slate-500 bg-white rounded-2xl border border-slate-200">
              <div className="w-8 h-8 border-4 border-[#0891b2] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="text-sm">Loading seller inquiries...</p>
            </div>
          ) : inquiries.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
              <MessageSquare className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">No Inquiries Found</h3>
              <p className="text-xs text-slate-500 mt-1">
                There are no open inquiries matching the selected filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs hover:border-[#0891b2]/60 transition space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#0891b2] bg-cyan-50 px-2.5 py-0.5 rounded-full">
                        {inq.category}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          inq.status === "resolved"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : inq.status === "in_progress"
                            ? "bg-cyan-50 text-cyan-700 border border-cyan-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {inq.status.replace("_", " ")}
                      </span>
                      <span className="text-xs font-bold text-slate-700">
                        From: {inq.shop_name} ({inq.seller_name})
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatIndianDateTime(inq.created_at)}</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900">{inq.subject}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1 whitespace-pre-line leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {inq.message}
                    </p>
                  </div>

                  {/* Replies count and CTA */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500 font-semibold">
                      {inq.replies?.length || 0} Admin replies recorded
                    </span>
                    <button
                      onClick={() => {
                        setSelectedInquiry(inq);
                        setReplyStatus(inq.status === "open" ? "in_progress" : inq.status);
                        setReplyMessage("");
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0891b2] hover:bg-[#0e7490] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Respond to Seller</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}



      {/* TAB 4: COMMISSION & SETTLEMENT SETTINGS */}
      {activeTab === "commission" && (
        <form onSubmit={handleSaveMarketplaceConfig} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  <span>Marketplace Commission & Settlement Engine</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure default platform commissions, T+7 payment settlement windows, and logistics buffers
                </p>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "Saving Changes..." : "Save Settings"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Global Marketplace Commission (%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={marketplaceConfig.global_commission_rate}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        global_commission_rate: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Applied to all third-party seller product sales upon successful order delivery.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Settlement Window (Days after Delivery)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={marketplaceConfig.settlement_days}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        settlement_days: parseInt(e.target.value, 10) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">Days</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Standard T+7 payout window allows customer return & dispute verification before disbursement.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Minimum Payout Threshold (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-600">₹</span>
                  <input
                    type="number"
                    step="50"
                    min="100"
                    value={marketplaceConfig.min_payout}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        min_payout: parseFloat(e.target.value) || 500,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Minimum accumulated seller balance required to initiate automated bank transfer.
                </p>
              </div>
            </div>

            {/* Pricing Formula Buffers */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Logistics & Packaging Buffers (Meesho/Amazon Model)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Forward Shipping Charge (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.shipping_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          shipping_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Estimated carrier handover fee added to seller payout.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    RTO Return Risk Buffer (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.rto_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          rto_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Covers return transit costs on un-delivered orders.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    NP Security Polybag Fee (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marketplaceConfig.handling_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          handling_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Official Nari Pehnawa tamper-evident bag fee.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: PRODUCT APPROVALS QUEUE */}
      {activeTab === "products" && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700">Filter By Approval:</span>
              <div className="flex items-center gap-1.5">
                {[
                  { id: "all", label: "All Products" },
                  { id: "pending", label: "Pending Verification" },
                  { id: "approved", label: "Approved (Live)" },
                  { id: "rejected", label: "Rejected" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setProductApprovalFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      productApprovalFilter === f.id
                        ? "bg-[#0891b2] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={loadSellerProducts}
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              title="Refresh Catalog"
            >
              <RefreshCw className={`w-4 h-4 ${loadingProducts ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Product Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {loadingProducts ? (
              <div className="p-12 text-center text-slate-500">
                <div className="w-8 h-8 border-4 border-[#0891b2] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                <p className="text-sm">Loading seller catalog queue...</p>
              </div>
            ) : sellerProducts.length === 0 ? (
              <div className="p-12 text-center text-slate-500">
                <PackageCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-bold text-slate-800">No seller products in this queue</h3>
                <p className="text-xs text-slate-400 mt-1">When sellers add new listings, they will appear here for verification before going live on the storefront.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Product & Photos</th>
                      <th className="py-3 px-4">Seller & Shop</th>
                      <th className="py-3 px-4">Category & Fabric</th>
                      <th className="py-3 px-4">Pricing Breakdown</th>
                      <th className="py-3 px-4">Approval State</th>
                      <th className="py-3 px-4 text-right">Verification Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {sellerProducts.map((p) => {
                      const img = (p.images && p.images[0]) || p.image || p.image_url || "/placeholder.png";
                      const isPending = p.approval_status === "pending" || !p.is_approved;
                      const isApproved = p.approval_status === "approved" || p.is_approved;
                      const isRejected = p.approval_status === "rejected";

                      return (
                        <tr key={p.id || p._id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <img
                                src={img}
                                alt={p.name}
                                className="w-12 h-14 object-cover rounded-lg border border-slate-200 flex-shrink-0"
                              />
                              <div className="max-w-xs">
                                <span className="font-bold text-slate-900 block truncate">{p.name}</span>
                                <span className="text-[11px] text-slate-400">ID: {(p.id || p._id)?.slice(-8)}</span>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-800 block">{p.seller_name || p.brand || "Vendor"}</span>
                            <span className="text-[11px] text-slate-500">{p.seller_city || "City N/A"}</span>
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-700 block">{p.category}</span>
                            <span className="text-[11px] text-slate-400">{p.fabric || "Ethnic Wear"}</span>
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block">₹{p.price} <span className="text-[10px] text-slate-400">(Customer)</span></span>
                            <span className="text-[11px] text-emerald-700 font-semibold block">Payout: ₹{p.seller_price || Math.max(0, p.price - 95)}</span>
                          </td>

                          <td className="py-3 px-4">
                            {isApproved ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Live on Store</span>
                              </span>
                            ) : isRejected ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                                <XCircle className="w-3 h-3" />
                                <span>Rejected</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>Pending Approval</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {isPending ? (
                                <>
                                  <button
                                    onClick={() => handleProductApproval(p.id || p._id, "approved")}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition shadow-2xs cursor-pointer"
                                  >
                                    Approve & Make Live
                                  </button>
                                  <button
                                    onClick={() => {
                                      const reason = prompt("Enter rejection reason for seller:", "Product image quality or catalog details do not meet standards");
                                      if (reason) handleProductApproval(p.id || p._id, "rejected", reason);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold border border-red-200 transition cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              ) : isApproved ? (
                                <button
                                  onClick={() => handleProductApproval(p.id || p._id, "rejected", "Temporarily delisted by Admin")}
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                                >
                                  Delist
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleProductApproval(p.id || p._id, "approved")}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 transition cursor-pointer"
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
            )}
          </div>
        </div>
      )}



      {/* TAB 4: COMMISSION & SETTLEMENT SETTINGS */}
      {activeTab === "commission" && (
        <form onSubmit={handleSaveMarketplaceConfig} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  <span>Marketplace Commission & Settlement Engine</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure default platform commissions, T+7 payment settlement windows, and logistics buffers
                </p>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "Saving Changes..." : "Save Settings"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Global Marketplace Commission (%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={marketplaceConfig.global_commission_rate}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        global_commission_rate: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Applied to all third-party seller product sales upon successful order delivery.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Settlement Window (Days after Delivery)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={marketplaceConfig.settlement_days}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        settlement_days: parseInt(e.target.value, 10) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">Days</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Standard T+7 payout window allows customer return & dispute verification before disbursement.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Minimum Payout Threshold (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-600">₹</span>
                  <input
                    type="number"
                    step="50"
                    min="100"
                    value={marketplaceConfig.min_payout}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        min_payout: parseFloat(e.target.value) || 500,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Minimum accumulated seller balance required to initiate automated bank transfer.
                </p>
              </div>
            </div>

            {/* Pricing Formula Buffers */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Logistics & Packaging Buffers (Meesho/Amazon Model)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Forward Shipping Charge (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.shipping_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          shipping_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Estimated carrier handover fee added to seller payout.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    RTO Return Risk Buffer (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.rto_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          rto_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Covers return transit costs on un-delivered orders.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    NP Security Polybag Fee (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marketplaceConfig.handling_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          handling_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Official Nari Pehnawa tamper-evident bag fee.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}
      {selectedSeller && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Seller KYC Review: {selectedSeller.shop_name}
                </h3>
                <p className="text-xs text-slate-500">
                  Registered: {formatIndianDate(selectedSeller.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSeller(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {/* Seller Contact & Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="font-semibold text-slate-400 block">Owner Name</span>
                <span className="font-bold text-slate-800 text-sm">{selectedSeller.name}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-400 block">Email Address</span>
                <span className="font-bold text-slate-800 text-sm">{selectedSeller.email}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-400 block">Mobile Phone</span>
                <span className="font-bold text-slate-800 text-sm">{selectedSeller.phone}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-400 block">Location / Address</span>
                <span className="font-bold text-slate-800 text-sm">
                  {selectedSeller.address || ""}, {selectedSeller.city}, {selectedSeller.state} - {selectedSeller.pincode || ""}
                </span>
              </div>
            </div>

            {/* Tax & Bank Payout Details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-[#0891b2]" />
                <span>Taxation & Bank Payout Settlement</span>
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-400 font-semibold block">GSTIN</span>
                  <span className="font-bold text-slate-800">{selectedSeller.gstin || "Not Provided"}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block">PAN</span>
                  <span className="font-bold text-slate-800">{selectedSeller.pan || "Not Provided"}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block">Bank Name</span>
                  <span className="font-bold text-slate-800">{selectedSeller.bank_name || "Not Provided"}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block">Account No.</span>
                  <span className="font-bold text-slate-800">{selectedSeller.account_number || "Not Provided"}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 font-semibold block">Account Holder</span>
                  <span className="font-bold text-slate-800">{selectedSeller.account_holder_name || "Not Provided"}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400 font-semibold block">IFSC Code</span>
                  <span className="font-bold text-slate-800">{selectedSeller.ifsc_code || "Not Provided"}</span>
                </div>
              </div>
            </div>

            {/* KYC Identity Verification Documents (Aadhaar, PAN & Shop Photo) */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0891b2]" />
                <span>KYC Identity & Business Proofs</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Aadhaar Card */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700 block">Aadhaar Card</span>
                  <span className="text-xs text-slate-500 font-mono block mt-0.5">
                    {selectedSeller.aadhaar_number || "No number provided"}
                  </span>
                  <div className="flex gap-2 mt-2">
                    {selectedSeller.aadhaar_front_url ? (
                      <a
                        href={selectedSeller.aadhaar_front_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#0891b2] hover:underline bg-white px-2 py-1 rounded border border-slate-200"
                      >
                        Front ↗
                      </a>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">No Front</span>
                    )}
                    {selectedSeller.aadhaar_back_url ? (
                      <a
                        href={selectedSeller.aadhaar_back_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#0891b2] hover:underline bg-white px-2 py-1 rounded border border-slate-200"
                      >
                        Back ↗
                      </a>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">No Back</span>
                    )}
                  </div>
                </div>

                {/* PAN Card */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700 block">PAN Card</span>
                  <span className="text-xs text-slate-500 font-mono block mt-0.5">
                    {selectedSeller.pan_number || selectedSeller.pan || "No PAN provided"}
                  </span>
                  <div className="mt-2">
                    {selectedSeller.pan_card_url ? (
                      <a
                        href={selectedSeller.pan_card_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#0891b2] hover:underline bg-white px-2 py-1 rounded border border-slate-200 inline-block"
                      >
                        View PAN Photo ↗
                      </a>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">No Photo</span>
                    )}
                  </div>
                </div>

                {/* Shop / Brand Photo */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700 block">Shop / Brand Image</span>
                  <span className="text-xs text-slate-500 block mt-0.5">
                    {selectedSeller.brand_name || selectedSeller.shop_name}
                  </span>
                  <div className="flex gap-2 mt-2">
                    {selectedSeller.shop_image_url ? (
                      <a
                        href={selectedSeller.shop_image_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#0891b2] hover:underline bg-white px-2 py-1 rounded border border-slate-200"
                      >
                        Shop ↗
                      </a>
                    ) : null}
                    {selectedSeller.brand_logo_url ? (
                      <a
                        href={selectedSeller.brand_logo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#0891b2] hover:underline bg-white px-2 py-1 rounded border border-slate-200"
                      >
                        Logo ↗
                      </a>
                    ) : null}
                    {!selectedSeller.shop_image_url && !selectedSeller.brand_logo_url && (
                      <span className="text-[10px] text-slate-400 italic">No Image</span>
                    )}
                  </div>
                </div>

                {/* Merchant Owner Photo / Selfie */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700 block">Owner Selfie / Photo (खुद की फोटो)</span>
                  <span className="text-xs text-slate-500 block mt-0.5">
                    {selectedSeller.name}
                  </span>
                  <div className="mt-2">
                    {selectedSeller.seller_photo_url ? (
                      <a
                        href={selectedSeller.seller_photo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#0891b2] hover:underline bg-white px-2 py-1 rounded border border-slate-200 inline-block"
                      >
                        View Owner Photo ↗
                      </a>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">No Photo Uploaded</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Official Packaging Welcome Kit Dispatch Details */}
            <div className="p-4 bg-cyan-50/50 rounded-xl border border-cyan-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4 text-[#0891b2]" />
                <span>Nari Pehnawa Packaging Welcome Kit Dispatch</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Welcome Kit Status
                  </label>
                  <select
                    value={welcomeKitStatus}
                    onChange={(e) => setWelcomeKitStatus(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  >
                    <option value="not_dispatched">Not Dispatched (Processing)</option>
                    <option value="dispatched">Dispatched (Kit in Transit)</option>
                    <option value="delivered">Delivered to Seller</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Courier AWB / Tracking Number
                  </label>
                  <input
                    type="text"
                    value={welcomeKitAwb}
                    onChange={(e) => setWelcomeKitAwb(e.target.value)}
                    placeholder="e.g. SR123456789IN"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Packaging Polybags Details / Kit Notes
                  </label>
                  <input
                    type="text"
                    value={welcomeKitNotes}
                    onChange={(e) => setWelcomeKitNotes(e.target.value)}
                    placeholder="e.g. 100 Pcs Tamper-evident Polybags + NP Tape + Guidelines Guide dispatched"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
              </div>
            </div>

            {/* Dedicated Assigned Warehouse & Pickup Logistics Facility */}
            <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Warehouse className="w-4 h-4 text-emerald-700" />
                  <span>Assigned Dispatch Warehouse & Pickup Location</span>
                </h4>
                {selectedSeller.pickup_location && (
                  <span className="text-[10px] font-mono font-bold bg-white px-2 py-0.5 rounded border border-emerald-300 text-emerald-800">
                    Current Code: {selectedSeller.pickup_location}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Select Active Warehouse Hub
                  </label>
                  <select
                    value={selectedWarehouseCode}
                    onChange={(e) => setSelectedWarehouseCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2] font-semibold text-slate-800"
                  >
                    {availableWarehouses.map((wh) => (
                      <option key={wh.pickup_location} value={wh.pickup_location}>
                        {wh.name} ({wh.pickup_location}) - {wh.city}, {wh.pincode} {wh.is_default ? "★ DEFAULT" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={handleAssignWarehouse}
                    disabled={warehouseSaving}
                    className="w-full px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    {warehouseSaving ? "Syncing..." : "Assign & Sync AWB"}
                  </button>
                </div>
              </div>

              {warehouseMsg && (
                <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle className="w-3.5 h-3.5" /> {warehouseMsg}
                </p>
              )}

              <p className="text-[10px] text-slate-500">
                Assigning a warehouse will automatically set the seller's pickup location, bind all seller's products, and auto-route orders for Shiprocket AWB generation without manual intervention.
              </p>
            </div>

            {/* Remarks input */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Admin Review Remarks (visible to merchant)
              </label>
              <input
                type="text"
                value={kycRemarks}
                onChange={(e) => setKycRemarks(e.target.value)}
                placeholder="e.g. Documents verified successfully / Please upload clearer photo of GST certificate"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => handleToggleSellerStatus(selectedSeller.status)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                  selectedSeller.status === "active"
                    ? "border-red-200 text-red-600 hover:bg-red-50"
                    : "border-cyan-200 text-[#0891b2] hover:bg-cyan-50"
                }`}
              >
                {selectedSeller.status === "active" ? "Suspend Store" : "Reactivate Store"}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => handleUpdateKyc("rejected")}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 cursor-pointer disabled:opacity-50"
                >
                  Reject KYC
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => handleUpdateKyc("approved")}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  Approve KYC
                </button>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* TAB 4: COMMISSION & SETTLEMENT SETTINGS */}
      {activeTab === "commission" && (
        <form onSubmit={handleSaveMarketplaceConfig} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  <span>Marketplace Commission & Settlement Engine</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure default platform commissions, T+7 payment settlement windows, and logistics buffers
                </p>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "Saving Changes..." : "Save Settings"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Global Marketplace Commission (%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={marketplaceConfig.global_commission_rate}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        global_commission_rate: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Applied to all third-party seller product sales upon successful order delivery.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Settlement Window (Days after Delivery)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={marketplaceConfig.settlement_days}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        settlement_days: parseInt(e.target.value, 10) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">Days</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Standard T+7 payout window allows customer return & dispute verification before disbursement.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Minimum Payout Threshold (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-600">₹</span>
                  <input
                    type="number"
                    step="50"
                    min="100"
                    value={marketplaceConfig.min_payout}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        min_payout: parseFloat(e.target.value) || 500,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Minimum accumulated seller balance required to initiate automated bank transfer.
                </p>
              </div>
            </div>

            {/* Pricing Formula Buffers */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Logistics & Packaging Buffers (Meesho/Amazon Model)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Forward Shipping Charge (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.shipping_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          shipping_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Estimated carrier handover fee added to seller payout.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    RTO Return Risk Buffer (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.rto_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          rto_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Covers return transit costs on un-delivered orders.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    NP Security Polybag Fee (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marketplaceConfig.handling_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          handling_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Official Nari Pehnawa tamper-evident bag fee.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Inquiry Reply Modal */}
      {selectedInquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#0891b2] bg-cyan-50 px-2 py-0.5 rounded">
                  {selectedInquiry.category}
                </span>
                <h3 className="text-base font-bold text-slate-900 mt-1">
                  Reply to {selectedInquiry.shop_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInquiry(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {/* Original Ticket details */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-500 font-semibold">
                <span>Subject: {selectedInquiry.subject}</span>
                <span>{formatIndianDateTime(selectedInquiry.created_at)}</span>
              </div>
              <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                {selectedInquiry.message}
              </p>
            </div>

            {/* Existing replies */}
            {selectedInquiry.replies && selectedInquiry.replies.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 block">Previous Replies:</span>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {selectedInquiry.replies.map((r, i) => (
                    <div key={i} className="bg-cyan-50/60 p-3 rounded-lg border border-cyan-100 text-xs">
                      <div className="flex items-center justify-between text-slate-500 mb-1">
                        <strong className="text-[#0891b2]">{r.sender_name}</strong>
                        <span>{formatIndianDateTime(r.created_at)}</span>
                      </div>
                      <p className="text-slate-800 whitespace-pre-line">{r.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSendReply} className="space-y-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Update Ticket Status
                </label>
                <select
                  value={replyStatus}
                  onChange={(e) => setReplyStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2] bg-white text-slate-800"
                >
                  <option value="in_progress">In Progress (Under Review / Processing)</option>
                  <option value="resolved">Resolved (Complete / Dispatched / Added)</option>
                  <option value="open">Keep Open</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Admin Response Message *
                </label>
                <textarea
                  rows={4}
                  required
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder="e.g. Category 'Banarasi Silk Dupattas' has been created and is now available in your Add Product dropdown! Or: Your 100 polybags pack has been dispatched via BlueDart with tracking #..."
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedInquiry(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={replyLoading}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] rounded-xl shadow-xs transition disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {replyLoading ? (
                    <span>Sending...</span>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Reply to Seller</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: COMMISSION & SETTLEMENT SETTINGS */}
      {activeTab === "commission" && (
        <form onSubmit={handleSaveMarketplaceConfig} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  <span>Marketplace Commission & Settlement Engine</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure default platform commissions, T+7 payment settlement windows, and logistics buffers
                </p>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0891b2] hover:bg-[#0e7490] shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "Saving Changes..." : "Save Settings"}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Global Marketplace Commission (%)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={marketplaceConfig.global_commission_rate}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        global_commission_rate: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Applied to all third-party seller product sales upon successful order delivery.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Settlement Window (Days after Delivery)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={marketplaceConfig.settlement_days}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        settlement_days: parseInt(e.target.value, 10) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                  <span className="text-sm font-bold text-slate-600">Days</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Standard T+7 payout window allows customer return & dispute verification before disbursement.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Minimum Payout Threshold (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-600">₹</span>
                  <input
                    type="number"
                    step="50"
                    min="100"
                    value={marketplaceConfig.min_payout}
                    onChange={(e) =>
                      setMarketplaceConfig((prev) => ({
                        ...prev,
                        min_payout: parseFloat(e.target.value) || 500,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Minimum accumulated seller balance required to initiate automated bank transfer.
                </p>
              </div>
            </div>

            {/* Pricing Formula Buffers */}
            <div>
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Default Logistics & Packaging Buffers (Meesho/Amazon Model)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Forward Shipping Charge (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.shipping_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          shipping_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Estimated carrier handover fee added to seller payout.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    RTO Return Risk Buffer (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="5"
                      min="0"
                      value={marketplaceConfig.rto_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          rto_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Covers return transit costs on un-delivered orders.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    NP Security Polybag Fee (₹)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-600">₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marketplaceConfig.handling_fee_default}
                      onChange={(e) =>
                        setMarketplaceConfig((prev) => ({
                          ...prev,
                          handling_fee_default: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Official Nari Pehnawa tamper-evident bag fee.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 5: SELLER ACCOUNT CHANGE REQUESTS (APPROVAL & COMPARISON QUEUE) */}
      {activeTab === "change_requests" && (
        <div className="space-y-4">
          {/* Header & Description */}
          <div className="bg-indigo-50/60 p-4 rounded-2xl border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>Seller Profile & Account Update Approvals</span>
              </h3>
              <p className="text-xs text-indigo-700/80 mt-0.5">
                All vendor modifications (Name, Phone, Address, Bank Accounts, GST, PAN & Documents) are held here. Compare existing active details with requested changes before approving.
              </p>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-600 text-white shadow-2xs">
                {changeRequests.filter((r) => r.status === "pending").length} Pending Review
              </span>
            </div>
          </div>

          {/* Filters & Search */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search code, seller, phone..."
                  value={changeRequestSearch}
                  onChange={(e) => setChangeRequestSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0891b2] w-52"
                />
              </div>

              <div className="flex items-center gap-1">
                {[
                  { id: "all", label: "All Requests" },
                  { id: "pending", label: "Pending" },
                  { id: "approved", label: "Approved" },
                  { id: "rejected", label: "Rejected" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setChangeRequestStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      changeRequestStatusFilter === f.id
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={loadChangeRequests}
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              title="Refresh Queue"
            >
              <RefreshCw className={`w-4 h-4 ${loadingChangeRequests ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Change Requests Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {loadingChangeRequests ? (
              <div className="p-12 text-center text-slate-500">
                <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                <p className="text-sm">Loading change requests queue...</p>
              </div>
            ) : changeRequests.length === 0 ? (
              <div className="p-12 text-center text-slate-500">
                <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-bold text-slate-800">No change requests found</h3>
                <p className="text-xs text-slate-400 mt-1">
                  When sellers request changes to their name, phone, bank account, or KYC, they will appear here for comparison and approval.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Request Code & Date</th>
                      <th className="py-3 px-4">Seller & Shop</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Fields to Update</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {changeRequests.map((r) => {
                      const isPending = r.status === "pending";
                      const isApproved = r.status === "approved";
                      const isRejected = r.status === "rejected";
                      const fieldsList = r.changed_fields || Object.keys(r.requested_data || {});

                      return (
                        <tr key={r.id || r._id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4">
                            <span className="font-mono font-bold text-slate-900 block">{r.request_code}</span>
                            <span className="text-[10px] text-slate-400 block">
                              {formatIndianDate(r.created_at, "—")}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block">{r.shop_name}</span>
                            <span className="text-[11px] text-slate-500 block">{r.seller_name} • {r.seller_phone}</span>
                          </td>

                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700">
                              {r.category || "profile"}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {fieldsList.map((f) => (
                                <span key={f} className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-mono font-semibold">
                                  {f.replace(/_/g, " ")}
                                </span>
                              ))}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            {isApproved ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Approved</span>
                              </span>
                            ) : isRejected ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                                <XCircle className="w-3 h-3" />
                                <span>Rejected</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>Awaiting Review</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => {
                                setSelectedChangeRequest(r);
                                setChangeRequestRemarks(r.admin_remarks || "");
                              }}
                              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold border border-indigo-200 transition cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{isPending ? "Compare & Review" : "View Details"}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SIDE-BY-SIDE CHANGE REQUEST REVIEW MODAL */}
      {selectedChangeRequest && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-8">
            {/* Header */}
            <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                    {selectedChangeRequest.category?.toUpperCase() || "PROFILE"} UPDATE
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    {selectedChangeRequest.request_code}
                  </span>
                </div>
                <h3 className="text-lg font-bold mt-1 text-white">
                  {selectedChangeRequest.shop_name} ({selectedChangeRequest.seller_name})
                </h3>
                <p className="text-xs text-slate-300">
                  Phone: {selectedChangeRequest.seller_phone} • Email: {selectedChangeRequest.seller_email}
                </p>
              </div>
              <button
                onClick={() => setSelectedChangeRequest(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
              {/* Seller's Reason */}
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <span className="font-bold block mb-1">Reason for modification (Provided by Seller):</span>
                <p className="italic">{selectedChangeRequest.reason || "No explicit reason stated."}</p>
              </div>

              {/* Side-by-side comparison table */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Field-by-Field Comparison (Active vs Requested)
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700">
                        <th className="py-2.5 px-3 w-1/4">Field</th>
                        <th className="py-2.5 px-3 w-3/8 bg-slate-50 border-r border-slate-200">Current Active Data (Live in DB)</th>
                        <th className="py-2.5 px-3 w-3/8 bg-emerald-50 text-emerald-900">Requested New Data (Proposed)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {Object.keys(selectedChangeRequest.requested_data || {}).map((fieldKey) => {
                        const currentVal = selectedChangeRequest.current_data?.[fieldKey];
                        const requestedVal = selectedChangeRequest.requested_data?.[fieldKey];
                        const isDoc = fieldKey.includes("url") || fieldKey.includes("image");

                        return (
                          <tr key={fieldKey} className="hover:bg-slate-50/50">
                            <td className="py-3 px-3 font-semibold text-slate-800 capitalize">
                              {fieldKey.replace(/_/g, " ")}
                            </td>
                            <td className="py-3 px-3 bg-slate-50/70 border-r border-slate-200 text-slate-600">
                              {isDoc && currentVal ? (
                                <a href={currentVal} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline inline-flex items-center gap-1">
                                  <span>View Existing File</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span>{currentVal !== undefined && currentVal !== null && currentVal !== "" ? String(currentVal) : "—"}</span>
                              )}
                            </td>
                            <td className="py-3 px-3 bg-emerald-50/40 text-emerald-950 font-medium">
                              {isDoc && requestedVal ? (
                                <a href={requestedVal} target="_blank" rel="noreferrer" className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-1">
                                  <span>View New Uploaded File</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span className="bg-emerald-100/70 text-emerald-900 px-1.5 py-0.5 rounded font-mono font-bold">
                                  {requestedVal !== undefined && requestedVal !== null && requestedVal !== "" ? String(requestedVal) : "—"}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Admin Remarks */}
              {selectedChangeRequest.status === "pending" && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Admin Verification Remarks / Notes (Sent to Seller):
                  </label>
                  <textarea
                    rows={2}
                    value={changeRequestRemarks}
                    onChange={(e) => setChangeRequestRemarks(e.target.value)}
                    placeholder="Enter approval remarks or reason for rejection..."
                    className="w-full text-xs p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0891b2]"
                  />
                </div>
              )}

              {selectedChangeRequest.status !== "pending" && (
                <div className="p-3 bg-slate-100 rounded-xl text-xs text-slate-700">
                  <span className="font-bold">Admin Remarks: </span>
                  <span>{selectedChangeRequest.admin_remarks || "No remarks recorded."}</span>
                  <div className="text-[10px] text-slate-400 mt-1">
                    Reviewed by {selectedChangeRequest.reviewed_by || "Admin"} on{" "}
                    {formatIndianDateTime(selectedChangeRequest.reviewed_at, "—")}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                onClick={() => setSelectedChangeRequest(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 transition cursor-pointer"
              >
                Close
              </button>

              {selectedChangeRequest.status === "pending" ? (
                <div className="flex items-center gap-2">
                  <button
                    disabled={changeRequestActionLoading}
                    onClick={() => handleReviewChangeRequest(selectedChangeRequest.id || selectedChangeRequest._id, "reject", changeRequestRemarks)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject Changes</span>
                  </button>
                  <button
                    disabled={changeRequestActionLoading}
                    onClick={() => handleReviewChangeRequest(selectedChangeRequest.id || selectedChangeRequest._id, "approve", changeRequestRemarks)}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition flex items-center gap-1.5 disabled:opacity-50 shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve & Apply to Database</span>
                  </button>
                </div>
              ) : (
                <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                  selectedChangeRequest.status === "approved" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                }`}>
                  {selectedChangeRequest.status}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Sellers;

