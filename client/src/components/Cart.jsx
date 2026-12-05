import React, { useState, useEffect, useMemo } from "react";
import SmartImage from "./SmartImage";
import {
  X,
  Plus,
  Minus,
  ShoppingBag,
  Tag,
  Truck,
  Heart,
  ArrowRight,
  ChevronRight,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useCart } from "../context/CartProvider";
import { useAuth } from "../context/AuthProvider";
import { useWishlist } from "../context/WishlistProvider";
import CheckoutModal from "./CheckoutModal";
import { trackViewCart, trackRemoveFromCart, trackBeginCheckout } from "../utils/ecommerceAnalytics";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";
const SHIPPING_THRESHOLD = 799;
const SHIPPING_FEE = 99;

// ─────────────────────────────────────────────────────────────────────────────

const Cart = () => {
  const {
    cartItems,
    updateQuantity,
    removeItem,
    clearCart,
    cartTotal,
    cartCount,
    loading,
  } = useCart();
  const { user, openLoginModal, pendingCheckout, clearPendingCheckout } = useAuth();
  const { toggleWishlist } = useWishlist();

  /* coupon */
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState("");
  const [couponSuccess, setCouponSuccess] = useState("");
  const [availableCoupons, setAvailableCoupons] = useState([]);

  /* checkout modal (shared component handles address/payment/success) */
  const [showCheckout, setShowCheckout] = useState(false);

  const [deliveryRules, setDeliveryRules] = useState({
    free_delivery_order_count: 3,
    default_delivery_charge: 99,
  });

  useEffect(() => {
    // Fetch active coupons from DB
    fetch(`${API_BASE_URL}/coupons/public-active`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setAvailableCoupons(data);
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    if (user && pendingCheckout && pendingCheckout.type === "cart") {
      setShowCheckout(true);
    }
  }, [user, pendingCheckout]);

  React.useEffect(() => {
    const API_URL =
      import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";
    fetch(`${API_URL}/admin/settings/delivery`)
      .then((res) => res.json())
      .then((data) => {
        setDeliveryRules({
          free_delivery_order_count: data.free_delivery_order_count ?? 3,
          default_delivery_charge: data.default_delivery_charge ?? 99,
        });
      })
      .catch(() => {});

    // Fetch active Flash / Festive Sale for promo rules (BOGO, Buy 2 Get 1, etc.)
    fetch(`${API_URL}/admin/flash-sale`)
      .then((res) => res.json())
      .then((data) => {
        if (data && data.is_currently_live) {
          setActiveSale(data);
        }
      })
      .catch(() => {});
  }, []);

  const [activeSale, setActiveSale] = useState(null);

  // ── Price calculations ───────────────────────────────────────────────
  const subtotal = cartTotal;

  // ── Precise BOGO Units & Free Item Mapping ────────────────────────────
  const bogoCalc = useMemo(() => {
    const bogoUnits = [];
    cartItems.forEach((item) => {
      const isItemBogo =
        item.deal_type === "bogo" ||
        (item.deal_text && item.deal_text.toLowerCase().includes("bogo"));
      const qty = Number(item.quantity || 1);
      const price = Number(item.price || 0);

      if (isItemBogo) {
        for (let i = 0; i < qty; i++) {
          bogoUnits.push({
            key: `${item.product_id}-${item.size}`,
            price,
          });
        }
      }
    });

    if (bogoUnits.length === 0) {
      return { discount: 0, freeCount: 0, freeCountsByKey: {}, totalBogoUnits: 0 };
    }

    // Sort ascending: lower or equal priced items are 100% free
    bogoUnits.sort((a, b) => a.price - b.price);
    const freeCount = Math.floor(bogoUnits.length / 2);
    const freeUnits = bogoUnits.slice(0, freeCount);
    const discount = freeUnits.reduce((sum, u) => sum + u.price, 0);

    const freeCountsByKey = {};
    freeUnits.forEach((u) => {
      freeCountsByKey[u.key] = (freeCountsByKey[u.key] || 0) + 1;
    });

    return {
      discount,
      freeCount,
      freeCountsByKey,
      totalBogoUnits: bogoUnits.length,
    };
  }, [cartItems]);

  // ── Promotional & Sale Campaign Discount Calculations ─────────────────
  const promoDiscount = useMemo(() => {
    let totalDisc = bogoCalc.discount;
    const campaignPrices = [];

    cartItems.forEach((item) => {
      const isItemBogo =
        item.deal_type === "bogo" ||
        (item.deal_text && item.deal_text.toLowerCase().includes("bogo"));
      const qty = Number(item.quantity || 1);
      const price = Number(item.price || 0);

      if (!isItemBogo && activeSale && activeSale.is_currently_live) {
        let isQualifying = false;
        if (activeSale.target_type === "all") {
          isQualifying = true;
        } else if (activeSale.target_type === "category") {
          if (
            item.category &&
            item.category.toLowerCase() ===
              (activeSale.target_category || "").toLowerCase()
          ) {
            isQualifying = true;
          }
        } else if (activeSale.target_type === "custom_products") {
          const pids = activeSale.target_product_ids || [];
          if (pids.includes(item.product_id) || pids.includes(item.id)) {
            isQualifying = true;
          }
        }
        if (isQualifying) {
          for (let i = 0; i < qty; i++) {
            campaignPrices.push(price);
          }
        }
      }
    });

    // Calculate active sale campaign discount (if live)
    if (activeSale && activeSale.is_currently_live && campaignPrices.length > 0) {
      campaignPrices.sort((a, b) => a - b);
      if (activeSale.deal_type === "percentage") {
        const discPercent = Number(activeSale.discount_percentage) || 0;
        totalDisc += Math.round(
          campaignPrices.reduce((sum, p) => sum + p, 0) * (discPercent / 100),
        );
      } else {
        const buyQty =
          Number(activeSale.buy_qty) ||
          (activeSale.deal_type === "buy5get1" ||
          activeSale.deal_type === "buy5get2"
            ? 5
            : activeSale.deal_type === "buy2get1"
            ? 2
            : activeSale.deal_type === "buy3get1"
            ? 3
            : 1);
        const getFreeQty =
          Number(activeSale.get_free_qty) ||
          (activeSale.deal_type === "buy5get2" ? 2 : 1);
        const bundleSize = buyQty + getFreeQty;
        if (bundleSize > 0) {
          const bundles = Math.floor(campaignPrices.length / bundleSize);
          const freeCount = bundles * getFreeQty;
          totalDisc += campaignPrices.slice(0, freeCount).reduce((sum, p) => sum + p, 0);
        }
      }
    }

    return totalDisc;
  }, [bogoCalc, activeSale, cartItems]);

  const hasKurtiItem = useMemo(() => {
    return cartItems.some((item) => {
      const name = (item.name || "").toLowerCase();
      const cat = (item.category || "").toLowerCase();
      return name.includes("kurti") || cat.includes("kurti");
    });
  }, [cartItems]);

  const couponDiscount = appliedCoupon
    ? appliedCoupon.discount_amount !== undefined
      ? appliedCoupon.discount_amount
      : appliedCoupon.type === "percent"
      ? Math.round((subtotal * appliedCoupon.value) / 100)
      : appliedCoupon.type === "flat"
      ? Math.min(appliedCoupon.value, subtotal)
      : 0
    : 0;

  const totalDiscount = couponDiscount + promoDiscount;
  const afterDiscount = Math.max(0, subtotal - totalDiscount);

  const calculateDeliveryFee = () => {
    // Loyalty benefit: Free delivery on first few orders for logged-in registered members
    if (user && (user.orders_count || 0) < deliveryRules.free_delivery_order_count) {
      return 0;
    }
    let totalCustomCharge = 0;
    let hasCustom = false;
    cartItems.forEach((item) => {
      if (item.delivery_charge && item.delivery_charge > 0) {
        totalCustomCharge += item.delivery_charge * item.quantity;
        hasCustom = true;
      }
    });
    if (hasCustom) return totalCustomCharge;
    return afterDiscount >= SHIPPING_THRESHOLD
      ? 0
      : deliveryRules.default_delivery_charge;
  };

  const shipping =
    appliedCoupon?.type === "shipping" || appliedCoupon?.type === "free_shipping" || appliedCoupon?.free_shipping
      ? 0
      : calculateDeliveryFee();
  const totalAmount = afterDiscount + shipping;

  // ── Coupon helpers ───────────────────────────────────────────────────
  const applyCoupon = async (overrideCode) => {
    setCouponError("");
    setCouponSuccess("");
    const code = (overrideCode || couponInput).trim().toUpperCase();
    if (!code) {
      setCouponError("Please enter a coupon code");
      return;
    }

    try {
      const token = localStorage.getItem("token") || localStorage.getItem("neel_token") || "";
      const headers = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/coupons/validate`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code, subtotal }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.valid) {
          setAppliedCoupon({
            code: data.code,
            type: data.type,
            discount_amount: data.discount_amount,
            free_shipping: data.free_shipping,
            label: data.message || `₹${data.discount_amount} off`,
          });
          setCouponSuccess(`"${data.code}" applied — ${data.message || "Discount activated!"}`);
          setCouponInput("");
          return;
        } else {
          setCouponError(data.message || "Invalid or expired coupon code.");
          return;
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        setCouponError(errData.detail || errData.message || "Invalid or inactive coupon code.");
        return;
      }
    } catch (e) {
      setCouponError("Unable to validate coupon at this moment. Please check connection.");
    }
  };
  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponSuccess("");
  };

  // Track view_cart on load / cart items ready
  useEffect(() => {
    if (cartItems.length > 0) {
      trackViewCart(cartItems, totalAmount);
    }
  }, [cartItems.length]);

  const handleRemoveItem = (item) => {
    trackRemoveFromCart(item);
    removeItem(item.product_id, item.size, item.color, item.variant_id);
  };

  const handleMoveToWishlist = (item) => {
    toggleWishlist({
      id: item.product_id,
      name: item.name,
      price: item.price,
      image: item.image,
    });
    handleRemoveItem(item);
  };

  // ── Open checkout (address/payment/Shiprocket handled by CheckoutModal) ──
  const handleCheckout = () => {
    if (cartItems.length === 0) return;
    trackBeginCheckout(cartItems, totalAmount, appliedCoupon?.code);
    // Frictionless Checkout: guest users can proceed directly without mandatory login
    setShowCheckout(true);
  };

  const handleOrderPlaced = () => {
    clearCart();
    clearPendingCheckout();
    setShowCheckout(false);
  };

  // ─────────────────────────────────────────────────────────────────────
  // EMPTY CART
  if (cartItems.length === 0 && !showCheckout) {
    return (
      <div className="min-h-screen bg-[#fdf8f5] flex items-center justify-center py-16 px-4">
        <div className="text-center max-w-sm">
          <div className="w-28 h-28 bg-[#fff0f0] rounded-full flex items-center justify-center mx-auto mb-6">
            <ShoppingBag className="w-14 h-14 text-[#8B0000]" />
          </div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">
            Your cart is empty
          </h2>
          <p className="text-gray-500 mb-8 text-sm">
            Explore our ethnic wear collection!
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 bg-[#8B0000] hover:bg-[#6B0000] text-white font-semibold px-8 py-3 rounded-full transition-colors"
          >
            Start Shopping <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#fdf8f5] py-6 px-4">
      <div className="max-w-[1200px] mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl md:text-3xl font-serif font-bold text-gray-900">
              Shopping Cart
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {cartCount} {cartCount === 1 ? "item" : "items"} in your cart
            </p>
          </div>
          <button
            onClick={clearCart}
            className="text-sm text-gray-500 hover:text-red-600 flex items-center gap-1 transition-colors"
          >
            <X className="w-4 h-4" /> Clear All
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT: Cart Items */}
          <div className="lg:col-span-2 space-y-4">
            {/* Complimentary Gift Notification (Grand Launch Kurti Offer) */}
            {hasKurtiItem && (
              <div className="bg-amber-50/80 border border-amber-200/90 rounded-xl p-3.5 flex items-center gap-3 text-amber-900 shadow-sm">
                <span className="text-2xl flex-shrink-0">🎁</span>
                <div className="flex-1">
                  <p className="font-bold text-xs sm:text-sm text-amber-950 flex items-center gap-2">
                    Grand Launch Special: Free Matching Jhumka Set Included!
                    <span className="bg-amber-200 text-amber-900 text-[10px] font-bold px-1.5 py-0.5 rounded-full uppercase">Free Gift</span>
                  </p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Your order qualifies for a complimentary matching handcrafted Jhumka set packed securely with your Kurti.
                  </p>
                </div>
              </div>
            )}

            {/* BOGO Missing 1 Item Notification */}
            {bogoCalc.totalBogoUnits % 2 === 1 && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-950 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl shrink-0">🎁</span>
                  <div>
                    <p className="font-bold text-xs sm:text-sm text-amber-950 flex items-center gap-1.5">
                      BOGO Deal Active: Add 1 More Style To Get It 100% FREE!
                      <span className="bg-amber-200 text-amber-900 text-[10px] font-black px-1.5 py-0.5 rounded-full uppercase">1 Needed</span>
                    </p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      You have {bogoCalc.totalBogoUnits} BOGO eligible item in your cart. Add any other BOGO style to get it completely free!
                    </p>
                  </div>
                </div>
                <Link
                  to="/bogo"
                  className="shrink-0 px-3.5 py-1.5 bg-[#8B0000] hover:bg-[#6B0000] text-white text-xs font-bold rounded-xl transition flex items-center gap-1 shadow-xs"
                >
                  Choose Free BOGO Item <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            {/* BOGO Applied Notification */}
            {bogoCalc.freeCount > 0 && (
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-3 text-emerald-950 shadow-xs">
                <span className="text-2xl shrink-0">🎉</span>
                <div>
                  <p className="font-bold text-xs sm:text-sm text-emerald-950 flex items-center gap-1.5">
                    BOGO Discount Applied: {bogoCalc.freeCount} Item{bogoCalc.freeCount > 1 ? "s" : ""} FREE!
                    <span className="bg-emerald-200 text-emerald-900 text-[10px] font-black px-1.5 py-0.5 rounded-full uppercase">Saved ₹{bogoCalc.discount.toLocaleString("en-IN")}</span>
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-0.5">
                    Buy 1 Get 1 Free discount of ₹{bogoCalc.discount.toLocaleString("en-IN")} has been deducted from your total. Qualifying free item is highlighted below!
                  </p>
                </div>
              </div>
            )}

            {/* Cart Items */}
            {cartItems.map((item) => {
              const itemKey = `${item.product_id}-${item.size}`;
              const freeQty = bogoCalc.freeCountsByKey[itemKey] || 0;
              const isBogoItem = item.deal_type === "bogo" || (item.deal_text && item.deal_text.toLowerCase().includes("bogo"));
              const paidQty = item.quantity - freeQty;

              return (
                <div
                  key={itemKey}
                  className={`bg-white rounded-xl border ${freeQty > 0 ? "border-emerald-300 ring-2 ring-emerald-200/50 shadow-sm" : "border-gray-100 shadow-sm"} hover:shadow-md transition-shadow duration-200`}
                >
                  <div className="flex gap-4 p-4">
                    <div className="flex-shrink-0 w-24 h-32 md:w-28 md:h-36 rounded-xl overflow-hidden bg-gray-100 relative">
                      <SmartImage
                        src={item.image}
                        alt={item.name}
                        wrapperClassName="w-full h-full"
                        className="w-full h-full object-cover"
                      />
                      {freeQty > 0 && (
                        <span className="absolute top-1.5 left-1.5 bg-emerald-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow">
                          FREE
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-gray-800 text-sm md:text-base leading-snug line-clamp-2">
                            {item.name}
                          </h3>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            {item.size && (
                              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                                Size: <strong>{item.size}</strong>
                              </span>
                            )}
                            {item.color && (
                              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                                Color: <strong>{item.color}</strong>
                              </span>
                            )}
                            {item.sku && (
                              <span className="text-[11px] font-mono text-gray-500 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded">
                                SKU: {item.sku}
                              </span>
                            )}
                            {isBogoItem && (
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 ${
                                freeQty > 0
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                  : "bg-rose-50 text-rose-800 border border-rose-200"
                              }`}>
                                🎁 {freeQty > 0 ? `BOGO FREE ITEM (${freeQty} Free)` : "BOGO ELIGIBLE"}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => handleRemoveItem(item)}
                          className="p-1.5 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                        >
                          <X className="w-4 h-4 text-gray-400 hover:text-red-500" />
                        </button>
                      </div>
                      <div className="flex items-end justify-between mt-4">
                        <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden">
                          <button
                            onClick={() =>
                              updateQuantity(
                                item.product_id,
                                item.size,
                                item.quantity - 1,
                                item.color,
                                item.variant_id,
                              )
                            }
                            className="w-8 h-8 flex items-center justify-center hover:bg-gray-50 transition-colors"
                            disabled={item.quantity <= 1}
                          >
                            <Minus className="w-3.5 h-3.5 text-gray-600" />
                          </button>
                          <span className="w-10 text-center text-sm font-semibold text-gray-800 border-x border-gray-200">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() =>
                              updateQuantity(
                                item.product_id,
                                item.size,
                                item.quantity + 1,
                                item.color,
                                item.variant_id,
                              )
                            }
                            className="w-8 h-8 flex items-center justify-center hover:bg-gray-50 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5 text-gray-600" />
                          </button>
                        </div>
                        <div className="text-right">
                          {freeQty > 0 ? (
                            <div>
                              <span className="line-through text-gray-400 text-xs block font-mono">
                                ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                              </span>
                              <p className="text-lg font-black text-emerald-600 font-mono">
                                {paidQty === 0 ? "₹0 (FREE)" : `₹${(item.price * paidQty).toLocaleString("en-IN")}`}
                              </p>
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                {freeQty} Item{freeQty > 1 ? "s" : ""} 100% FREE
                              </span>
                            </div>
                          ) : (
                            <div>
                              <p className="text-lg font-bold text-gray-900 font-mono">
                                ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                              </p>
                              {item.quantity > 1 && (
                                <p className="text-xs text-gray-400 font-mono">
                                  ₹{item.price.toLocaleString("en-IN")} each
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => handleMoveToWishlist(item)}
                        className="mt-3 flex items-center gap-1.5 text-xs text-gray-500 hover:text-[#8B0000] transition-colors"
                      >
                        <Heart className="w-3.5 h-3.5" /> Move to Wishlist
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm text-[#8B0000] hover:text-[#6B0000] font-medium transition-colors"
            >
              <ChevronRight className="w-4 h-4 rotate-180" /> Continue Shopping
            </Link>
          </div>

          {/* RIGHT: Order Summary */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sticky top-[172px]">
              <h2 className="text-lg font-bold text-gray-900 mb-5">
                Order Summary
              </h2>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal ({cartCount} items)</span>
                  <span>₹{subtotal.toLocaleString("en-IN")}</span>
                </div>
                {bogoCalc.discount > 0 && (
                  <div className="flex justify-between text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 font-bold text-xs">
                    <span className="flex items-center gap-1">
                      <span>🎁</span> BOGO Free Item Savings
                    </span>
                    <span>− ₹{bogoCalc.discount.toLocaleString("en-IN")}</span>
                  </div>
                )}
                {promoDiscount - bogoCalc.discount > 0 && (
                  <div className="flex justify-between text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200 font-semibold text-xs">
                    <span>
                      {activeSale?.deal_text || "Promotional Campaign Discount"}
                    </span>
                    <span>− ₹{(promoDiscount - bogoCalc.discount).toLocaleString("en-IN")}</span>
                  </div>
                )}
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-green-600 font-medium">
                    <span>Coupon Discount</span>
                    <span>− ₹{couponDiscount.toLocaleString("en-IN")}</span>
                  </div>
                )}
                <div className="flex justify-between text-gray-600">
                  <span>Delivery</span>
                  <span>
                    {shipping === 0 ? (
                      <span className="text-green-600 font-bold bg-green-50 px-2 py-0.5 rounded border border-green-200">
                        {(user?.orders_count || 0) < deliveryRules.free_delivery_order_count
                          ? "FREE (First Order Special!)"
                          : "FREE"}
                      </span>
                    ) : (
                      `₹${shipping}`
                    )}
                  </span>
                </div>
                <div className="border-t border-gray-100 pt-3 flex justify-between font-bold text-base text-gray-900">
                  <span>Total</span>
                  <span>₹{totalAmount.toLocaleString("en-IN")}</span>
                </div>
                {totalDiscount > 0 && (
                  <p className="text-green-600 text-xs font-medium bg-green-50 rounded-lg px-3 py-2">
                    🎉 You save ₹{totalDiscount.toLocaleString("en-IN")} on
                    this order!
                  </p>
                )}
              </div>

              {/* Coupon */}
              <div className="mt-5">
                {appliedCoupon ? (
                  <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-green-600" />
                      <span className="text-sm font-semibold text-green-700">
                        {appliedCoupon.code}
                      </span>
                      <span className="text-xs text-green-600">
                        ({appliedCoupon.label})
                      </span>
                    </div>
                    <button
                      onClick={removeCoupon}
                      className="text-green-600 hover:text-red-600 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && applyCoupon()}
                        placeholder="Coupon code"
                        className="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[#8B0000] text-gray-700"
                      />
                      <button
                        onClick={applyCoupon}
                        className="px-4 py-2.5 bg-[#8B0000] hover:bg-[#6B0000] text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap"
                      >
                        Apply
                      </button>
                    </div>
                    {couponError && (
                      <p className="text-xs text-red-500 mt-1.5">
                        {couponError}
                      </p>
                    )}
                    {couponSuccess && (
                      <p className="text-xs text-green-600 mt-1.5 font-medium">
                        {couponSuccess}
                      </p>
                    )}
                    {availableCoupons.length > 0 ? (
                      <div className="mt-2.5 pt-2 border-t border-gray-100">
                        <p className="text-[11px] font-semibold text-gray-500 mb-1.5">Available Active Coupons:</p>
                        <div className="flex flex-wrap gap-1.5">
                          {availableCoupons.map((ac) => (
                            <button
                              key={ac.code}
                              type="button"
                              onClick={() => {
                                setCouponInput(ac.code);
                                applyCoupon(ac.code);
                              }}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-mono font-bold transition cursor-pointer flex items-center gap-1 shadow-2xs"
                            >
                              <Tag className="w-3 h-3 text-amber-700" />
                              <span>{ac.code}</span>
                              <span className="text-[10px] text-amber-700 font-normal">
                                ({ac.type === "percent" ? `${ac.value}% OFF` : `₹${ac.value} OFF`})
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 mt-1.5">
                        Enter active promo code created by store admin
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Checkout Button */}
              <button
                onClick={handleCheckout}
                disabled={loading || cartItems.length === 0}
                className="w-full mt-5 bg-[#8B0000] hover:bg-[#6B0000] disabled:opacity-60 text-white font-bold py-3.5 rounded-xl transition-colors text-sm tracking-wide shadow-md"
              >
                PROCEED TO CHECKOUT
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── CHECKOUT MODAL (shared: address -> Razorpay/COD -> Shiprocket) ── */}
      <CheckoutModal
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
        items={cartItems}
        subtotal={subtotal}
        discount={totalDiscount}
        shipping={shipping}
        total={totalAmount}
        couponCode={appliedCoupon?.code || null}
        onOrderPlaced={handleOrderPlaced}
      />
    </div>
  );
};

export default Cart;
