import React, { useState, useEffect, useCallback } from "react";
import {
  CreditCard,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Download,
  Banknote,
  ShieldCheck,
  RotateCcw,
  AlertTriangle,
  X,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Trash2,
} from "lucide-react";
import {
  formatIndianDateTime,
  getIndianDateInputValue,
  getISTDateRangeBounds,
} from "../utils/dateTime";
import { resolveImageUrl } from "../utils/imageUrl";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const getAuthHeaders = () => {
  const token = localStorage.getItem("neel_token") || localStorage.getItem("token") || "";
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
};

const formatINR = (val) => `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default function PaymentHistory() {
  const [payments, setPayments] = useState([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  // Filters & Pagination
  const [searchTerm, setSearchTerm] = useState("");
  const [gatewayFilter, setGatewayFilter] = useState("all"); // all | razorpay | cod
  const [statusFilter, setStatusFilter] = useState("all"); // all | successful | pending | failed | refunded
  const [dateFilter, setDateFilter] = useState("all"); // all | today | yesterday | 7days | 30days | custom
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [page, setPage] = useState(1);
  const limit = 20;

  // Detail Drawer
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState(null);

  // COD Collection Modal
  const [codModalTx, setCodModalTx] = useState(null);
  const [codMethod, setCodMethod] = useState("Cash");
  const [codNotes, setCodNotes] = useState("");
  const [codSubmitting, setCodSubmitting] = useState(false);

  // Refund Modal
  const [refundModalTx, setRefundModalTx] = useState(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  // Reconciliation Modal
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [reconcileData, setReconcileData] = useState(null);
  const [resolvingId, setResolvingId] = useState("");

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  };

  const getEffectiveDateParams = useCallback(() => {
    if (dateFilter === "all") return { start: "", end: "" };
    if (dateFilter === "custom") return { start: customStart, end: customEnd };
    const { start, end } = getISTDateRangeBounds(dateFilter);
    return {
      start: start ? getIndianDateInputValue(start) : "",
      end: end ? getIndianDateInputValue(end) : "",
    };
  }, [dateFilter, customStart, customEnd]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { start, end } = getEffectiveDateParams();
      const txParams = new URLSearchParams({
        skip: String((page - 1) * limit),
        limit: String(limit),
      });
      if (gatewayFilter !== "all") txParams.set("gateway", gatewayFilter);
      if (statusFilter !== "all") txParams.set("status", statusFilter);
      if (searchTerm.trim()) txParams.set("search", searchTerm.trim());
      if (start) txParams.set("start_date", start);
      if (end) txParams.set("end_date", end);

      const ovParams = new URLSearchParams();
      if (start) ovParams.set("start_date", start);
      if (end) ovParams.set("end_date", end);

      const headers = getAuthHeaders();
      const [txRes, ovRes] = await Promise.all([
        fetch(`${API_BASE_URL}/payments/admin/transactions?${txParams}`, { headers }),
        fetch(`${API_BASE_URL}/payments/admin/overview?${ovParams}`, { headers }),
      ]);

      if (!txRes.ok) {
        const err = await txRes.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to load payment transactions");
      }
      const txData = await txRes.json();
      setPayments(txData.payments || []);
      setTotal(txData.total || 0);

      if (ovRes.ok) {
        const ovData = await ovRes.json();
        setStats(ovData);
      }
    } catch (err) {
      setError(err.message || "Unable to fetch payment records");
    } finally {
      setLoading(false);
    }
  }, [page, gatewayFilter, statusFilter, searchTerm, getEffectiveDateParams]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openTransactionDetail = async (tx) => {
    setSelectedDetail({ transaction: tx, logs: [], webhooks: [], cod_history: [] });
    setDetailLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/payments/admin/transactions/${tx.id}`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedDetail(data);
      }
    } catch {
      // keep basic summary
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExportCSV = async () => {
    try {
      const { start, end } = getEffectiveDateParams();
      const params = new URLSearchParams();
      if (gatewayFilter !== "all") params.set("gateway", gatewayFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (searchTerm.trim()) params.set("search", searchTerm.trim());
      if (start) params.set("start_date", start);
      if (end) params.set("end_date", end);

      const res = await fetch(`${API_BASE_URL}/payments/admin/export?${params}`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nari_pehnawa_payments_${getIndianDateInputValue()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "CSV export failed");
    }
  };

  const handleMarkCodCollected = async (e) => {
    e.preventDefault();
    if (!codModalTx) return;
    setCodSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/payments/admin/cod/${codModalTx.order_id}/collect`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          collection_method: codMethod,
          amount: codModalTx.final_paid_amount,
          notes: codNotes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to record COD collection");
      showToast("COD payment collection verified and recorded.");
      setCodModalTx(null);
      setCodNotes("");
      fetchData();
      if (selectedDetail?.transaction?.id === codModalTx.id) {
        openTransactionDetail(codModalTx);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCodSubmitting(false);
    }
  };

  const handleInitiateRefund = async (e) => {
    e.preventDefault();
    if (!refundModalTx) return;
    setRefundSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/payments/admin/refund`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          order_id: refundModalTx.order_id,
          amount: refundAmount ? Number(refundAmount) : undefined,
          reason: refundReason || "Admin initiated refund",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to initiate refund");
      showToast(`Refund processed (Status: ${data.refund?.status || "initiated"}).`);
      setRefundModalTx(null);
      setRefundAmount("");
      setRefundReason("");
      fetchData();
    } catch (err) {
      setError(err.message);
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleRunReconcile = async () => {
    setReconcileOpen(true);
    setReconcileLoading(true);
    setReconcileData(null);
    try {
      const res = await fetch(`${API_BASE_URL}/payments/admin/reconcile`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Reconciliation failed");
      setReconcileData(data);
    } catch (err) {
      setError(err.message);
      setReconcileOpen(false);
    } finally {
      setReconcileLoading(false);
    }
  };

  const handleResolveMismatch = async (rzPaymentId) => {
    setResolvingId(rzPaymentId);
    try {
      const res = await fetch(`${API_BASE_URL}/payments/admin/reconcile/resolve`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ razorpay_payment_id: rzPaymentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to reconcile payment");
      showToast(data.message || "Payment reconciled.");
      handleRunReconcile();
      fetchData();
    } catch (err) {
      setError(err.message);
    } finally {
      setResolvingId("");
    }
  };

  const handleDeletePayment = async (p) => {
    if (!window.confirm(`Delete payment record ${p.transaction_id}?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/payments/${p.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Failed to delete payment record");
      showToast("Payment record deleted.");
      fetchData();
    } catch (err) {
      setError(err.message);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "captured":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Paid (Online)
          </span>
        );
      case "cod_completed":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> COD Collected
          </span>
        );
      case "cod_pending":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <Clock className="w-3 h-3" /> COD Pending
          </span>
        );
      case "refunded":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <RotateCcw className="w-3 h-3" /> Refunded
          </span>
        );
      case "refund_initiated":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <RotateCcw className="w-3 h-3" /> Refund Processing
          </span>
        );
      case "authorized":
      case "created":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
            <Clock className="w-3 h-3" /> Pending
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
            <XCircle className="w-3 h-3" /> Failed
          </span>
        );
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <CreditCard className="w-6 h-6 text-[#8B0000]" />
            Real-Time Payment &amp; COD Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Live Razorpay transactions, COD collections, refunds, webhooks &amp; gateway reconciliation (IST)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunReconcile}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a1a2f] text-white text-xs font-bold hover:bg-slate-800 transition cursor-pointer"
          >
            <GitCompare className="w-4 h-4 text-[#e6c786]" /> Reconcile Razorpay
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 transition cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Sync
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> {error}
          </span>
          <button onClick={() => setError("")} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unified Revenue & Transaction Metrics */}
      {stats && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-bold uppercase text-slate-500">Net Collected Revenue</span>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">{formatINR(stats.net_collected_revenue)}</p>
              <span className="text-[11px] text-slate-400">Online + Verified COD − Refunds</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-bold uppercase text-slate-500">Total Online Revenue (Razorpay)</span>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">{formatINR(stats.total_online_revenue)}</p>
              <span className="text-[11px] text-slate-400">{stats.total_online_payments} online attempt(s)</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-bold uppercase text-slate-500">Total COD Collection</span>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">{formatINR(stats.total_cod_collection)}</p>
              <span className="text-[11px] text-amber-700 font-semibold">
                Pending Collection: {formatINR(stats.total_cod_pending_amount)}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-bold uppercase text-slate-500">Total Refunded Amount</span>
              <p className="text-2xl font-extrabold text-purple-700 mt-1">{formatINR(stats.total_refund_amount)}</p>
              <span className="text-[11px] text-slate-400">{stats.refunded_payments} refunded transaction(s)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              ["Total Payments", stats.total_payments, "text-slate-900"],
              ["Online (Razorpay)", stats.total_online_payments, "text-blue-700"],
              ["COD Orders", stats.total_cod_orders, "text-amber-700"],
              ["Successful", stats.total_successful_payments, "text-emerald-700"],
              ["Pending", stats.pending_payments, "text-sky-700"],
              ["Failed", stats.failed_payments, "text-red-600"],
              ["Refunded", stats.refunded_payments, "text-purple-700"],
            ].map(([label, val, cls]) => (
              <div key={label} className="bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">{label}</span>
                <span className={`text-lg font-extrabold ${cls}`}>{val}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search Order ID, Payment ID, Txn ID, Name, Email, Mobile..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#8B0000]/20"
            />
          </div>

          <select
            value={gatewayFilter}
            onChange={(e) => {
              setGatewayFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
          >
            <option value="all">All Gateways</option>
            <option value="razorpay">Razorpay (Online)</option>
            <option value="cod">Cash on Delivery (COD)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="successful">Successful / Collected</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>

          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
          >
            <option value="all">All Dates (IST)</option>
            <option value="today">Today (IST)</option>
            <option value="yesterday">Yesterday (IST)</option>
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </select>
        </div>

        {dateFilter === "custom" && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
            <span className="text-xs text-slate-500">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
        )}
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
              <tr>
                <th className="py-3 px-4">Transaction / Gateway ID</th>
                <th className="py-3 px-4">Order ID</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Gateway &amp; Method</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Payment Status</th>
                <th className="py-3 px-4">Order Status</th>
                <th className="py-3 px-4">Date (IST)</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    Loading real-time payment transactions...
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    No matching payment transactions found.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => openTransactionDetail(p)}
                    className="hover:bg-slate-50/80 transition cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      <span className="block truncate max-w-[150px]">{p.transaction_id}</span>
                      {p.reference_id && (
                        <span className="text-[10px] text-slate-400 font-normal block">
                          Ref: {p.reference_id}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#8B0000]">
                      {p.order_number || "—"}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 block">{p.customer_name}</span>
                      <span className="text-[11px] text-slate-500 block">{p.customer_phone || p.customer_email || "—"}</span>
                    </td>
                    <td className="py-3 px-4 max-w-[180px] truncate text-slate-700" title={p.product_summary}>
                      {p.product_summary}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 block">{p.payment_gateway}</span>
                      <span className="text-[10px] uppercase text-slate-500">{p.payment_method_detail}</span>
                    </td>
                    <td className="py-3 px-4 font-extrabold text-slate-900">
                      {formatINR(p.final_paid_amount)}
                      {p.refund_amount > 0 && (
                        <span className="block text-[10px] text-purple-700 font-semibold">
                          Refunded: {formatINR(p.refund_amount)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">{getStatusBadge(p.status)}</td>
                    <td className="py-3 px-4 capitalize font-semibold text-slate-700">
                      {p.order_status}
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {formatIndianDateTime(p.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openTransactionDetail(p)}
                          className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600"
                          title="View Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {p.payment_gateway === "COD" && p.status === "cod_pending" && p.order_id && (
                          <button
                            type="button"
                            onClick={() => setCodModalTx(p)}
                            className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700"
                            title="Verify COD Collection"
                          >
                            <Banknote className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeletePayment(p)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-500"
                          title="Delete Record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing {payments.length} of {total} transaction(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Transaction Details Drawer */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl flex flex-col">
            <div className="px-6 py-4 bg-[#0a1a2f] text-white flex items-center justify-between sticky top-0 z-10">
              <div>
                <h3 className="text-base font-bold">
                  Transaction #{selectedDetail.transaction.transaction_id}
                </h3>
                <p className="text-xs text-slate-300">
                  Order #{selectedDetail.transaction.order_number} •{" "}
                  {formatIndianDateTime(selectedDetail.transaction.created_at)}
                </p>
              </div>
              <button
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 text-xs sm:text-sm">
              {detailLoading && <p className="text-xs text-slate-400">Loading full audit trail...</p>}

              {/* Gateway & Status */}
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Status</span>
                  <div className="mt-1">{getStatusBadge(selectedDetail.transaction.status)}</div>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Final Paid / COD Amount</span>
                  <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                    {formatINR(selectedDetail.transaction.final_paid_amount)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Razorpay Payment ID</span>
                  <p className="font-mono text-xs text-slate-800">{selectedDetail.transaction.razorpay_payment_id || "—"}</p>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Razorpay Order ID</span>
                  <p className="font-mono text-xs text-slate-800">{selectedDetail.transaction.razorpay_order_id || "—"}</p>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Method &amp; Reference</span>
                  <p className="text-xs font-semibold text-slate-800 capitalize">
                    {selectedDetail.transaction.payment_gateway} ({selectedDetail.transaction.payment_method_detail})
                    {selectedDetail.transaction.reference_id ? ` • Ref: ${selectedDetail.transaction.reference_id}` : ""}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Customer</span>
                  <p className="font-bold text-slate-800">{selectedDetail.transaction.customer_name}</p>
                  <p className="text-xs text-slate-500">
                    {selectedDetail.transaction.customer_phone} • {selectedDetail.transaction.customer_email}
                  </p>
                </div>
              </div>

              {/* COD Collection Info */}
              {selectedDetail.transaction.payment_gateway === "COD" && (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60 flex items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-amber-900">
                      COD Collection Status: {selectedDetail.transaction.payment_received ? "Collected & Verified" : "Pending Collection"}
                    </p>
                    {selectedDetail.transaction.collection_date && (
                      <p className="text-amber-800">
                        Collected on {formatIndianDateTime(selectedDetail.transaction.collection_date)} via{" "}
                        {selectedDetail.transaction.collection_method}
                      </p>
                    )}
                  </div>
                  {!selectedDetail.transaction.payment_received && selectedDetail.transaction.order_id && (
                    <button
                      type="button"
                      onClick={() => setCodModalTx(selectedDetail.transaction)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
                    >
                      Mark COD Collected
                    </button>
                  )}
                </div>
              )}

              {/* Order Items */}
              {selectedDetail.transaction.items?.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Order Items</h4>
                  <div className="space-y-2">
                    {selectedDetail.transaction.items.map((it, idx) => (
                      <div key={idx} className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200">
                        <img
                          src={resolveImageUrl(it.product_image || it.image)}
                          alt=""
                          className="w-12 h-12 rounded-lg object-cover bg-slate-100"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-slate-900 text-xs truncate">{it.product_name || it.name}</p>
                          <p className="text-[11px] text-slate-500">
                            Size: {it.size || "Free Size"} • Qty: {it.quantity || 1} {it.sku ? `• SKU: ${it.sku}` : ""}
                          </p>
                        </div>
                        <span className="font-bold text-slate-900 text-xs">
                          {formatINR((it.price || 0) * (it.quantity || 1))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Price Breakdown */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatINR(selectedDetail.transaction.subtotal)}</span>
                </div>
                {selectedDetail.transaction.discount_amount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount {selectedDetail.transaction.coupon_code ? `(${selectedDetail.transaction.coupon_code})` : ""}</span>
                    <span>-{formatINR(selectedDetail.transaction.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Shipping</span>
                  <span>{formatINR(selectedDetail.transaction.shipping_fee)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax / GST</span>
                  <span>{formatINR(selectedDetail.transaction.tax_amount)}</span>
                </div>
                <div className="flex justify-between font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>Final Payable</span>
                  <span>{formatINR(selectedDetail.transaction.final_paid_amount)}</span>
                </div>
              </div>

              {/* Refund Action */}
              {selectedDetail.transaction.order_id &&
                ["captured", "cod_completed"].includes(selectedDetail.transaction.status) && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setRefundModalTx(selectedDetail.transaction);
                        setRefundAmount(String(selectedDetail.transaction.final_paid_amount));
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 text-white text-xs font-bold hover:bg-purple-800"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Initiate Refund
                    </button>
                  </div>
                )}

              {/* Audit Logs */}
              {selectedDetail.logs?.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Gateway &amp; Audit Logs</h4>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {selectedDetail.logs.map((lg, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-800">{lg.event_type}</span>
                          {lg.error && <span className="text-red-600 block">{lg.error}</span>}
                        </div>
                        <span className="text-slate-400 whitespace-nowrap">{formatIndianDateTime(lg.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* COD Collection Modal */}
      {codModalTx && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleMarkCodCollected} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Verify COD Payment Collection</h3>
            <p className="text-xs text-slate-600">
              Confirm collection of <strong>{formatINR(codModalTx.final_paid_amount)}</strong> for Order{" "}
              <strong>{codModalTx.order_number}</strong>.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Collection Method</label>
              <select
                value={codMethod}
                onChange={(e) => setCodMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="UPI on Delivery">UPI on Delivery</option>
                <option value="Card on Delivery">Card on Delivery</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Verification Notes</label>
              <input
                type="text"
                value={codNotes}
                onChange={(e) => setCodNotes(e.target.value)}
                placeholder="Courier settlement ref / notes"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCodModalTx(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={codSubmitting}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {codSubmitting ? "Saving..." : "Confirm Collection"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Refund Modal */}
      {refundModalTx && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleInitiateRefund} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Initiate Refund</h3>
            <p className="text-xs text-slate-600">
              Order <strong>{refundModalTx.order_number}</strong> • Max refundable:{" "}
              <strong>{formatINR(refundModalTx.final_paid_amount)}</strong>
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Refund Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                max={refundModalTx.final_paid_amount}
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Reason</label>
              <input
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Customer return / cancellation"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRefundModalTx(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={refundSubmitting}
                className="px-4 py-2 rounded-xl bg-purple-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {refundSubmitting ? "Processing..." : "Process Refund"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Razorpay Reconciliation Modal */}
      {reconcileOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#0a1a2f]" /> Razorpay Gateway Reconciliation
              </h3>
              <button onClick={() => setReconcileOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            {reconcileLoading ? (
              <p className="text-sm text-slate-500 py-8 text-center">Fetching live transactions from Razorpay API...</p>
            ) : reconcileData ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="text-slate-500 block">Checked Payments</span>
                    <strong className="text-lg">{reconcileData.checked_razorpay_payments}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="text-slate-500 block">Missing / Pending in DB</span>
                    <strong className="text-lg text-amber-700">
                      {(reconcileData.rzp_captured_db_pending?.length || 0) + (reconcileData.rzp_captured_db_missing?.length || 0)}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="text-slate-500 block">Amount / Refund Mismatches</span>
                    <strong className="text-lg text-red-600">
                      {(reconcileData.amount_mismatches?.length || 0) + (reconcileData.refund_mismatches?.length || 0)}
                    </strong>
                  </div>
                </div>

                {[
                  ...(reconcileData.rzp_captured_db_pending || []),
                  ...(reconcileData.rzp_captured_db_missing || []),
                ].map((item) => (
                  <div
                    key={item.razorpay_payment_id}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-slate-900 font-mono">{item.razorpay_payment_id}</p>
                      <p className="text-slate-600">
                        Captured in Razorpay ({formatINR(item.amount)}) • DB: {item.db_status || "Missing"}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={resolvingId === item.razorpay_payment_id}
                      onClick={() => handleResolveMismatch(item.razorpay_payment_id)}
                      className="px-3 py-1.5 rounded-lg bg-[#0a1a2f] text-white font-bold"
                    >
                      {resolvingId === item.razorpay_payment_id ? "Syncing..." : "Reconcile"}
                    </button>
                  </div>
                ))}

                {reconcileData.rzp_captured_db_pending?.length === 0 &&
                  reconcileData.rzp_captured_db_missing?.length === 0 &&
                  reconcileData.amount_mismatches?.length === 0 &&
                  reconcileData.db_captured_rzp_unverified?.length === 0 && (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-center">
                      All Razorpay payments and refunds are 100% synchronized with the database.
                    </div>
                  )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
