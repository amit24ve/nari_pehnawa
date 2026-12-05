"""
Shared Variant Pricing & Inventory Resolution Utilities.
Single source of truth used by product CRUD, cart, checkout/payment, and atomic inventory.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


def _clean_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        return round(max(0.0, float(val)), 2)
    except Exception:
        return default


def _clean_int(val: Any, default: int = 0) -> int:
    if val is None or val == "":
        return default
    try:
        return max(0, int(float(val)))
    except Exception:
        return default


def make_variant_id(color: Optional[str], size: Optional[str]) -> str:
    c = re.sub(r"[^a-z0-9]+", "-", str(color or "default").strip().lower()).strip("-") or "default"
    s = re.sub(r"[^a-z0-9]+", "-", str(size or "free").strip().lower()).strip("-") or "free"
    return f"{c}__{s}"


def make_variant_sku(base_sku: Optional[str], color: Optional[str], size: Optional[str]) -> str:
    prefix = re.sub(r"[^A-Za-z0-9-]+", "", str(base_sku or "NP").strip().upper()) or "NP"
    parts = [prefix]
    if color and str(color).strip():
        c_code = re.sub(r"[^A-Za-z0-9]+", "", str(color).strip().upper())[:6]
        if c_code:
            parts.append(c_code)
    if size and str(size).strip():
        s_code = re.sub(r"[^A-Za-z0-9]+", "", str(size).strip().upper())[:6]
        if s_code:
            parts.append(s_code)
    return "-".join(parts)


def validate_sale_not_exceeding_regular(regular_price: float, sale_price: float, label: str = "Variant") -> None:
    if regular_price > 0 and sale_price > regular_price:
        raise ValueError(f"{label}: Sale price (₹{sale_price}) cannot exceed regular price (₹{regular_price}).")


def normalize_product_variants(data: dict, existing_doc: Optional[dict] = None) -> dict:
    """
    Normalize and synchronize `variants`, `size_pricing`, `size_stock`, `color_variants`,
    `sizes`, `stock`, and `stock_quantity` without creating duplicates.
    """
    out = dict(data)
    base_price = _clean_float(
        out.get("price") if out.get("price") is not None else (existing_doc or {}).get("price"),
        0.0,
    )
    base_mrp = _clean_float(
        out.get("original_price") if out.get("original_price") is not None else (existing_doc or {}).get("original_price"),
        base_price,
    )
    base_sku = out.get("sku") or (existing_doc or {}).get("sku") or "NP"

    raw_variants = out.get("variants")
    raw_size_pricing = out.get("size_pricing")
    raw_size_stock = out.get("size_stock")
    raw_color_variants = out.get("color_variants")

    # 1. Normalize size_pricing dict
    norm_size_pricing: Dict[str, dict] = {}
    if isinstance(raw_size_pricing, dict):
        for sz_key, sp_val in raw_size_pricing.items():
            sz_clean = str(sz_key).strip()
            if not sz_clean or not isinstance(sp_val, dict):
                continue
            reg_p = _clean_float(
                sp_val.get("regular_price") if sp_val.get("regular_price") is not None else sp_val.get("mrp"),
                base_mrp or base_price,
            )
            sale_p = _clean_float(
                sp_val.get("sale_price") if sp_val.get("sale_price") is not None else sp_val.get("selling_price"),
                base_price or reg_p,
            )
            if reg_p == 0 and sale_p > 0:
                reg_p = sale_p
            if sale_p == 0 and reg_p > 0:
                sale_p = reg_p
            validate_sale_not_exceeding_regular(reg_p, sale_p, label=f"Size {sz_clean}")
            st = _clean_int(
                sp_val.get("stock") if sp_val.get("stock") is not None else (raw_size_stock or {}).get(sz_clean, 0),
                0,
            )
            is_act = sp_val.get("is_active") is not False
            norm_size_pricing[sz_clean] = {
                "regular_price": reg_p,
                "sale_price": sale_p,
                "selling_price": sale_p,
                "mrp": max(reg_p, _clean_float(sp_val.get("mrp"), reg_p)),
                "stock": st,
                "sku": (sp_val.get("sku") or "").strip() or make_variant_sku(base_sku, None, sz_clean),
                "is_active": is_act,
            }

    # 2. Deduplicate and normalize variants list (product + color + size)
    variant_map: Dict[Tuple[str, str], dict] = {}
    if isinstance(raw_variants, list):
        for v in raw_variants:
            if not isinstance(v, dict):
                continue
            sz = str(v.get("size") or "").strip()
            col = str(v.get("color") or v.get("color_name") or "").strip()
            if not sz and not col:
                continue
            key = (col.lower(), sz.lower())
            reg_p = _clean_float(
                v.get("regular_price") if v.get("regular_price") is not None else v.get("mrp"),
                norm_size_pricing.get(sz, {}).get("regular_price", base_mrp or base_price),
            )
            sale_p = _clean_float(
                v.get("sale_price") if v.get("sale_price") is not None else v.get("selling_price"),
                norm_size_pricing.get(sz, {}).get("sale_price", base_price or reg_p),
            )
            if reg_p == 0 and sale_p > 0:
                reg_p = sale_p
            if sale_p == 0 and reg_p > 0:
                sale_p = reg_p
            validate_sale_not_exceeding_regular(reg_p, sale_p, label=f"{col or 'Default'} / {sz or 'Free'}")
            st = _clean_int(v.get("stock") if v.get("stock") is not None else v.get("stock_quantity"), 0)
            is_act = v.get("is_active") is not False and str(v.get("status") or "active").lower() != "inactive"
            vid = (v.get("variant_id") or v.get("id") or "").strip() or make_variant_id(col, sz)
            sku = (v.get("sku") or "").strip() or make_variant_sku(base_sku, col, sz)
            variant_map[key] = {
                "variant_id": vid,
                "color": col,
                "size": sz,
                "sku": sku,
                "regular_price": reg_p,
                "sale_price": sale_p,
                "selling_price": sale_p,
                "mrp": max(reg_p, _clean_float(v.get("mrp"), reg_p)),
                "stock": st,
                "is_active": is_act,
                "status": "active" if is_act else "inactive",
            }

    # If no explicit variants list was sent but size_pricing + color_variants exist, synthesize/keep combinations cleanly
    if not variant_map and (norm_size_pricing or isinstance(raw_color_variants, list)):
        if isinstance(raw_color_variants, list) and raw_color_variants:
            for cv in raw_color_variants:
                if not isinstance(cv, dict):
                    continue
                col = str(cv.get("color_name") or "").strip()
                cv_size_stock = cv.get("size_stock") if isinstance(cv.get("size_stock"), dict) else {}
                cv_size_pricing = cv.get("size_pricing") if isinstance(cv.get("size_pricing"), dict) else {}
                sizes_for_col = list(dict.fromkeys(list(norm_size_pricing.keys()) + list(cv_size_stock.keys()) + list(cv_size_pricing.keys())))
                for sz in sizes_for_col:
                    sp_entry = cv_size_pricing.get(sz) or norm_size_pricing.get(sz) or {}
                    reg_p = _clean_float(sp_entry.get("regular_price"), base_mrp or base_price)
                    sale_p = _clean_float(sp_entry.get("sale_price") if sp_entry.get("sale_price") is not None else sp_entry.get("selling_price"), base_price or reg_p)
                    if reg_p == 0 and sale_p > 0:
                        reg_p = sale_p
                    if sale_p == 0 and reg_p > 0:
                        sale_p = reg_p
                    validate_sale_not_exceeding_regular(reg_p, sale_p, label=f"{col or 'Default'} / {sz}")
                    st = _clean_int(cv_size_stock.get(sz) if sz in cv_size_stock else sp_entry.get("stock"), 0)
                    is_act = sp_entry.get("is_active") is not False
                    variant_map[(col.lower(), sz.lower())] = {
                        "variant_id": make_variant_id(col, sz),
                        "color": col,
                        "size": sz,
                        "sku": (sp_entry.get("sku") or "").strip() or make_variant_sku(base_sku, col, sz),
                        "regular_price": reg_p,
                        "sale_price": sale_p,
                        "selling_price": sale_p,
                        "mrp": max(reg_p, _clean_float(sp_entry.get("mrp"), reg_p)),
                        "stock": st,
                        "is_active": is_act,
                        "status": "active" if is_act else "inactive",
                    }
        elif norm_size_pricing:
            for sz, sp_entry in norm_size_pricing.items():
                variant_map[("", sz.lower())] = {
                    "variant_id": make_variant_id("", sz),
                    "color": "",
                    "size": sz,
                    "sku": sp_entry["sku"],
                    "regular_price": sp_entry["regular_price"],
                    "sale_price": sp_entry["sale_price"],
                    "selling_price": sp_entry["selling_price"],
                    "mrp": sp_entry["mrp"],
                    "stock": sp_entry["stock"],
                    "is_active": sp_entry["is_active"],
                    "status": "active" if sp_entry["is_active"] else "inactive",
                }

    norm_variants = list(variant_map.values())

    # 3. Synchronize size_stock and color_variants from norm_variants when present
    if norm_variants:
        recomputed_size_stock: Dict[str, int] = {}
        active_prices: List[float] = []
        for v in norm_variants:
            if v["size"]:
                recomputed_size_stock[v["size"]] = recomputed_size_stock.get(v["size"], 0) + (v["stock"] if v["is_active"] else 0)
            if v["is_active"] and v["selling_price"] > 0:
                active_prices.append(v["selling_price"])
            if v["size"] and v["size"] not in norm_size_pricing:
                norm_size_pricing[v["size"]] = {
                    "regular_price": v["regular_price"],
                    "sale_price": v["sale_price"],
                    "selling_price": v["selling_price"],
                    "mrp": v["mrp"],
                    "stock": recomputed_size_stock.get(v["size"], v["stock"]),
                    "sku": v["sku"],
                    "is_active": v["is_active"],
                }
        out["variants"] = norm_variants
        out["size_stock"] = recomputed_size_stock
        out["size_pricing"] = norm_size_pricing
        if not out.get("sizes"):
            out["sizes"] = list(recomputed_size_stock.keys())
        total_stock = sum(v["stock"] for v in norm_variants if v["is_active"])
        out["stock_quantity"] = total_stock
        out["stock"] = total_stock
        out["in_stock"] = total_stock > 0
        if active_prices and (base_price <= 0 or "variants" in data or "size_pricing" in data):
            out["price"] = min(active_prices)
    elif norm_size_pricing:
        recomputed_size_stock = {
            sz: (sp["stock"] if sp["is_active"] else 0)
            for sz, sp in norm_size_pricing.items()
        }
        out["size_pricing"] = norm_size_pricing
        out["size_stock"] = recomputed_size_stock
        out["sizes"] = list(norm_size_pricing.keys())
        total_stock = sum(recomputed_size_stock.values())
        out["stock_quantity"] = total_stock
        out["stock"] = total_stock
        out["in_stock"] = total_stock > 0
        active_prices = [sp["selling_price"] for sp in norm_size_pricing.values() if sp["is_active"] and sp["selling_price"] > 0]
        if active_prices and base_price <= 0:
            out["price"] = min(active_prices)

    return out


def resolve_variant_snapshot(
    prod: dict,
    size: Optional[str] = None,
    color: Optional[str] = None,
    variant_id: Optional[str] = None,
) -> dict:
    """
    Authoritatively resolve price, regular_price, sale_price, sku, variant_id, stock, and availability
    for a product + (color, size) or variant_id from DB product document.
    """
    sz_clean = str(size or "").strip()
    col_clean = str(color or "").strip()
    sz_low = sz_clean.lower()
    col_low = col_clean.lower()
    vid_clean = str(variant_id or "").strip()

    base_price = _clean_float(prod.get("price") or prod.get("selling_price"), 0.0)
    base_mrp = _clean_float(prod.get("original_price"), base_price)
    base_sku = prod.get("sku") or "NP"

    variants = prod.get("variants")
    if isinstance(variants, list) and variants:
        matched = None
        if vid_clean:
            matched = next((v for v in variants if isinstance(v, dict) and str(v.get("variant_id") or "") == vid_clean), None)
        if not matched:
            matched = next(
                (
                    v for v in variants
                    if isinstance(v, dict)
                    and (not sz_low or str(v.get("size") or "").strip().lower() == sz_low)
                    and (not col_low or str(v.get("color") or v.get("color_name") or "").strip().lower() == col_low)
                ),
                None,
            )
        if not matched and sz_low:
            matched = next(
                (v for v in variants if isinstance(v, dict) and str(v.get("size") or "").strip().lower() == sz_low),
                None,
            )
        if matched:
            sale_p = _clean_float(
                matched.get("sale_price") if matched.get("sale_price") is not None else matched.get("selling_price"),
                base_price,
            )
            reg_p = _clean_float(
                matched.get("regular_price") if matched.get("regular_price") is not None else matched.get("mrp"),
                base_mrp or sale_p,
            )
            if sale_p <= 0:
                sale_p = base_price
            return {
                "variant_id": matched.get("variant_id") or make_variant_id(matched.get("color") or col_clean, matched.get("size") or sz_clean),
                "sku": matched.get("sku") or make_variant_sku(base_sku, col_clean, sz_clean),
                "matched_color": matched.get("color") or matched.get("color_name") or col_clean,
                "matched_size": matched.get("size") or sz_clean,
                "regular_price": reg_p,
                "sale_price": sale_p,
                "selling_price": sale_p,
                "unit_price": sale_p,
                "mrp": max(reg_p, _clean_float(matched.get("mrp"), reg_p)),
                "stock": _clean_int(matched.get("stock"), 0),
                "is_active": matched.get("is_active") is not False and str(matched.get("status") or "active").lower() != "inactive",
            }

    # Check color_variants[].size_pricing / size_stock
    color_variants = prod.get("color_variants")
    if isinstance(color_variants, list) and col_low:
        cv = next((c for c in color_variants if isinstance(c, dict) and str(c.get("color_name") or "").strip().lower() == col_low), None)
        if cv:
            cv_sp = cv.get("size_pricing") if isinstance(cv.get("size_pricing"), dict) else {}
            cv_ss = cv.get("size_stock") if isinstance(cv.get("size_stock"), dict) else {}
            sp_entry = None
            for k, val in cv_sp.items():
                if str(k).strip().lower() == sz_low and isinstance(val, dict):
                    sp_entry = val
                    break
            cv_stock = None
            for k, val in cv_ss.items():
                if str(k).strip().lower() == sz_low:
                    cv_stock = _clean_int(val, 0)
                    break
            if sp_entry or cv_stock is not None:
                sp_entry = sp_entry or {}
                sale_p = _clean_float(sp_entry.get("sale_price") if sp_entry.get("sale_price") is not None else sp_entry.get("selling_price"), base_price)
                reg_p = _clean_float(sp_entry.get("regular_price"), base_mrp or sale_p)
                return {
                    "variant_id": make_variant_id(col_clean, sz_clean),
                    "sku": sp_entry.get("sku") or make_variant_sku(base_sku, col_clean, sz_clean),
                    "matched_color": cv.get("color_name") or col_clean,
                    "matched_size": sz_clean,
                    "regular_price": reg_p,
                    "sale_price": sale_p,
                    "selling_price": sale_p,
                    "unit_price": sale_p,
                    "mrp": max(reg_p, _clean_float(sp_entry.get("mrp"), reg_p)),
                    "stock": cv_stock if cv_stock is not None else _clean_int(sp_entry.get("stock"), 0),
                    "is_active": sp_entry.get("is_active") is not False,
                }

    # Check top-level size_pricing[size]
    size_pricing = prod.get("size_pricing")
    if isinstance(size_pricing, dict) and sz_low:
        for k, val in size_pricing.items():
            if str(k).strip().lower() == sz_low and isinstance(val, dict):
                sale_p = _clean_float(val.get("sale_price") if val.get("sale_price") is not None else val.get("selling_price"), base_price)
                reg_p = _clean_float(val.get("regular_price"), base_mrp or sale_p)
                st = _clean_int(val.get("stock") if val.get("stock") is not None else (prod.get("size_stock") or {}).get(k), 0)
                return {
                    "variant_id": make_variant_id(col_clean, sz_clean),
                    "sku": val.get("sku") or make_variant_sku(base_sku, col_clean, sz_clean),
                    "matched_color": col_clean,
                    "matched_size": k,
                    "regular_price": reg_p,
                    "sale_price": sale_p,
                    "selling_price": sale_p,
                    "unit_price": sale_p,
                    "mrp": max(reg_p, _clean_float(val.get("mrp"), reg_p)),
                    "stock": st,
                    "is_active": val.get("is_active") is not False,
                }

    # Legacy size_stock + base price
    size_stock = prod.get("size_stock")
    avail = _clean_int(prod.get("stock_quantity") if prod.get("stock_quantity") is not None else prod.get("stock"), 0)
    if isinstance(size_stock, dict) and sz_low:
        for k, val in size_stock.items():
            if str(k).strip().lower() == sz_low:
                avail = _clean_int(val, 0)
                break

    return {
        "variant_id": vid_clean or make_variant_id(col_clean, sz_clean),
        "sku": make_variant_sku(base_sku, col_clean, sz_clean),
        "matched_color": col_clean,
        "matched_size": sz_clean,
        "regular_price": base_mrp,
        "sale_price": base_price,
        "selling_price": base_price,
        "unit_price": base_price,
        "mrp": base_mrp,
        "stock": avail,
        "is_active": prod.get("is_active") is not False,
    }
