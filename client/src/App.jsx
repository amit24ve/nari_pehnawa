import React, { useState, useEffect, Suspense, lazy } from "react";
import useSEO from "./hooks/useSEO";
import { startCacheSync } from "./utils/cacheSync";
import {
    BrowserRouter as Router,
    Routes,
    Route,
    Navigate,
    useLocation,
} from "react-router-dom";
import Navbar from "./components/Navbar";
import VisitorTracker from "./components/VisitorTracker";
import CookieConsent from "./components/CookieConsent";
import HeroSection from "./components/HeroSection";
import FestiveEventBanner from "./components/FestiveEventBanner";
import FloatingOfferCard from "./components/FloatingOfferCard";
import Categories from "./components/Categories";
import FeaturedProducts from "./components/FeaturedProducts";
import HomeCategorySections from "./components/HomeCategorySections";
import WatchAndBuy from "./components/WatchAndBuy";
import CelebApprovedLooks from "./components/CelebApprovedLooks";
import WomenOfBunaai from "./components/WomenOfBunaai";
import AsFeaturedOn from "./components/AsFeaturedOn";
const CategoryPage = lazy(() => import("./components/CategoryPage"));
const ProductPage = lazy(() => import("./components/ProductPage"));
const Cart = lazy(() => import("./components/Cart"));
const WishlistPage = lazy(() => import("./components/WishlistPage"));
import Footer from "./components/Footer";
import LoadingScreen from "./components/LoadingScreen";
import WelcomePopup from "./components/WelcomePopup";
import SellerRegisterModal from "./components/SellerRegisterModal";
const GoogleAuthCallback = lazy(() => import("./components/GoogleAuthCallback"));
const OwnerPage = lazy(() => import("./components/OwnerPage"));
const AboutUs = lazy(() => import("./components/AboutUs"));
const SupportPages = lazy(() => import("./components/SupportPages"));
const PublicOrderTracking = lazy(() => import("./components/PublicOrderTracking"));
import "./App.css";
import AIChatbot from "./components/AIChatbot";
const AdminLayout = lazy(() => import("./admin/AdminLayout"));
const Dashboard = lazy(() => import("./admin/Dashboard"));
const Users = lazy(() => import("./admin/Users"));
const Products = lazy(() => import("./admin/Products"));
const Orders = lazy(() => import("./admin/Orders"));
const AdminCategories = lazy(() => import("./admin/Categories"));
const Reviews = lazy(() => import("./admin/Reviews"));
const Settings = lazy(() => import("./admin/Settings"));
const PaymentHistory = lazy(() => import("./admin/PaymentHistory"));
const Visitors = lazy(() => import("./admin/Visitors"));
const HeroBanners = lazy(() => import("./admin/HeroBanners"));
const AdvertisementManagement = lazy(() => import("./admin/AdvertisementManagement"));
const Inquiries = lazy(() => import("./admin/Inquiries"));
const AdminAnnouncementsModal = lazy(() => import("./admin/AdminAnnouncementsModal"));
const Collaborations = lazy(() => import("./admin/Collaborations"));
const Sellers = lazy(() => import("./admin/Sellers"));
const Warehouses = lazy(() => import("./admin/Warehouses"));
const OwnerManagement = lazy(() => import("./admin/OwnerManagement"));
const CreatorDashboard = lazy(() => import("./components/CreatorDashboard"));
import RequireAuth from "./admin/RequireAuth";
import { AuthProvider, useAuth } from "./context/AuthProvider";
import LoginModal from "./components/LoginModal";
import { WishlistProvider } from "./context/WishlistProvider";
import { CartProvider } from "./context/CartProvider";
import { SellerAuthProvider } from "./seller/SellerAuthContext";
const SellerLayout = lazy(() => import("./seller/SellerLayout"));
const SellerLogin = lazy(() => import("./seller/SellerLogin"));
const SellerRegister = lazy(() => import("./seller/SellerRegister"));
const SellerDashboard = lazy(() => import("./seller/SellerDashboard"));
const SellerProducts = lazy(() => import("./seller/SellerProducts"));
const SellerAddProduct = lazy(() => import("./seller/SellerAddProduct"));
const SellerPackaging = lazy(() => import("./seller/SellerPackaging"));
const SellerInquiries = lazy(() => import("./seller/SellerInquiries"));
const SellerProfile = lazy(() => import("./seller/SellerProfile"));
const SellerOrders = lazy(() => import("./seller/SellerOrders"));
const SellerInventory = lazy(() => import("./seller/SellerInventory"));
const SellerFinance = lazy(() => import("./seller/SellerFinance"));
const SellerReturns = lazy(() => import("./seller/SellerReturns"));
const SellerReports = lazy(() => import("./seller/SellerReports"));
const SellerWarehouse = lazy(() => import("./seller/SellerWarehouse"));

// User account (no separate dashboard — pages are reached only via the
// navbar's profile dropdown, rendered inside the normal site layout)
const AccountLayout = lazy(() => import("./user/AccountLayout"));
const UserProfile = lazy(() => import("./user/Profile"));
const UserCoins = lazy(() => import("./user/CoinsWallet"));
const UserOrders = lazy(() => import("./user/Orders"));
const UserSettings = lazy(() => import("./user/Settings"));
import AdvertisementStrip from "./components/AdvertisementStrip";
import AdPlacementSlot from "./components/AdPlacementSlot";
import TrustFeaturesStrip from "./components/TrustFeaturesStrip";
import InteractiveCampaignBanner from "./components/InteractiveCampaignBanner";
import ErrorBoundary from "./components/ErrorBoundary";
const CommonLogin = lazy(() => import("./components/CommonLogin"));

function HomePage() {
    useSEO(
        "Nari Pehnawa | Traditional Ka Tadka | Luxury Women Ethnic Wear & Designer Kurtis",
        "Nari Pehnawa (naripehnawa.com) is India's premier boutique for handcrafted Women's Floral Kurtis, Designer Sleeveless Tops, Festive Outfits & Ethnic Wear. Express Delivery & Pan-India Dispatch."
    );
    return (
        <>
            <HeroSection />
            <TrustFeaturesStrip />
            <AdvertisementStrip />
            <Categories />
            <FestiveEventBanner />
            <InteractiveCampaignBanner />
            <FeaturedProducts />
            <AdPlacementSlot placement="between_sections" />
            <HomeCategorySections />
            <WatchAndBuy />
            <CelebApprovedLooks />
            <AsFeaturedOn />
        </>
    );
}

// Layout component for regular pages (with Navbar and Footer)
function MainLayout() {
    const location = useLocation();

    useEffect(() => {
        // If a seller session exists, redirect immediately to /seller/dashboard
        const sellerToken = localStorage.getItem("np_seller_token");
        const sellerUser = localStorage.getItem("np_seller_user");
        const adminUser = localStorage.getItem("neel_admin_user");
        let parsedAdmin = null;
        try { parsedAdmin = JSON.parse(adminUser || "{}"); } catch(_) {}
        let parsedSeller = null;
        try { parsedSeller = JSON.parse(sellerUser || "{}"); } catch(_) {}

        const isSellerSession = Boolean(
            sellerToken && (parsedSeller?.role === "seller" || parsedSeller?.is_seller)
        );

        // If a seller session exists and visits customer-only account pages, redirect to seller dashboard
        if (isSellerSession && location.pathname.startsWith("/user")) {
            window.location.replace("/seller/dashboard");
            return;
        }

        // If an admin is logged in and visits customer-only account pages, redirect to admin dashboard
        const isAdminSession = Boolean(
            (parsedAdmin?.role === "admin" || parsedAdmin?.role === "super_admin") &&
            parsedAdmin?.is_admin === true
        );
        if (isAdminSession && location.pathname.startsWith("/user")) {
            window.location.replace("/admin/dashboard");
            return;
        }
    }, [location.pathname]);

    return (
        <div className="min-h-screen" style={{ backgroundColor: "#ffffff" }}>
            <Navbar />
            <VisitorTracker />
            <CookieConsent />
            {/* pt: header(80px) + category strip(38px) = 118px */}
            <div className="pt-[118px]">
                <ErrorBoundary>
                    <Suspense fallback={<LoadingScreen />}>
                    <Routes>
                    {/* Home Page */}
                    <Route path="/" element={<HomePage />} />

                    {/* Support Pages */}
                    <Route path="/support/:pageType" element={<SupportPages />} />

                    {/* Cart Page */}
                    <Route path="/cart" element={<Cart />} />

                    {/* Wishlist Page — accessible without login */}
                    <Route path="/wishlist" element={<WishlistPage />} />

                    {/* Product detail page — full page, not a modal */}
                    <Route path="/product/:productId" element={<ProductPage />} />
                    <Route path="/p/:productId" element={<ProductPage />} />

                    {/* "Virtual" filter categories (not real DB categories) */}
                    <Route
                        path="/new-arrivals"
                        element={<CategoryPage categoryName="NEW ARRIVALS" />}
                    />
                    <Route
                        path="/category/sale"
                        element={<CategoryPage categoryName="SALE" />}
                    />
                    <Route
                        path="/bogo"
                        element={<CategoryPage categoryName="BOGO" />}
                    />
                    <Route
                        path="/category/bogo"
                        element={<CategoryPage categoryName="BOGO" />}
                    />

                    {/* Women Fashion — Kurti categories */}
                    <Route
                        path="/category/anarkali-kurtis"
                        element={<CategoryPage categoryName="Anarkali Kurtis" />}
                    />
                    <Route
                        path="/category/straight-kurtis"
                        element={<CategoryPage categoryName="Straight Kurtis" />}
                    />
                    <Route
                        path="/category/aline-kurtis"
                        element={<CategoryPage categoryName="A-Line Kurtis" />}
                    />
                    <Route
                        path="/category/printed-kurtis"
                        element={<CategoryPage categoryName="Printed Kurtis" />}
                    />
                    <Route
                        path="/category/embroidered-kurtis"
                        element={
                            <CategoryPage categoryName="Embroidered Kurtis" />
                        }
                    />
                    <Route
                        path="/category/denim-kurtis"
                        element={<CategoryPage categoryName="Denim Kurtis" />}
                    />
                    <Route
                        path="/category/kaftan-kurtis"
                        element={<CategoryPage categoryName="Kaftan Kurtis" />}
                    />
                    <Route
                        path="/category/chikankari-kurtis"
                        element={
                            <CategoryPage categoryName="Chikankari Kurtis" />
                        }
                    />
                    <Route
                        path="/category/palazzo-set-kurtis"
                        element={
                            <CategoryPage categoryName="Palazzo Set Kurtis" />
                        }
                    />
                    <Route
                        path="/category/angrakha-kurtis"
                        element={<CategoryPage categoryName="Angrakha Kurtis" />}
                    />



                    {/* Dynamic catch-all — handles any category not listed
                        above by fetching its real name/image/tagline from
                        the backend using the URL slug. */}
                    <Route
                        path="/category/:categoryName"
                        element={<CategoryPage />}
                    />
                    <Route
                        path="/order-tracking"
                        element={<PublicOrderTracking />}
                    />
                    <Route
                        path="/order-tracking/:orderId"
                        element={<PublicOrderTracking />}
                    />
                    <Route
                        path="/track-order"
                        element={<PublicOrderTracking />}
                    />
                    <Route
                        path="/track-order/:orderId"
                        element={<PublicOrderTracking />}
                    />

                    {/* My Account (no separate dashboard — reached only via the
                        navbar's profile dropdown, rendered inside this same
                        Navbar/Footer layout) */}
                    <Route path="/user" element={<AccountLayout />}>
                        <Route
                            index
                            element={<Navigate to="profile" replace />}
                        />
                        <Route
                            path="dashboard"
                            element={<Navigate to="/user/profile" replace />}
                        />
                        <Route path="profile" element={<UserProfile />} />
                        <Route path="coins" element={<Navigate to="/user/profile?tab=coins" replace />} />
                        <Route path="orders" element={<Navigate to="/user/profile?tab=orders" replace />} />
                        <Route path="addresses" element={<Navigate to="/user/profile?tab=addresses" replace />} />
                        <Route path="settings" element={<Navigate to="/user/profile?tab=security" replace />} />
                    </Route>
                </Routes>
                </Suspense>
                </ErrorBoundary>
            </div>
            <Footer />
            <AIChatbot />
            <FloatingOfferCard />
        </div>
    );
}

const LoginModalRedirect = ({ notice = "" }) => {
    const { openLoginModal, user } = useAuth();
    const location = useLocation();
    useEffect(() => {
        if (!user) {
            const params = new URLSearchParams(location.search);
            const roleParam = params.get("role");
            const msg =
                notice ||
                (roleParam === "admin"
                    ? "Please log in with an Admin account to continue."
                    : roleParam === "seller" || roleParam === "vendor"
                    ? "Please log in with your Seller account to continue."
                    : "");
            openLoginModal(msg, null, "login");
        }
    }, [openLoginModal, user, notice, location.search]);
    return <Navigate to="/" replace />;
};

const CentralizedLoginModal = () => {
    const { isLoginModalOpen, loginModalMode, closeLoginModal } = useAuth();
    return (
        <LoginModal
            key={isLoginModalOpen ? loginModalMode : "closed"}
            isOpen={isLoginModalOpen}
            onClose={closeLoginModal}
        />
    );
};

function App() {
    const [appReady, setAppReady] = useState(false);

    useEffect(() => startCacheSync(), []);

    return (
        <>
            {!appReady && (
                <LoadingScreen onComplete={() => setAppReady(true)} />
            )}
            <Router>
                <ErrorBoundary>
                <AuthProvider>
                    <SellerAuthProvider>
                        <CartProvider>
                            <WishlistProvider>
                            <SellerRegisterModal />
                            <CentralizedLoginModal />
                            <Suspense fallback={<LoadingScreen />}>
                            <Routes>
                                {/* Admin Pages (protected) - No Navbar/Footer */}
                                <Route
                                    path="/admin"
                                    element={
                                        <RequireAuth>
                                            <AdminLayout />
                                        </RequireAuth>
                                    }
                                >
                                    <Route index element={<Dashboard />} />
                                    <Route
                                        path="dashboard"
                                        element={<Dashboard />}
                                    />
                                    <Route path="users" element={<Users />} />
                                    <Route
                                        path="products"
                                        element={<Products />}
                                    />
                                    <Route path="orders" element={<Orders />} />
                                    <Route
                                        path="categories"
                                        element={<AdminCategories />}
                                    />
                                    <Route
                                        path="reviews"
                                        element={<Reviews />}
                                    />
                                    <Route
                                        path="payment-history"
                                        element={<PaymentHistory />}
                                    />
                                    <Route
                                        path="settings"
                                        element={<Settings />}
                                    />
                                    <Route
                                        path="visitors"
                                        element={<Visitors />}
                                    />
                                    <Route
                                        path="hero"
                                        element={<HeroBanners />}
                                    />
                                    <Route
                                        path="advertisements"
                                        element={<AdvertisementManagement />}
                                    />
                                    <Route
                                        path="announcements"
                                        element={<AdminAnnouncementsModal />}
                                    />
                                    <Route
                                        path="inquiries"
                                        element={<Inquiries />}
                                    />
                                    <Route
                                        path="collaborations"
                                        element={<Collaborations />}
                                    />
                                    <Route
                                        path="sellers"
                                        element={<Sellers />}
                                    />
                                    <Route
                                        path="warehouses"
                                        element={<Warehouses />}
                                    />
                                    <Route
                                        path="owner"
                                        element={<OwnerManagement />}
                                    />
                                </Route>

                                {/* Legacy /login URLs safely redirect to public website and open centralized Login Modal */}
                                <Route path="/login" element={<LoginModalRedirect />} />
                                <Route path="/admin/login" element={<LoginModalRedirect notice="Please log in with an Admin account to continue." />} />

                                {/* Dedicated Independent Seller Portal */}
                                <Route
                                    path="/seller/login"
                                    element={<LoginModalRedirect notice="Please log in with your Seller account to continue." />}
                                />
                                <Route
                                    path="/seller/register"
                                    element={<SellerRegister />}
                                />
                                <Route path="/seller" element={<SellerLayout />}>
                                    <Route
                                        index
                                        element={<Navigate to="/seller/dashboard" replace />}
                                    />
                                    <Route
                                        path="dashboard"
                                        element={<SellerDashboard />}
                                    />
                                    <Route
                                        path="orders"
                                        element={<SellerOrders />}
                                    />
                                    <Route
                                        path="inventory"
                                        element={<SellerInventory />}
                                    />
                                    <Route
                                        path="warehouse"
                                        element={<SellerWarehouse />}
                                    />
                                    <Route
                                        path="finance"
                                        element={<SellerFinance />}
                                    />
                                    <Route
                                        path="returns"
                                        element={<SellerReturns />}
                                    />
                                    <Route
                                        path="reports"
                                        element={<SellerReports />}
                                    />
                                    <Route
                                        path="products"
                                        element={<SellerProducts />}
                                    />
                                    <Route
                                        path="products/new"
                                        element={<SellerAddProduct />}
                                    />
                                    <Route
                                        path="products/edit/:id"
                                        element={<SellerAddProduct />}
                                    />
                                    <Route
                                        path="packaging"
                                        element={<Navigate to="/seller/dashboard" replace />}
                                    />
                                    <Route
                                        path="inquiries"
                                        element={<SellerInquiries />}
                                    />
                                    <Route
                                        path="profile"
                                        element={<SellerProfile />}
                                    />
                                </Route>

                                {/* Google Sign-In redirect landing page - No Navbar/Footer */}
                                <Route
                                    path="/auth/google/success"
                                    element={<GoogleAuthCallback />}
                                />

                                {/* Private Creator Dashboard - Token-based, No Login Required */}
                                <Route
                                    path="/collab/:token"
                                    element={<CreatorDashboard />}
                                />

                                {/* Standalone Brand Story & About Us pages */}
                                <Route path="/about" element={<AboutUs />} />
                                <Route path="/about-us" element={<AboutUs />} />
                                <Route path="/our-story" element={<AboutUs />} />

                                {/* Standalone Founder & Owner pages */}
                                <Route path="/owner" element={<OwnerPage />} />
                                <Route path="/founders" element={<OwnerPage />} />
                                <Route path="/founder" element={<OwnerPage />} />
                                <Route path="/who-is-the-owner-of-nari-pehnawa" element={<OwnerPage />} />
                                <Route path="/nari-pehnawa-owner" element={<OwnerPage />} />
                                <Route path="/nari-pehnawa-founder" element={<OwnerPage />} />
                                <Route path="/malik" element={<OwnerPage />} />

                                {/* All other routes with Navbar and Footer
                                    (this includes /user/* — the account
                                    pages are nested inside MainLayout so
                                    they share the normal Navbar/Footer) */}
                                <Route path="*" element={<MainLayout />} />
                            </Routes>
                            </Suspense>
                        </WishlistProvider>
                    </CartProvider>
                </SellerAuthProvider>
            </AuthProvider>
            </ErrorBoundary>
            </Router>
        </>
    );
}

export default App;
