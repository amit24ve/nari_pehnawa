import React, { useState, useEffect, useCallback } from "react";
import { formatIndianDate } from "../utils/dateTime";
import SellerAddProduct from "./SellerAddProduct";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Package,
  PlusCircle,
  Search,
  Filter,
  Edit2,
  Trash2,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Tag,
  ChevronLeft,
  ChevronRight,
  Eye,
  Clock,
  Ban,
  Archive,
  LayoutGrid,
  Table as TableIcon,
  X,
  AlertTriangle,
  Layers,
  Sparkles,
} from "lucide-react";
import sellerApi from "./sellerApi";

const SellerProducts = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  // View Mode: "table" | "cards"
  const [viewMode, setViewMode] = useState(() => {
    return localStorage.getItem("seller_prod_view_mode") || "table";
  });

  const toggleViewMode = (mode) => {
    setViewMode(mode);
    localStorage.setItem("seller_prod_view_mode", mode);
  };

  // Tab filter: "all" | "live" | "pending" | "out_of_stock" | "draft"
  const currentTab = searchParams.get("tab") || "all";

  // Detail Modal State
  const [viewProduct, setViewProduct] = useState(null);

  // Add/Edit Product Modal State
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingModalProductId, setEditingModalProductId] = useState(null);

  // Quick edit stock & price modal
  const [quickEditProduct, setQuickEditProduct] = useState(null);
  const [quickStock, setQuickStock] = useState("");
  const [quickPrice, setQuickPrice] = useState("");
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);

  // Pagination
  const [page, setPage] = useState(1);
  const limit = 15;

  // Real Delete modal state
  const [productToDelete, setProductToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const params = {
        limit,
        skip: (page - 1) * limit,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (selectedCategory !== "all") params.category = selectedCategory;
      if (currentTab === "live") {
        params.is_active = true;
        params.approval_status = "approved";
      } else if (currentTab === "pending") {
        params.approval_status = "pending";
      } else if (currentTab === "draft") {
        params.is_active = false;
      }

      const [res, cats] = await Promise.all([
        sellerApi.getProducts(params).catch(() => ({ products: [], total: 0 })),
        sellerApi.getCategories().catch(() => []),
      ]);

      const safeCats = Array.isArray(cats)
        ? cats
        : Array.isArray(cats?.categories)
        ? cats.categories
        : [];
      let prods = Array.isArray(res?.products)
        ? res.products
        : Array.isArray(res)
        ? res
        : [];

      if (currentTab === "pending") {
        prods = prods.filter((p) => p.approval_status === "pending" || !p.is_approved);
      } else if (currentTab === "live") {
        prods = prods.filter((p) => (p.approval_status === "approved" || p.is_approved) && p.is_active);
      } else if (currentTab === "out_of_stock") {
        prods = prods.filter((p) => (p.stock || 0) <= 0);
      }

      setProducts(prods);
      setTotal(res?.total || prods.length);
      setCategories(safeCats);
    } catch (err) {
      setError(err.message || "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, selectedCategory, currentTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle Real Deletion
  const confirmDeleteProduct = async () => {
    if (!productToDelete) return;
    try {
      setDeleting(true);
      await sellerApi.deleteProduct(productToDelete.id || productToDelete._id);
      setProductToDelete(null);
      loadData();
    } catch (err) {
      alert("Failed to delete product: " + err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenQuickEdit = (product) => {
    setQuickEditProduct(product);
    setQuickStock(product.stock || 0);
    setQuickPrice(product.seller_price || product.price || 0);
  };

  const handleSaveQuickEdit = async (e) => {
    e.preventDefault();
    if (!quickEditProduct) return;
    try {
      setSavingQuickEdit(true);
      const newStock = parseInt(quickStock) || 0;
      const newSellerPrice = parseFloat(quickPrice) || 0;

      await sellerApi.updateProduct(quickEditProduct.id, {
        stock: newStock,
        stock_quantity: newStock,
        seller_price: newSellerPrice,
        is_active: newStock > 0,
      });

      setProducts((prev) =>
        prev.map((p) =>
          p.id === quickEditProduct.id
            ? {
                ...p,
                stock: newStock,
                seller_price: newSellerPrice,
                price: Math.round(newSellerPrice + 95),
                is_active: newStock > 0,
              }
            : p
        )
      );
      setQuickEditProduct(null);
    } catch (err) {
      alert("Failed to update product: " + err.message);
    } finally {
      setSavingQuickEdit(false);
    }
  };

  const getStatusBadge = (product) => {
    const isApproved = product.is_approved || product.approval_status === "approved";
    const isPending = product.approval_status === "pending";
    const isRejected = product.approval_status === "rejected";
    const isActive = product.is_active;

    if (isPending) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
          <Clock className="w-3 h-3 text-amber-600" /> Pending Approval
        </span>
      );
    }
    if (isRejected) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
          <XCircle className="w-3 h-3 text-red-600" /> Rejected
        </span>
      );
    }
    if (isApproved && isActive) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Live on Store
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        <Ban className="w-3 h-3 text-slate-500" /> Inactive
      </span>
    );
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Seller Product Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage your store catalog listings, variants, pricing, stock levels, and verification status.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Card / Table View Switcher */}
          <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
            <button
              type="button"
              onClick={() => toggleViewMode("table")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                viewMode === "table"
                  ? "bg-[#0891b2] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>

            <button
              type="button"
              onClick={() => toggleViewMode("cards")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                viewMode === "cards"
                  ? "bg-[#0891b2] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingModalProductId(null);
              setProductModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0891b2] hover:bg-[#0e7490] text-white text-xs font-bold transition shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add New Product</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {[
          { key: "all", label: "All Products" },
          { key: "live", label: "Live Listings" },
          { key: "pending", label: "Pending Verification" },
          { key: "out_of_stock", label: "Out of Stock" },
          { key: "draft", label: "Inactive / Draft" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => {
              setSearchParams({ tab: tab.key });
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer whitespace-nowrap ${
              currentTab === tab.key
                ? "bg-[#0891b2] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by product name, SKU, or product ID..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0891b2]/20 focus:border-[#0891b2]"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Filter className="w-3.5 h-3.5" />
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {(Array.isArray(categories) ? categories : []).map((c) => (
                <option key={c.id || c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={loadData}
            title="Refresh"
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Products Content Container */}
      {loading && products.length === 0 ? (
        <div className="bg-white p-12 text-center text-slate-500 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="w-8 h-8 border-4 border-[#0891b2] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-xs font-medium">Loading store catalog...</p>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-2xs">
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No products found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {searchTerm || selectedCategory !== "all"
              ? "Try clearing search filters to see all listings."
              : "You have not uploaded any products yet. Click 'Add New Product' to list your first item."}
          </p>
          <Link
            to="/seller/products/new"
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0891b2] text-white text-xs font-bold hover:bg-[#0e7490] transition shadow-xs"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add First Product</span>
          </Link>
        </div>
      ) : viewMode === "table" ? (
        /* ── TABLE VIEW (Required Columns: Image, Name, SKU, Category, Price, Stock, Approval Status, Product Status, Created Date, Actions) ── */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-3.5">Product Image</th>
                  <th className="py-3 px-3.5">Product Name</th>
                  <th className="py-3 px-3.5">SKU</th>
                  <th className="py-3 px-3.5">Category</th>
                  <th className="py-3 px-3.5">Price</th>
                  <th className="py-3 px-3.5">Available Stock</th>
                  <th className="py-3 px-3.5">Approval Status</th>
                  <th className="py-3 px-3.5">Product Status</th>
                  <th className="py-3 px-3.5">Created Date</th>
                  <th className="py-3 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(Array.isArray(products) ? products : []).map((p) => {
                  const img = (p.images && p.images[0]) || p.image_url || p.image || "/placeholder.png";
                  const totalStock = p.stock || 0;
                  const sku = p.sku || `SKU-${p.id?.slice(-6).toUpperCase()}`;
                  const createdDate = p.created_at
                    ? formatIndianDate(p.created_at, "—")
                    : "—";

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition">
                      {/* Product Image */}
                      <td className="py-3 px-3.5">
                        <img
                          src={img}
                          alt={p.name}
                          className="w-12 h-14 object-cover rounded-lg border border-slate-200 shadow-2xs"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = "/placeholder.png";
                          }}
                        />
                      </td>

                      {/* Product Name */}
                      <td className="py-3 px-3.5">
                        <div className="max-w-[180px] sm:max-w-xs">
                          <span className="font-bold text-slate-900 block truncate" title={p.name}>
                            {p.name}
                          </span>
                          <span className="text-[11px] text-slate-400 block truncate">
                            ID: {p.id?.slice(-8)}
                          </span>
                        </div>
                      </td>

                      {/* SKU */}
                      <td className="py-3 px-3.5">
                        <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          {sku}
                        </span>
                      </td>

                      {/* Category */}
                      <td className="py-3 px-3.5">
                        <span className="text-slate-800 font-medium">
                          {p.category || "Ethnic Wear"}
                        </span>
                        {p.sub_category && (
                          <span className="text-[11px] text-slate-400 block truncate">
                            {p.sub_category}
                          </span>
                        )}
                      </td>

                      {/* Price */}
                      <td className="py-3 px-3.5">
                        <div className="space-y-0.5">
                          <span className="font-bold text-slate-900 block">
                            ₹{Number(p.price || 0).toLocaleString("en-IN")}
                          </span>
                          <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded font-bold border border-emerald-200">
                            Payout: ₹{p.seller_price || Math.max(0, (p.price || 0) - 95)}
                          </span>
                        </div>
                      </td>

                      {/* Available Stock */}
                      <td className="py-3 px-3.5">
                        <span
                          className={`font-bold px-2 py-0.5 rounded-full text-[11px] ${
                            totalStock > 5
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : totalStock > 0
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          {totalStock > 0 ? `${totalStock} in stock` : "Out of Stock"}
                        </span>
                      </td>

                      {/* Approval Status */}
                      <td className="py-3 px-3.5">
                        {p.approval_status === "approved" || p.is_approved ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> Approved
                          </span>
                        ) : p.approval_status === "draft" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300">
                            Draft
                          </span>
                        ) : p.approval_status === "rejected" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                            <XCircle className="w-3 h-3" /> Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3 h-3" /> Pending Review
                          </span>
                        )}
                      </td>

                      {/* Product Status */}
                      <td className="py-3 px-3.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            p.is_active
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}
                        >
                          {p.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className="py-3 px-3.5 text-slate-500 whitespace-nowrap">
                        {createdDate}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewProduct(p)}
                            title="View Product Details"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          <Link
                            to={`/seller/products/edit/${p.id}`}
                            title="Edit Product"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[#0891b2] transition cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Link>

                          <button
                            type="button"
                            onClick={() => setProductToDelete(p)}
                            title="Delete Product"
                            className="p-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-600 transition cursor-pointer"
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
        /* ── CARD VIEW ── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(Array.isArray(products) ? products : []).map((p) => {
            const img = (p.images && p.images[0]) || p.image_url || p.image || "/placeholder.png";
            const totalStock = p.stock || 0;
            const sku = p.sku || `SKU-${p.id?.slice(-6).toUpperCase()}`;

            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  {/* Card Header Image & Status Badges */}
                  <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={img}
                      alt={p.name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = "/placeholder.png";
                      }}
                    />
                    <div className="absolute top-2.5 left-2.5 flex flex-col gap-1">
                      {getStatusBadge(p)}
                    </div>
                    <div className="absolute top-2.5 right-2.5">
                      <span className="font-mono text-[10px] font-bold bg-black/60 text-white backdrop-blur-xs px-2 py-0.5 rounded-full">
                        {sku}
                      </span>
                    </div>
                  </div>

                  {/* Card Info */}
                  <div className="p-4 space-y-2.5">
                    <div>
                      <span className="text-[11px] font-bold text-[#0891b2] uppercase tracking-wider block">
                        {p.category || "Ethnic Wear"}
                      </span>
                      <h3 className="font-bold text-sm text-slate-900 line-clamp-1 mt-0.5">
                        {p.name}
                      </h3>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Price / Payout</span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-bold text-slate-900">₹{p.price}</span>
                          <span className="text-[10px] text-emerald-700 font-semibold">
                            (Net ₹{p.seller_price || Math.max(0, p.price - 95)})
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-slate-400 block text-[10px]">Stock</span>
                        <span
                          className={`font-bold text-xs ${
                            totalStock > 0 ? "text-slate-800" : "text-red-600"
                          }`}
                        >
                          {totalStock > 0 ? `${totalStock} units` : "Out of stock"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setViewProduct(p)}
                    className="flex-1 py-1.5 px-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>

                  <Link
                    to={`/seller/products/edit/${p.id}`}
                    className="flex-1 py-1.5 px-2 bg-white border border-slate-200 hover:bg-slate-100 text-[#0891b2] rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => setProductToDelete(p)}
                    className="py-1.5 px-2.5 bg-white border border-red-200 hover:bg-red-50 text-red-600 rounded-xl text-xs font-bold transition flex items-center justify-center cursor-pointer"
                    title="Delete product"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-2xs text-xs text-slate-600">
          <span>
            Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} products
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold">
              Page {page} of {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── REAL DELETE CONFIRMATION MODAL ── */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-lg font-bold text-slate-900">Delete Product Listing?</h3>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              Are you sure you want to delete <strong>"{productToDelete.name}"</strong>?
            </p>

            <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <p>
                🛡️ <strong>Safety Guarantee:</strong> If this product is linked to completed or historical customer orders, it will be safely soft-deleted and archived so your GST tax invoices and customer tracking remain completely intact.
              </p>
              <p>
                If no orders have been placed, it will be permanently removed from your catalog.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteProduct}
                className="px-5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deleting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── VIEW PRODUCT DETAIL MODAL ── */}
      {viewProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-[#0891b2]" />
                <h3 className="text-base font-bold text-slate-900">Product Specification View</h3>
              </div>
              <button
                onClick={() => setViewProduct(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <img
                  src={(viewProduct.images && viewProduct.images[0]) || viewProduct.image_url || viewProduct.image || "/placeholder.png"}
                  alt={viewProduct.name}
                  className="w-24 h-28 object-cover rounded-xl border border-slate-200"
                />
                <div className="space-y-1.5 flex-1">
                  <span className="text-[11px] font-bold text-[#0891b2] uppercase tracking-wider">
                    {viewProduct.category}
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">{viewProduct.name}</h4>
                  <div className="flex items-center gap-2">
                    <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                      SKU: {viewProduct.sku || viewProduct.id?.slice(-8)}
                    </span>
                    {getStatusBadge(viewProduct)}
                  </div>
                </div>
              </div>

              {/* Pricing breakdown */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <span className="text-slate-400 text-[10px] block">Customer Price</span>
                  <span className="font-bold text-slate-900 text-sm">₹{viewProduct.price}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Seller Payout</span>
                  <span className="font-bold text-emerald-700 text-sm">
                    ₹{viewProduct.seller_price || Math.max(0, viewProduct.price - 95)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Total Stock</span>
                  <span className="font-bold text-slate-900 text-sm">{viewProduct.stock || 0}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Return Policy</span>
                  <span className="font-bold text-slate-800 text-xs">Easy 15 Days</span>
                </div>
              </div>

              {/* Description */}
              {viewProduct.description && (
                <div>
                  <span className="font-bold text-slate-700 block mb-1">Description</span>
                  <p className="text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                    {viewProduct.description}
                  </p>
                </div>
              )}

              {/* Size breakdown if any */}
              {viewProduct.size_stock && Object.keys(viewProduct.size_stock).length > 0 && (
                <div>
                  <span className="font-bold text-slate-700 block mb-1">Size Breakdown &amp; Stock</span>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(viewProduct.size_stock).map(([sz, qty]) => (
                      <span key={sz} className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-mono">
                        <strong>{sz}:</strong> {qty} units
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <Link
                to={`/seller/products/edit/${viewProduct.id}`}
                className="px-4 py-2 bg-[#0891b2] text-white font-bold rounded-xl text-xs hover:bg-[#0e7490] transition flex items-center gap-1.5"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit Product</span>
              </Link>
              <button
                onClick={() => setViewProduct(null)}
                className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-200 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {productModalOpen && (
        <SellerAddProduct
          isOpen={productModalOpen}
          editProductId={editingModalProductId}
          onClose={() => {
            setProductModalOpen(false);
            setEditingModalProductId(null);
          }}
          onSuccess={() => {
            setProductModalOpen(false);
            setEditingModalProductId(null);
            fetchProducts();
          }}
        />
      )}
    </div>
  );
};

export default SellerProducts;
