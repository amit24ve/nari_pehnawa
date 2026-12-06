import React, { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Search,
  User,
  ShoppingCart,
  Menu,
  X,
  UserCircle,
  Package,
  Heart,
  Gift,
  Bell,
  LogOut,
  Tag,
  LayoutDashboard,
  Users,
  ShoppingBag,
  Star,
  FolderTree,
  Settings,
  ChevronRight,
  Truck,
  RotateCcw,
  MapPin,
  Headphones,
  Globe,
  ChevronDown,
  MessageCircle,
  Sparkles,
  Check,
  ArrowRight,
  Copy,
  Coins,
  Store,
  Award
} from "lucide-react";
import LoginModal from "./LoginModal";
import { useAuth } from "../context/AuthProvider";
import { useWishlist } from "../context/WishlistProvider";
import { useCart } from "../context/CartProvider";
import TopBar from "./TopBar";

import { trackCustomEvent } from "./VisitorTracker";
const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const Navbar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, isLoginModalOpen, openLoginModal, closeLoginModal, loginModalMode } = useAuth();
  const { wishlistCount } = useWishlist();
  const { cartCount, cartTotal } = useCart();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPoliciesOpen, setIsPoliciesOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [categories, setCategories] = useState([]);
  const [searchProducts, setSearchProducts] = useState([]);
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [trackingOrderId, setTrackingOrderId] = useState("");
  const [copiedCoupon, setCopiedCoupon] = useState(false);

  const handleCopyCoupon = (code, e) => {
    if (e) e.stopPropagation();
    navigator.clipboard.writeText(code);
    setCopiedCoupon(true);
    setTimeout(() => setCopiedCoupon(false), 2200);
  };
  // Mobile drawer submenu navigation:
  //   null                  → top-level menu
  //   "new-arrivals"        → New Arrivals submenu
  //   "category"            → Women Fashion Categories list
  const [mobileSubmenu, setMobileSubmenu] = useState(null);

  // Which sliding panel (0, 1) should be visible right now.
  const submenuStep = mobileSubmenu ? 1 : 0;

  // Going "back" one level
  const goBackSubmenu = () => {
    setMobileSubmenu(null);
  };

  const headerRef = useRef(null);
  const profileDropdownRef = useRef(null);

  // Lock background page scroll & support Escape key when mobile drawer is open (iOS + Android safe)
  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const scrollY = window.scrollY || window.pageYOffset || 0;
    const prevBodyStyle = {
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
      touchAction: document.body.style.touchAction,
    };
    const prevHtmlOverflow = document.documentElement.style.overflow;

    document.documentElement.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsMobileMenuOpen(false);
        setMobileSubmenu(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.position = prevBodyStyle.position;
      document.body.style.top = prevBodyStyle.top;
      document.body.style.width = prevBodyStyle.width;
      document.body.style.overflow = prevBodyStyle.overflow;
      document.body.style.touchAction = prevBodyStyle.touchAction;
      window.scrollTo(0, scrollY);
    };
  }, [isMobileMenuOpen]);

  // ── Fetch categories from backend (dynamic navbar) ──
  const fetchNavbarCategories = () => {
    fetch(`${API_BASE_URL}/categories/?is_active=true&_t=${Date.now()}`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setCategories(data);
        }
      })
      .catch(() => { });
  };

  // Re-fetch categories on route changes (e.g. returning from Admin)
  useEffect(() => {
    fetchNavbarCategories();
  }, [location.pathname]);

  // Listen for category updates from Admin panel and tab focus/storage events
  useEffect(() => {
    const handleUpdate = () => fetchNavbarCategories();
    window.addEventListener("categoriesUpdated", handleUpdate);
    window.addEventListener("focus", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("categoriesUpdated", handleUpdate);
      window.removeEventListener("focus", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  // ── Fetch search products from backend (debounced) ──
  useEffect(() => {
    if (!searchQuery.trim()) {
      // clear outside the early-return path to avoid lint warning
      const id = setTimeout(() => setSearchProducts([]), 0);
      return () => clearTimeout(id);
    }
    const timer = setTimeout(() => {
      trackCustomEvent("search", { query: searchQuery.trim() });
      fetch(
        `${API_BASE_URL}/products/?search=${encodeURIComponent(searchQuery)}&limit=8`,
      )
        .then((r) => r.json())
        .then((data) => setSearchProducts(Array.isArray(data) ? data : []))
        .catch(() => { });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const [currentPromoIndex, setCurrentPromoIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentPromoIndex((prev) => (prev + 1) % 4);
    }, 3500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(e.target)
      )
        setIsProfileDropdownOpen(false);
    };
    if (isProfileDropdownOpen)
      document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isProfileDropdownOpen]);

  const handleLogout = async () => {
    setIsProfileDropdownOpen(false);
    await logout();
  };

  /* ── Dynamic nav links built from backend categories ── */
  const buildCategoryPath = (cat) =>
    cat.link ||
    `/category/${cat.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}`;

  const navLinks = [
    { name: "New Arrivals", path: "/new-arrivals", isNew: true },
    ...categories.map((cat) => ({
      name: cat.name,
      path: buildCategoryPath(cat),
    })),
  ];

  /* ── Search products fetched from API ── */
  const filteredProducts = searchProducts.map((p) => ({
    id: p._id || p.id,
    name: p.name,
    category: p.category,
    price: p.price,
    image: p.image,
  }));

  const isSeller = Boolean(
    user?.role === "seller" ||
    user?.is_seller ||
    (typeof window !== "undefined" && (
      localStorage.getItem("np_seller_token") ||
      localStorage.getItem("np_seller_user")
    ))
  );
  const isAdmin = Boolean(
    ((user?.role === "admin" || user?.role === "super_admin") && user?.is_admin === true) ||
    (typeof window !== "undefined" && (() => {
      try {
        const u = JSON.parse(localStorage.getItem("neel_admin_user") || "{}");
        return (u.role === "admin" || u.role === "super_admin") && u.is_admin === true;
      } catch (_) { return false; }
    })())
  );
  const adminUserObj = ((user && (user.role === "admin" || user.role === "super_admin")) && user.is_admin === true) ? user : (() => {
    try {
      const u = JSON.parse(localStorage.getItem("neel_admin_user") || "{}");
      return ((u.role === "admin" || u.role === "super_admin") && u.is_admin === true) ? u : null;
    } catch (_) { return null; }
  })();
  const sellerUserObj = (user && (user.role === "seller" || user.is_seller)) ? user : (() => {
    try {
      const s = JSON.parse(localStorage.getItem("np_seller_user") || "{}");
      if (s && (s.shop_name || s.name || s.role === "seller" || s.is_seller)) return s;
      return null;
    } catch (_) { return null; }
  })();
  const isCustomer = Boolean(user && !isSeller && !isAdmin);

  /* ── Profile Dropdown Content ── */
  const adminMenuItems = [
    {
      to: "/admin/dashboard",
      icon: <LayoutDashboard className="w-4 h-4" />,
      label: "Admin Dashboard",
    },
    {
      to: "/admin/products",
      icon: <ShoppingBag className="w-4 h-4" />,
      label: "Products",
    },
    {
      to: "/admin/categories",
      icon: <FolderTree className="w-4 h-4" />,
      label: "Categories",
    },
    {
      to: "/admin/orders",
      icon: <Package className="w-4 h-4" />,
      label: "Orders",
    },
    { to: "/admin/users", icon: <Users className="w-4 h-4" />, label: "Users" },
    {
      to: "/admin/reviews",
      icon: <Star className="w-4 h-4" />,
      label: "Reviews",
    },
    {
      to: "/admin/settings",
      icon: <Settings className="w-4 h-4" />,
      label: "Settings",
    },
  ];
  const userMenuItems = [
    {
      to: "/user/profile",
      icon: <User className="w-4 h-4" />,
      label: "My Profile",
    },
    {
      to: "/user/coins",
      icon: <Coins className="w-4 h-4 text-amber-500" />,
      label: "Reward Coins",
    },
    {
      to: "/user/orders",
      icon: <ShoppingBag className="w-4 h-4" />,
      label: "My Orders",
    },
    {
      to: "/user/settings",
      icon: <Settings className="w-4 h-4" />,
      label: "Settings",
    },
  ];

  /* ── Dynamic Fashion Categories ── */
  const isSpecialNav = (cat) => {
    const link = (cat.link || "").toLowerCase().trim();
    const name = (cat.name || "").toLowerCase().trim();
    return (
      link === "/new-arrivals" ||
      link === "/category/sale" ||
      name === "new arrivals" ||
      name === "mega sale" ||
      name === "sale"
    );
  };

  // Render all active categories added from Admin, sorted by display_order
  const fashionCats = (Array.isArray(categories) ? categories : [])
    .filter((c) => c.is_active !== false && !isSpecialNav(c))
    .sort((a, b) => (Number(a.display_order) || 0) - (Number(b.display_order) || 0));

  const getDeptMeta = (dept) => {
    return { label: dept || "Women" };
  };

  const departmentGroups = useMemo(() => {
    const groups = {};
    fashionCats.forEach((cat) => {
      const dept = cat.department || "Women";
      if (!groups[dept]) groups[dept] = [];
      groups[dept].push(cat);
    });
    return groups;
  }, [fashionCats]);

  const departmentKeys = Object.keys(departmentGroups);

  return (
    <header
      ref={headerRef}
      className={`fixed top-0 left-0 right-0 z-50 bg-white transition-shadow duration-300 ${isScrolled ? "shadow-[0_2px_20px_rgba(0,0,0,0.10)]" : "shadow-sm"
        }`}
    >
      {/* ═ TOP OFFER ANNOUNCEMENT SLIDER BAR ═ */}
      <TopBar />

      {/* ══════════════════════════════════════
          MAIN BAR — Logo (left) | Search + SALE Announcement (center) | Icons (right)
      ══════════════════════════════════════ */}
      <div className="bg-white border-b border-gray-100">
        <div className="w-full pl-3 sm:pl-[24px] pr-3 xl:pr-8">
          <div className="flex items-center justify-between h-[80px] gap-3 md:gap-4">
            {/* ═ Logo — left ═ */}
            <Link to="/" className="flex-shrink-0">
              <img
                src="/logo.png"
                alt="Nari Pehnawa"
                className="h-[56px] sm:h-[66px] w-auto object-contain"
              />
            </Link>

            {/* ═ Desktop Search Bar — flex-1 fills space between logo and icons ═ */}
            <div className="relative hidden lg:flex flex-1 justify-center max-w-[700px] mx-auto">
              <div className="flex items-center border-2 border-gray-200 hover:border-[#8B0000] focus-within:border-[#8B0000] rounded-full overflow-hidden transition-all duration-200 bg-gray-50 focus-within:bg-white w-full">
                <Search className="w-4 h-5 text-gray-400 ml-4 flex-shrink-0" />
                <input
                  type="text"
                  placeholder="Search Kurtis, Sarees, Ethnic Wear…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setIsSearchOpen(true)}
                  onBlur={() => setTimeout(() => setIsSearchOpen(false), 200)}
                  className="flex-1 px-3 py-2.5 bg-transparent text-gray-800 placeholder-gray-400 text-sm focus:outline-none"
                />
                <button
                  onClick={() => setIsSearchOpen(true)}
                  className="px-5 py-2.5 bg-[#8B0000] hover:bg-[#6B0000] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  SEARCH
                </button>
              </div>

              {/* Desktop Search Dropdown */}
              {isSearchOpen && searchQuery.trim() && (
                <div className="absolute top-[calc(100%+8px)] left-0 right-0 bg-white border border-gray-200 rounded-2xl shadow-2xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                  {/* Founder / Owner Direct Search Match */}
                  {["owner", "founder", "malik", "pooja", "who is", "about"].some(kw => searchQuery.toLowerCase().includes(kw)) && (
                    <Link
                      to="/owner"
                      onMouseDown={() => {
                        setIsSearchOpen(false);
                        setSearchQuery("");
                      }}
                      className="flex items-center gap-3 p-3.5 m-2 bg-gradient-to-r from-[#580C1F] to-[#2E0F15] text-[#F7ECE1] rounded-xl border border-[#d4af37]/40 shadow-md hover:brightness-110 transition"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#d4af37] text-[#580C1F] flex items-center justify-center font-bold text-base flex-shrink-0 shadow">
                        <Award className="w-5 h-5 text-[#580C1F]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] font-bold text-[#dfc384] uppercase tracking-wider">
                          Official Founder &amp; Owner
                        </div>
                        <div className="text-sm font-bold text-white truncate">
                          Pooja Verma
                        </div>
                      </div>
                      <span className="text-xs text-[#dfc384] font-bold underline whitespace-nowrap">
                        Meet Founder →
                      </span>
                    </Link>
                  )}

                  {filteredProducts.length > 0 ? (
                    filteredProducts.map((p) => (
                      <button
                        key={p.id}
                        onMouseDown={() => {
                          setIsSearchOpen(false);
                          setSearchQuery("");
                          navigate(`/product/${p.slug || p._id || p.id}`);
                        }}
                        className="w-full flex items-center gap-3 px-5 py-3 hover:bg-[#fff5f5] border-b border-gray-50 last:border-0 text-left transition-colors cursor-pointer"
                      >
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-11 h-11 object-cover rounded-xl flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-800 truncate">
                            {p.name}
                          </p>
                          <p className="text-xs text-gray-400">{p.category}</p>
                        </div>
                        <p className="text-sm font-bold text-[#8B0000] flex-shrink-0">
                          ₹{p.price.toLocaleString("en-IN")}
                        </p>
                      </button>
                    ))
                  ) : !["owner", "founder", "malik", "pooja", "who is", "about"].some(kw => searchQuery.toLowerCase().includes(kw)) ? (
                    <div className="px-5 py-6 text-center text-sm text-gray-400">
                      No results for "
                      <span className="text-gray-700 font-medium">
                        {searchQuery}
                      </span>
                      "
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* ═ Mobile Search Bar (Between Logo and SALE Icon) ═ */}
            <div className="relative flex lg:hidden flex-1 items-center min-w-0 mx-1 sm:mx-2 max-w-[240px] sm:max-w-[340px]">
              <div className="flex items-center border border-gray-300 focus-within:border-[#8B0000] focus-within:ring-2 focus-within:ring-[#8B0000]/10 rounded-full px-2.5 py-1.5 bg-gray-50 focus-within:bg-white transition-all w-full shadow-sm">
                <Search className="w-3.5 h-3.5 text-gray-400 flex-shrink-0 mr-1.5" />
                <input
                  type="text"
                  placeholder="Search Kurtis, Sarees…"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!isSearchOpen) setIsSearchOpen(true);
                  }}
                  onFocus={() => setIsSearchOpen(true)}
                  onBlur={() => setTimeout(() => setIsSearchOpen(false), 200)}
                  className="flex-1 bg-transparent text-gray-800 placeholder-gray-400 text-xs focus:outline-none min-w-0"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="p-0.5 text-gray-400 hover:text-gray-600 rounded-full flex-shrink-0"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Mobile Search Dropdown */}
              {isSearchOpen && searchQuery.trim() && (
                <div className="absolute top-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[calc(100vw-24px)] max-w-[420px] bg-white border border-gray-200 rounded-2xl shadow-2xl overflow-hidden z-50 max-h-[65vh] overflow-y-auto">
                  {/* Founder / Owner Direct Match */}
                  {["owner", "founder", "malik", "pooja", "who is", "about"].some(kw => searchQuery.toLowerCase().includes(kw)) && (
                    <Link
                      to="/owner"
                      onMouseDown={() => {
                        setIsSearchOpen(false);
                        setSearchQuery("");
                      }}
                      className="flex items-center gap-3 p-3.5 m-2 bg-gradient-to-r from-[#580C1F] to-[#2E0F15] text-[#F7ECE1] rounded-xl border border-[#d4af37]/40 shadow-md"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#d4af37] text-[#580C1F] flex items-center justify-center font-bold text-base flex-shrink-0 shadow">
                        <Award className="w-5 h-5 text-[#580C1F]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] font-bold text-[#dfc384] uppercase tracking-wider">
                          Official Founder &amp; Owner
                        </div>
                        <div className="text-sm font-bold text-white truncate">
                          Pooja Verma
                        </div>
                      </div>
                      <span className="text-xs text-[#dfc384] font-bold underline whitespace-nowrap">
                        Meet Founder →
                      </span>
                    </Link>
                  )}

                  {filteredProducts.length > 0 ? (
                    filteredProducts.map((p) => (
                      <button
                        key={p.id}
                        onMouseDown={() => {
                          setIsSearchOpen(false);
                          setSearchQuery("");
                          navigate(`/product/${p.slug || p._id || p.id}`);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[#fff5f5] border-b border-gray-100 last:border-0 text-left transition-colors cursor-pointer"
                      >
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-11 h-11 object-cover rounded-xl flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-800 truncate">
                            {p.name}
                          </p>
                          <p className="text-xs text-gray-400">{p.category}</p>
                        </div>
                        <p className="text-sm font-bold text-[#8B0000] flex-shrink-0">
                          ₹{p.price.toLocaleString("en-IN")}
                        </p>
                      </button>
                    ))
                  ) : !["owner", "founder", "malik", "pooja", "who is", "about"].some(kw => searchQuery.toLowerCase().includes(kw)) ? (
                    <div className="px-4 py-8 text-center text-sm text-gray-400">
                      No results for "{searchQuery}"
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* ═ LIVE SALE ANNOUNCEMENT WITH MEGAPHONE ═ */}
            <Link
              to="/category/sale"
              className="relative hidden lg:flex items-center group transition-all duration-300 hover:scale-105 select-none flex-shrink-0"
              title="Explore Live Festive Sale"
            >
              <div className="relative flex items-center justify-center p-1">
                {/* 3D Megaphone Graphic */}
                <img
                  src="/sale-megaphone.png"
                  alt="Festive Sale"
                  className="w-9 h-9 sm:w-10 sm:h-10 object-contain drop-shadow-[0_4px_8px_rgba(220,38,38,0.25)] group-hover:rotate-[-6deg] transition-transform duration-300"
                />
                {/* Clean Red SALE Tag floating at top */}
                <span className="absolute -top-1 -right-2.5 bg-gradient-to-r from-red-600 to-rose-600 text-white font-black text-[9px] tracking-widest px-1.5 py-0.5 rounded-full shadow-md border border-white uppercase flex items-center gap-0.5 animate-pulse">
                  SALE
                </span>
              </div>
            </Link>

            {/* Thin separator — desktop */}
            <div className="hidden lg:block w-px h-9 bg-gray-200" />

            {/* ═ Icon Group ═ */}
            <div className="flex items-center gap-0.5 sm:gap-1.5 flex-shrink-0">
              {/* Mobile Megaphone SALE hidden so mobile header keeps ONLY 3 elements: Search, Logo, Hamburger */}
              <Link
                to="/category/sale"
                className="hidden relative items-center group transition-transform active:scale-95 flex-shrink-0 p-0.5"
                title="Explore Live Festive Sale"
              >
                <div className="relative flex items-center justify-center p-0.5">
                  <img
                    src="/sale-megaphone.png"
                    alt="Sale"
                    className="w-7 h-7 sm:w-8 sm:h-8 object-contain drop-shadow-[0_2px_4px_rgba(220,38,38,0.25)]"
                  />
                  <span className="absolute -top-1 -right-1 bg-gradient-to-r from-red-600 to-rose-600 text-white font-black text-[7px] sm:text-[8px] tracking-wider px-1 py-0.2 rounded-full shadow border border-white uppercase animate-pulse">
                    SALE
                  </span>
                </div>
              </Link>

              {/* Mobile: 2. Wishlist Icon */}
              <Link
                to="/wishlist"
                className="lg:hidden p-1.5 text-gray-600 hover:text-[#8B0000] transition-colors relative flex-shrink-0"
                aria-label="Wishlist"
              >
                <Heart className="w-5 h-5 sm:w-6 sm:h-6" />
                {wishlistCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 bg-[#8B0000] text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center">
                    {wishlistCount > 9 ? "9+" : wishlistCount}
                  </span>
                )}
              </Link>

              {/* Mobile: 3. Cart Icon */}
              <Link
                to="/cart"
                className="lg:hidden p-1.5 text-gray-600 hover:text-[#8B0000] transition-colors relative flex-shrink-0"
                aria-label="Cart"
              >
                <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6" />
                {cartCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 bg-[#8B0000] text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </Link>

              {/* Mobile: Admin Shortcut */}
              {isAdmin && (
                <Link
                  to="/admin/dashboard"
                  className="lg:hidden flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-50 border border-cyan-200 text-[#0891b2] text-[11px] font-bold flex-shrink-0 shadow-xs"
                  title="Admin Dashboard"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-[#0891b2]" />
                  <span>Admin</span>
                </Link>
              )}

              {/* Mobile: Seller Shortcut */}
              {isSeller && !isAdmin && (
                <Link
                  to="/seller/dashboard"
                  className="lg:hidden flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-50 border border-cyan-200 text-[#0891b2] text-[11px] font-bold flex-shrink-0 shadow-xs"
                  title="Seller Dashboard"
                >
                  <Store className="w-3.5 h-3.5 text-[#0891b2]" />
                  <span>Seller</span>
                </Link>
              )}

              {/* Account / Login - Admin Dropdown (Dashboard & Logout only) OR Seller Dropdown (Dashboard & Logout only) OR Customer Dropdown OR Login button */}
              {isAdmin ? (
                /* Admin Profile Dropdown */
                <div
                  className="relative hidden md:block"
                  ref={profileDropdownRef}
                >
                  <button
                    onClick={() =>
                      setIsProfileDropdownOpen(!isProfileDropdownOpen)
                    }
                    className="flex flex-col items-center gap-1 px-3 py-1.5 text-gray-700 hover:text-[#0891b2] transition-colors group cursor-pointer"
                    aria-label="Admin Profile"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0891b2] to-[#06b6d4] p-0.5 shadow-sm">
                      <div className="w-full h-full rounded-full bg-white flex items-center justify-center text-[#0891b2] font-bold text-xs">
                        {adminUserObj?.name?.charAt(0).toUpperCase() || "A"}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold tracking-wide leading-none flex items-center gap-0.5 text-[#0891b2]">
                      Admin
                      <ChevronDown className="w-2.5 h-2.5 text-gray-400 group-hover:text-[#0891b2] transition-transform" />
                    </span>
                  </button>

                  {isProfileDropdownOpen && (
                    <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden z-50 animate-fadeIn">
                      {/* Profile Card Header */}
                      <div className="flex items-center gap-3 px-5 py-4 bg-gradient-to-br from-cyan-50/70 to-white border-b border-stone-100">
                        <div className="w-11 h-11 rounded-2xl bg-[#0891b2] flex items-center justify-center text-white font-bold text-lg flex-shrink-0 shadow-md">
                          {adminUserObj?.name?.charAt(0).toUpperCase() || "A"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-stone-900 truncate">
                            {adminUserObj?.name || "Administrator"}
                          </p>
                          <p className="text-xs text-stone-400 truncate">
                            {adminUserObj?.email || "admin@naripehnawa.com"}
                          </p>
                          <span className="inline-block mt-1 text-[9px] font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-[#0891b2] uppercase tracking-wider">
                            Administrator
                          </span>
                        </div>
                      </div>

                      {/* Menu List: ONLY Admin Dashboard and Logout */}
                      <div className="py-2">
                        <Link
                          to="/admin/dashboard"
                          onClick={() => setIsProfileDropdownOpen(false)}
                          className="flex items-center gap-3 px-5 py-2.5 text-xs font-bold text-[#0891b2] hover:bg-cyan-50 transition-colors"
                        >
                          <LayoutDashboard className="w-4 h-4 text-[#0891b2]" />
                          <span>Admin Dashboard</span>
                        </Link>

                        <button
                          onClick={handleLogout}
                          className="w-full flex items-center gap-3 px-5 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 border-t border-stone-100 transition-colors mt-1 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4 text-red-500" />
                          <span>Logout</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : isSeller ? (
                /* Seller Profile Dropdown (Seller Dashboard & Logout only) */
                <div
                  className="relative hidden md:block"
                  ref={profileDropdownRef}
                >
                  <button
                    onClick={() =>
                      setIsProfileDropdownOpen(!isProfileDropdownOpen)
                    }
                    className="flex flex-col items-center gap-1 px-3 py-1.5 text-gray-700 hover:text-[#0891b2] transition-colors group cursor-pointer"
                    aria-label="Seller Profile"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0891b2] to-[#06b6d4] p-0.5 shadow-sm">
                      <div className="w-full h-full rounded-full bg-white flex items-center justify-center text-[#0891b2] font-bold text-xs">
                        {(sellerUserObj?.shop_name || sellerUserObj?.name || "S").charAt(0).toUpperCase()}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold tracking-wide leading-none flex items-center gap-0.5 text-[#0891b2]">
                      Seller
                      <ChevronDown className="w-2.5 h-2.5 text-gray-400 group-hover:text-[#0891b2] transition-transform" />
                    </span>
                  </button>

                  {isProfileDropdownOpen && (
                    <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden z-50 animate-fadeIn">
                      {/* Profile Card Header */}
                      <div className="flex items-center gap-3 px-5 py-4 bg-gradient-to-br from-cyan-50/70 to-white border-b border-stone-100">
                        <div className="w-11 h-11 rounded-2xl bg-[#0891b2] flex items-center justify-center text-white font-bold text-lg flex-shrink-0 shadow-md">
                          {(sellerUserObj?.shop_name || sellerUserObj?.name || "S").charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-stone-900 truncate">
                            {sellerUserObj?.shop_name || sellerUserObj?.name || "Seller"}
                          </p>
                          <p className="text-xs text-stone-400 truncate">
                            {sellerUserObj?.email || "seller@naripehnawa.com"}
                          </p>
                          <span className="inline-block mt-1 text-[9px] font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-[#0891b2] uppercase tracking-wider">
                            Verified Seller
                          </span>
                        </div>
                      </div>

                      {/* Menu List: ONLY Seller Dashboard and Logout */}
                      <div className="py-2">
                        <Link
                          to="/seller/dashboard"
                          onClick={() => setIsProfileDropdownOpen(false)}
                          className="flex items-center gap-3 px-5 py-2.5 text-xs font-bold text-[#0891b2] hover:bg-cyan-50 transition-colors"
                        >
                          <Store className="w-4 h-4 text-[#0891b2]" />
                          <span>Seller Dashboard</span>
                        </Link>

                        <button
                          onClick={handleLogout}
                          className="w-full flex items-center gap-3 px-5 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 border-t border-stone-100 transition-colors mt-1 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4 text-red-500" />
                          <span>Logout</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : isCustomer ? (
                /* Customer Profile Dropdown */
                <div
                  className="relative hidden md:block"
                  ref={profileDropdownRef}
                >
                    <button
                      onClick={() =>
                        setIsProfileDropdownOpen(!isProfileDropdownOpen)
                      }
                      className="flex flex-col items-center gap-1 px-3 py-1.5 text-gray-700 hover:text-[#580C1F] transition-colors group cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#580C1F] to-[#8B0000] p-0.5 shadow-sm">
                        <div className="w-full h-full rounded-full bg-white flex items-center justify-center text-[#580C1F] font-bold text-xs">
                          {user.name?.charAt(0).toUpperCase() || "U"}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold tracking-wide leading-none flex items-center gap-0.5">
                        {user.name?.split(" ")[0] || "Account"}
                        <ChevronDown className="w-2.5 h-2.5 text-gray-400 group-hover:text-[#580C1F] transition-transform" />
                      </span>
                    </button>

                    {isProfileDropdownOpen && (
                      <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden z-50 animate-fadeIn">
                        {/* Profile Card Header */}
                        <div className="flex items-center gap-3 px-5 py-4 bg-gradient-to-br from-[#FAF5ED] to-white border-b border-stone-100">
                          <div className="w-12 h-12 rounded-2xl bg-[#580C1F] flex items-center justify-center text-[#D4AF37] font-serif font-bold text-xl flex-shrink-0 shadow-md">
                            {user.name?.charAt(0).toUpperCase() || "U"}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-stone-900 truncate">
                              {user.name || "Customer"}
                            </p>
                            <p className="text-xs text-stone-400 truncate">
                              {user.email || user.phone || "Verified Shopper"}
                            </p>
                            <span className="inline-block mt-1 text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#580C1F]/10 text-[#580C1F] uppercase tracking-wider">
                              Verified Member
                            </span>
                          </div>
                        </div>

                        {/* Menu List */}
                        <div className="py-2">
                          <Link
                            to="/user/profile"
                            onClick={() => setIsProfileDropdownOpen(false)}
                            className="flex items-center gap-3 px-5 py-2.5 text-xs font-semibold text-stone-700 hover:bg-[#FAF5ED] hover:text-[#580C1F] transition-colors"
                          >
                            <UserCircle className="w-4 h-4 text-stone-400" />
                            <span>My Profile &amp; Address</span>
                          </Link>

                          <Link
                            to="/user/orders"
                            onClick={() => setIsProfileDropdownOpen(false)}
                            className="flex items-center justify-between px-5 py-2.5 text-xs font-semibold text-stone-700 hover:bg-[#FAF5ED] hover:text-[#580C1F] transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <Package className="w-4 h-4 text-stone-400" />
                              <span>My Orders &amp; History</span>
                            </div>
                            <span className="text-[10px] text-[#580C1F] font-bold bg-[#FAF0E6] px-2 py-0.5 rounded-full">
                              Track
                            </span>
                          </Link>

                          <Link
                            to="/wishlist"
                            onClick={() => setIsProfileDropdownOpen(false)}
                            className="flex items-center justify-between px-5 py-2.5 text-xs font-semibold text-stone-700 hover:bg-[#FAF5ED] hover:text-[#580C1F] transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <Heart className="w-4 h-4 text-stone-400" />
                              <span>My Wishlist</span>
                            </div>
                            {wishlistCount > 0 && (
                              <span className="text-[10px] bg-[#580C1F] text-white px-1.5 py-0.2 rounded-full font-bold">
                                {wishlistCount}
                              </span>
                            )}
                          </Link>

                          <button
                            onClick={() => {
                              setIsProfileDropdownOpen(false);
                              setIsTrackingModalOpen(true);
                            }}
                            className="w-full flex items-center gap-3 px-5 py-2.5 text-xs font-semibold text-stone-700 hover:bg-[#FAF5ED] hover:text-[#580C1F] transition-colors text-left cursor-pointer"
                          >
                            <Truck className="w-4 h-4 text-stone-400" />
                            <span>Track A Shipment (AWB / Order ID)</span>
                          </button>

                          <button
                            onClick={handleLogout}
                            className="w-full flex items-center gap-3 px-5 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 border-t border-stone-100 transition-colors mt-1 cursor-pointer"
                          >
                            <LogOut className="w-4 h-4 text-red-500" />
                            <span>Logout</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                  onClick={() => openLoginModal()}
                  className="hidden lg:flex flex-col items-center gap-1 px-2.5 py-2 text-gray-600 hover:text-[#8B0000] transition-colors"
                  aria-label="Login"
                >
                  <User className="w-7 h-7" />
                  <span className="text-[11px] font-semibold tracking-wide leading-none">
                    Login
                  </span>
                </button>
              )}

              {/* Track Order Direct Link (Desktop) */}
              <Link
                to="/track-order"
                className="relative hidden lg:flex flex-col items-center gap-1 px-3 py-2 text-gray-600 hover:text-[#8B0000] transition-colors"
                aria-label="Track Order"
                title="Track Shipment / Order Status"
              >
                <Truck className="w-7 h-7" />
                <span className="text-[11px] font-semibold tracking-wide leading-none">
                  Track
                </span>
              </Link>

              {/* Wishlist (Desktop) */}
              <Link
                to="/wishlist"
                className="relative hidden lg:flex flex-col items-center gap-1 px-3.5 py-2 text-gray-600 hover:text-[#8B0000] transition-colors"
                aria-label="Wishlist"
              >
                <div className="relative">
                  <Heart className="w-7 h-7" />
                  {wishlistCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-[#8B0000] text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                      {wishlistCount > 9 ? "9+" : wishlistCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold tracking-wide leading-none">
                  Wishlist
                </span>
              </Link>

              {/* Cart (Desktop) */}
              <Link
                to="/cart"
                className="relative hidden lg:flex flex-col items-center gap-1 px-3.5 py-2 text-gray-600 hover:text-[#8B0000] transition-colors"
                aria-label="Cart"
              >
                <div className="relative">
                  <ShoppingCart className="w-7 h-7" />
                  {cartCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-[#8B0000] text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                      {cartCount > 9 ? "9+" : cartCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold tracking-wide leading-none">
                  Cart
                </span>
              </Link>

              {/* Mobile: 4. Hamburger Button */}
              <button
                className="lg:hidden p-1.5 text-gray-600 hover:text-[#8B0000] hover:bg-[#fff0f0] rounded-lg transition-colors flex-shrink-0"
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="Open menu"
                aria-expanded={isMobileMenuOpen}
                aria-controls="mobile-nav-drawer"
              >
                <Menu className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════
              3. CATEGORY NAV STRIP
              A single-line horizontally scrolling strip.
              Fashion categories, then Home Decor categories,
              are placed inline one after another and the
              whole thing scrolls together as ONE row/line.
              Counts are fully dynamic.
          ══════════════════════ */}
      <div className="bg-white border-b border-gray-100 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div
          className="flex items-center h-[38px] overflow-x-auto scrollbar-none"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none", WebkitOverflowScrolling: "touch" }}
        >
          <Link
            to="/new-arrivals"
            className="flex-shrink-0 flex items-center gap-1.5 px-3 h-full text-[11px] font-bold tracking-[0.08em] whitespace-nowrap text-[#8B0000] hover:bg-[#8B0000]/5 transition-all"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#8B0000] flex-shrink-0" />
            NEW ARRIVALS
          </Link>

          {departmentKeys.length <= 1 ? (
            fashionCats.map((cat) => (
              <Link
                key={cat._id || cat.id}
                to={buildCategoryPath(cat)}
                className="flex-shrink-0 flex items-center px-3 h-full text-[11px] font-bold tracking-[0.08em] whitespace-nowrap text-gray-600 hover:text-[#8B0000] hover:bg-[#8B0000]/5 transition-all"
              >
                {cat.name.toUpperCase()}
              </Link>
            ))
          ) : (
            departmentKeys.map((deptName) => {
              const cats = departmentGroups[deptName] || [];
              const meta = getDeptMeta(deptName);
              return (
                <React.Fragment key={deptName}>
                  <span className="flex-shrink-0 px-2.5 h-full flex items-center gap-1 text-[9px] font-black text-[#8B0000] uppercase tracking-[0.14em] whitespace-nowrap bg-[#8B0000]/5 border-l border-gray-100">
                    <span>{deptName.toUpperCase()}</span>
                  </span>
                  {cats.map((cat) => (
                    <Link
                      key={cat._id || cat.id}
                      to={buildCategoryPath(cat)}
                      className="flex-shrink-0 flex items-center px-3 h-full text-[11px] font-bold tracking-[0.08em] whitespace-nowrap text-gray-600 hover:text-[#8B0000] hover:bg-[#8B0000]/5 transition-all"
                    >
                      {cat.name.toUpperCase()}
                    </Link>
                  ))}
                </React.Fragment>
              );
            })
          )}

          <Link
            to="/category/sale"
            className="flex-shrink-0 flex items-center gap-1.5 px-3 h-full text-[11px] font-bold tracking-[0.08em] whitespace-nowrap text-amber-700 hover:text-red-700 hover:bg-red-50 transition-all border-l border-gray-100"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-red-600 flex-shrink-0 animate-pulse" />
            MEGA SALE
          </Link>
        </div>
      </div>

      {/* ── Mobile Drawer ── */}
      {isMobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/60 z-40 touch-none"
            aria-hidden="true"
            onClick={() => {
              setIsMobileMenuOpen(false);
              setMobileSubmenu(null);
            }}
          />
          <div
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            className="fixed top-0 left-0 h-full w-[80%] max-w-sm bg-white z-50 flex flex-col overflow-hidden"
          >
            {/* ═══ Drawer header — swaps title when inside a submenu ═══ */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 flex-shrink-0">
              {mobileSubmenu ? (
                <button
                  onClick={goBackSubmenu}
                  className="flex items-center gap-2 text-gray-800 font-semibold text-sm"
                >
                  <ChevronRight className="w-4 h-4 rotate-180" />
                  {mobileSubmenu === "new-arrivals" && "New Arrivals"}
                  {mobileSubmenu === "category" && "Categories"}
                </button>
              ) : (
                <img
                  src="/logo.png"
                  alt="Nari Pehnawa"
                  className="h-12 w-auto object-contain"
                />
              )}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setMobileSubmenu(null);
                }}
                aria-label="Close menu"
                className="p-1.5 text-gray-500 hover:text-gray-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* ═══ Sliding panel container (3 panels: top-level → submenu → sub-submenu) ═══ */}
            <div className="flex-1 overflow-y-auto overscroll-contain relative">
              <div
                className="flex w-[300%] h-full transition-transform duration-300 ease-in-out"
                style={{
                  transform: `translateX(-${submenuStep * (100 / 3)}%)`,
                }}
              >
                {/* ── PANEL 1: Top-level menu (matches reference layout) ── */}
                <div className="w-1/3 flex-shrink-0 flex flex-col">
                  {isAdmin ? (
                    <div className="flex items-center gap-3 px-5 py-4 bg-cyan-50/70 border-b border-cyan-100">
                      <div className="w-10 h-10 rounded-full bg-[#0891b2] flex items-center justify-center text-white font-bold text-base flex-shrink-0 shadow-sm">
                        {adminUserObj?.name?.charAt(0).toUpperCase() || "A"}
                      </div>
                      <div className="min-w-0">
                        <p className="text-gray-900 font-bold text-sm truncate">
                          {adminUserObj?.name || "Administrator"}
                        </p>
                        <p className="text-gray-500 text-xs truncate">
                          {adminUserObj?.email || "admin@naripehnawa.com"}
                        </p>
                        <span className="inline-block mt-0.5 text-[9px] font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-[#0891b2] uppercase tracking-wider">
                          Administrator
                        </span>
                      </div>
                    </div>
                  ) : isSeller ? (
                    <div className="flex items-center gap-3 px-5 py-4 bg-cyan-50/70 border-b border-cyan-100">
                      <div className="w-10 h-10 rounded-full bg-[#0891b2] flex items-center justify-center text-white font-bold text-base flex-shrink-0 shadow-sm">
                        {(sellerUserObj?.shop_name || sellerUserObj?.name || "S").charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-gray-900 font-bold text-sm truncate">
                          {sellerUserObj?.shop_name || sellerUserObj?.name || "Seller"}
                        </p>
                        <p className="text-gray-500 text-xs truncate">
                          {sellerUserObj?.email || "seller@naripehnawa.com"}
                        </p>
                        <span className="inline-block mt-0.5 text-[9px] font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-[#0891b2] uppercase tracking-wider">
                          Verified Seller
                        </span>
                      </div>
                    </div>
                  ) : isCustomer ? (
                    <div className="flex items-center gap-3 px-5 py-4 bg-gray-50">
                      <div className="w-10 h-10 rounded-full bg-[#8B0000] flex items-center justify-center text-white font-bold text-base flex-shrink-0">
                        {user.name?.charAt(0).toUpperCase() ||
                          user.email?.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-gray-900 font-semibold text-sm truncate">
                          {user.name || "User"}
                        </p>
                        <p className="text-gray-500 text-xs truncate">
                          {user.email}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="px-5 py-4 space-y-2">
                      <button
                        onClick={() => {
                          openLoginModal("", null, "login");
                          setIsMobileMenuOpen(false);
                        }}
                        className="w-full bg-[#8B0000] hover:bg-[#6B0000] text-white font-bold py-3 rounded-xl text-sm shadow-sm transition-colors cursor-pointer"
                      >
                        Login to Account
                      </button>
                      <button
                        onClick={() => {
                          openLoginModal("", null, "signup");
                          setIsMobileMenuOpen(false);
                        }}
                        className="w-full bg-neutral-100 hover:bg-neutral-200 text-gray-800 font-semibold py-2.5 rounded-xl text-xs transition-colors cursor-pointer"
                      >
                        New Customer? Create Account
                      </button>
                    </div>
                  )}

                  <nav className="flex-1">
                    {/* Prominent Mobile Cart Card */}
                    <div className="p-4 border-b border-gray-100 bg-gradient-to-r from-[#fff5f5] to-white">
                      <Link
                        to="/cart"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#8B0000]/20 shadow-xs hover:border-[#8B0000] transition"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#8B0000]/10 text-[#8B0000] flex items-center justify-center">
                            <ShoppingCart className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-gray-900">Shopping Cart</div>
                            <div className="text-xs text-gray-500">
                              {cartCount} {cartCount === 1 ? "item" : "items"}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-black text-[#8B0000]">
                            ₹{Number(cartTotal || 0).toLocaleString("en-IN")}
                          </div>
                          <div className="text-[11px] font-semibold text-gray-500 flex items-center justify-end gap-0.5">
                            View Cart <ChevronRight className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      </Link>
                    </div>

                    {/* SHOPPING SECTION */}
                    <div className="px-5 pt-3 pb-1 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                      Shopping
                    </div>
                    <Link
                      to="/"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      Home
                    </Link>

                    <Link
                      to="/products"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      All Products
                    </Link>

                    <Link
                      to="/category/sale"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      Shop &amp; Offers
                    </Link>

                    {/* NEW ARRIVALS — expandable submenu */}
                    <button
                      onClick={() => setMobileSubmenu("new-arrivals")}
                      className="w-full flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      New Arrivals
                      <ChevronRight className="w-4 h-4 text-gray-400" />
                    </button>

                    {/* CATEGORY — expandable submenu (lists all real categories) */}
                    <button
                      onClick={() => setMobileSubmenu("category")}
                      className="w-full flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      Categories
                      <ChevronRight className="w-4 h-4 text-gray-400" />
                    </button>

                    {/* ABOUT US (once) */}
                    <Link
                      to="/about"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      About Us
                    </Link>

                    {/* CONTACT US (once) */}
                    <Link
                      to="/support/contact-us"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      Contact Us
                    </Link>

                    {/* WISHLIST (once, inside drawer) */}
                    <Link
                      to="/wishlist"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-between px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Heart className="w-4 h-4 text-[#8B0000]" />
                        Wishlist
                      </span>
                      {wishlistCount > 0 && (
                        <span className="text-xs font-semibold text-gray-500">{wishlistCount}</span>
                      )}
                    </Link>

                    {/* TRACK ORDER */}
                    <Link
                      to="/track-order"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                    >
                      <MapPin className="w-4 h-4 text-gray-500" />
                      Track Order
                    </Link>

                    {/* INFORMATION & POLICIES — single expandable section */}
                    <button
                      type="button"
                      onClick={() => setIsPoliciesOpen((v) => !v)}
                      className="w-full flex items-center justify-between px-5 py-3 text-xs font-bold uppercase tracking-widest text-gray-500 border-b border-gray-100 hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <span>Information &amp; Policies</span>
                      <ChevronDown className={`w-4 h-4 transition-transform ${isPoliciesOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isPoliciesOpen && (
                      <div className="bg-gray-50/70">
                        {[
                          { to: "/support/faqs", label: "Help / Support" },
                          { to: "/support/shipping-delivery", label: "Shipping Policy" },
                          { to: "/support/refund-policy", label: "Return & Refund Policy" },
                          { to: "/support/privacy-policy", label: "Privacy Policy" },
                          { to: "/support/terms-conditions", label: "Terms & Conditions" },
                        ].map((item) => (
                          <Link
                            key={item.to}
                            to={item.to}
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="flex items-center justify-between px-7 py-2.5 text-xs font-semibold text-gray-700 border-b border-gray-100 hover:text-[#8B0000] transition-colors"
                          >
                            {item.label}
                            <ChevronRight className="w-3.5 h-3.5 text-gray-300" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </nav>

                  {isAdmin ? (
                    <div className="px-5 py-4 border-t border-gray-100 mt-2 space-y-2">
                      <p className="text-[10px] font-bold text-[#0891b2] uppercase tracking-widest mb-2">
                        Admin Portal
                      </p>
                      <Link
                        to="/admin/dashboard"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center gap-3 py-3 text-sm font-bold text-[#0891b2] hover:bg-cyan-50 border-b border-gray-100 px-2 rounded-lg transition"
                      >
                        <LayoutDashboard className="w-4 h-4 text-[#0891b2]" />
                        <span>Admin Dashboard</span>
                      </Link>
                      <button
                        onClick={() => {
                          handleLogout();
                          setIsMobileMenuOpen(false);
                        }}
                        className="flex items-center gap-3 py-3 text-sm font-bold text-red-600 hover:text-red-700 w-full px-2 mt-1 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 text-red-500" />
                        <span>Logout</span>
                      </button>
                    </div>
                  ) : isSeller ? (
                    <div className="px-5 py-4 border-t border-gray-100 mt-2 space-y-2">
                      <p className="text-[10px] font-bold text-[#0891b2] uppercase tracking-widest mb-2">
                        Seller Portal
                      </p>
                      <Link
                        to="/seller/dashboard"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center gap-3 py-3 text-sm font-bold text-[#0891b2] hover:bg-cyan-50 border-b border-gray-100 px-2 rounded-lg transition"
                      >
                        <Store className="w-4 h-4 text-[#0891b2]" />
                        <span>Seller Dashboard</span>
                      </Link>
                      <button
                        onClick={() => {
                          handleLogout();
                          setIsMobileMenuOpen(false);
                        }}
                        className="flex items-center gap-3 py-3 text-sm font-bold text-red-600 hover:text-red-700 w-full px-2 mt-1 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 text-red-500" />
                        <span>Logout</span>
                      </button>
                    </div>
                  ) : isCustomer ? (
                    <div className="px-5 py-4 border-t border-gray-100 mt-2">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">
                        My Account
                      </p>
                      {userMenuItems
                        .filter((item) => item.to !== "/wishlist")
                        .map(({ to, icon, label }) => (
                        <Link
                          key={to}
                          to={to}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="flex items-center gap-3 py-3 text-sm text-gray-700 hover:text-[#8B0000] border-b border-gray-100"
                        >
                          <span className="text-gray-400">{icon}</span>
                          {label}
                        </Link>
                      ))}
                      <button
                        onClick={() => {
                          handleLogout();
                          setIsMobileMenuOpen(false);
                        }}
                        className="flex items-center gap-3 py-3 text-sm text-red-600 hover:text-red-700 w-full"
                      >
                        <LogOut className="w-4 h-4" /> Logout
                      </button>
                    </div>
                  ) : (
                    <div className="px-5 py-4 border-t border-gray-100 mt-2 space-y-2">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                        Account
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            openLoginModal("", null, "login");
                          }}
                          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#8B0000] text-white text-xs font-bold cursor-pointer"
                        >
                          <UserCircle className="w-4 h-4" /> Login
                        </button>
                        <button
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            openLoginModal("", null, "register");
                          }}
                          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#8B0000] text-[#8B0000] text-xs font-bold cursor-pointer"
                        >
                          Register
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* ── PANEL 2: Submenu (New Arrivals links OR Category's 2 sub-categories) ── */}
                <div className="w-1/3 flex-shrink-0">
                  {mobileSubmenu === "new-arrivals" && (
                    <nav>
                      <Link
                        to="/new-arrivals"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          setMobileSubmenu(null);
                        }}
                        className="flex items-center justify-between px-5 py-3.5 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                      >
                        All New Arrivals
                      </Link>
                      <Link
                        to="/category/sale"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          setMobileSubmenu(null);
                        }}
                        className="flex items-center justify-between px-5 py-3.5 text-sm font-bold uppercase tracking-wide text-[#8B0000] border-b border-gray-100 hover:bg-[#fff5f5] transition-colors"
                      >
                        Sale
                      </Link>
                    </nav>
                  )}

                  {/* Category → Direct list of Categories grouped by department */}
                  {mobileSubmenu === "category" && (
                    <nav className="divide-y divide-gray-100">
                      {departmentKeys.map((deptName) => {
                        const cats = departmentGroups[deptName] || [];
                        const meta = getDeptMeta(deptName);
                        return (
                          <div key={deptName} className="py-1">
                            <div className="px-4 py-2 bg-gray-50 text-[10px] font-black text-[#8B0000] uppercase tracking-wider flex items-center gap-1.5">
                              <span>{deptName}</span>
                            </div>
                            {cats.map((cat) => (
                              <Link
                                key={cat._id || cat.id}
                                to={buildCategoryPath(cat)}
                                onClick={() => {
                                  setIsMobileMenuOpen(false);
                                  setMobileSubmenu(null);
                                }}
                                className="flex items-center justify-between px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-[#fff5f5] hover:text-[#8B0000] transition-colors"
                              >
                                <span>{cat.name}</span>
                                <ChevronRight className="w-4 h-4 text-gray-400" />
                              </Link>
                            ))}
                          </div>
                        );
                      })}
                      {fashionCats.length === 0 && (
                        <p className="px-5 py-6 text-sm text-gray-400 text-center">
                          No categories available
                        </p>
                      )}
                    </nav>
                  )}
                </div>

                {/* ── PANEL 3 (Empty / Reserved) ── */}
                <div className="w-1/3 flex-shrink-0" />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Centralized LoginModal is mounted at root in App.jsx */}

      {/* ══════════════════════════════════════
          INTERACTIVE ORDER TRACKING LOOKUP MODAL
      ══════════════════════════════════════ */}
      {isTrackingModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl max-w-md w-full p-6 space-y-4 animate-fadeIn text-stone-800">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#580C1F]/10 text-[#580C1F] flex items-center justify-center font-bold">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#580C1F]">Track Your Shipment</h3>
                  <p className="text-[11px] text-stone-500">Enter your Order ID for real-time tracking</p>
                </div>
              </div>
              <button
                onClick={() => setIsTrackingModalOpen(false)}
                className="text-stone-400 hover:text-stone-700 p-1.5 hover:bg-stone-100 rounded-full transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (trackingOrderId.trim()) {
                  setIsTrackingModalOpen(false);
                  navigate(`/order-tracking/${encodeURIComponent(trackingOrderId.trim())}`);
                }
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  Order ID or Tracking Number
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 1002 or NP-1002"
                  value={trackingOrderId}
                  onChange={(e) => setTrackingOrderId(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-2.5 text-sm text-stone-800 placeholder-stone-400 focus:outline-none focus:border-[#580C1F] focus:bg-white transition"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-[#580C1F] to-[#3D0814] hover:brightness-110 text-[#FDFBF7] font-bold text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2"
              >
                <span>Track Order Live</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {isCustomer && (
              <div className="pt-2 border-t border-stone-100 text-center">
                <Link
                  to="/user/orders"
                  onClick={() => setIsTrackingModalOpen(false)}
                  className="text-xs text-[#580C1F] font-semibold hover:underline inline-flex items-center gap-1.5"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>View Full Order History in My Account →</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
