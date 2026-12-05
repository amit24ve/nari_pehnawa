import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthProvider";
import {
    X,
    LayoutDashboard,
    Users,
    Package,
    ShoppingCart,
    FolderOpen,
    Star,
    Settings,
    LogOut,
    Menu,
    Store,
    Home,
    User,
    ChevronDown,
    CreditCard,
    Eye,
    Sparkles,
    MessageSquare,
    Megaphone,
    Share2,
    Crown,
    Warehouse,
    Image as ImageIcon,
} from "lucide-react";
import logoImg from "../assets/logo.png";

const NavItem = ({ to, children, icon: Icon, onClick }) => (
    <NavLink
        to={to}
        onClick={onClick}
        className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
                isActive
                    ? "bg-[#0891b2] text-white shadow-md shadow-[#0891b2]/15"
                    : "text-gray-700 hover:bg-slate-50 hover:text-[#0891b2]"
            }`
        }
    >
        {Icon && <Icon className="w-4 h-4" />}
        {children}
    </NavLink>
);

const AdminLayout = () => {
    const [open, setOpen] = useState(false);
    const [showProfileMenu, setShowProfileMenu] = useState(false);
    const navigate = useNavigate();

    const { logout, user } = useAuth();

    // Get user initials for avatar
    const getInitials = () => {
        if (user?.full_name) {
            const names = user.full_name.trim().split(" ");
            if (names.length >= 2) {
                return (names[0][0] + names[names.length - 1][0]).toUpperCase();
            }
            return names[0].substring(0, 2).toUpperCase();
        }
        if (user?.email) {
            return user.email.substring(0, 2).toUpperCase();
        }
        return "AD";
    };

    const handleLogout = async () => {
        try {
            await logout();
        } catch (_) {}
    };

    const closeMobileMenu = () => {
        setOpen(false);
    };

    return (
        <div className="min-h-screen bg-slate-50 text-gray-800 flex">
            {/* Desktop Sidebar */}
            <aside className="bg-white w-64 border-r border-slate-200 hidden lg:flex lg:flex-col fixed top-0 left-0 h-screen z-30">
                {/* Header */}
                <div className="p-4 border-b border-slate-100 flex-shrink-0">
                    <Link
                        to="/admin"
                        className="flex items-center gap-3 p-1 rounded-xl hover:bg-slate-50 transition"
                    >
                        <img
                            src={logoImg}
                            alt="logo"
                            className="h-9 w-auto max-w-[70px] object-contain flex-shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                            <span
                                className="font-bold text-lg leading-tight block whitespace-nowrap truncate"
                                style={{ color: "#0891b2" }}
                            >
                                Admin Panel
                            </span>
                            <span className="text-[11px] text-gray-500 font-medium block whitespace-nowrap truncate">
                                Management System
                            </span>
                        </div>
                    </Link>
                </div>

                {/* Navigation Links */}
                <nav className="flex flex-col gap-1.5 p-4 flex-1 overflow-y-auto custom-scrollbar">
                    <NavItem to="/admin" icon={LayoutDashboard}>
                        Dashboard
                    </NavItem>
                    <NavItem to="/admin/visitors" icon={Eye}>
                        Visitors
                    </NavItem>
                    <NavItem to="/admin/users" icon={Users}>
                        Users
                    </NavItem>
                    <NavItem to="/admin/products" icon={Package}>
                        Products
                    </NavItem>
                    <NavItem to="/admin/orders" icon={ShoppingCart}>
                        Orders
                    </NavItem>
                    <NavItem to="/admin/categories" icon={FolderOpen}>
                        Categories
                    </NavItem>
                    <NavItem to="/admin/hero" icon={Sparkles}>
                        Hero Sections
                    </NavItem>
                    <NavItem to="/admin/advertisements" icon={ImageIcon}>
                        Advertisements
                    </NavItem>
                    <NavItem to="/admin/announcements" icon={Megaphone}>
                        Announcements
                    </NavItem>
                    <NavItem to="/admin/inquiries" icon={MessageSquare}>
                        Inquiries & Leads
                    </NavItem>
                    <NavItem to="/admin/reviews" icon={Star}>
                        Reviews
                    </NavItem>
                    <NavItem to="/admin/payment-history" icon={CreditCard}>
                        Payments
                    </NavItem>
                    <NavItem to="/admin/collaborations" icon={Share2}>
                        Influencer Collabs
                    </NavItem>
                    <NavItem to="/admin/sellers" icon={Store}>
                        Sellers & Vendors
                    </NavItem>
                    <NavItem to="/admin/warehouses" icon={Warehouse}>
                        Warehouses
                    </NavItem>
                    <NavItem to="/admin/owner" icon={Crown}>
                        Owner Profile
                    </NavItem>
                    <NavItem to="/admin/settings" icon={Settings}>
                        Settings
                    </NavItem>
                </nav>

                {/* Footer */}
                <div className="p-4 border-t border-slate-100 flex-shrink-0 space-y-2">
                    <button
                        onClick={() => navigate("/")}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#580C1F]/10 hover:bg-[#580C1F]/15 text-[#580C1F] border border-[#580C1F]/20 text-xs font-bold transition shadow-xs cursor-pointer"
                        title="Visit Online Store"
                    >
                        <Home className="w-4 h-4 text-[#580C1F]" />
                        Visit Store
                    </button>
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center justify-center gap-2.5 px-3 py-2.5 rounded-xl bg-white hover:bg-red-50 text-red-600 hover:text-red-700 border border-slate-200 text-xs font-bold transition shadow-xs cursor-pointer"
                    >
                        <LogOut className="w-4 h-4 text-red-600" />
                        Logout
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <div className="flex-1 lg:ml-64 min-w-0 w-full flex flex-col min-h-screen overflow-x-hidden">
                {/* Mobile/Tablet Header with Centered Logo + Title & Direct Home Button */}
                <header className="lg:hidden sticky top-0 z-40 flex items-center justify-between px-3.5 py-2.5 bg-white border-b border-slate-200 shadow-xs relative">
                    {/* Left: Mobile Menu Trigger */}
                    <div className="flex items-center z-10">
                        <button
                            onClick={() => setOpen(true)}
                            className="p-2 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition text-gray-700 active:scale-95 cursor-pointer"
                            aria-label="Open Admin Menu"
                        >
                            <Menu className="w-5 h-5 text-gray-700" />
                        </button>
                    </div>

                    {/* Center: Logo + Admin Dashboard (Centered) */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <Link to="/admin" className="flex items-center gap-2 pointer-events-auto">
                            <img
                                src={logoImg}
                                alt="logo"
                                className="h-7 sm:h-8 w-auto max-w-[55px] sm:max-w-[65px] object-contain flex-shrink-0"
                            />
                            <span
                                className="font-extrabold text-sm sm:text-base tracking-tight"
                                style={{ color: "#0891b2" }}
                            >
                                Admin Dashboard
                            </span>
                        </Link>
                    </div>

                    {/* Right: Visit Store / Home Button */}
                    <div className="flex items-center gap-2 z-10">
                        <button
                            onClick={() => navigate("/")}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#580C1F]/10 hover:bg-[#580C1F]/15 text-[#580C1F] border border-[#580C1F]/20 text-xs font-bold transition shadow-xs active:scale-95 cursor-pointer"
                            title="Visit Store / Home"
                        >
                            <Home className="w-4 h-4 text-[#580C1F]" />
                            <span className="font-bold">Home</span>
                        </button>
                    </div>
                </header>

                {/* Desktop Header */}
                <header className="hidden lg:block sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
                    <div className="px-6 py-4 flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <h2 className="text-lg font-semibold text-gray-800">
                                Dashboard
                            </h2>
                        </div>

                        {/* Admin Profile - Desktop */}
                        <div className="relative">
                            <button
                                onClick={() =>
                                    setShowProfileMenu(!showProfileMenu)
                                }
                                className="flex items-center gap-3 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition text-gray-800"
                            >
                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#0891b2] to-[#06b6d4] flex items-center justify-center shadow-lg">
                                    <span className="text-base font-bold text-white">
                                        {getInitials()}
                                    </span>
                                </div>
                                <div className="text-left min-w-0 max-w-[200px]">
                                    <p className="text-sm font-semibold text-gray-800 truncate">
                                        {user?.full_name ||
                                            user?.email ||
                                            "Admin User"}
                                    </p>
                                    <p className="text-xs text-gray-500 capitalize">
                                        {user?.role || "Administrator"}
                                    </p>
                                </div>
                                <ChevronDown
                                    className={`w-4 h-4 text-gray-400 transition-transform ${showProfileMenu ? "rotate-180" : ""}`}
                                />
                            </button>

                            {/* Dropdown Menu */}
                            {showProfileMenu && (
                                <>
                                    <div
                                        className="fixed inset-0 z-10"
                                        onClick={() =>
                                            setShowProfileMenu(false)
                                        }
                                    />
                                    <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-lg shadow-xl z-20 overflow-hidden text-gray-800">
                                        <div className="p-3 border-b border-slate-200">
                                            <p className="text-sm font-semibold text-gray-800 truncate">
                                                {user?.full_name ||
                                                    user?.email ||
                                                    "Admin User"}
                                            </p>
                                            <p className="text-xs text-gray-500 truncate">
                                                {user?.email || ""}
                                            </p>
                                        </div>
                                        <div className="py-2">
                                            <button
                                                onClick={() => {
                                                    navigate("/admin/settings");
                                                    setShowProfileMenu(false);
                                                }}
                                                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-slate-50 hover:text-[#0891b2] transition flex items-center gap-2"
                                            >
                                                <Settings className="w-4 h-4" />
                                                Settings
                                            </button>
                                            <button
                                                onClick={() => {
                                                    navigate("/");
                                                    setShowProfileMenu(false);
                                                }}
                                                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-slate-50 hover:text-[#0891b2] transition flex items-center gap-2"
                                            >
                                                <Store className="w-4 h-4" />
                                                View Store
                                            </button>
                                        </div>
                                        <div className="border-t border-slate-200 py-2">
                                            <button
                                                onClick={() => {
                                                    handleLogout();
                                                    setShowProfileMenu(false);
                                                }}
                                                className="w-full px-4 py-2 text-left text-sm font-bold text-red-600 hover:bg-red-50 transition flex items-center gap-2 cursor-pointer"
                                            >
                                                <LogOut className="w-4 h-4 text-red-600" />
                                                Logout
                                            </button>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </header>

                {/* Mobile Drawer */}
                {open && (
                    <>
                        {/* Backdrop */}
                        <div
                            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 lg:hidden"
                            onClick={closeMobileMenu}
                        />

                        {/* Drawer */}
                        <div className="fixed inset-y-0 left-0 w-72 bg-white z-50 lg:hidden transform transition-transform duration-300 ease-in-out flex flex-col shadow-2xl">
                            <div className="flex items-center justify-between p-4 border-b border-slate-200 flex-shrink-0">
                                <div className="flex items-center gap-3 min-w-0">
                                    <img
                                        src={logoImg}
                                        alt="logo"
                                        className="h-8 w-auto max-w-[65px] object-contain flex-shrink-0"
                                    />
                                    <div className="min-w-0">
                                        <span
                                            style={{ color: "#0891b2" }}
                                            className="font-bold text-base leading-tight block whitespace-nowrap truncate"
                                        >
                                            Admin Panel
                                        </span>
                                        <span className="text-[11px] text-gray-500 font-medium block whitespace-nowrap truncate">
                                            Management System
                                        </span>
                                    </div>
                                </div>
                                <button
                                    onClick={closeMobileMenu}
                                    className="p-2 rounded-lg hover:bg-slate-50 transition text-gray-500 flex-shrink-0"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <nav className="flex flex-col gap-2 p-4 flex-1 overflow-y-auto custom-scrollbar">
                                <NavItem
                                    to="/admin"
                                    icon={LayoutDashboard}
                                    onClick={closeMobileMenu}
                                >
                                    Dashboard
                                </NavItem>
                                <NavItem
                                    to="/admin/visitors"
                                    icon={Eye}
                                    onClick={closeMobileMenu}
                                >
                                    Visitors
                                </NavItem>
                                <NavItem
                                    to="/admin/users"
                                    icon={Users}
                                    onClick={closeMobileMenu}
                                >
                                    Users
                                </NavItem>
                                <NavItem
                                    to="/admin/products"
                                    icon={Package}
                                    onClick={closeMobileMenu}
                                >
                                    Products
                                </NavItem>
                                <NavItem
                                    to="/admin/orders"
                                    icon={ShoppingCart}
                                    onClick={closeMobileMenu}
                                >
                                    Orders
                                </NavItem>
                                <NavItem
                                    to="/admin/categories"
                                    icon={FolderOpen}
                                    onClick={closeMobileMenu}
                                >
                                    Categories
                                </NavItem>
                                <NavItem
                                    to="/admin/hero"
                                    icon={Sparkles}
                                    onClick={closeMobileMenu}
                                >
                                    Hero Banners
                                </NavItem>
                                <NavItem
                                    to="/admin/advertisements"
                                    icon={ImageIcon}
                                    onClick={closeMobileMenu}
                                >
                                    Advertisements
                                </NavItem>
                                <NavItem
                                    to="/admin/announcements"
                                    icon={Megaphone}
                                    onClick={closeMobileMenu}
                                >
                                    Announcements
                                </NavItem>
                                <NavItem
                                    to="/admin/inquiries"
                                    icon={MessageSquare}
                                    onClick={closeMobileMenu}
                                >
                                    Inquiries & Leads
                                </NavItem>
                                <NavItem
                                    to="/admin/reviews"
                                    icon={Star}
                                    onClick={closeMobileMenu}
                                >
                                    Reviews
                                </NavItem>
                                <NavItem
                                    to="/admin/payment-history"
                                    icon={CreditCard}
                                    onClick={closeMobileMenu}
                                >
                                    Payments
                                </NavItem>
                                <NavItem
                                    to="/admin/collaborations"
                                    icon={Share2}
                                    onClick={closeMobileMenu}
                                >
                                    Influencer Collabs
                                </NavItem>
                                <NavItem
                                    to="/admin/sellers"
                                    icon={Store}
                                    onClick={closeMobileMenu}
                                >
                                    Sellers & Vendors
                                </NavItem>
                                <NavItem
                                    to="/admin/warehouses"
                                    icon={Warehouse}
                                    onClick={closeMobileMenu}
                                >
                                    Warehouses
                                </NavItem>
                                <NavItem
                                    to="/admin/owner"
                                    icon={Crown}
                                    onClick={closeMobileMenu}
                                >
                                    Owner Profile
                                </NavItem>
                                <NavItem
                                    to="/admin/settings"
                                    icon={Settings}
                                    onClick={closeMobileMenu}
                                >
                                    Settings
                                </NavItem>
                            </nav>

                            <div className="p-4 space-y-2 border-t border-slate-200">
                                <button
                                    onClick={() => {
                                        navigate('/');
                                        closeMobileMenu();
                                    }}
                                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#580C1F]/10 hover:bg-[#580C1F]/15 text-[#580C1F] border border-[#580C1F]/20 text-sm font-bold transition shadow-xs cursor-pointer"
                                >
                                    <Home className="w-4 h-4 text-[#580C1F]" />
                                    Visit Store / Home
                                </button>
                                <button
                                    onClick={handleLogout}
                                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white hover:bg-red-50 text-red-600 hover:text-red-700 border border-slate-200 text-sm font-bold transition cursor-pointer"
                                >
                                    <LogOut className="w-4 h-4 text-red-600" />
                                    Logout
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {/* Main content area */}
                <main className="flex-1 p-3 sm:p-4 md:p-6 lg:p-8 w-full max-w-[1600px] mx-auto min-w-0">
                    <Outlet />
                </main>
            </div>
        </div>
    );
};

export default AdminLayout;
