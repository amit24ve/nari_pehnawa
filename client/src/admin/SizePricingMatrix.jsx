import React, { useState } from "react";
import { Tag, Layers, RotateCcw, CheckSquare } from "lucide-react";

/**
 * Admin Size-Wise Pricing & Color+Size Combination Matrix.
 * Supports:
 * - Same Price for All Sizes vs Custom Price for Each Size
 * - Per-size Regular Price, Sale Price (validated <= Regular Price), Stock, SKU, Enabled toggle
 * - Color + Size combination rows when color_variants exist (or applying size prices across all colors)
 * - Bulk Apply Price, Bulk Apply Stock, Fixed/Percent Price Adjustment, Reset Size Pricing
 */
export default function SizePricingMatrix({
  sizes = [],
  colorVariants = [],
  basePrice = 0,
  baseOriginalPrice = 0,
  baseSku = "NP",
  sizePricing = {},
  sizeStock = {},
  variants = [],
  onChange,
}) {
  const [pricingMode, setPricingMode] = useState(
    Object.keys(sizePricing || {}).length > 0 || (variants || []).length > 0 ? "custom" : "same"
  );
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [bulkRegPrice, setBulkRegPrice] = useState("");
  const [bulkSalePrice, setBulkSalePrice] = useState("");
  const [bulkStock, setBulkStock] = useState("");
  const [adjustValue, setAdjustValue] = useState("");
  const [adjustType, setAdjustType] = useState("percent"); // "percent" | "fixed"

  const cleanSizes = (sizes || []).map((s) => String(s).trim()).filter(Boolean);
  const effectiveSizes = cleanSizes.length > 0 ? cleanSizes : ["S", "M", "L", "XL"];
  const hasColors = Array.isArray(colorVariants) && colorVariants.length > 0;

  const defaultReg = Number(baseOriginalPrice || basePrice || 0);
  const defaultSale = Number(basePrice || defaultReg || 0);

  // Build rows from either Color x Size combinations or Size-only
  const rows = [];
  if (hasColors) {
    colorVariants.forEach((cv) => {
      const col = String(cv.color_name || "").trim();
      effectiveSizes.forEach((sz) => {
        const key = `${col.toLowerCase()}__${sz.toLowerCase()}`;
        const existingV =
          (variants || []).find(
            (v) =>
              String(v.color || "").trim().toLowerCase() === col.toLowerCase() &&
              String(v.size || "").trim().toLowerCase() === sz.toLowerCase()
          ) || {};
        const sp = cv.size_pricing?.[sz] || sizePricing?.[sz] || {};
        const regP = existingV.regular_price ?? sp.regular_price ?? defaultReg;
        const saleP = existingV.sale_price ?? existingV.selling_price ?? sp.sale_price ?? sp.selling_price ?? defaultSale;
        const st = existingV.stock ?? cv.size_stock?.[sz] ?? sizeStock?.[sz] ?? 0;
        const sku =
          existingV.sku ||
          sp.sku ||
          `${(baseSku || "NP").toUpperCase()}-${col.replace(/[^A-Za-z0-9]/g, "").slice(0, 5).toUpperCase()}-${sz.toUpperCase()}`;
        rows.push({
          key,
          color: col,
          colorCode: cv.color_code || "#800000",
          size: sz,
          regular_price: regP,
          sale_price: saleP,
          stock: st,
          sku,
          is_active: existingV.is_active !== false && sp.is_active !== false,
        });
      });
    });
  } else {
    effectiveSizes.forEach((sz) => {
      const key = `default__${sz.toLowerCase()}`;
      const existingV =
        (variants || []).find(
          (v) => !v.color && String(v.size || "").trim().toLowerCase() === sz.toLowerCase()
        ) || {};
      const sp = sizePricing?.[sz] || {};
      const regP = existingV.regular_price ?? sp.regular_price ?? defaultReg;
      const saleP = existingV.sale_price ?? existingV.selling_price ?? sp.sale_price ?? sp.selling_price ?? defaultSale;
      const st = existingV.stock ?? sp.stock ?? sizeStock?.[sz] ?? 0;
      const sku =
        existingV.sku ||
        sp.sku ||
        `${(baseSku || "NP").toUpperCase()}-${sz.toUpperCase()}`;
      rows.push({
        key,
        color: "",
        colorCode: null,
        size: sz,
        regular_price: regP,
        sale_price: saleP,
        stock: st,
        sku,
        is_active: existingV.is_active !== false && sp.is_active !== false,
      });
    });
  }

  const emitUpdatedRows = (nextRows) => {
    const nextSizePricing = {};
    const nextSizeStock = {};
    const nextVariants = nextRows.map((r) => {
      const reg = Math.max(0, Number(r.regular_price) || 0);
      const rawSale = Math.max(0, Number(r.sale_price) || 0);
      const sale = reg > 0 && rawSale > reg ? reg : rawSale;
      const st = Math.max(0, parseInt(r.stock, 10) || 0);
      if (!nextSizePricing[r.size]) {
        nextSizePricing[r.size] = {
          regular_price: reg,
          sale_price: sale,
          selling_price: sale,
          mrp: reg,
          stock: 0,
          sku: r.sku,
          is_active: r.is_active,
        };
      }
      if (r.is_active) {
        nextSizeStock[r.size] = (nextSizeStock[r.size] || 0) + st;
        nextSizePricing[r.size].stock += st;
      } else if (nextSizeStock[r.size] === undefined) {
        nextSizeStock[r.size] = 0;
      }
      return {
        variant_id: r.key,
        color: r.color,
        size: r.size,
        sku: r.sku,
        regular_price: reg,
        sale_price: sale,
        selling_price: sale,
        mrp: reg,
        stock: st,
        is_active: r.is_active,
        status: r.is_active ? "active" : "inactive",
      };
    });

    // Also sync colorVariants size_stock & size_pricing
    const nextColorVariants = hasColors
      ? colorVariants.map((cv) => {
          const col = String(cv.color_name || "").trim().toLowerCase();
          const cvRows = nextVariants.filter((v) => String(v.color || "").toLowerCase() === col);
          const cvStock = {};
          const cvPricing = {};
          cvRows.forEach((v) => {
            cvStock[v.size] = v.is_active ? v.stock : 0;
            cvPricing[v.size] = {
              regular_price: v.regular_price,
              sale_price: v.sale_price,
              selling_price: v.sale_price,
              mrp: v.mrp,
              stock: v.stock,
              sku: v.sku,
              is_active: v.is_active,
            };
          });
          return { ...cv, size_stock: cvStock, size_pricing: cvPricing };
        })
      : colorVariants;

    onChange({
      variants: nextVariants,
      size_pricing: nextSizePricing,
      size_stock: nextSizeStock,
      color_variants: nextColorVariants,
    });
  };

  const updateRow = (key, patch) => {
    const nextRows = rows.map((r) => (r.key === key ? { ...r, ...patch } : r));
    emitUpdatedRows(nextRows);
  };

  const applyBulkPrice = () => {
    const targets = selectedKeys.length > 0 ? new Set(selectedKeys) : new Set(rows.map((r) => r.key));
    const regVal = bulkRegPrice !== "" ? Math.max(0, Number(bulkRegPrice)) : null;
    const saleVal = bulkSalePrice !== "" ? Math.max(0, Number(bulkSalePrice)) : null;
    if (regVal !== null && saleVal !== null && saleVal > regVal) {
      alert("Sale price cannot exceed regular price.");
      return;
    }
    const nextRows = rows.map((r) => {
      if (!targets.has(r.key)) return r;
      const newReg = regVal !== null ? regVal : Number(r.regular_price || 0);
      const newSale = saleVal !== null ? saleVal : Math.min(newReg, Number(r.sale_price || newReg));
      return { ...r, regular_price: newReg, sale_price: newSale };
    });
    emitUpdatedRows(nextRows);
  };

  const applyBulkStock = () => {
    if (bulkStock === "") return;
    const st = Math.max(0, parseInt(bulkStock, 10) || 0);
    const targets = selectedKeys.length > 0 ? new Set(selectedKeys) : new Set(rows.map((r) => r.key));
    emitUpdatedRows(rows.map((r) => (targets.has(r.key) ? { ...r, stock: st } : r)));
  };

  const applyPriceAdjustment = () => {
    const val = Number(adjustValue);
    if (Number.isNaN(val) || adjustValue === "") return;
    const targets = selectedKeys.length > 0 ? new Set(selectedKeys) : new Set(rows.map((r) => r.key));
    const nextRows = rows.map((r) => {
      if (!targets.has(r.key)) return r;
      const reg = Number(r.regular_price || 0);
      const sale = Number(r.sale_price || reg);
      const factor = 1 + val / 100;
      const newReg = adjustType === "percent" ? Math.max(1, Math.round(reg * factor)) : Math.max(1, Math.round(reg + val));
      const newSale = adjustType === "percent" ? Math.max(1, Math.min(newReg, Math.round(sale * factor))) : Math.max(1, Math.min(newReg, Math.round(sale + val)));
      return { ...r, regular_price: newReg, sale_price: newSale };
    });
    emitUpdatedRows(nextRows);
  };

  const resetToBasePrice = () => {
    emitUpdatedRows(
      rows.map((r) => ({
        ...r,
        regular_price: defaultReg,
        sale_price: defaultSale,
        is_active: true,
      }))
    );
  };

  const toggleSelectAll = () => {
    if (selectedKeys.length === rows.length) {
      setSelectedKeys([]);
    } else {
      setSelectedKeys(rows.map((r) => r.key));
    }
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-[#0891b2]" />
            <span>Size-Wise Pricing &amp; Variant Matrix ({rows.length} Variants)</span>
          </h4>
          <p className="text-[11px] text-slate-500">
            Configure independent Regular Price, Sale Price, Stock &amp; SKU per {hasColors ? "Color + Size" : "Size"}.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() => {
              setPricingMode("same");
              resetToBasePrice();
            }}
            className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
              pricingMode === "same" ? "bg-[#0891b2] text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Same Price All Sizes
          </button>
          <button
            type="button"
            onClick={() => setPricingMode("custom")}
            className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
              pricingMode === "custom" ? "bg-[#0891b2] text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Custom Price Each Size
          </button>
        </div>
      </div>

      {/* Bulk Toolbar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 bg-white p-3 rounded-xl border border-slate-200 text-xs">
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min="0"
            placeholder="Reg ₹"
            value={bulkRegPrice}
            onChange={(e) => setBulkRegPrice(e.target.value)}
            className="w-20 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono"
          />
          <input
            type="number"
            min="0"
            placeholder="Sale ₹"
            value={bulkSalePrice}
            onChange={(e) => setBulkSalePrice(e.target.value)}
            className="w-20 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono"
          />
          <button
            type="button"
            onClick={applyBulkPrice}
            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold text-[11px] cursor-pointer"
          >
            Bulk Price
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min="0"
            placeholder="Stock qty"
            value={bulkStock}
            onChange={(e) => setBulkStock(e.target.value)}
            className="w-24 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono"
          />
          <button
            type="button"
            onClick={applyBulkStock}
            className="px-2.5 py-1 bg-cyan-700 hover:bg-cyan-600 text-white rounded-lg font-bold text-[11px] cursor-pointer"
          >
            Bulk Stock
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={adjustType}
            onChange={(e) => setAdjustType(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-1.5 py-1 text-xs"
          >
            <option value="percent">% Adjust</option>
            <option value="fixed">₹ Adjust</option>
          </select>
          <input
            type="number"
            placeholder="+/-"
            value={adjustValue}
            onChange={(e) => setAdjustValue(e.target.value)}
            className="w-16 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono"
          />
          <button
            type="button"
            onClick={applyPriceAdjustment}
            className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-bold text-[11px] cursor-pointer"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={resetToBasePrice}
            title="Reset Size Pricing"
            className="p-1.5 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-lg border border-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Variant Matrix Table */}
      <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
            <tr>
              <th className="p-2 w-8">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selectedKeys.length === rows.length}
                  onChange={toggleSelectAll}
                />
              </th>
              {hasColors && <th className="p-2">Color</th>}
              <th className="p-2">Size</th>
              <th className="p-2">Regular (₹)</th>
              <th className="p-2">Sale Price (₹)</th>
              <th className="p-2">Stock</th>
              <th className="p-2">SKU</th>
              <th className="p-2 text-center">Enabled</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const invalidSale = Number(r.regular_price) > 0 && Number(r.sale_price) > Number(r.regular_price);
              return (
                <tr key={r.key} className={!r.is_active ? "bg-slate-50 opacity-60" : ""}>
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selectedKeys.includes(r.key)}
                      onChange={(e) =>
                        setSelectedKeys((prev) =>
                          e.target.checked ? [...prev, r.key] : prev.filter((k) => k !== r.key)
                        )
                      }
                    />
                  </td>
                  {hasColors && (
                    <td className="p-2 font-semibold text-slate-800 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/20"
                          style={{ backgroundColor: r.colorCode }}
                        />
                        {r.color}
                      </span>
                    </td>
                  )}
                  <td className="p-2 font-mono font-bold text-slate-900">{r.size}</td>
                  <td className="p-2">
                    <input
                      type="number"
                      min="0"
                      value={r.regular_price}
                      onChange={(e) => updateRow(r.key, { regular_price: e.target.value })}
                      className="w-24 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-mono text-xs"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      min="0"
                      value={r.sale_price}
                      onChange={(e) => updateRow(r.key, { sale_price: e.target.value })}
                      className={`w-24 bg-slate-50 border rounded-lg px-2 py-1 font-mono text-xs ${
                        invalidSale ? "border-red-500 bg-red-50 text-red-700" : "border-slate-300"
                      }`}
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      min="0"
                      value={r.stock}
                      onChange={(e) => updateRow(r.key, { stock: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      className="w-20 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-mono text-xs"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={r.sku}
                      onChange={(e) => updateRow(r.key, { sku: e.target.value })}
                      className="w-32 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 font-mono text-[11px]"
                    />
                  </td>
                  <td className="p-2 text-center">
                    <input
                      type="checkbox"
                      checked={r.is_active}
                      onChange={(e) => updateRow(r.key, { is_active: e.target.checked })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
