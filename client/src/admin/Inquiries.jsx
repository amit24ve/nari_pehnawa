import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { formatIndianDate, formatIndianDateTime, getISTDateRangeBounds, parseTimestamp } from "../utils/dateTime";
import {
  MessageSquare,
  Phone,
  Mail,
  Clock,
  Search,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Briefcase,
  Store,
  HelpCircle,
  Package,
  ShieldCheck,
  Sparkles,
  Calendar,
  FileText,
  User,
  Eye,
  Check,
  X,
  Send,
  Filter,
  LayoutGrid,
  Table as TableIcon,
  Flag,
  ExternalLink,
  Save,
  CheckCheck,
  ChevronRight,
  AlertTriangle
} from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

// The 7 Required Categories (+ All)
export const INQUIRY_CATEGORIES = [
  { id: "all", label: "All Categories", icon: MessageSquare },
  { id: "seller", label: "Seller Inquiries", icon: Briefcase, color: "bg-purple-50 text-purple-700 border-purple-200" },
  { id: "vendor", label: "Vendor Inquiries", icon: Store, color: "bg-blue-50 text-blue-700 border-blue-200" },
  { id: "product", label: "Product Inquiries", icon: HelpCircle, color: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  { id: "customer_orders", label: "Customer Orders", icon: Package, color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { id: "general_contact", label: "General Contact Inquiries", icon: MessageSquare, color: "bg-slate-100 text-slate-700 border-slate-200" },
  { id: "qa", label: "QA Inquiries", icon: ShieldCheck, color: "bg-amber-50 text-amber-700 border-amber-200" },
  { id: "other_business", label: "Other Business Inquiries", icon: Sparkles, color: "bg-rose-50 text-rose-700 border-rose-200" }
];

export const getInquiryCategory = (item) => {
  const cat = (item.category || "").toLowerCase();
  const type = (item.inquiry_type || "").toLowerCase();
  const subj = (item.subject || "").toLowerCase();

  if (cat.includes("vendor") || type.includes("vendor") || subj.includes("vendor")) {
    return INQUIRY_CATEGORIES[2]; // Vendor Inquiries
  }
  if (cat.includes("seller") || type.includes("seller") || type.includes("reseller") || subj.includes("seller") || subj.includes("reseller")) {
    return INQUIRY_CATEGORIES[1]; // Seller Inquiries
  }
  if (cat.includes("qa") || cat.includes("quality") || subj.includes("quality") || subj.includes("defect") || subj.includes("damage")) {
    return INQUIRY_CATEGORIES[6]; // QA Inquiries
  }
  if (cat.includes("order") || type.includes("customization") || subj.includes("order") || subj.includes("custom") || item.product_name) {
    return INQUIRY_CATEGORIES[4]; // Customer Orders
  }
  if (cat.includes("product") || type.includes("product") || subj.includes("product") || subj.includes("question") || subj.includes("fabric") || subj.includes("size")) {
    return INQUIRY_CATEGORIES[3]; // Product Inquiries
  }
  if (cat.includes("business") || subj.includes("business") || subj.includes("partner") || subj.includes("collab") || subj.includes("b2b")) {
    return INQUIRY_CATEGORIES[7]; // Other Business Inquiries
  }
  return INQUIRY_CATEGORIES[5]; // General Contact Inquiries
};

export const getNormalizedStatus = (status) => {
  const s = (status || "Pending").toLowerCase();
  if (s.includes("solve") || s.includes("complet") || s.includes("approv") || s.includes("resolv")) {
    return "Resolved";
  }
  if (s.includes("review") || s.includes("contact") || s.includes("progress") || s.includes("quot") || s.includes("measure") || s.includes("product")) {
    return "In Progress";
  }
  return "Pending";
};

export const getInquiryPriority = (item) => {
  if (item.priority) {
    const p = item.priority.toLowerCase();
    if (p.includes("high") || p.includes("urgent")) return "High";
    if (p.includes("low")) return "Low";
    return "Medium";
  }
  // Smart inference based on category and order status
  const cat = getInquiryCategory(item).id;
  if (cat === "customer_orders" || cat === "qa") return "High";
  if (cat === "seller" || cat === "vendor") return "Medium";
  return "Low";
};

const Inquiries = () => {
  const [searchParams] = useSearchParams();
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);

  // View Mode: persisted in localStorage ('table' | 'card')
  const [viewMode, setViewMode] = useState(() => {
    return localStorage.getItem("inquiries_view_mode") || "table";
  });

  const handleViewModeChange = (mode) => {
    setViewMode(mode);
    localStorage.setItem("inquiries_view_mode", mode);
  };

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'pending' | 'in_progress' | 'resolved'
  const [priorityFilter, setPriorityFilter] = useState("all"); // 'all' | 'high' | 'medium' | 'low'
  const [dateFilter, setDateFilter] = useState("all"); // 'all' | 'today' | '7days' | '30days'

  // View Details Drawer / Modal
  const [selectedInquiry, setSelectedInquiry] = useState(null);

  // Notes and Reply
  const [notesText, setNotesText] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSuccess, setNotesSuccess] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [savingReply, setSavingReply] = useState(false);
  const [replySuccess, setReplySuccess] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [updatingPriorityId, setUpdatingPriorityId] = useState(null);

  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = viewMode === "card" ? 12 : 15;

  const fetchInquiries = () => {
    setLoading(true);
    let url = `${API_BASE_URL}/inquiries/`;
    const params = new URLSearchParams();
    if (searchTerm.trim()) params.append("search", searchTerm.trim());

    fetch(url)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setInquiries(data);
          if (selectedInquiry) {
            const found = data.find((i) => i.id === selectedInquiry.id);
            if (found) setSelectedInquiry(found);
          }
        } else {
          setInquiries([]);
        }
      })
      .catch((err) => {
        console.error("Error fetching inquiries:", err);
        setInquiries([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchInquiries();
  }, []);

  const handleStatusChange = (id, newStatus) => {
    setUpdatingStatusId(id);
    fetch(`${API_BASE_URL}/inquiries/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus })
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          const nowIso = new Date().toISOString();
          setInquiries((prev) =>
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    status: newStatus,
                    updated_at: nowIso,
                    status_history: [
                      ...(item.status_history || []),
                      { status: newStatus, timestamp: nowIso, note: `Status updated to ${newStatus}` }
                    ]
                  }
                : item
            )
          );
          if (selectedInquiry && selectedInquiry.id === id) {
            setSelectedInquiry((prev) => ({
              ...prev,
              status: newStatus,
              updated_at: nowIso,
              status_history: [
                ...(prev.status_history || []),
                { status: newStatus, timestamp: nowIso, note: `Status updated to ${newStatus}` }
              ]
            }));
          }
        } else {
          alert(res.detail || "Failed to update status");
        }
      })
      .catch((err) => {
        console.error("Status update error:", err);
        alert("Failed to update status");
      })
      .finally(() => setUpdatingStatusId(null));
  };

  const handlePriorityChange = (id, newPriority) => {
    setUpdatingPriorityId(id);
    fetch(`${API_BASE_URL}/inquiries/${id}/priority`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priority: newPriority })
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          setInquiries((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, priority: newPriority } : item
            )
          );
          if (selectedInquiry && selectedInquiry.id === id) {
            setSelectedInquiry((prev) => ({ ...prev, priority: newPriority }));
          }
        } else {
          // If priority endpoint returns error, still update local state gracefully
          setInquiries((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, priority: newPriority } : item
            )
          );
        }
      })
      .catch((err) => {
        console.error("Priority update error:", err);
        // Fallback local update
        setInquiries((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, priority: newPriority } : item
          )
        );
      })
      .finally(() => setUpdatingPriorityId(null));
  };

  const handleMarkResolved = (id) => {
    handleStatusChange(id, "Resolved");
  };

  const handleSaveNotes = (id) => {
    setSavingNotes(true);
    setNotesSuccess(false);
    fetch(`${API_BASE_URL}/inquiries/${id}/notes`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internal_notes: notesText })
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          setInquiries((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, internal_notes: notesText } : item
            )
          );
          if (selectedInquiry && selectedInquiry.id === id) {
            setSelectedInquiry((prev) => ({ ...prev, internal_notes: notesText }));
          }
          setNotesSuccess(true);
          setTimeout(() => setNotesSuccess(false), 2500);
        } else {
          alert(res.detail || "Failed to save notes");
        }
      })
      .catch((err) => {
        console.error("Notes error:", err);
        alert("Failed to save notes");
      })
      .finally(() => setSavingNotes(false));
  };

  const confirmDeleteInquiry = () => {
    if (!deleteTarget) return;
    setDeleting(true);

    fetch(`${API_BASE_URL}/inquiries/${deleteTarget.id}`, { method: "DELETE" })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          setInquiries((prev) => prev.filter((item) => item.id !== deleteTarget.id));
          if (selectedInquiry?.id === deleteTarget.id) setSelectedInquiry(null);
          setDeleteTarget(null);
        } else {
          alert(res.detail || "Failed to delete inquiry");
        }
      })
      .catch((err) => {
        console.error("Delete inquiry error:", err);
        alert("Failed to delete inquiry");
      })
      .finally(() => setDeleting(false));
  };

  const handleSaveReply = (id) => {
    if (!replyText.trim()) return;
    setSavingReply(true);
    setReplySuccess(false);
    fetch(`${API_BASE_URL}/inquiries/${id}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reply_message: replyText.trim(), status: "Resolved" })
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          const nowIso = new Date().toISOString();
          setInquiries((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, reply_message: replyText, status: "Resolved", updated_at: nowIso } : item
            )
          );
          if (selectedInquiry && selectedInquiry.id === id) {
            setSelectedInquiry((prev) => ({ ...prev, reply_message: replyText, status: "Resolved", updated_at: nowIso }));
          }
          setReplySuccess(true);
          setTimeout(() => setReplySuccess(false), 2500);
        } else {
          alert(res.detail || "Failed to save reply");
        }
      })
      .catch((err) => {
        console.error("Reply error:", err);
        alert("Failed to save reply");
      })
      .finally(() => setSavingReply(false));
  };

  const openViewModal = (inquiry) => {
    setSelectedInquiry(inquiry);
    setNotesText(inquiry.internal_notes || "");
    setReplyText(inquiry.reply_message || "");
    setNotesSuccess(false);
    setReplySuccess(false);
  };

  const getWhatsAppUrl = (item) => {
    if (!item?.phone) return "#";
    const rawDigits = item.phone.replace(/[^0-9]/g, "");
    const phoneFormatted = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits;
    const msg = `Namaste ${item.name || "Customer"}, this is Nari Pehnawa regarding your inquiry #${item.id}. How may we assist you today?`;
    return `https://wa.me/${phoneFormatted}?text=${encodeURIComponent(msg)}`;
  };

  // Filter inquiries based on Search, Category, Status, Priority, and Date
  const filteredInquiries = inquiries.filter((item) => {
    // 1. Search filter
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const matchSearch =
        (item.id && item.id.toLowerCase().includes(q)) ||
        (item.name && item.name.toLowerCase().includes(q)) ||
        (item.phone && item.phone.toLowerCase().includes(q)) ||
        (item.email && item.email.toLowerCase().includes(q)) ||
        (item.subject && item.subject.toLowerCase().includes(q)) ||
        (item.product_name && item.product_name.toLowerCase().includes(q)) ||
        (item.message && item.message.toLowerCase().includes(q));
      if (!matchSearch) return false;
    }

    // 2. Category filter
    if (categoryFilter !== "all") {
      const cat = getInquiryCategory(item);
      if (cat.id !== categoryFilter) return false;
    }

    // 3. Status filter
    if (statusFilter !== "all") {
      const normStatus = getNormalizedStatus(item.status).toLowerCase();
      if (statusFilter === "pending" && normStatus !== "pending") return false;
      if (statusFilter === "in_progress" && normStatus !== "in progress") return false;
      if (statusFilter === "resolved" && normStatus !== "resolved") return false;
    }

    // 4. Priority filter
    if (priorityFilter !== "all") {
      const p = getInquiryPriority(item).toLowerCase();
      if (p !== priorityFilter.toLowerCase()) return false;
    }

    // 5. Date filter
    if (dateFilter !== "all") {
      const itemDate = parseTimestamp(item.created_at || item.timestamp || Date.now());
      const { start, end } = getISTDateRangeBounds(dateFilter);
      if (!itemDate) return false;
      if (start && itemDate < start) return false;
      if (end && itemDate > end) return false;
    }

    return true;
  });

  const totalPages = Math.ceil(filteredInquiries.length / itemsPerPage);
  const paginatedInquiries = filteredInquiries.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Status Badge Rendering
  const renderStatusBadge = (status) => {
    const norm = getNormalizedStatus(status);
    if (norm === "Resolved") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          Resolved
        </span>
      );
    }
    if (norm === "In Progress") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
          <Clock className="w-3 h-3 text-sky-600" />
          In Progress
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        <AlertCircle className="w-3 h-3 text-amber-600" />
        Pending
      </span>
    );
  };

  // Priority Badge Rendering
  const renderPriorityBadge = (item) => {
    const priority = getInquiryPriority(item);
    if (priority === "High") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
          High
        </span>
      );
    }
    if (priority === "Low") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
          Low
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        Medium
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      
      {/* ── Top Header Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Inquiries &amp; Leads Management</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-100 text-[#0891b2]">
              CRM Desk
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Track customer questions, seller onboarding, tailoring orders, and B2B vendor inquiries in real time.
          </p>
        </div>

        {/* View Switcher and Refresh */}
        <div className="flex items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-gray-200">
            <button
              onClick={() => handleViewModeChange("table")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === "table"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-500 hover:text-gray-900"
              }`}
              title="Table View"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              onClick={() => handleViewModeChange("card")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === "card"
                  ? "bg-white text-gray-900 shadow-xs"
                  : "text-gray-500 hover:text-gray-900"
              }`}
              title="Card View"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>

          <button
            onClick={fetchInquiries}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 shadow-xs transition"
          >
            <RefreshCw className={`w-4 h-4 text-[#0891b2] ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* ── Search, Filters Bar (Category, Priority, Status, Date) ── */}
      <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by customer name, phone, email, subject, inquiry ID..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0891b2]/20 focus:border-[#0891b2]"
          />
        </div>

        {/* 4 Dropdown Filters: Category, Priority, Status, Date */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Priority Filter */}
          <div className="flex items-center gap-1.5">
            <Flag className="w-3.5 h-3.5 text-gray-400" />
            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0891b2]/20 text-gray-700 cursor-pointer"
            >
              <option value="all">All Priorities</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0891b2]/20 text-gray-700 cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>

          {/* Date Filter */}
          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0891b2]/20 text-gray-700 cursor-pointer"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
          </select>
        </div>
      </div>

      {/* ── 7 Category Section Navigation Tabs ── */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {INQUIRY_CATEGORIES.map((cat) => {
          const Icon = cat.icon || MessageSquare;
          const isActive = categoryFilter === cat.id;
          const count =
            cat.id === "all"
              ? inquiries.length
              : inquiries.filter((i) => getInquiryCategory(i).id === cat.id).length;

          return (
            <button
              key={cat.id}
              onClick={() => {
                setCategoryFilter(cat.id);
                setCurrentPage(1);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 ${
                isActive
                  ? "bg-[#0891b2] text-white shadow-xs"
                  : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cat.label}</span>
              <span
                className={`ml-1 text-[11px] px-1.5 py-0.5 rounded-full font-bold ${
                  isActive ? "bg-white/20 text-white" : "bg-slate-100 text-gray-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Main Content: Loading / Empty State ── */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center shadow-xs">
          <RefreshCw className="w-8 h-8 text-[#0891b2] animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500 font-medium">Loading inquiries &amp; leads...</p>
        </div>
      ) : filteredInquiries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center text-gray-500 shadow-xs">
          <MessageSquare className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <h3 className="text-base font-semibold text-gray-800">No inquiries found</h3>
          <p className="text-sm text-gray-400 max-w-sm mx-auto mt-1">
            There are currently no customer inquiries matching your selected search or filter criteria.
          </p>
        </div>
      ) : viewMode === "table" ? (
        /* ═══════════════════════════════════════════
           TABLE VIEW: 9 EXACT REQUIRED COLUMNS
           1. Inquiry ID
           2. Customer Name
           3. Inquiry Type
           4. Product / Service
           5. Contact Details
           6. Date
           7. Priority
           8. Status
           9. Actions
           ═══════════════════════════════════════════ */
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider">
                  <th className="py-3.5 px-4">Inquiry ID</th>
                  <th className="py-3.5 px-4">Customer Name</th>
                  <th className="py-3.5 px-4">Inquiry Type</th>
                  <th className="py-3.5 px-4">Product / Service</th>
                  <th className="py-3.5 px-4">Contact Details</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Priority</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedInquiries.map((item) => {
                  const cat = getInquiryCategory(item);
                  const CatIcon = cat.icon || MessageSquare;
                  const waUrl = getWhatsAppUrl(item);
                  const isUpdatingStatus = updatingStatusId === item.id;
                  const isUpdatingPriority = updatingPriorityId === item.id;
                  const formattedDate = formatIndianDate(item.created_at, "Recent");

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition">
                      {/* 1. Inquiry ID */}
                      <td className="py-3.5 px-4 font-mono font-bold text-[#0891b2] whitespace-nowrap">
                        <button
                          onClick={() => openViewModal(item)}
                          className="hover:underline cursor-pointer"
                        >
                          {item.id}
                        </button>
                      </td>

                      {/* 2. Customer Name */}
                      <td className="py-3.5 px-4 min-w-[150px]">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-700 text-[11px] shrink-0">
                            {item.name ? item.name.charAt(0).toUpperCase() : "U"}
                          </div>
                          <div>
                            <div className="font-semibold text-gray-900 text-xs">
                              {item.name || "Anonymous"}
                            </div>
                            {item.business_name && (
                              <div className="text-[10px] text-purple-700 font-medium truncate max-w-[130px]">
                                {item.business_name}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 3. Inquiry Type */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${cat.color || "bg-slate-100 text-slate-700 border-slate-200"}`}
                        >
                          <CatIcon className="w-3 h-3" />
                          {cat.label}
                        </span>
                      </td>

                      {/* 4. Product / Service */}
                      <td className="py-3.5 px-4 min-w-[180px] max-w-[240px]">
                        {item.product_name ? (
                          <div className="flex items-center gap-2">
                            {item.product_image && (
                              <img
                                src={item.product_image}
                                alt="Product"
                                className="w-8 h-8 object-cover rounded border border-gray-200 shrink-0"
                              />
                            )}
                            <div className="truncate">
                              <span className="font-semibold text-gray-900 text-xs truncate block">
                                {item.product_name}
                              </span>
                              <span className="text-[11px] text-gray-500 truncate block">
                                {item.subject || item.message || "Custom Order"}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="truncate">
                            <span className="font-semibold text-gray-900 text-xs truncate block">
                              {item.subject || "Customer Inquiry"}
                            </span>
                            <span className="text-[11px] text-gray-500 truncate block">
                              {item.message || "No description"}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* 5. Contact Details */}
                      <td className="py-3.5 px-4 min-w-[150px]">
                        <div className="space-y-0.5">
                          {item.phone && (
                            <div className="flex items-center gap-1.5">
                              <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                              <a
                                href={`tel:${item.phone}`}
                                className="font-medium text-gray-800 hover:text-[#0891b2]"
                              >
                                {item.phone}
                              </a>
                            </div>
                          )}
                          {item.email && (
                            <div className="flex items-center gap-1.5 text-gray-500">
                              <Mail className="w-3 h-3 text-gray-400 shrink-0" />
                              <span className="truncate max-w-[130px]">{item.email}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* 6. Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-gray-600 text-xs">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-gray-400" />
                          <span>{formattedDate}</span>
                        </div>
                      </td>

                      {/* 7. Priority */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {renderPriorityBadge(item)}
                          <select
                            disabled={isUpdatingPriority}
                            value={getInquiryPriority(item)}
                            onChange={(e) => handlePriorityChange(item.id, e.target.value)}
                            className="text-[10px] font-medium bg-slate-50 border border-gray-200 rounded-lg px-1.5 py-0.5 text-gray-600 cursor-pointer focus:outline-none"
                            title="Update Priority"
                          >
                            <option value="High">High</option>
                            <option value="Medium">Medium</option>
                            <option value="Low">Low</option>
                          </select>
                        </div>
                      </td>

                      {/* 8. Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {renderStatusBadge(item.status)}
                          <select
                            disabled={isUpdatingStatus}
                            value={getNormalizedStatus(item.status)}
                            onChange={(e) => handleStatusChange(item.id, e.target.value)}
                            className="text-[11px] font-semibold bg-slate-50 border border-gray-200 rounded-lg px-1.5 py-0.5 text-gray-700 cursor-pointer focus:outline-none"
                            title="Update Status"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Resolved">Resolved</option>
                          </select>
                        </div>
                      </td>

                      {/* 9. Actions */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => openViewModal(item)}
                            title="View Details"
                            className="p-1.5 rounded-lg text-[#0891b2] hover:bg-cyan-50 transition cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {item.phone && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Chat on WhatsApp"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                            >
                              <Send className="w-4 h-4" />
                            </a>
                          )}
                          {getNormalizedStatus(item.status) !== "Resolved" && (
                            <button
                              onClick={() => handleMarkResolved(item.id)}
                              title="Mark as Resolved"
                              className="p-1.5 rounded-lg text-teal-600 hover:bg-teal-50 transition cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => setDeleteTarget(item)}
                            title="Delete Inquiry"
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="flex justify-between items-center bg-white border-t border-gray-200 p-4 text-xs">
              <span className="text-gray-500">
                Showing page {currentPage} of {totalPages} ({filteredInquiries.length} total)
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3.5 py-1.5 bg-slate-50 border border-gray-200 rounded-xl text-gray-700 font-semibold disabled:opacity-40 hover:bg-slate-100 transition"
                >
                  Previous
                </button>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3.5 py-1.5 bg-slate-50 border border-gray-200 rounded-xl text-gray-700 font-semibold disabled:opacity-40 hover:bg-slate-100 transition"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ═══════════════════════════════════════════
           CARD VIEW: LUXURY COMPACT INQUIRY CARDS
           ═══════════════════════════════════════════ */
        <div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {paginatedInquiries.map((item) => {
              const cat = getInquiryCategory(item);
              const CatIcon = cat.icon || MessageSquare;
              const waUrl = getWhatsAppUrl(item);
              const formattedDate = formatIndianDate(item.created_at, "Recent");

              return (
                <div
                  key={item.id}
                  className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between"
                >
                  {/* Top Badges: Category, Priority, Status */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${cat.color || "bg-slate-100 text-slate-700 border-slate-200"}`}
                      >
                        <CatIcon className="w-3 h-3" />
                        {cat.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {renderPriorityBadge(item)}
                        {renderStatusBadge(item.status)}
                      </div>
                    </div>

                    {/* Inquiry ID & Date */}
                    <div className="flex items-center justify-between text-[11px] text-gray-400 mb-2 font-mono">
                      <span className="font-bold text-[#0891b2]">#{item.id}</span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {formattedDate}
                      </span>
                    </div>

                    {/* Customer Info */}
                    <div className="mb-3">
                      <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-gray-400" />
                        {item.name || "Anonymous Customer"}
                      </h3>
                      <div className="mt-1 space-y-0.5 text-xs">
                        {item.phone && (
                          <div className="flex items-center gap-1.5 text-gray-600">
                            <Phone className="w-3 h-3 text-emerald-600" />
                            <a href={`tel:${item.phone}`} className="hover:text-[#0891b2]">
                              {item.phone}
                            </a>
                          </div>
                        )}
                        {item.email && (
                          <div className="flex items-center gap-1.5 text-gray-500">
                            <Mail className="w-3 h-3 text-gray-400" />
                            <span className="truncate">{item.email}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Product / Service Reference */}
                    {(item.product_name || item.subject) && (
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-gray-100 mb-3 flex items-center gap-2.5">
                        {item.product_image && (
                          <img
                            src={item.product_image}
                            alt="Product"
                            className="w-10 h-10 object-cover rounded-lg border border-gray-200 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-800 text-xs truncate">
                            {item.product_name || item.subject}
                          </p>
                          {item.product_price && (
                            <p className="text-[11px] font-bold text-[#0891b2]">
                              ₹{Number(item.product_price).toLocaleString()}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Message Preview */}
                    <div className="mb-4">
                      <p className="text-xs text-gray-600 line-clamp-2 italic bg-amber-50/50 p-2 rounded-lg border border-amber-100">
                        "{item.message || item.additional_instructions || "No custom message provided."}"
                      </p>
                    </div>
                  </div>

                  {/* Card Actions Footer */}
                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                    <button
                      onClick={() => openViewModal(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0891b2] hover:bg-[#06b6d4] text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Details</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {item.phone && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition border border-emerald-200"
                          title="Chat on WhatsApp"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {getNormalizedStatus(item.status) !== "Resolved" && (
                        <button
                          onClick={() => handleMarkResolved(item.id)}
                          className="p-1.5 rounded-lg text-teal-600 hover:bg-teal-50 transition border border-teal-200 cursor-pointer"
                          title="Mark Resolved"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setDeleteTarget(item)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition border border-gray-200 cursor-pointer"
                        title="Delete Inquiry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="flex justify-between items-center bg-white border border-gray-200 rounded-2xl p-4 text-xs mt-4">
              <span className="text-gray-500">
                Showing page {currentPage} of {totalPages} ({filteredInquiries.length} total)
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3.5 py-1.5 bg-slate-50 border border-gray-200 rounded-xl text-gray-700 font-semibold disabled:opacity-40 hover:bg-slate-100 transition"
                >
                  Previous
                </button>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3.5 py-1.5 bg-slate-50 border border-gray-200 rounded-xl text-gray-700 font-semibold disabled:opacity-40 hover:bg-slate-100 transition"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: FULL INQUIRY DETAILS DRAWER / PANEL ── */}
      {selectedInquiry && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setSelectedInquiry(null)}
        >
          <div
            className="bg-white border border-gray-200 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-300">
                  {selectedInquiry.id}
                </span>
                <div>
                  <h3 className="font-bold text-sm text-gray-900">
                    Inquiry Details &amp; Customer Follow-up
                  </h3>
                  <span className="text-[11px] text-gray-500">
                    Category: <strong>{getInquiryCategory(selectedInquiry).label}</strong> • Received:{" "}
                    {formatIndianDateTime(selectedInquiry.created_at, "Recent")}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setSelectedInquiry(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              
              {/* Quick Status and Priority Bar */}
              <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-gray-200 flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide">
                      Status:
                    </span>
                    {renderStatusBadge(selectedInquiry.status)}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide">
                      Priority:
                    </span>
                    {renderPriorityBadge(selectedInquiry)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-gray-500 uppercase mr-1">Status:</span>
                  <button
                    onClick={() => handleStatusChange(selectedInquiry.id, "Pending")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      getNormalizedStatus(selectedInquiry.status) === "Pending"
                        ? "bg-amber-100 text-amber-800 border-amber-300"
                        : "bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Pending
                  </button>
                  <button
                    onClick={() => handleStatusChange(selectedInquiry.id, "In Progress")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      getNormalizedStatus(selectedInquiry.status) === "In Progress"
                        ? "bg-sky-100 text-sky-800 border-sky-300"
                        : "bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    In Progress
                  </button>
                  <button
                    onClick={() => handleStatusChange(selectedInquiry.id, "Resolved")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      getNormalizedStatus(selectedInquiry.status) === "Resolved"
                        ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                        : "bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Resolved
                  </button>
                </div>
              </div>

              {/* Customer Contact & Direct Options */}
              <div className="bg-slate-50 p-4 rounded-xl border border-gray-200 space-y-3">
                <span className="text-xs font-extrabold uppercase tracking-wide text-gray-700 block">
                  Customer Information &amp; Direct Contact
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-bold">Name</span>
                    <strong className="text-gray-900 text-sm">{selectedInquiry.name}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-bold">Phone Number</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <a href={`tel:${selectedInquiry.phone}`} className="font-bold text-emerald-700 hover:underline">
                        {selectedInquiry.phone}
                      </a>
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-bold">Email</span>
                    {selectedInquiry.email ? (
                      <a href={`mailto:${selectedInquiry.email}`} className="font-semibold text-[#0891b2] hover:underline truncate block">
                        {selectedInquiry.email}
                      </a>
                    ) : (
                      <span className="text-gray-400 italic">Not provided</span>
                    )}
                  </div>
                  {(selectedInquiry.delivery_address || selectedInquiry.shipping_full_address) && (
                    <div className="sm:col-span-3 pt-2 border-t border-gray-200">
                      <span className="text-gray-400 block text-[10px] uppercase font-bold">Address / City</span>
                      <p className="text-gray-800 font-medium mt-0.5">
                        {selectedInquiry.delivery_address || selectedInquiry.shipping_full_address}
                      </p>
                    </div>
                  )}
                </div>

                {/* Quick Contact Action Bar */}
                <div className="pt-2 border-t border-gray-200 flex items-center gap-2">
                  {selectedInquiry.phone && (
                    <a
                      href={getWhatsAppUrl(selectedInquiry)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs"
                    >
                      <Send className="w-3 h-3" /> WhatsApp
                    </a>
                  )}
                  {selectedInquiry.phone && (
                    <a
                      href={`tel:${selectedInquiry.phone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg text-xs font-semibold"
                    >
                      <Phone className="w-3 h-3 text-emerald-600" /> Call Customer
                    </a>
                  )}
                  {selectedInquiry.email && (
                    <a
                      href={`mailto:${selectedInquiry.email}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg text-xs font-semibold"
                    >
                      <Mail className="w-3 h-3 text-[#0891b2]" /> Send Email
                    </a>
                  )}
                </div>
              </div>

              {/* Product Reference */}
              {(selectedInquiry.product_name || selectedInquiry.product_image || selectedInquiry.product_price) && (
                <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-2">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-gray-700 block">
                    Product Reference
                  </span>
                  <div className="flex items-center gap-3">
                    {selectedInquiry.product_image && (
                      <img
                        src={selectedInquiry.product_image}
                        alt={selectedInquiry.product_name}
                        className="w-14 h-16 object-cover rounded-lg border border-gray-200 shadow-2xs"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-gray-900">
                        {selectedInquiry.product_name}
                      </h4>
                      {selectedInquiry.product_price && (
                        <p className="text-xs font-extrabold text-[#0891b2] mt-0.5">
                          ₹{Number(selectedInquiry.product_price).toLocaleString()}
                        </p>
                      )}
                      {selectedInquiry.custom_color && (
                        <p className="text-[11px] text-gray-500">Color: {selectedInquiry.custom_color}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Customer Message */}
              {(selectedInquiry.message || selectedInquiry.additional_instructions) && (
                <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                    Customer Message &amp; Instructions:
                  </span>
                  <p className="text-xs text-amber-950 font-normal leading-relaxed whitespace-pre-line">
                    {selectedInquiry.message || selectedInquiry.additional_instructions}
                  </p>
                </div>
              )}

              {/* Internal Notes Management */}
              <div className="bg-slate-50 p-4 rounded-xl border border-gray-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#0891b2]" />
                    <span>Internal CRM Notes &amp; Follow-up Details</span>
                  </label>
                  {notesSuccess && (
                    <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Note saved!
                    </span>
                  )}
                </div>
                <textarea
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  placeholder="Record customer preferences, quotation agreed, follow-up call notes..."
                  rows={3}
                  className="w-full p-3 text-xs bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-[#0891b2] font-medium text-gray-800"
                />
                <button
                  disabled={savingNotes}
                  onClick={() => handleSaveNotes(selectedInquiry.id)}
                  className="px-4 py-2 bg-[#0891b2] hover:bg-[#06b6d4] text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingNotes ? "Saving..." : "Save Internal Note"}</span>
                </button>
              </div>

              {/* Official Reply */}
              <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-300 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-emerald-950 uppercase tracking-wide flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Official Reply / Answer</span>
                  </label>
                  {replySuccess && (
                    <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Reply saved &amp; resolved!
                    </span>
                  )}
                </div>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type the official answer / reply to this inquiry..."
                  rows={2}
                  className="w-full p-3 text-xs bg-white border border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-600 font-medium text-gray-800"
                />
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={savingReply || !replyText.trim()}
                    onClick={() => handleSaveReply(selectedInquiry.id)}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{savingReply ? "Saving..." : "Save Reply & Mark Resolved"}</span>
                  </button>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-gray-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(selectedInquiry)}
                className="px-3.5 py-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Inquiry</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedInquiry(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-gray-700 border border-gray-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE CONFIRMATION DIALOG ── */}
      {deleteTarget && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-60 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-gray-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-600 mb-4">
              <div className="p-3 bg-rose-50 rounded-xl border border-rose-100">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-base">Delete Inquiry?</h3>
                <p className="text-xs text-gray-500 font-mono">ID: {deleteTarget.id}</p>
              </div>
            </div>

            <p className="text-sm text-gray-600 mb-5 leading-relaxed">
              Are you sure you want to permanently delete this inquiry from <strong>{deleteTarget.name || "Customer"}</strong>?
              This record and all internal follow-up notes will be permanently removed.
            </p>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl border border-gray-200 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteInquiry}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default Inquiries;
