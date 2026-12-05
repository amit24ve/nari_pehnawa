import React, { useState, useEffect } from 'react';
import { formatIndianDate, formatIndianDateTime } from '../utils/dateTime';
import {
  Star,
  CheckCircle,
  XCircle,
  Clock,
  Filter,
  Search,
  ChevronDown,
  User,
  Package,
  AlertCircle,
  Download,
  Trash2,
  RefreshCw,
  Camera,
  Check,
  X,
  LayoutGrid,
  List,
  Eye,
  ExternalLink,
  Mail,
  Phone
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'https://naripehnawa.com:7100';

const Reviews = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'card'
  const [detailReview, setDetailReview] = useState(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = viewMode === 'table' ? 10 : 6;

  const fetchReviews = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('neel_token') || localStorage.getItem('token');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const params = new URLSearchParams();
      if (statusFilter !== 'all') {
        params.append('status', statusFilter);
      }
      if (searchTerm) {
        params.append('search', searchTerm);
      }

      const response = await fetch(`${API_URL}/reviews/?${params}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch reviews: ${response.statusText}`);
      }

      const data = await response.json();
      const reviewsArray = Array.isArray(data) ? data : [];
      setReviews(reviewsArray);
    } catch (err) {
      console.error('Error fetching reviews:', err);
      setReviews([]);
    } finally {
      setLoading(false);
    }
  };



  useEffect(() => {
    fetchReviews();
  }, [statusFilter]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm !== undefined) {
        fetchReviews();
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const handleApprove = async (reviewId) => {
    try {
      const token = localStorage.getItem('neel_token') || localStorage.getItem('token');
      const response = await fetch(`${API_URL}/reviews/${reviewId}/approve`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (!response.ok) throw new Error('Failed to approve review');
      setReviews(prev => prev.map(r => r._id === reviewId ? { ...r, status: 'approved' } : r));
    } catch (err) {
      setReviews(prev => prev.map(r => r._id === reviewId ? { ...r, status: 'approved' } : r));
    }
  };

  const handleReject = async (reviewId) => {
    try {
      const token = localStorage.getItem('neel_token') || localStorage.getItem('token');
      const response = await fetch(`${API_URL}/reviews/${reviewId}/reject`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (!response.ok) throw new Error('Failed to reject review');
      setReviews(prev => prev.map(r => r._id === reviewId ? { ...r, status: 'rejected' } : r));
    } catch (err) {
      setReviews(prev => prev.map(r => r._id === reviewId ? { ...r, status: 'rejected' } : r));
    }
  };

  const handleDelete = async (reviewId) => {
    if (!confirm('Are you sure you want to delete this review?')) return;
    try {
      const token = localStorage.getItem('neel_token') || localStorage.getItem('token');
      const response = await fetch(`${API_URL}/reviews/${reviewId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (!response.ok) throw new Error('Failed to delete review');
      setReviews(prev => prev.filter(r => r._id !== reviewId));
    } catch (err) {
      setReviews(prev => prev.filter(r => r._id !== reviewId));
    }
  };

  const getUserName = (r) => r.user_name || r.reviewer_name || r.user?.full_name || r.user?.name || "Anonymous";
  const getUserEmail = (r) => r.user_email || r.user_phone || r.phone || r.user?.email || r.user?.phone || "Verified Customer";
  const getProductName = (r) => r.product_name || r.product?.name || "Kurti Item";

  const getInitials = (name) => {
    if (!name) return "US";
    return name.split(' ').map(word => word[0]).join('').toUpperCase().slice(0, 2);
  };

  const getStatusBadge = (status) => {
    const statusConfig = {
      pending: { color: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
      approved: { color: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle },
      rejected: { color: 'bg-rose-50 text-rose-700 border-rose-200', icon: XCircle }
    };
    const config = statusConfig[status] || statusConfig.pending;
    const Icon = config.icon;
    return (
      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${config.color}`}>
        <Icon className="w-3.5 h-3.5" />
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const renderStars = (rating) => {
    return (
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`w-4 h-4 ${star <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
          />
        ))}
      </div>
    );
  };

  // Computations
  const filteredReviews = reviews.filter(r => {
    const term = searchTerm.toLowerCase();
    const name = getUserName(r).toLowerCase();
    const prod = getProductName(r).toLowerCase();
    const comm = (r.comment || "").toLowerCase();
    return name.includes(term) || comm.includes(term) || prod.includes(term);
  });

  const sortedReviews = [...filteredReviews].sort((a, b) => {
    if (sortBy === 'rating') return b.rating - a.rating;
    if (sortBy === 'date') return new Date(b.created_at) - new Date(a.created_at);
    if (sortBy === 'customer') return getUserName(a).localeCompare(getUserName(b));
    return 0;
  });

  const totalPages = Math.ceil(sortedReviews.length / itemsPerPage);
  const paginatedReviews = sortedReviews.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const statusCounts = {
    all: reviews.length,
    pending: reviews.filter(r => r.status === 'pending').length,
    approved: reviews.filter(r => r.status === 'approved').length,
    rejected: reviews.filter(r => r.status === 'rejected').length
  };

  const averageRating = reviews.length > 0 
    ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1) 
    : '0.0';

  const handleExportCSV = () => {
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Review ID,Product,Customer,Rating,Comment,Status,Date\n";
    filteredReviews.forEach(r => {
      csvContent += `"${r._id}","${getProductName(r)}","${getUserName(r)}",${r.rating},"${(r.comment || '').replace(/"/g, '""')}","${r.status}","${r.created_at}"\n`;
    });
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "reviews_export.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 text-slate-800">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-800 tracking-tight">Reviews Moderation</h1>
          <p className="text-sm text-slate-500 mt-1">Audit customer feedback, approve ratings, and manage reviews.</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchReviews}
            className="p-2.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition text-xs font-semibold text-slate-700 flex items-center gap-2 shadow-sm"
          >
            <RefreshCw className="w-4 h-4 text-[#0891b2]" /> Refresh List
          </button>
          <button
            onClick={handleExportCSV}
            className="p-2.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition text-xs font-semibold text-slate-700 flex items-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4 text-[#0891b2]" /> Export CSV
          </button>
        </div>
      </div>

      {/* Error block */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center gap-3 text-xs text-rose-700">
          <AlertCircle className="w-5 h-5 text-rose-500 flex-shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={fetchReviews} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold">Retry</button>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Total Reviews', count: statusCounts.all, color: 'border-slate-200 bg-white', icon: Star },
          { label: 'Pending Audit', count: statusCounts.pending, color: 'border-amber-200 bg-amber-50/50', icon: Clock },
          { label: 'Approved', count: statusCounts.approved, color: 'border-emerald-200 bg-emerald-50/50', icon: CheckCircle },
          { label: 'Rejected', count: statusCounts.rejected, color: 'border-rose-200 bg-rose-50/50', icon: XCircle },
          { label: 'Avg Stars Rating', count: averageRating, color: 'border-amber-200 bg-amber-50/30', icon: Star, isRating: true }
        ].map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <div key={idx} className={`${stat.color} border rounded-2xl p-4 text-left shadow-sm`}>
              <Icon className={`w-4 h-4 mb-2 ${stat.isRating ? 'text-amber-500 fill-amber-400' : 'text-slate-500'}`} />
              <div className="text-2xl font-bold text-slate-800">{stat.count}</div>
              <div className="text-xs text-slate-500 mt-0.5 font-medium">{stat.label}</div>
            </div>
          );
        })}
      </div>

      {/* Search, Filters, and View Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by customer, product, or review comments..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-[#0891b2] focus:bg-white transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none cursor-pointer focus:border-[#0891b2]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none cursor-pointer focus:border-[#0891b2]"
          >
            <option value="date">Sort by Date</option>
            <option value="rating">Sort by Rating</option>
            <option value="customer">Sort by Customer</option>
          </select>

          {/* View Mode Toggle: Table View vs Card View */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === "table"
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Table View"
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              onClick={() => setViewMode("card")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === "card"
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Switch to Card View"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
          </div>
        </div>
      </div>

      {/* Loading state */}
      {loading && (
        <div className="bg-white border border-slate-200 p-12 rounded-2xl text-center shadow-sm">
          <div className="animate-spin w-8 h-8 border-2 border-transparent border-t-[#0891b2] rounded-full mx-auto mb-3"></div>
          <p className="text-xs text-slate-500">Loading reviews...</p>
        </div>
      )}

      {/* Reviews Content: Table View vs Card View */}
      {!loading && (
        paginatedReviews.length > 0 ? (
          viewMode === "table" ? (
            /* ── Table View ─────────────────────────────────────────── */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider">
                      <th className="py-3 px-4">Customer Info</th>
                      <th className="py-3 px-4">Product Info</th>
                      <th className="py-3 px-4">Rating</th>
                      <th className="py-3 px-4">Review Details</th>
                      <th className="py-3 px-4">Review Date</th>
                      <th className="py-3 px-4">Approval Status</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedReviews.map((r, idx) => {
                      const formattedDate = formatIndianDate(r.created_at, "Recent");

                      return (
                        <tr key={r._id || idx} className="hover:bg-slate-50/70 transition">
                          {/* 1. Customer Information */}
                          <td className="py-3.5 px-4 min-w-[170px]">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0891b2] to-[#06b6d4] flex items-center justify-center font-bold text-white text-[11px] shrink-0 shadow-xs">
                                {getInitials(getUserName(r))}
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900 text-xs">
                                  {getUserName(r)}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                                  {getUserEmail(r)}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 2. Product Information */}
                          <td className="py-3.5 px-4 min-w-[180px]">
                            <div className="flex items-center gap-2">
                              {r.product?.image || r.product_image ? (
                                <img
                                  src={r.product?.image || r.product_image}
                                  alt="Product"
                                  className="w-9 h-9 object-cover rounded-lg border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                              <div>
                                <div className="font-medium text-slate-800 line-clamp-1 max-w-[150px]">
                                  {getProductName(r)}
                                </div>
                                {r.product_id && (
                                  <a
                                    href={`/product/${r.product_id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10px] text-[#0891b2] hover:underline inline-flex items-center gap-0.5 mt-0.5"
                                  >
                                    View Product <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 3. Rating */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              {renderStars(r.rating)}
                              <span className="font-bold text-slate-700 text-xs">
                                {r.rating}.0
                              </span>
                            </div>
                          </td>

                          {/* 4. Review Details */}
                          <td className="py-3.5 px-4 max-w-[240px]">
                            <p className="text-slate-700 line-clamp-2 italic leading-relaxed text-xs">
                              "{r.comment || "No comment provided."}"
                            </p>
                            {r.images && r.images.length > 0 && (
                              <div className="flex items-center gap-1 mt-1.5">
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0891b2] bg-cyan-50 px-1.5 py-0.5 rounded border border-cyan-100">
                                  <Camera className="w-3 h-3" /> {r.images.length} photos
                                </span>
                              </div>
                            )}
                          </td>

                          {/* 5. Review Date */}
                          <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 text-xs">
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              <span>{formattedDate}</span>
                            </div>
                          </td>

                          {/* 6. Approval Status */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {getStatusBadge(r.status)}
                          </td>

                          {/* 7. Actions: Approve / Reject / Delete / View Details */}
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => setDetailReview(r)}
                                title="View Full Details"
                                className="p-1.5 rounded-lg text-[#0891b2] hover:bg-cyan-50 transition"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {r.status === "pending" && (
                                <>
                                  <button
                                    onClick={() => handleApprove(r._id)}
                                    title="Approve Review"
                                    className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleReject(r._id)}
                                    title="Reject Review"
                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              {r.status === "rejected" && (
                                <button
                                  onClick={() => handleApprove(r._id)}
                                  title="Approve Review"
                                  className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                              )}
                              {r.status === "approved" && (
                                <button
                                  onClick={() => handleReject(r._id)}
                                  title="Reject Review"
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                onClick={() => handleDelete(r._id)}
                                title="Delete Review"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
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
            </div>
          ) : (
            /* ── Card View ──────────────────────────────────────────── */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {paginatedReviews.map((r, idx) => (
                <div key={r._id || idx} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between space-y-4 text-xs text-left hover:border-slate-300 transition">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0891b2] to-[#06b6d4] flex items-center justify-center font-bold text-white shadow-sm">
                          {getInitials(getUserName(r))}
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">{getUserName(r)}</h4>
                          <span className="text-xs text-slate-400 font-mono">{getUserEmail(r)}</span>
                        </div>
                      </div>
                      {getStatusBadge(r.status)}
                    </div>

                    <div className="flex items-center gap-2">
                      {renderStars(r.rating)}
                      <span className="text-xs text-slate-300">•</span>
                      <span className="text-xs text-slate-400 font-medium">
                        {formatIndianDateTime(r.created_at, "Recently")}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-xs text-[#0891b2] font-bold flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5" /> {getProductName(r)}
                      </span>
                      <p className="text-slate-700 mt-2 leading-relaxed italic">"{r.comment}"</p>
                    </div>

                    {/* Uploaded Customer Photos */}
                    {r.images && r.images.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                          <Camera className="w-3.5 h-3.5 text-[#0891b2]" /> Customer Photos ({r.images.length}):
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {r.images.map((imgUrl, imgIdx) => (
                            <img
                              key={imgIdx}
                              src={imgUrl}
                              alt={`Customer review ${imgIdx + 1}`}
                              onClick={() => setSelectedImage(imgUrl)}
                              className="w-14 h-14 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 hover:scale-105 transition duration-150"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Moderation Controls in Card View */}
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => setDetailReview(r)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0891b2] hover:text-[#0e7490] px-2.5 py-1.5 rounded-lg hover:bg-cyan-50 transition"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Details
                    </button>

                    <div className="flex items-center gap-2">
                      {r.status === 'pending' && (
                        <>
                          <button
                            onClick={() => handleApprove(r._id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl font-bold border border-emerald-200 transition"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            onClick={() => handleReject(r._id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-xl font-bold border border-rose-200 transition"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                      {r.status === 'rejected' && (
                        <button
                          onClick={() => handleApprove(r._id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl font-bold border border-emerald-200 transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve
                        </button>
                      )}
                      {r.status === 'approved' && (
                        <button
                          onClick={() => handleReject(r._id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-xl font-bold border border-rose-200 transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(r._id)}
                        className="p-2 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl border border-slate-300 transition cursor-pointer shadow-2xs"
                        title="Remove Review"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs">
            <Star className="w-12 h-12 text-slate-300 mx-auto mb-3 stroke-[1.5]" />
            <h3 className="text-base font-bold text-slate-700">No Customer Reviews Yet</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Reviews submitted by customers from "My Orders" will appear here for your moderation and approval.
            </p>
          </div>
        )
      )}

      {/* Review Details Modal */}
      {detailReview && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setDetailReview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setDetailReview(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0891b2] to-[#06b6d4] flex items-center justify-center font-bold text-white shadow-sm">
                {getInitials(getUserName(detailReview))}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{getUserName(detailReview)}</h3>
                <span className="text-xs text-slate-500">{getUserEmail(detailReview)}</span>
              </div>
              <div className="ml-auto mr-8">
                {getStatusBadge(detailReview.status)}
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-100 text-xs">
              {/* Product Info */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Product Details
                </span>
                <div className="flex items-center gap-3">
                  {detailReview.product?.image || detailReview.product_image ? (
                    <img
                      src={detailReview.product?.image || detailReview.product_image}
                      alt="Product"
                      className="w-12 h-12 object-cover rounded-lg border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-slate-200 flex items-center justify-center text-slate-400">
                      <Package className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">{getProductName(detailReview)}</h4>
                    {detailReview.product_id && (
                      <a
                        href={`/product/${detailReview.product_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-[#0891b2] hover:underline inline-flex items-center gap-1 mt-0.5"
                      >
                        View Product Storefront <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Rating and Date */}
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Rating
                  </span>
                  <div className="flex items-center gap-2">
                    {renderStars(detailReview.rating)}
                    <span className="font-bold text-slate-800 text-sm">
                      {detailReview.rating} out of 5 Stars
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Submitted Date
                  </span>
                  <span className="text-slate-700 font-medium">
                    {formatIndianDateTime(detailReview.created_at, "Recently")}
                  </span>
                </div>
              </div>

              {/* Review Comment */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Customer Comment
                </span>
                <p className="text-slate-800 leading-relaxed italic text-sm mt-1">
                  "{detailReview.comment || "No written comment provided."}"
                </p>
              </div>

              {/* Photos */}
              {detailReview.images && detailReview.images.length > 0 && (
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                    Uploaded Customer Photos ({detailReview.images.length})
                  </span>
                  <div className="flex flex-wrap gap-2.5">
                    {detailReview.images.map((img, i) => (
                      <img
                        key={i}
                        src={img}
                        alt={`Photo ${i + 1}`}
                        onClick={() => setSelectedImage(img)}
                        className="w-16 h-16 object-cover rounded-xl border border-slate-200 cursor-pointer hover:scale-105 transition"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-200 mt-4">
                <button
                  onClick={() => {
                    handleDelete(detailReview._id);
                    setDetailReview(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-xl font-bold border border-rose-200 transition text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Review
                </button>

                <div className="flex items-center gap-2">
                  {detailReview.status !== "approved" && (
                    <button
                      onClick={() => {
                        handleApprove(detailReview._id);
                        setDetailReview((prev) => ({ ...prev, status: "approved" }));
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl font-bold transition text-xs shadow-sm"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve Review
                    </button>
                  )}
                  {detailReview.status !== "rejected" && (
                    <button
                      onClick={() => {
                        handleReject(detailReview._id);
                        setDetailReview((prev) => ({ ...prev, status: "rejected" }));
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 text-white hover:bg-rose-700 rounded-xl font-bold transition text-xs shadow-sm"
                    >
                      <X className="w-3.5 h-3.5" /> Reject Review
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pagination Footer */}
      {!loading && totalPages > 1 && (
        <div className="flex justify-between items-center bg-white border border-slate-200 p-4 rounded-2xl text-xs shadow-sm">
          <span className="text-slate-500">Showing page {currentPage} of {totalPages}</span>
          <div className="flex gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold disabled:opacity-40 hover:bg-slate-100 transition"
            >
              Previous
            </button>
            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold disabled:opacity-40 hover:bg-slate-100 transition"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Customer Review Image Lightbox Preview Modal */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-xl max-h-[85vh] bg-black rounded-2xl overflow-hidden p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setSelectedImage(null)}
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={selectedImage}
              alt="Customer uploaded review proof"
              className="max-h-[80vh] w-auto max-w-full object-contain mx-auto rounded-lg"
            />
          </div>
        </div>
      )}

    </div>
  );
};

export default Reviews;
