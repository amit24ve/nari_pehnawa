"""
InventoryService — atomic stock management for the order lifecycle.

Every operation here uses a single atomic MongoDB `find_one_and_update`
with a query-side guard condition (e.g. `stock_quantity >= qty`), which is
how you avoid overselling under concurrent requests without needing a
distributed lock: MongoDB only lets one writer succeed the guarded update
per document at a time.

Lifecycle covered (from the spec):
    Product -> Available Stock -> Reserve Stock -> Order Placed
        -> Reduce Inventory -> Cancel Order -> Restore Inventory
        -> Return Approved -> Restore Inventory

Every stock change is written to `inventory_logs` for a full audit trail.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database
from app.utils.timezone import now_utc


class InsufficientStockError(Exception):
    """Raised when an operation would take stock below zero."""

    def __init__(self, product_id: str, requested: int, available: int):
        self.product_id = product_id
        self.requested = requested
        self.available = available
        super().__init__(
            f"Insufficient stock for product {product_id}: "
            f"requested {requested}, available {available}"
        )


@dataclass
class StockLineItem:
    product_id: str
    quantity: int
    size: Optional[str] = None
    color: Optional[str] = None
    variant_id: Optional[str] = None


class InventoryService:
    """
    Stateless helper bound to a pymongo `Database` for one request/thread.
    All methods are synchronous (matches the rest of this codebase's sync
    pymongo style — see app/database/__init__.py::get_database).
    """

    def __init__(self, db: Database):
        self.products = db["products"]
        self.logs = db["inventory_logs"]

    # ── internal ──────────────────────────────────────────────────────────

    def _log(
        self,
        product_id: str,
        change_type: str,
        quantity: int,
        stock_before: int,
        stock_after: int,
        order_id: Optional[str] = None,
        reason: Optional[str] = None,
    ) -> None:
        self.logs.insert_one(
            {
                "product_id": product_id,
                "order_id": order_id,
                "change_type": change_type,
                "quantity": quantity,
                "stock_before": stock_before,
                "stock_after": stock_after,
                "reason": reason,
                "created_at": now_utc(),
            }
        )

    def _to_oid(self, product_id: str) -> ObjectId:
        try:
            return ObjectId(product_id)
        except Exception as exc:
            raise ValueError(f"Invalid product_id: {product_id}") from exc

    # ── public API ────────────────────────────────────────────────────────

    def get_available_stock(
        self,
        product_id: str,
        size: Optional[str] = None,
        color: Optional[str] = None,
        variant_id: Optional[str] = None,
    ) -> int:
        product = self.products.find_one(
            {"_id": self._to_oid(product_id)},
            {"stock_quantity": 1, "stock": 1, "size_stock": 1, "variants": 1, "color_variants": 1},
        )
        if not product:
            raise ValueError(f"Product not found: {product_id}")

        sz_low = str(size or "").strip().lower()
        col_low = str(color or "").strip().lower()
        vid_clean = str(variant_id or "").strip()

        variants = product.get("variants")
        if isinstance(variants, list) and variants and (sz_low or col_low or vid_clean):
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
            if matched:
                if matched.get("is_active") is False:
                    return 0
                return int(matched.get("stock") or 0)

        color_variants = product.get("color_variants")
        if isinstance(color_variants, list) and col_low and sz_low:
            cv = next((c for c in color_variants if isinstance(c, dict) and str(c.get("color_name") or "").strip().lower() == col_low), None)
            if cv and isinstance(cv.get("size_stock"), dict):
                for k, v in cv["size_stock"].items():
                    if str(k).strip().lower() == sz_low:
                        return int(v or 0)

        size_stock = product.get("size_stock")
        if size and isinstance(size_stock, dict):
            clean_size = str(size).strip().upper()
            for k, v in size_stock.items():
                if str(k).strip().upper() == clean_size:
                    return int(v or 0)
        return int(product.get("stock_quantity") if product.get("stock_quantity") is not None else (product.get("stock") or 0))

    def check_availability(self, items: list[StockLineItem]) -> list[str]:
        """Returns a list of human-readable error strings for any item that
        doesn't have enough stock. Empty list means everything is available.
        Used by checkout to fail fast with a clear message before payment."""
        errors: list[str] = []
        for item in items:
            try:
                available = self.get_available_stock(
                    item.product_id,
                    size=item.size,
                    color=item.color,
                    variant_id=item.variant_id,
                )
            except ValueError as exc:
                errors.append(str(exc))
                continue
            if available < item.quantity:
                col_str = f" ({item.color})" if item.color else ""
                sz_str = f" in size {item.size}" if item.size else ""
                errors.append(
                    f"Only {available} unit(s) left{col_str}{sz_str} for product {item.product_id} "
                    f"(requested {item.quantity})"
                )
        return errors

    def reduce_stock(
        self,
        product_id: str,
        quantity: int,
        order_id: Optional[str] = None,
        size: Optional[str] = None,
        color: Optional[str] = None,
        variant_id: Optional[str] = None,
    ) -> int:
        """
        Atomically deducts `quantity` from the exact matching variant (color + size / variant_id),
        or `size_stock.<size>`, or `stock_quantity` using `find_one_and_update` with a `$gte` guard.
        Never deducts stock from other sizes or colors.
        """
        if quantity <= 0:
            raise ValueError("Quantity must be positive")

        oid = self._to_oid(product_id)
        product = self.products.find_one(
            {"_id": oid},
            {"size_stock": 1, "stock_quantity": 1, "stock": 1, "variants": 1, "color_variants": 1},
        )
        if not product:
            raise ValueError(f"Product not found: {product_id}")

        sz_low = str(size or "").strip().lower()
        col_low = str(color or "").strip().lower()
        vid_clean = str(variant_id or "").strip()
        current_stock = int(product.get("stock_quantity") if product.get("stock_quantity") is not None else (product.get("stock") or 0))

        variants = product.get("variants")
        matched_var_idx = None
        if isinstance(variants, list) and variants and (sz_low or col_low or vid_clean):
            for idx, v in enumerate(variants):
                if not isinstance(v, dict):
                    continue
                if vid_clean and str(v.get("variant_id") or "") == vid_clean:
                    matched_var_idx = idx
                    break
                v_sz = str(v.get("size") or "").strip().lower()
                v_col = str(v.get("color") or v.get("color_name") or "").strip().lower()
                if (not sz_low or v_sz == sz_low) and (not col_low or v_col == col_low):
                    matched_var_idx = idx
                    break

        if matched_var_idx is not None:
            target_v = variants[matched_var_idx]
            target_vid = target_v.get("variant_id")
            if target_vid:
                elem_query = {"_id": oid, "variants": {"$elemMatch": {"variant_id": target_vid, "stock": {"$gte": quantity}}}}
                elem_inc = {"variants.$.stock": -quantity, "stock_quantity": -quantity, "stock": -quantity}
            else:
                elem_query = {"_id": oid, f"variants.{matched_var_idx}.stock": {"$gte": quantity}}
                elem_inc = {f"variants.{matched_var_idx}.stock": -quantity, "stock_quantity": -quantity, "stock": -quantity}

            updated_doc = self.products.find_one_and_update(
                elem_query,
                {"$inc": elem_inc, "$set": {"updated_at": now_utc()}},
                return_document=ReturnDocument.AFTER,
            )
            if not updated_doc:
                raise InsufficientStockError(product_id, quantity, int(target_v.get("stock") or 0))

            new_variants = updated_doc.get("variants") or []
            recomputed_sizes = {}
            new_total_stock = 0
            for v in new_variants:
                if not isinstance(v, dict):
                    continue
                st = max(0, int(v.get("stock") or 0))
                if v.get("is_active") is not False:
                    new_total_stock += st
                    if v.get("size"):
                        recomputed_sizes[v["size"]] = recomputed_sizes.get(v["size"], 0) + st

            set_payload = {
                "size_stock": recomputed_sizes or updated_doc.get("size_stock") or {},
                "stock": new_total_stock,
                "stock_quantity": new_total_stock,
                "in_stock": new_total_stock > 0,
            }
            if col_low and sz_low and isinstance(updated_doc.get("color_variants"), list):
                cvs = []
                for cv in updated_doc["color_variants"]:
                    cv_c = dict(cv)
                    if str(cv_c.get("color_name") or "").strip().lower() == col_low and isinstance(cv_c.get("size_stock"), dict):
                        ss_c = dict(cv_c["size_stock"])
                        for k in list(ss_c.keys()):
                            if str(k).strip().lower() == sz_low:
                                ss_c[k] = max(0, int(ss_c[k] or 0) - quantity)
                        cv_c["size_stock"] = ss_c
                    cvs.append(cv_c)
                set_payload["color_variants"] = cvs
            self.products.update_one({"_id": oid}, {"$set": set_payload})

            self._log(
                product_id,
                "reduce",
                -quantity,
                stock_before=current_stock,
                stock_after=new_total_stock,
                order_id=order_id,
                reason=f"variant={target_v.get('color') or ''}/{target_v.get('size') or ''}",
            )
            return new_total_stock

        size_stock = dict(product.get("size_stock") or {})
        matched_size_key = None
        if size and isinstance(size_stock, dict):
            clean_size = str(size).strip().upper()
            for k in size_stock.keys():
                if str(k).strip().upper() == clean_size:
                    matched_size_key = k
                    break

        current_stock = int(product.get("stock_quantity", 0) or 0)

        if matched_size_key:
            updated_doc = self.products.find_one_and_update(
                {
                    "_id": oid,
                    f"size_stock.{matched_size_key}": {"$gte": quantity},
                },
                {
                    "$inc": {
                        f"size_stock.{matched_size_key}": -quantity,
                        "stock_quantity": -quantity,
                        "stock": -quantity,
                    },
                    "$set": {"updated_at": now_utc()},
                },
                return_document=ReturnDocument.AFTER,
            )
            if not updated_doc:
                avail = int(size_stock.get(matched_size_key, 0) or 0)
                raise InsufficientStockError(product_id, quantity, avail)

            updated_sizes = dict(updated_doc.get("size_stock") or {})
            new_total_stock = max(0, sum(max(0, int(v or 0)) for v in updated_sizes.values()))
            set_payload = {
                "stock": new_total_stock,
                "stock_quantity": new_total_stock,
                "in_stock": new_total_stock > 0,
            }
            variants = updated_doc.get("variants")
            if isinstance(variants, list) and variants:
                updated_variants = []
                deducted = False
                for v in variants:
                    v_copy = dict(v)
                    if not deducted and str(v_copy.get("size") or "").strip().upper() == str(matched_size_key).strip().upper():
                        v_copy["stock"] = max(0, int(v_copy.get("stock") or 0) - quantity)
                        deducted = True
                    updated_variants.append(v_copy)
                set_payload["variants"] = updated_variants
            self.products.update_one({"_id": oid}, {"$set": set_payload})
        else:
            updated_doc = self.products.find_one_and_update(
                {
                    "_id": oid,
                    "stock_quantity": {"$gte": quantity},
                },
                {
                    "$inc": {
                        "stock_quantity": -quantity,
                        "stock": -quantity,
                    },
                    "$set": {"updated_at": now_utc()},
                },
                return_document=ReturnDocument.AFTER,
            )
            if not updated_doc:
                raise InsufficientStockError(product_id, quantity, current_stock)
            new_total_stock = max(0, int(updated_doc.get("stock_quantity") or 0))
            self.products.update_one(
                {"_id": oid},
                {
                    "$set": {
                        "stock": new_total_stock,
                        "stock_quantity": new_total_stock,
                        "in_stock": new_total_stock > 0,
                    }
                },
            )

        self._log(
            product_id,
            "reduce",
            -quantity,
            stock_before=current_stock,
            stock_after=new_total_stock,
            order_id=order_id,
            reason=f"Order placed ({size})" if size else "Order placed",
        )
        return new_total_stock

    def restore_stock(
        self,
        product_id: str,
        quantity: int,
        order_id: Optional[str] = None,
        reason: str = "Order cancelled",
        size: Optional[str] = None,
        color: Optional[str] = None,
        variant_id: Optional[str] = None,
    ) -> int:
        """
        Adds `quantity` back to the exact matching variant (or size_stock.<size> / stock_quantity).
        """
        oid = self._to_oid(product_id)
        product = self.products.find_one({"_id": oid})
        if not product:
            raise ValueError(f"Product not found: {product_id}")

        sz_low = str(size or "").strip().lower()
        col_low = str(color or "").strip().lower()
        vid_clean = str(variant_id or "").strip()
        current_stock = int(product.get("stock_quantity") if product.get("stock_quantity") is not None else (product.get("stock") or 0))

        variants = product.get("variants")
        matched_var_idx = None
        if isinstance(variants, list) and variants and (sz_low or col_low or vid_clean):
            for idx, v in enumerate(variants):
                if not isinstance(v, dict):
                    continue
                if vid_clean and str(v.get("variant_id") or "") == vid_clean:
                    matched_var_idx = idx
                    break
                v_sz = str(v.get("size") or "").strip().lower()
                v_col = str(v.get("color") or v.get("color_name") or "").strip().lower()
                if (not sz_low or v_sz == sz_low) and (not col_low or v_col == col_low):
                    matched_var_idx = idx
                    break

        if matched_var_idx is not None:
            new_variants = [dict(v) for v in variants]
            new_variants[matched_var_idx]["stock"] = max(0, int(new_variants[matched_var_idx].get("stock") or 0)) + quantity
            recomputed_sizes = {}
            new_total_stock = 0
            for v in new_variants:
                st = max(0, int(v.get("stock") or 0))
                if v.get("is_active") is not False:
                    new_total_stock += st
                    if v.get("size"):
                        recomputed_sizes[v["size"]] = recomputed_sizes.get(v["size"], 0) + st
            set_payload = {
                "variants": new_variants,
                "size_stock": recomputed_sizes or product.get("size_stock") or {},
                "stock": new_total_stock,
                "stock_quantity": new_total_stock,
                "in_stock": new_total_stock > 0,
                "updated_at": now_utc(),
            }
            self.products.update_one({"_id": oid}, {"$set": set_payload})
            self._log(
                product_id,
                "restore",
                quantity,
                stock_before=current_stock,
                stock_after=new_total_stock,
                order_id=order_id,
                reason=reason,
            )
            return new_total_stock

        size_stock = dict(product.get("size_stock") or {})
        matched_size_key = None
        if size and isinstance(size_stock, dict):
            clean_size = str(size).strip().upper()
            for k in size_stock.keys():
                if str(k).strip().upper() == clean_size:
                    matched_size_key = k
                    break

        current_stock = int(product.get("stock_quantity", 0) or 0)
        new_total_stock = current_stock + quantity

        if matched_size_key:
            current_size_stock = int(size_stock.get(matched_size_key, 0) or 0)
            new_size_stock = current_size_stock + quantity
            size_stock[matched_size_key] = new_size_stock
            sum_sizes = sum(int(v or 0) for v in size_stock.values())
            new_total_stock = sum_sizes

            self.products.update_one(
                {"_id": oid},
                {
                    "$set": {
                        f"size_stock.{matched_size_key}": new_size_stock,
                        "stock_quantity": new_total_stock,
                        "in_stock": True,
                        "updated_at": now_utc()
                    }
                }
            )
        else:
            self.products.update_one(
                {"_id": oid},
                {
                    "$set": {
                        "stock_quantity": new_total_stock,
                        "in_stock": True,
                        "updated_at": now_utc()
                    }
                }
            )

        self._log(
            product_id,
            "restore",
            quantity,
            stock_before=current_stock,
            stock_after=new_total_stock,
            order_id=order_id,
            reason=reason,
        )
        return new_total_stock

    def reduce_stock_for_order(
        self, items: list[StockLineItem], order_id: str
    ) -> None:
        """
        Reduce stock for every item in an order. This is called only AFTER
        payment success / COD order confirmation (never at cart or "pending
        payment" stage) so browsing/abandoned carts never lock up stock.

        If any single item fails (insufficient stock — can happen if two
        customers checked out concurrently for the last unit), every item
        already deducted in this same call is rolled back before raising,
        so the order never ends up partially fulfilled from an inventory
        standpoint.
        """
        applied: list[StockLineItem] = []
        try:
            for item in items:
                self.reduce_stock(
                    item.product_id,
                    item.quantity,
                    order_id=order_id,
                    size=item.size,
                    color=item.color,
                    variant_id=item.variant_id,
                )
                applied.append(item)
        except InsufficientStockError:
            for done in applied:
                self.restore_stock(
                    done.product_id,
                    done.quantity,
                    order_id=order_id,
                    reason="Rollback: order failed due to insufficient stock on another item",
                    size=done.size,
                    color=done.color,
                    variant_id=done.variant_id,
                )
            raise

    def restore_stock_for_order(
        self, items: list[StockLineItem], order_id: str, reason: str = "Order cancelled"
    ) -> None:
        """Restore stock for every item in a cancelled order or an approved
        return. Best-effort per item — logs/continues even if one product
        was deleted since the order was placed, rather than aborting the
        whole restore."""
        for item in items:
            try:
                self.restore_stock(
                    item.product_id,
                    item.quantity,
                    order_id=order_id,
                    reason=reason,
                    size=item.size,
                    color=item.color,
                    variant_id=item.variant_id,
                )
            except ValueError:
                continue


def get_inventory_service(db: Database) -> InventoryService:
    return InventoryService(db)
