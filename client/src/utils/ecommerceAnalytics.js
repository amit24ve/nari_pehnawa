/**
 * Nari Pehnawa - Unified E-Commerce Analytics Engine
 * Supports Google Analytics 4 (GA4), Google Ads Conversion Tracking, and Meta Pixel.
 *
 * Implements Google's Official GA4 Ecommerce Event Specification:
 * - view_item
 * - view_item_list
 * - select_item
 * - add_to_cart
 * - remove_from_cart
 * - view_cart
 * - begin_checkout
 * - add_shipping_info
 * - add_payment_info
 * - purchase
 *
 * Features:
 * - Strict INR currency formatting
 * - Real monetary values and actual database product IDs
 * - Idempotency guard: purchase event is fired strictly ONCE per transaction
 * - window.gtag and window.dataLayer synchronization for Google Ads / GTM
 */

import { safeFbq, getMetaCatalogId } from "./metaPixel";

const trackedPurchases = new Set();

/**
 * Format a single product/cart line item into Google's standard GA4 Item schema
 */
export const formatGA4Item = (item, index = 0) => {
  if (!item) return null;

  const baseId = String(
    item.product_id ||
    item.id ||
    item._id ||
    item.productId ||
    item.meta_catalog_id ||
    item.sku ||
    ""
  ).trim();
  const sz = String(item.size || item.selectedSize || "").trim();
  const itemId = sz && baseId && !baseId.endsWith(`_${sz}`) ? `${baseId}_${sz}` : baseId;

  const itemName = String(item.name || item.product_name || item.title || "Ethnic Wear").trim();
  const price = Number(item.price || item.unit_price || 0);
  const quantity = Math.max(1, Number(item.quantity || 1));
  const category = String(item.category || item.product_category || "Women's Ethnic Wear").trim();
  const variant = String(item.size || item.selectedSize || item.color || "").trim();

  return {
    item_id: itemId,
    item_name: itemName,
    currency: "INR",
    price: price,
    quantity: quantity,
    item_category: category,
    ...(variant ? { item_variant: variant } : {}),
    ...(typeof index === "number" ? { index } : {})
  };
};

/**
 * Format an array of cart/order items for GA4
 */
export const formatGA4Items = (items = []) => {
  if (!Array.isArray(items)) return [];
  return items.map((item, idx) => formatGA4Item(item, idx)).filter(Boolean);
};

/**
 * Core GA4 Event Dispatcher: pushes to window.gtag and window.dataLayer
 */
export const sendGA4Event = (eventName, params = {}) => {
  if (typeof window === "undefined") return;

  try {
    // 1. Send via gtag (Google tag)
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, params);
      console.log(`📊 [GA4 Event] ${eventName}:`, params);
    }

    // 2. Push to dataLayer for Google Ads / Google Tag Manager
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: eventName,
      ecommerce: params,
    });
  } catch (err) {
    console.warn(`[GA4 Error] Failed to dispatch ${eventName}:`, err);
  }
};

/* ── 1. view_item ─────────────────────────────────────────────────────────── */
export const trackViewItem = (product, selectedSize = null) => {
  if (!product) return;
  const item = formatGA4Item({ ...product, size: selectedSize || product.size });
  if (!item) return;

  const value = item.price;
  sendGA4Event("view_item", {
    currency: "INR",
    value: value,
    items: [item]
  });

  // Also sync with Meta Pixel
  const catalogId = getMetaCatalogId(product);
  if (catalogId) {
    safeFbq("track", "ViewContent", {
      content_ids: [catalogId],
      content_name: product.name || "Product",
      content_type: "product",
      value: value,
      currency: "INR",
    });
  }
};

/* ── 2. view_item_list ────────────────────────────────────────────────────── */
export const trackViewItemList = (products = [], listName = "Catalog") => {
  if (!Array.isArray(products) || !products.length) return;
  const items = formatGA4Items(products.slice(0, 20));

  sendGA4Event("view_item_list", {
    item_list_id: listName.toLowerCase().replace(/\s+/g, "_"),
    item_list_name: listName,
    items: items
  });
};

/* ── 3. select_item ───────────────────────────────────────────────────────── */
export const trackSelectItem = (product, listName = "Catalog", index = 0) => {
  if (!product) return;
  const item = formatGA4Item(product, index);
  if (!item) return;

  sendGA4Event("select_item", {
    item_list_id: listName.toLowerCase().replace(/\s+/g, "_"),
    item_list_name: listName,
    items: [item]
  });
};

/* ── 4. add_to_cart ───────────────────────────────────────────────────────── */
export const trackAddToCart = (product, quantity = 1, size = null) => {
  if (!product) return;
  const qty = Math.max(1, Number(quantity || 1));
  const item = formatGA4Item({ ...product, size: size || product.size, quantity: qty });
  if (!item) return;

  const totalValue = item.price * qty;

  sendGA4Event("add_to_cart", {
    currency: "INR",
    value: totalValue,
    items: [item]
  });

  // Meta Pixel AddToCart
  const catalogId = getMetaCatalogId(product);
  if (catalogId) {
    safeFbq("track", "AddToCart", {
      content_ids: [catalogId],
      content_name: product.name || "Product",
      content_type: "product",
      value: totalValue,
      currency: "INR",
      num_items: qty
    });
  }
};

/* ── 5. remove_from_cart ──────────────────────────────────────────────────── */
export const trackRemoveFromCart = (item, quantity = 1) => {
  if (!item) return;
  const qty = Math.max(1, Number(quantity || item.quantity || 1));
  const gaItem = formatGA4Item({ ...item, quantity: qty });
  if (!gaItem) return;

  sendGA4Event("remove_from_cart", {
    currency: "INR",
    value: gaItem.price * qty,
    items: [gaItem]
  });
};

/* ── 6. view_cart ─────────────────────────────────────────────────────────── */
export const trackViewCart = (cartItems = [], totalAmount = 0) => {
  const items = formatGA4Items(cartItems);
  const total = Number(totalAmount || 0);

  sendGA4Event("view_cart", {
    currency: "INR",
    value: total,
    items: items
  });
};

/* ── 7. begin_checkout ────────────────────────────────────────────────────── */
export const trackBeginCheckout = (cartItems = [], totalAmount = 0, couponCode = null) => {
  const items = formatGA4Items(cartItems);
  const total = Number(totalAmount || 0);

  sendGA4Event("begin_checkout", {
    currency: "INR",
    value: total,
    ...(couponCode ? { coupon: String(couponCode) } : {}),
    items: items
  });

  // Meta Pixel InitiateCheckout
  const contentIds = items.map(i => i.item_id).filter(Boolean);
  if (contentIds.length) {
    safeFbq("track", "InitiateCheckout", {
      content_ids: contentIds,
      content_type: "product",
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      value: total,
      currency: "INR"
    });
  }
};

/* ── 8. add_shipping_info ─────────────────────────────────────────────────── */
export const trackAddShippingInfo = (cartItems = [], totalAmount = 0, shippingTier = "Complimentary Express") => {
  const items = formatGA4Items(cartItems);
  const total = Number(totalAmount || 0);

  sendGA4Event("add_shipping_info", {
    currency: "INR",
    value: total,
    shipping_tier: shippingTier,
    items: items
  });
};

/* ── 9. add_payment_info ──────────────────────────────────────────────────── */
export const trackAddPaymentInfo = (cartItems = [], totalAmount = 0, paymentType = "Razorpay") => {
  const items = formatGA4Items(cartItems);
  const total = Number(totalAmount || 0);

  sendGA4Event("add_payment_info", {
    currency: "INR",
    value: total,
    payment_type: paymentType,
    items: items
  });
};

/* ── 10. purchase (IDEMPOTENT - strictly fired once) ──────────────────────── */
export const trackPurchase = (orderData = {}) => {
  if (!orderData) return;

  const orderId = String(
    orderData.order_number ||
    orderData.order_id ||
    orderData.id ||
    orderData._id ||
    ""
  ).trim();

  // Deduplication check: Never fire purchase twice for the same order
  if (orderId && trackedPurchases.has(orderId)) {
    console.warn(`[GA4 Purchase] Ignored duplicate purchase call for order ${orderId}`);
    return;
  }
  if (orderId) {
    trackedPurchases.add(orderId);
  }

  const rawItems = orderData.items || [];
  const items = formatGA4Items(rawItems);
  const totalAmount = Number(
    orderData.total_amount ||
    orderData.total ||
    orderData.amount ||
    0
  );
  const shippingCost = Number(orderData.shipping_cost || orderData.shipping || 0);
  const tax = Number(orderData.tax || 0);
  const coupon = orderData.coupon_code || orderData.coupon || "";

  sendGA4Event("purchase", {
    transaction_id: orderId || `NP-${Date.now()}`,
    value: totalAmount,
    currency: "INR",
    tax: tax,
    shipping: shippingCost,
    ...(coupon ? { coupon } : {}),
    items: items
  });

  // Meta Pixel Purchase
  const contentIds = items.map(i => i.item_id).filter(Boolean);
  if (contentIds.length) {
    safeFbq("track", "Purchase", {
      content_ids: contentIds,
      content_type: "product",
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      value: totalAmount,
      currency: "INR",
      ...(orderId ? { order_id: orderId } : {})
    });
  }
};
