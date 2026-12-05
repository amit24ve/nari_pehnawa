import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import {
  Lock,
  Mail,
  Phone,
  Eye,
  EyeOff,
  ShieldCheck,
  Store,
  User as UserIcon,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Home,
  RefreshCw,
} from "lucide-react";
import logoImg from "../assets/logo.png";
import { useAuth } from "../context/AuthProvider";
import { useSellerAuth } from "../seller/SellerAuthContext";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const CommonLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login: userLogin, verifyPhoneOtp, sendPhoneOtp } = useAuth();
  const { login: sellerLogin } = useSellerAuth();

  // Active Role Tab: "universal" | "customer" | "seller" | "admin"
  const requestedRole = searchParams.get("role") || (location.state?.role) || "universal";
  const [activeTab, setActiveTab] = useState(requestedRole);

  // Auth Method: "password" | "otp"
  const [authMethod, setAuthMethod] = useState("password");

  // Form Fields
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Phone OTP States
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  // Status
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let interval = null;
    if (resendTimer > 0) {
      interval = setInterval(() => setResendTimer((t) => t - 1), 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  // Handle Email / Password Login
  const handlePasswordLogin = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setSuccess("");

    if (!identifier.trim() || !password) {
      setError("Please enter your email/phone and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: identifier.trim(),
          password: password,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.detail || data.message || "Invalid credentials. Please try again.");
      }

      const token = data.access_token;
      const role = data.role;
      const isAdmin = Boolean(data.is_admin || role === "admin" || role === "super_admin");
      const isSeller = Boolean(data.is_seller || role === "seller" || role === "vendor");

      // Clear any conflicting stale caches first
      localStorage.clear();
      sessionStorage.clear();

      if (isAdmin) {
        localStorage.setItem("neel_token", token);
        localStorage.setItem("token", token);
        localStorage.setItem("adminToken", token);
        const adminUser = data.user || { role: "admin", is_admin: true, email: identifier };
        localStorage.setItem("neel_admin_user", JSON.stringify(adminUser));
        localStorage.setItem("user", JSON.stringify(adminUser));
        setSuccess("Admin authenticated! Redirecting to Admin Dashboard...");
        setTimeout(() => {
          window.location.replace("/admin/dashboard");
        }, 300);
        return;
      }

      if (isSeller) {
        localStorage.setItem("np_seller_token", token);
        const sellerUser = data.seller || data.user || { role: "seller", is_seller: true, email: identifier };
        localStorage.setItem("np_seller_user", JSON.stringify(sellerUser));
        window.dispatchEvent(new CustomEvent("np_seller_token_set"));
        setSuccess("Seller authenticated! Redirecting to Seller Portal...");
        setTimeout(() => {
          window.location.replace("/seller/dashboard");
        }, 300);
        return;
      }

      // Customer / User
      localStorage.setItem("neel_token", token);
      localStorage.setItem("token", token);
      const custUser = data.user || { role: "customer", email: identifier };
      localStorage.setItem("neel_user", JSON.stringify(custUser));
      localStorage.setItem("user", JSON.stringify(custUser));
      setSuccess("Login successful! Welcome back.");
      setTimeout(() => {
        window.location.replace("/");
      }, 300);
    } catch (err) {
      setError(err.message || "Login failed. Please verify credentials.");
    } finally {
      setLoading(false);
    }
  };

  // Handle Phone OTP Request
  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10) {
      setError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const res = await sendPhoneOtp(cleanPhone);
      if (res && res.ok) {
        setOtpSent(true);
        setResendTimer(30);
        setSuccess(`Verification OTP sent to +91 ${cleanPhone}`);
      } else {
        throw new Error(res?.message || "Failed to send OTP.");
      }
    } catch (err) {
      setError(err.message || "Failed to send OTP.");
    } finally {
      setLoading(false);
    }
  };

  // Handle OTP Verification
  const handleVerifyOtp = async (e) => {
    if (e) e.preventDefault();
    if (!otp.trim() || otp.trim().length < 4) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const cleanPhone = phone.replace(/\D/g, "").slice(-10);
      const res = await verifyPhoneOtp(cleanPhone, otp.trim());
      if (res && res.ok) {
        const u = res.user;
        if (res.is_admin) {
          window.location.replace("/admin/dashboard");
        } else if (res.is_seller) {
          window.location.replace("/seller/dashboard");
        } else {
          window.location.replace("/");
        }
      } else {
        throw new Error(res?.message || "Invalid OTP code.");
      }
    } catch (err) {
      setError(err.message || "Verification failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-stone-50 via-white to-amber-50/30 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      {/* Brand Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link to="/" className="inline-flex items-center justify-center gap-2 group mb-4">
          <img
            src={logoImg}
            alt="Nari Pehnawa"
            className="h-14 w-auto object-contain transition-transform group-hover:scale-105"
          />
        </Link>
        <h2 className="text-2xl font-serif font-bold text-stone-900 tracking-tight">
          Unified Account Login
        </h2>
        <p className="mt-1.5 text-xs text-stone-500 max-w-sm mx-auto">
          Sign in to your authorized Nari Pehnawa portal: Customer, Merchant Partner, or Administrative Control.
        </p>
      </div>

      {/* Main Card */}
      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-xl shadow-stone-200/50 rounded-3xl border border-stone-200/80">
          {/* Role Filter Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-100 rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => {
                setActiveTab("customer");
                setError("");
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-bold rounded-xl transition cursor-pointer ${
                activeTab === "customer"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Buyer</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("seller");
                setError("");
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-bold rounded-xl transition cursor-pointer ${
                activeTab === "seller"
                  ? "bg-white text-[#0891b2] shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Store className="w-3.5 h-3.5 text-[#0891b2]" />
              <span>Seller</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("admin");
                setError("");
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-bold rounded-xl transition cursor-pointer ${
                activeTab === "admin"
                  ? "bg-white text-[#780016] shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#780016]" />
              <span>Admin</span>
            </button>
          </div>

          {/* Sub-Method Toggle for non-admin */}
          {activeTab !== "admin" && (
            <div className="flex border-b border-stone-100 pb-3 mb-5">
              <button
                type="button"
                onClick={() => {
                  setAuthMethod("password");
                  setError("");
                }}
                className={`flex-1 text-xs font-bold py-1.5 border-b-2 transition cursor-pointer ${
                  authMethod === "password"
                    ? "border-[#780016] text-[#780016]"
                    : "border-transparent text-stone-400 hover:text-stone-600"
                }`}
              >
                Email &amp; Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMethod("otp");
                  setError("");
                }}
                className={`flex-1 text-xs font-bold py-1.5 border-b-2 transition cursor-pointer ${
                  authMethod === "otp"
                    ? "border-[#780016] text-[#780016]"
                    : "border-transparent text-stone-400 hover:text-stone-600"
                }`}
              >
                Fast Mobile OTP
              </button>
            </div>
          )}

          {/* Alerts */}
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-800 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          {/* PASSWORD FORM */}
          {(authMethod === "password" || activeTab === "admin") ? (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {activeTab === "admin"
                    ? "Admin Email or Username"
                    : activeTab === "seller"
                    ? "Seller Registered Email"
                    : "Email or Registered Mobile"}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={
                      activeTab === "admin"
                        ? "admin@naripehnawa.com"
                        : activeTab === "seller"
                        ? "vendor@naripehnawa.com"
                        : "name@example.com"
                    }
                    className="block w-full pl-10 pr-3 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#780016]/20 focus:border-[#780016] transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-stone-700">
                    Password
                  </label>
                  {activeTab !== "admin" && (
                    <Link
                      to="/support/contact-us"
                      className="text-[11px] font-semibold text-[#780016] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="block w-full pl-10 pr-10 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#780016]/20 focus:border-[#780016] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-stone-400 hover:text-stone-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-[#780016] hover:bg-[#8B0000] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#780016] shadow-md shadow-[#780016]/20 transition cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In to Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            /* OTP FORM */
            <div className="space-y-4">
              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      Mobile Number
                    </label>
                    <div className="relative flex">
                      <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-stone-200 bg-stone-100 text-stone-500 text-xs font-bold">
                        +91
                      </span>
                      <input
                        type="tel"
                        maxLength={10}
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="9876543210"
                        className="block w-full px-3 py-2.5 bg-stone-50 border border-stone-200 rounded-r-xl text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#780016]/20 focus:border-[#780016]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-[#780016] hover:bg-[#8B0000] shadow-md shadow-[#780016]/20 transition cursor-pointer disabled:opacity-60"
                  >
                    {loading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <span>Get Verification Code</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-stone-700">
                        Enter 6-Digit OTP
                      </label>
                      <button
                        type="button"
                        onClick={() => setOtpSent(false)}
                        className="text-[11px] text-[#780016] hover:underline font-semibold"
                      >
                        Change Number
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="123456"
                      className="block w-full tracking-widest text-center text-lg font-bold py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#780016]/20 focus:border-[#780016]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-[#780016] hover:bg-[#8B0000] shadow-md shadow-[#780016]/20 transition cursor-pointer disabled:opacity-60"
                  >
                    {loading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <span>Verify &amp; Login</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="text-center pt-1">
                    {resendTimer > 0 ? (
                      <span className="text-[11px] text-stone-400">
                        Resend OTP in {resendTimer}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="text-xs text-[#780016] font-bold hover:underline"
                      >
                        Resend OTP Code
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Quick Registration Footer */}
          <div className="mt-6 pt-5 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-500">
            <span>New partner or merchant?</span>
            <Link
              to="/seller/register"
              className="font-bold text-[#0891b2] hover:text-[#0e7490] flex items-center gap-1"
            >
              <span>Register Seller Hub</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Home Backlink */}
        <div className="mt-6 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900 transition"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Return to Boutique Storefront</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default CommonLogin;
