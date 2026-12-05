import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Upload,
  Image as ImageIcon,
  Trash2,
  RefreshCw,
  Star,
  ArrowLeft,
  ArrowRight,
  Plus,
  Layers,
  Tag,
  Package,
  Truck,
  Warehouse,
  Globe,
  Eye,
  Save,
  Send,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  IndianRupee,
  ShieldCheck,
  Boxes,
  Info,
} from "lucide-react";
import sellerApi from "./sellerApi";
import { useSellerAuth } from "./SellerAuthContext";
import { resolveImageUrl as getImageUrl } from "../utils/imageUrl";

const STEPS = [
  { id: "basic", label: "Product Info", icon: Tag, short: "Info" },
  { id: "images", label: "Images & Media", icon: ImageIcon, short: "Images" },
  { id: "variants", label: "Sizes & Variants", icon: Layers, short: "Variants" },
  { id: "pricing", label: "Pricing & Tax", icon: IndianRupee, short: "Pricing" },
  { id: "inventory", label: "Inventory & Hub", icon: Warehouse, short: "Inventory" },
  { id: "shipping", label: "Shipping & Package", icon: Truck, short: "Shipping" },
  { id: "storefront", label: "Storefront & SEO", icon: Globe, short: "Storefront" },
];

const CLOTHING_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Free Size"];
const GENERAL_SIZES = ["Standard", "Small", "Medium", "Large", "One Size"];

const CLOTHING_CATEGORY_KEYWORDS = [
  "saree",
  "kurti",
  "kurta",
  "lehenga",
  "suit",
  "dress",
  "ethnic",
  "blouse",
  "gown",
  "dupatta",
  "bottom",
  "top",
  "apparel",
  "clothing",
  "fashion",
  "wear",
  "sharara",
  "anarkali",
  "salwar",
];

const isClothingCategory = (categoryName = "") => {
  const low = String(categoryName).toLowerCase();
  if (!low) return true;
  return CLOTHING_CATEGORY_KEYWORDS.some((kw) => low.includes(kw));
};

const slugify = (text = "") =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const MAX_IMAGE_SLOTS = 5;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
const MAX_IMAGE_SIZE_BYTES = 15 * 1024 * 1024;

export default function SellerAddProduct({
  isOpen = true,
  editProductId = null,
  onClose = null,
  onSuccess = null,
}) {
  const navigate = useNavigate();
  const params = useParams();
  const { seller } = useSellerAuth();

  const resolvedProductId = editProductId || params.id || null;
  const isEditMode = Boolean(resolvedProductId);

  const [currentStep, setCurrentStep] = useState(0);
  const [loading, setLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewSize, setPreviewSize] = useState("");
  const [previewColor, setPreviewColor] = useState("");
  const [previewImgIdx, setPreviewImgIdx] = useState(0);

  // Dropdown data
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  // Warehouse resolution state
  const [warehouseInfo, setWarehouseInfo] = useState(null);
  const [warehouseLoading, setWarehouseLoading] = useState(false);

  // Form fields
  const [form, setForm] = useState({
    name: "",
    category: "",
    sub_category: "",
    sub_categories: [],
    brand: seller?.shop_name || "Nari Pehnawa",
    product_type: "",
    sku: "",
    tags: "",
    description: "",
    highlights: ["100% Genuine Quality", "Securely Packed for Dispatch"],
    // Specifications
    fabric: "",
    pattern: "",
    sleeve_type: "",
    fit_type: "",
    occasion: "Festive & Party",
    wash_care: "Dry Clean Recommended",
    country_of_origin: "India",
    material_spec: "",
    dimensions_spec: "",
    warranty_spec: "",
    custom_specs: [],
    // Pricing & Tax
    nari_pehnawa_price: "",
    selling_price: "",
    original_price: "",
    discount: 0,
    gst_rate: 5,
    hsn_code: "",
    tax_category: "GST 5%",
    delivery_charge: 50,
    rto_charge: 35,
    handling_fee: 10,
    additional_charges: 0,
    // Inventory & Warehouse
    stock_quantity: 10,
    low_stock_threshold: 5,
    reserved_stock: 0,
    dispatch_location: seller?.city || "",
    pickup_location: seller?.pickup_location || "",
    // Shipping
    weight_grams: 450,
    length_cm: 30,
    width_cm: 24,
    height_cm: 6,
    shipping_category: "Standard",
    // Storefront & SEO
    storefront_title: "",
    short_description: "",
    seo_title: "",
    seo_description: "",
    seo_slug: "",
    seo_keywords: "",
    approval_status: "pending",
  });

  // Images (up to 5 cards, index 0 = main image unless mainImageIndex is set)
  const [imageSlots, setImageSlots] = useState(Array(MAX_IMAGE_SLOTS).fill(null));
  const [mainImageIndex, setMainImageIndex] = useState(0);
  const [uploadingSlots, setUploadingSlots] = useState({});
  const [bulkUploading, setBulkUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const slotInputRefs = useRef([]);
  const bulkInputRef = useRef(null);

  // Sizes & Variants
  const [selectedSizes, setSelectedSizes] = useState(["S", "M", "L", "XL"]);
  const [customSizeInput, setCustomSizeInput] = useState("");
  const [selectedColors, setSelectedColors] = useState([]);
  const [customColorInput, setCustomColorInput] = useState("");
  const [selectedMaterials, setSelectedMaterials] = useState([]);
  const [customMaterialInput, setCustomMaterialInput] = useState("");
  const [variants, setVariants] = useState([]);
  const [selectedVariantIds, setSelectedVariantIds] = useState([]);

  // Bulk variant inputs
  const [bulkNariPrice, setBulkNariPrice] = useState("");
  const [bulkSellingPrice, setBulkSellingPrice] = useState("");
  const [bulkStock, setBulkStock] = useState("");

  // Load categories, brands, warehouse, and existing product (if edit mode)
  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const loadInitialData = async () => {
      try {
        const [catRes, brandRes] = await Promise.all([
          sellerApi.getCategories().catch(() => ({ categories: [] })),
          sellerApi.getBrands().catch(() => ({ brands: [] })),
        ]);
        if (!active) return;
        setCategories(catRes.categories || catRes || []);
        setBrands(brandRes.brands || brandRes || []);

        if (isEditMode && resolvedProductId) {
          setLoading(true);
          const p = await sellerApi.getProduct(resolvedProductId);
          if (!active) return;

          const imgs = Array.isArray(p.images) && p.images.length > 0
            ? p.images
            : p.image
            ? [p.image]
            : [];
          const slots = Array(MAX_IMAGE_SLOTS).fill(null);
          imgs.slice(0, MAX_IMAGE_SLOTS).forEach((url, i) => {
            slots[i] = url;
          });
          setImageSlots(slots);
          const mainIdx = p.image ? Math.max(0, imgs.indexOf(p.image)) : 0;
          setMainImageIndex(mainIdx < MAX_IMAGE_SLOTS ? mainIdx : 0);

          const npPrice = p.nari_pehnawa_price ?? p.seller_price ?? "";
          const spPrice = p.selling_price ?? p.price ?? "";
          const mrpVal = p.original_price ?? "";

          setForm({
            name: p.name || "",
            category: p.category || "",
            sub_category: p.sub_category || "",
            sub_categories: Array.isArray(p.sub_categories) ? p.sub_categories : [],
            brand: p.brand || seller?.shop_name || "Nari Pehnawa",
            product_type: p.product_type || "",
            sku: p.sku || "",
            tags: Array.isArray(p.tags) ? p.tags.join(", ") : p.tags || "",
            description: p.description || "",
            highlights: Array.isArray(p.highlights) && p.highlights.length > 0 ? p.highlights : [""],
            fabric: p.fabric || p.specifications?.fabric || "",
            pattern: p.pattern || p.specifications?.pattern || "",
            sleeve_type: p.sleeve_type || p.specifications?.sleeve_type || "",
            fit_type: p.fit_type || p.specifications?.fit_type || "",
            occasion: p.occasion || "Festive & Party",
            wash_care: p.wash_care || "Dry Clean Recommended",
            country_of_origin: p.country_of_origin || "India",
            material_spec: p.specifications?.material || "",
            dimensions_spec: p.specifications?.dimensions || "",
            warranty_spec: p.specifications?.warranty || "",
            custom_specs: Array.isArray(p.specifications?.custom) ? p.specifications.custom : [],
            nari_pehnawa_price: npPrice,
            selling_price: spPrice,
            original_price: mrpVal,
            discount: p.discount || 0,
            gst_rate: p.gst_rate ?? 5,
            hsn_code: p.hsn_code || "",
            tax_category: p.tax_category || `GST ${p.gst_rate ?? 5}%`,
            delivery_charge: p.delivery_charge ?? 50,
            rto_charge: p.rto_charge ?? 35,
            handling_fee: p.handling_fee ?? 10,
            additional_charges: p.additional_charges ?? 0,
            stock_quantity: p.stock_quantity ?? p.stock ?? 0,
            low_stock_threshold: p.low_stock_threshold ?? 5,
            reserved_stock: p.reserved_stock ?? 0,
            dispatch_location: p.dispatch_location || seller?.city || "",
            pickup_location: p.pickup_location || seller?.pickup_location || "",
            weight_grams: p.weight_grams ?? 450,
            length_cm: p.length_cm ?? 30,
            width_cm: p.width_cm ?? 24,
            height_cm: p.height_cm ?? 6,
            shipping_category: p.shipping_category || "Standard",
            storefront_title: p.storefront_title || p.name || "",
            short_description: p.short_description || "",
            seo_title: p.seo_title || p.name || "",
            seo_description: p.seo_description || "",
            seo_slug: p.seo_slug || slugify(p.name || ""),
            seo_keywords: p.seo_keywords || "",
            approval_status: p.approval_status || "pending",
          });

          // Restore variants / sizes
          if (Array.isArray(p.variants) && p.variants.length > 0) {
            setVariants(p.variants);
            const szs = [...new Set(p.variants.map((v) => v.size).filter(Boolean))];
            const cols = [...new Set(p.variants.map((v) => v.color).filter(Boolean))];
            const mats = [...new Set(p.variants.map((v) => v.material).filter(Boolean))];
            setSelectedSizes(szs.length > 0 ? szs : ["Free Size"]);
            setSelectedColors(cols);
            setSelectedMaterials(mats);
          } else {
            const szList = Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes : ["Free Size"];
            setSelectedSizes(szList);
            const ss = p.size_stock || {};
            const spMap = p.size_pricing || {};
            const generated = szList.map((sz, idx) => ({
              id: `var-${idx + 1}`,
              size: sz,
              color: null,
              material: null,
              sku: spMap[sz]?.sku || `${p.sku || "NP"}-${sz}`,
              nari_pehnawa_price: spMap[sz]?.nari_pehnawa_price ?? (Number(npPrice) || 0),
              selling_price: spMap[sz]?.selling_price ?? (Number(spPrice) || 0),
              mrp: spMap[sz]?.mrp ?? (Number(mrpVal) || ""),
              stock: spMap[sz]?.stock ?? ss[sz] ?? 10,
            }));
            setVariants(generated);
          }

          if (p.assigned_warehouse) {
            setWarehouseInfo(p.assigned_warehouse);
          }
        }
      } catch (err) {
        if (active) setErrorMsg(err.message || "Failed to load product data.");
      } finally {
        if (active) setLoading(false);
      }
    };

    loadInitialData();
    return () => {
      active = false;
    };
  }, [isOpen, isEditMode, resolvedProductId, seller]);

  // Auto-resolve warehouse when dispatch/pickup location changes
  const resolveWarehouse = useCallback(async (dispatchLoc, pickupLoc) => {
    setWarehouseLoading(true);
    try {
      const res = await sellerApi.matchWarehouse(dispatchLoc, pickupLoc);
      setWarehouseInfo(res);
    } catch {
      // ignore transient error
    } finally {
      setWarehouseLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      resolveWarehouse(form.dispatch_location, form.pickup_location);
    }, 350);
    return () => clearTimeout(timer);
  }, [form.dispatch_location, form.pickup_location, isOpen, resolveWarehouse]);

  // Category-aware helpers
  const clothingMode = useMemo(() => isClothingCategory(form.category), [form.category]);
  const presetSizes = clothingMode ? CLOTHING_SIZES : GENERAL_SIZES;

  const selectedCategoryObj = useMemo(
    () => categories.find((c) => (c.name || c) === form.category),
    [categories, form.category]
  );

  const availableSubcategories = useMemo(() => {
    if (!selectedCategoryObj || typeof selectedCategoryObj === "string") return [];
    return selectedCategoryObj.sub_categories || selectedCategoryObj.subcategories || [];
  }, [selectedCategoryObj]);

  // Keep variants matrix synchronized when sizes/colors/materials change (without losing edited prices/stocks!)
  const syncVariantsGrid = useCallback(
    (sizesArr, colorsArr, materialsArr) => {
      const effSizes = sizesArr.length > 0 ? sizesArr : ["Free Size"];
      const effColors = colorsArr.length > 0 ? colorsArr : [null];
      const effMaterials = materialsArr.length > 0 ? materialsArr : [null];

      const defaultNari = Number(form.nari_pehnawa_price) || 0;
      const defaultSelling =
        Number(form.selling_price) ||
        (defaultNari > 0
          ? Math.round(
              defaultNari +
                Number(form.delivery_charge || 0) +
                Number(form.rto_charge || 0) +
                Number(form.handling_fee || 0) +
                Number(form.additional_charges || 0)
            )
          : 0);
      const defaultMrp = form.original_price ? Number(form.original_price) : "";
      const baseSku = form.sku || `NP-${slugify(form.name || "ITEM").slice(0, 5).toUpperCase() || "SKU"}`;

      setVariants((prev) => {
        const next = [];
        let counter = 1;
        for (const col of effColors) {
          for (const mat of effMaterials) {
            for (const sz of effSizes) {
              const existing = prev.find(
                (v) =>
                  v.size === sz &&
                  (v.color || null) === (col || null) &&
                  (v.material || null) === (mat || null)
              );
              if (existing) {
                next.push(existing);
              } else {
                const parts = [baseSku, sz.replace(/\s+/g, "").toUpperCase()];
                if (col) parts.push(col.slice(0, 3).toUpperCase());
                if (mat) parts.push(mat.slice(0, 3).toUpperCase());
                next.push({
                  id: `var-${Date.now()}-${counter++}`,
                  size: sz,
                  color: col,
                  material: mat,
                  sku: parts.join("-"),
                  nari_pehnawa_price: defaultNari,
                  selling_price: defaultSelling,
                  mrp: defaultMrp,
                  stock: 10,
                });
              }
            }
          }
        }
        return next;
      });
    },
    [
      form.nari_pehnawa_price,
      form.selling_price,
      form.delivery_charge,
      form.rto_charge,
      form.handling_fee,
      form.additional_charges,
      form.original_price,
      form.sku,
      form.name,
    ]
  );

  // Initialize default variants on mount for new product
  useEffect(() => {
    if (!isEditMode && variants.length === 0) {
      syncVariantsGrid(selectedSizes, selectedColors, selectedMaterials);
    }
  }, [isEditMode, variants.length, selectedSizes, selectedColors, selectedMaterials, syncVariantsGrid]);

  // Aggregate stock from variants
  const aggregateStock = useMemo(() => {
    if (variants.length > 0) {
      return variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
    }
    return Math.max(0, Number(form.stock_quantity) || 0);
  }, [variants, form.stock_quantity]);

  // Size-wise aggregate stock
  const sizeWiseSummary = useMemo(() => {
    const map = {};
    for (const v of variants) {
      map[v.size] = (map[v.size] || 0) + Math.max(0, Number(v.stock) || 0);
    }
    return map;
  }, [variants]);

  // Pricing calculations
  const applicableTax = useMemo(() => {
    const sp = Number(form.selling_price) || 0;
    const gst = Number(form.gst_rate) || 0;
    if (sp <= 0 || gst <= 0) return 0;
    return Number(((sp * gst) / (100 + gst)).toFixed(2));
  }, [form.selling_price, form.gst_rate]);

  const computedDiscount = useMemo(() => {
    const sp = Number(form.selling_price) || 0;
    const mrp = Number(form.original_price) || 0;
    if (sp > 0 && mrp > sp) {
      return Math.round(((mrp - sp) / mrp) * 100);
    }
    return Number(form.discount) || 0;
  }, [form.selling_price, form.original_price, form.discount]);

  // Handlers
  const handleFieldChange = (field, value) => {
    setForm((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === "name") {
        if (!prev.seo_slug || prev.seo_slug === slugify(prev.name)) {
          updated.seo_slug = slugify(value);
        }
        if (!prev.storefront_title || prev.storefront_title === prev.name) {
          updated.storefront_title = value;
        }
        if (!prev.seo_title || prev.seo_title === prev.name) {
          updated.seo_title = value;
        }
      }
      if (field === "gst_rate") {
        updated.tax_category = `GST ${value}%`;
      }
      return updated;
    });
  };

  const handleGenerateSKU = () => {
    const prefix = slugify(form.name || "NARI").slice(0, 4).toUpperCase() || "NARI";
    const rand = Math.floor(1000 + Math.random() * 9000);
    handleFieldChange("sku", `NP-${prefix}-${rand}`);
  };

  // Size / Color / Material toggles
  const toggleSize = (sz) => {
    const exists = selectedSizes.includes(sz);
    const next = exists ? selectedSizes.filter((s) => s !== sz) : [...selectedSizes, sz];
    setSelectedSizes(next);
    syncVariantsGrid(next, selectedColors, selectedMaterials);
  };

  const addCustomSize = () => {
    const clean = customSizeInput.trim();
    if (!clean) return;
    if (!selectedSizes.includes(clean)) {
      const next = [...selectedSizes, clean];
      setSelectedSizes(next);
      syncVariantsGrid(next, selectedColors, selectedMaterials);
    }
    setCustomSizeInput("");
  };

  const addColor = () => {
    const clean = customColorInput.trim();
    if (!clean) return;
    if (!selectedColors.includes(clean)) {
      const next = [...selectedColors, clean];
      setSelectedColors(next);
      syncVariantsGrid(selectedSizes, next, selectedMaterials);
    }
    setCustomColorInput("");
  };

  const removeColor = (col) => {
    const next = selectedColors.filter((c) => c !== col);
    setSelectedColors(next);
    syncVariantsGrid(selectedSizes, next, selectedMaterials);
  };

  const addMaterial = () => {
    const clean = customMaterialInput.trim();
    if (!clean) return;
    if (!selectedMaterials.includes(clean)) {
      const next = [...selectedMaterials, clean];
      setSelectedMaterials(next);
      syncVariantsGrid(selectedSizes, selectedColors, next);
    }
    setCustomMaterialInput("");
  };

  const removeMaterial = (mat) => {
    const next = selectedMaterials.filter((m) => m !== mat);
    setSelectedMaterials(next);
    syncVariantsGrid(selectedSizes, selectedColors, next);
  };

  const updateVariantField = (id, field, value) => {
    setVariants((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value } : v))
    );
  };

  const removeVariant = (id) => {
    setVariants((prev) => prev.filter((v) => v.id !== id));
    setSelectedVariantIds((prev) => prev.filter((x) => x !== id));
  };

  const applyBulkToVariants = () => {
    const targetIds =
      selectedVariantIds.length > 0 ? new Set(selectedVariantIds) : null;
    setVariants((prev) =>
      prev.map((v) => {
        if (targetIds && !targetIds.has(v.id)) return v;
        return {
          ...v,
          nari_pehnawa_price:
            bulkNariPrice !== "" ? Number(bulkNariPrice) : v.nari_pehnawa_price,
          selling_price:
            bulkSellingPrice !== "" ? Number(bulkSellingPrice) : v.selling_price,
          stock: bulkStock !== "" ? Math.max(0, parseInt(bulkStock, 10) || 0) : v.stock,
        };
      })
    );
  };

  // Image validation & upload
  const validateImageFile = (file) => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return `Unsupported format (${file.name}). Use JPG, PNG, WebP, GIF, or AVIF.`;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return `File too large (${file.name}). Max size is 15 MB.`;
    }
    return null;
  };

  const uploadSingleSlot = async (slotIdx, file) => {
    const err = validateImageFile(file);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg("");
    setUploadingSlots((prev) => ({ ...prev, [slotIdx]: 30 }));
    try {
      const res = await sellerApi.uploadImage(file);
      const url = res.url || res.image_url || res.path;
      setImageSlots((prev) => {
        const next = [...prev];
        next[slotIdx] = url;
        return next;
      });
      setUploadingSlots((prev) => ({ ...prev, [slotIdx]: 100 }));
      setTimeout(() => {
        setUploadingSlots((prev) => {
          const copy = { ...prev };
          delete copy[slotIdx];
          return copy;
        });
      }, 400);
    } catch (uploadErr) {
      setErrorMsg(uploadErr.message || "Image upload failed.");
      setUploadingSlots((prev) => {
        const copy = { ...prev };
        delete copy[slotIdx];
        return copy;
      });
    }
  };

  const uploadMultipleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    for (const f of files) {
      const err = validateImageFile(f);
      if (err) {
        setErrorMsg(err);
        return;
      }
    }

    const emptyIndices = imageSlots
      .map((val, idx) => (val ? -1 : idx))
      .filter((idx) => idx !== -1);
    const filesToUpload = files.slice(0, emptyIndices.length || MAX_IMAGE_SLOTS);

    setErrorMsg("");
    setBulkUploading(true);
    try {
      const res = await sellerApi.uploadImages(filesToUpload);
      const urls = res.urls || (res.url ? [res.url] : []);
      setImageSlots((prev) => {
        const next = [...prev];
        let uIdx = 0;
        for (let i = 0; i < MAX_IMAGE_SLOTS && uIdx < urls.length; i++) {
          if (!next[i]) {
            next[i] = urls[uIdx++];
          }
        }
        // If all slots were full, overwrite from slot 0
        for (let i = 0; i < MAX_IMAGE_SLOTS && uIdx < urls.length; i++) {
          next[i] = urls[uIdx++];
        }
        return next;
      });
    } catch (uploadErr) {
      // Fallback per-file upload
      try {
        const uploaded = [];
        for (const f of filesToUpload) {
          const r = await sellerApi.uploadImage(f);
          if (r.url) uploaded.push(r.url);
        }
        setImageSlots((prev) => {
          const next = [...prev];
          let uIdx = 0;
          for (let i = 0; i < MAX_IMAGE_SLOTS && uIdx < uploaded.length; i++) {
            if (!next[i]) next[i] = uploaded[uIdx++];
          }
          return next;
        });
      } catch {
        setErrorMsg(uploadErr.message || "Bulk image upload failed.");
      }
    } finally {
      setBulkUploading(false);
    }
  };

  const removeImageSlot = (idx) => {
    setImageSlots((prev) => {
      const next = [...prev];
      next[idx] = null;
      return next;
    });
    if (mainImageIndex === idx) {
      const firstValid = imageSlots.findIndex((u, i) => i !== idx && Boolean(u));
      setMainImageIndex(firstValid >= 0 ? firstValid : 0);
    }
  };

  const moveImageSlot = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= MAX_IMAGE_SLOTS) return;
    setImageSlots((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
    if (mainImageIndex === idx) setMainImageIndex(target);
    else if (mainImageIndex === target) setMainImageIndex(idx);
  };

  const validImages = useMemo(() => {
    const main = imageSlots[mainImageIndex];
    const others = imageSlots.filter((u, idx) => Boolean(u) && idx !== mainImageIndex);
    return main ? [main, ...others] : others;
  }, [imageSlots, mainImageIndex]);

  // Validation
  const validateForSubmit = (asDraft) => {
    if (!form.name.trim() || form.name.trim().length < 2) {
      setCurrentStep(0);
      return "Please enter a valid Product Name (at least 2 characters).";
    }
    if (!form.category.trim()) {
      setCurrentStep(0);
      return "Please select a Product Category.";
    }
    if (!asDraft) {
      if (validImages.length === 0) {
        setCurrentStep(1);
        return "Please upload at least 1 product image before submitting for approval.";
      }
      if (variants.length > 0) {
        for (const v of variants) {
          const np = Number(v.nari_pehnawa_price);
          const sp = Number(v.selling_price);
          const st = Number(v.stock);
          if (Number.isNaN(np) || np < 0) {
            setCurrentStep(2);
            return `Invalid Nari Pahanwa Price for variant ${v.color ? `${v.color} - ` : ""}${v.size}.`;
          }
          if (Number.isNaN(sp) || sp <= 0) {
            setCurrentStep(2);
            return `Selling Price must be greater than 0 for variant ${v.color ? `${v.color} - ` : ""}${v.size}.`;
          }
          if (Number.isNaN(st) || st < 0) {
            setCurrentStep(2);
            return `Stock cannot be negative for variant ${v.color ? `${v.color} - ` : ""}${v.size}.`;
          }
        }
      } else {
        if (!form.selling_price || Number(form.selling_price) <= 0) {
          setCurrentStep(3);
          return "Please enter a valid Selling Price (> ₹0).";
        }
      }
    }
    return null;
  };

  const handleClose = () => {
    if (onClose) onClose();
    else navigate("/seller/products");
  };

  const handleSave = async (asDraft = false) => {
    if (submitting) return;
    const validationErr = validateForSubmit(asDraft);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setSubmitting(true);

    try {
      const cleanHighlights = form.highlights.map((h) => h.trim()).filter(Boolean);
      const cleanTags = String(form.tags || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const minSelling =
        variants.length > 0
          ? Math.min(...variants.map((v) => Number(v.selling_price) || 0).filter((p) => p > 0), Number(form.selling_price) || 999999)
          : Number(form.selling_price) || 0;
      const baseSelling = Number(form.selling_price) > 0 ? Number(form.selling_price) : minSelling;
      const baseNari =
        form.nari_pehnawa_price !== "" && form.nari_pehnawa_price !== null
          ? Number(form.nari_pehnawa_price)
          : variants.length > 0
          ? Number(variants[0].nari_pehnawa_price || 0)
          : 0;

      const sizePricingPayload = {};
      for (const v of variants) {
        if (!sizePricingPayload[v.size]) {
          sizePricingPayload[v.size] = {
            nari_pehnawa_price: Number(v.nari_pehnawa_price) || baseNari,
            selling_price: Number(v.selling_price) || baseSelling,
            mrp: v.mrp ? Number(v.mrp) : form.original_price ? Number(form.original_price) : null,
            stock: Number(v.stock) || 0,
            sku: v.sku,
          };
        } else {
          sizePricingPayload[v.size].stock += Number(v.stock) || 0;
        }
      }

      const payload = {
        name: form.name.trim(),
        storefront_title: (form.storefront_title || form.name).trim(),
        category: form.category.trim(),
        sub_category: form.sub_category,
        sub_categories: form.sub_categories,
        brand: form.brand.trim() || seller?.shop_name || "Nari Pehnawa",
        product_type: form.product_type || form.category,
        sku: form.sku.trim() || undefined,
        tags: cleanTags,
        short_description: form.short_description.trim(),
        description: form.description,
        highlights: cleanHighlights,
        specifications: {
          fabric: form.fabric,
          pattern: form.pattern,
          sleeve_type: form.sleeve_type,
          fit_type: form.fit_type,
          material: form.material_spec,
          dimensions: form.dimensions_spec,
          warranty: form.warranty_spec,
          custom: form.custom_specs,
        },
        fabric: form.fabric || undefined,
        pattern: form.pattern || undefined,
        sleeve_type: form.sleeve_type || undefined,
        fit_type: form.fit_type || undefined,
        occasion: form.occasion || undefined,
        wash_care: form.wash_care || undefined,
        country_of_origin: form.country_of_origin || "India",
        image: validImages[0] || "/placeholder.png",
        images: validImages,
        nari_pehnawa_price: baseNari,
        seller_price: baseNari,
        selling_price: baseSelling > 0 ? baseSelling : 594,
        price: baseSelling > 0 ? baseSelling : 594,
        original_price: form.original_price ? Number(form.original_price) : undefined,
        discount: computedDiscount,
        gst_rate: Number(form.gst_rate) || 0,
        hsn_code: form.hsn_code || undefined,
        tax_category: form.tax_category,
        delivery_charge: Number(form.delivery_charge) || 0,
        rto_charge: Number(form.rto_charge) || 0,
        handling_fee: Number(form.handling_fee) || 0,
        additional_charges: Number(form.additional_charges) || 0,
        sizes: selectedSizes.length > 0 ? selectedSizes : ["Free Size"],
        size_stock: sizeWiseSummary,
        size_pricing: sizePricingPayload,
        variants: variants.map((v) => ({
          id: v.id,
          size: v.size,
          color: v.color || null,
          material: v.material || null,
          sku: v.sku,
          nari_pehnawa_price: Number(v.nari_pehnawa_price) || 0,
          selling_price: Number(v.selling_price) || baseSelling,
          mrp: v.mrp ? Number(v.mrp) : null,
          stock: Math.max(0, Number(v.stock) || 0),
        })),
        colors: selectedColors,
        stock: aggregateStock,
        stock_quantity: aggregateStock,
        low_stock_threshold: Number(form.low_stock_threshold) || 5,
        weight_grams: form.weight_grams ? Number(form.weight_grams) : undefined,
        length_cm: form.length_cm ? Number(form.length_cm) : undefined,
        width_cm: form.width_cm ? Number(form.width_cm) : undefined,
        height_cm: form.height_cm ? Number(form.height_cm) : undefined,
        shipping_category: form.shipping_category,
        dispatch_location: form.dispatch_location,
        pickup_location: form.pickup_location,
        seo_title: form.seo_title || form.name.trim(),
        seo_description: form.seo_description,
        seo_slug: form.seo_slug || slugify(form.name),
        seo_keywords: form.seo_keywords,
        save_as_draft: asDraft,
        approval_status: asDraft ? "draft" : "pending",
      };

      const res = isEditMode
        ? await sellerApi.updateProduct(resolvedProductId, payload)
        : await sellerApi.createProduct(payload);

      setSuccessMsg(
        res.message ||
          (asDraft
            ? "Product saved as draft!"
            : "Product submitted for Admin approval!")
      );

      if (onSuccess) {
        setTimeout(() => {
          onSuccess(res.product);
        }, 700);
      } else {
        setTimeout(() => {
          navigate("/seller/products");
        }, 900);
      }
    } catch (err) {
      setErrorMsg(err.message || "Failed to save product.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const activePreviewVariant =
    variants.find(
      (v) =>
        (!previewSize || v.size === previewSize) &&
        (!previewColor || v.color === previewColor)
    ) || variants[0];

  const previewSellingPrice =
    activePreviewVariant?.selling_price || Number(form.selling_price) || 0;
  const previewMrp =
    activePreviewVariant?.mrp || Number(form.original_price) || Math.round(previewSellingPrice * 1.35);
  const previewStock =
    activePreviewVariant?.stock ?? aggregateStock;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4">
      <div className="bg-white w-full h-full sm:h-[92vh] sm:max-w-6xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 bg-[#0a1a2f] text-white border-b border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#b89146]/20 border border-[#b89146]/40 flex items-center justify-center flex-shrink-0">
              <Package className="w-5 h-5 text-[#e6c786]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                {isEditMode ? "Edit Seller Product" : "Add New Product"}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Seller Catalog • {seller?.shop_name || "Your Store"} •{" "}
                <span className="text-[#e6c786]">
                  {isEditMode ? `Status: ${form.approval_status?.toUpperCase()}` : "New Listing"}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Navigation Bar */}
        <div className="bg-slate-50 border-b border-slate-200 px-3 sm:px-6 py-2.5 flex items-center gap-1.5 overflow-x-auto flex-shrink-0">
          {STEPS.map((st, idx) => {
            const Icon = st.icon;
            const isActive = idx === currentStep;
            const isPast = idx < currentStep;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setCurrentStep(idx)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex-shrink-0 ${
                  isActive
                    ? "bg-[#0a1a2f] text-white shadow-xs"
                    : isPast
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{st.label}</span>
                <span className="md:hidden">{st.short}</span>
              </button>
            );
          })}
        </div>

        {/* Alerts */}
        {(errorMsg || successMsg) && (
          <div className="px-4 sm:px-6 pt-3 flex-shrink-0">
            {errorMsg && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-medium">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-white">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500">
              <RefreshCw className="w-8 h-8 animate-spin text-[#b89146] mb-3" />
              <p className="text-sm font-medium">Loading product details...</p>
            </div>
          ) : (
            <>
              {/* STEP 1: PRODUCT INFORMATION */}
              {currentStep === 0 && (
                <div className="space-y-6 max-w-4xl mx-auto">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Product Information & Specifications</h3>
                    <p className="text-xs text-slate-500">
                      Core product details and category-specific attributes.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Product Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={form.name}
                        onChange={(e) => handleFieldChange("name", e.target.value)}
                        placeholder="e.g., Royal Banarasi Silk Saree with Zari Border"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] focus:border-[#b89146] outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Category <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={form.category}
                        onChange={(e) => handleFieldChange("category", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-[#b89146] outline-none"
                      >
                        <option value="">Select Category</option>
                        {categories.map((c, idx) => {
                          const name = typeof c === "string" ? c : c.name;
                          return (
                            <option key={c.id || idx} value={name}>
                              {name}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Subcategory
                      </label>
                      {availableSubcategories.length > 0 ? (
                        <select
                          value={form.sub_category}
                          onChange={(e) => {
                            handleFieldChange("sub_category", e.target.value);
                            handleFieldChange(
                              "sub_categories",
                              e.target.value ? [e.target.value] : []
                            );
                          }}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-[#b89146] outline-none"
                        >
                          <option value="">Select Subcategory</option>
                          {availableSubcategories.map((sc, i) => (
                            <option key={i} value={sc}>
                              {sc}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={form.sub_category}
                          onChange={(e) => handleFieldChange("sub_category", e.target.value)}
                          placeholder="e.g., Festive Kurtis, Bridal Lehenga"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Brand Name
                      </label>
                      <input
                        type="text"
                        list="seller-brands-list"
                        value={form.brand}
                        onChange={(e) => handleFieldChange("brand", e.target.value)}
                        placeholder="Brand or Store Name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                      <datalist id="seller-brands-list">
                        {brands.map((b, i) => (
                          <option key={i} value={typeof b === "string" ? b : b.name} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Product SKU
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={form.sku}
                          onChange={(e) => handleFieldChange("sku", e.target.value)}
                          placeholder="Auto-generated if empty"
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:ring-2 focus:ring-[#b89146] outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleGenerateSKU}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                        >
                          Generate
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Product Type
                      </label>
                      <input
                        type="text"
                        value={form.product_type}
                        onChange={(e) => handleFieldChange("product_type", e.target.value)}
                        placeholder="e.g., Unstitched Suit, Ready-to-Wear, Accessory"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Product Tags (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={form.tags}
                        onChange={(e) => handleFieldChange("tags", e.target.value)}
                        placeholder="e.g., festive, silk, wedding, bestseller"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Product Description
                      </label>
                      <textarea
                        rows={4}
                        value={form.description}
                        onChange={(e) => handleFieldChange("description", e.target.value)}
                        placeholder="Describe fabric, craftsmanship, styling, and care..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                    </div>
                  </div>

                  {/* Product Highlights */}
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Product Highlights
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleFieldChange("highlights", [...form.highlights, ""])
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#0891b2] hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Highlight
                      </button>
                    </div>
                    <div className="space-y-2">
                      {form.highlights.map((hl, idx) => (
                        <div key={idx} className="flex gap-2">
                          <input
                            type="text"
                            value={hl}
                            onChange={(e) => {
                              const next = [...form.highlights];
                              next[idx] = e.target.value;
                              handleFieldChange("highlights", next);
                            }}
                            placeholder={`Highlight #${idx + 1}`}
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleFieldChange(
                                "highlights",
                                form.highlights.filter((_, i) => i !== idx)
                              )
                            }
                            className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Category-aware Specifications */}
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Product Specifications ({clothingMode ? "Apparel / Fashion" : "General / Lifestyle"})
                      </span>
                    </div>
                    {clothingMode ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Fabric</label>
                          <input
                            type="text"
                            value={form.fabric}
                            onChange={(e) => handleFieldChange("fabric", e.target.value)}
                            placeholder="e.g., Pure Silk, Cotton"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Pattern / Work</label>
                          <input
                            type="text"
                            value={form.pattern}
                            onChange={(e) => handleFieldChange("pattern", e.target.value)}
                            placeholder="e.g., Embroidered, Zari"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Sleeve Type</label>
                          <input
                            type="text"
                            value={form.sleeve_type}
                            onChange={(e) => handleFieldChange("sleeve_type", e.target.value)}
                            placeholder="e.g., 3/4 Sleeve, Sleeveless"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Fit Type</label>
                          <input
                            type="text"
                            value={form.fit_type}
                            onChange={(e) => handleFieldChange("fit_type", e.target.value)}
                            placeholder="e.g., Regular, Flared"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Occasion</label>
                          <input
                            type="text"
                            value={form.occasion}
                            onChange={(e) => handleFieldChange("occasion", e.target.value)}
                            placeholder="e.g., Festive & Party"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Wash Care</label>
                          <input
                            type="text"
                            value={form.wash_care}
                            onChange={(e) => handleFieldChange("wash_care", e.target.value)}
                            placeholder="e.g., Dry Clean Recommended"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Material</label>
                          <input
                            type="text"
                            value={form.material_spec}
                            onChange={(e) => handleFieldChange("material_spec", e.target.value)}
                            placeholder="e.g., Brass, Wood, Ceramic"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Dimensions</label>
                          <input
                            type="text"
                            value={form.dimensions_spec}
                            onChange={(e) => handleFieldChange("dimensions_spec", e.target.value)}
                            placeholder="e.g., 15 x 10 x 5 cm"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Warranty / Origin</label>
                          <input
                            type="text"
                            value={form.warranty_spec}
                            onChange={(e) => handleFieldChange("warranty_spec", e.target.value)}
                            placeholder="e.g., Made in India"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: MULTIPLE IMAGE UPLOAD */}
              {currentStep === 1 && (
                <div className="space-y-6 max-w-5xl mx-auto">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">Product Images & Media Gallery</h3>
                      <p className="text-xs text-slate-500">
                        Upload up to 5 images. Click any card to upload immediately, or drag & drop multiple images at once.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={bulkInputRef}
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                        className="hidden"
                        onChange={(e) => {
                          uploadMultipleFiles(e.target.files);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={bulkUploading}
                        onClick={() => bulkInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0a1a2f] text-white text-xs font-bold hover:bg-slate-800 transition disabled:opacity-50"
                      >
                        <Upload className="w-4 h-4 text-[#e6c786]" />
                        {bulkUploading ? "Uploading..." : "Select Multiple Images"}
                      </button>
                    </div>
                  </div>

                  {/* Drag & Drop Zone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      uploadMultipleFiles(e.dataTransfer.files);
                    }}
                    className={`border-2 border-dashed rounded-2xl p-4 text-center transition ${
                      isDragging
                        ? "border-[#b89146] bg-amber-50/60"
                        : "border-slate-300 bg-slate-50/70"
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-600">
                      Drag & drop up to 5 product images here (JPG, PNG, WebP, GIF, AVIF • Max 15 MB each)
                    </p>
                  </div>

                  {/* 5 Individual Upload Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {imageSlots.map((url, idx) => {
                      const isMain = mainImageIndex === idx && Boolean(url);
                      const progress = uploadingSlots[idx];
                      return (
                        <div
                          key={idx}
                          className={`relative rounded-2xl border-2 overflow-hidden flex flex-col bg-white transition ${
                            isMain
                              ? "border-[#b89146] ring-2 ring-[#b89146]/25"
                              : url
                              ? "border-slate-200"
                              : "border-dashed border-slate-300 hover:border-[#b89146]"
                          }`}
                        >
                          <input
                            ref={(el) => {
                              slotInputRefs.current[idx] = el;
                            }}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files?.[0]) {
                                uploadSingleSlot(idx, e.target.files[0]);
                              }
                              e.target.value = "";
                            }}
                          />

                          {/* Card Preview / Click-to-Upload */}
                          <div
                            onClick={() => slotInputRefs.current[idx]?.click()}
                            className="aspect-[3/4] bg-slate-50 relative cursor-pointer group flex items-center justify-center overflow-hidden"
                          >
                            {url ? (
                              <>
                                <img
                                  src={getImageUrl(url)}
                                  alt={`Product ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                                  <span className="px-2.5 py-1 rounded-lg bg-white text-slate-900 text-[11px] font-bold flex items-center gap-1">
                                    <RefreshCw className="w-3 h-3" /> Replace
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div className="text-center p-3">
                                <Upload className="w-6 h-6 text-slate-400 mx-auto mb-1.5 group-hover:text-[#b89146]" />
                                <p className="text-xs font-bold text-slate-700">
                                  {idx === 0 ? "Main Image" : `Gallery #${idx}`}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-0.5">Click to upload</p>
                              </div>
                            )}

                            {isMain && (
                              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#b89146] text-white text-[10px] font-bold flex items-center gap-1 shadow">
                                <Star className="w-2.5 h-2.5 fill-white" /> Main
                              </span>
                            )}

                            {progress !== undefined && (
                              <div className="absolute inset-x-0 bottom-0 bg-slate-900/80 p-2">
                                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-[#e6c786] transition-all"
                                    style={{ width: `${progress}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Card Controls */}
                          {url && (
                            <div className="p-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveImageSlot(idx, -1)}
                                  className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
                                  title="Move Left"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5 text-slate-600" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === MAX_IMAGE_SLOTS - 1}
                                  onClick={() => moveImageSlot(idx, 1)}
                                  className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
                                  title="Move Right"
                                >
                                  <ArrowRight className="w-3.5 h-3.5 text-slate-600" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1">
                                {!isMain && (
                                  <button
                                    type="button"
                                    onClick={() => setMainImageIndex(idx)}
                                    className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 hover:bg-amber-200"
                                    title="Set as Main Image"
                                  >
                                    Set Main
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeImageSlot(idx)}
                                  className="p-1 rounded text-red-500 hover:bg-red-50"
                                  title="Remove Image"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 3: SIZE & VARIANT MANAGEMENT */}
              {currentStep === 2 && (
                <div className="space-y-6 max-w-6xl mx-auto">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Size-Wise & Variant Inventory Management
                    </h3>
                    <p className="text-xs text-slate-500">
                      Select multiple sizes (and optional colors/materials). Each variant maintains its own{" "}
                      <strong>Nari Pahanwa Price</strong>, <strong>Selling Price</strong>, and <strong>Stock</strong>.
                    </p>
                  </div>

                  {/* Size Selector */}
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        1. Select Sizes ({clothingMode ? "Fashion / Apparel" : "General"})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Selected: {selectedSizes.length} size(s)
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {presetSizes.map((sz) => {
                        const active = selectedSizes.includes(sz);
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => toggleSize(sz)}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                              active
                                ? "bg-[#0a1a2f] text-white border-[#0a1a2f]"
                                : "bg-white text-slate-700 border-slate-300 hover:border-[#b89146]"
                            }`}
                          >
                            {active && <Check className="w-3 h-3 inline mr-1" />}
                            {sz}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex gap-2 max-w-xs pt-1">
                      <input
                        type="text"
                        value={customSizeInput}
                        onChange={(e) => setCustomSizeInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomSize())}
                        placeholder="Add custom size (e.g. 4XL, 38)"
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <button
                        type="button"
                        onClick={addCustomSize}
                        className="px-3 py-1.5 rounded-lg bg-[#b89146] text-white text-xs font-bold hover:bg-[#a17d38]"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* Optional Color & Material Variations */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5">
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                        2. Color Variations (Optional)
                      </span>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customColorInput}
                          onChange={(e) => setCustomColorInput(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addColor())}
                          placeholder="e.g., Crimson Red, Emerald Green"
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={addColor}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold"
                        >
                          Add Color
                        </button>
                      </div>
                      {selectedColors.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {selectedColors.map((col) => (
                            <span
                              key={col}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-300 text-xs font-semibold text-slate-700"
                            >
                              {col}
                              <button
                                type="button"
                                onClick={() => removeColor(col)}
                                className="text-slate-400 hover:text-red-500"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5">
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                        3. Material / Design Variations (Optional)
                      </span>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customMaterialInput}
                          onChange={(e) => setCustomMaterialInput(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addMaterial())}
                          placeholder="e.g., Silk, Cotton, Zari Design"
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={addMaterial}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold"
                        >
                          Add
                        </button>
                      </div>
                      {selectedMaterials.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {selectedMaterials.map((mat) => (
                            <span
                              key={mat}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-300 text-xs font-semibold text-slate-700"
                            >
                              {mat}
                              <button
                                type="button"
                                onClick={() => removeMaterial(mat)}
                                className="text-slate-400 hover:text-red-500"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bulk Variant Update Bar */}
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[140px]">
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">
                        Bulk Nari Pahanwa Price (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={bulkNariPrice}
                        onChange={(e) => setBulkNariPrice(e.target.value)}
                        placeholder="e.g., 799"
                        className="w-full px-3 py-1.5 rounded-lg border border-amber-300 text-xs bg-white"
                      />
                    </div>
                    <div className="flex-1 min-w-[140px]">
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">
                        Bulk Selling Price (₹)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={bulkSellingPrice}
                        onChange={(e) => setBulkSellingPrice(e.target.value)}
                        placeholder="e.g., 1299"
                        className="w-full px-3 py-1.5 rounded-lg border border-amber-300 text-xs bg-white"
                      />
                    </div>
                    <div className="w-32">
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">
                        Bulk Stock
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={bulkStock}
                        onChange={(e) => setBulkStock(e.target.value)}
                        placeholder="e.g., 25"
                        className="w-full px-3 py-1.5 rounded-lg border border-amber-300 text-xs bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={applyBulkToVariants}
                      className="px-4 py-2 rounded-lg bg-[#0a1a2f] text-white text-xs font-bold hover:bg-slate-800"
                    >
                      {selectedVariantIds.length > 0
                        ? `Apply to ${selectedVariantIds.length} Selected`
                        : "Apply to All Variants"}
                    </button>
                  </div>

                  {/* Variant Management Table */}
                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 w-8">
                            <input
                              type="checkbox"
                              checked={
                                variants.length > 0 &&
                                selectedVariantIds.length === variants.length
                              }
                              onChange={(e) =>
                                setSelectedVariantIds(
                                  e.target.checked ? variants.map((v) => v.id) : []
                                )
                              }
                            />
                          </th>
                          <th className="py-2.5 px-3">Variant / Size</th>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3">Nari Pahanwa Price (₹) *</th>
                          <th className="py-2.5 px-3">Selling Price (₹) *</th>
                          <th className="py-2.5 px-3">Stock *</th>
                          <th className="py-2.5 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {variants.map((v) => {
                          const label = [v.color, v.material, v.size]
                            .filter(Boolean)
                            .join(" – ");
                          return (
                            <tr key={v.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3">
                                <input
                                  type="checkbox"
                                  checked={selectedVariantIds.includes(v.id)}
                                  onChange={(e) =>
                                    setSelectedVariantIds((prev) =>
                                      e.target.checked
                                        ? [...prev, v.id]
                                        : prev.filter((x) => x !== v.id)
                                    )
                                  }
                                />
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-900">
                                {label}
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="text"
                                  value={v.sku || ""}
                                  onChange={(e) =>
                                    updateVariantField(v.id, "sku", e.target.value)
                                  }
                                  className="w-36 px-2 py-1 rounded border border-slate-300 font-mono text-[11px]"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={v.nari_pehnawa_price}
                                  onChange={(e) =>
                                    updateVariantField(
                                      v.id,
                                      "nari_pehnawa_price",
                                      e.target.value
                                    )
                                  }
                                  className="w-28 px-2.5 py-1 rounded border border-slate-300 font-semibold"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  min="1"
                                  step="0.01"
                                  value={v.selling_price}
                                  onChange={(e) =>
                                    updateVariantField(
                                      v.id,
                                      "selling_price",
                                      e.target.value
                                    )
                                  }
                                  className="w-28 px-2.5 py-1 rounded border border-slate-300 font-semibold text-emerald-700"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  min="0"
                                  value={v.stock}
                                  onChange={(e) =>
                                    updateVariantField(
                                      v.id,
                                      "stock",
                                      Math.max(0, parseInt(e.target.value, 10) || 0)
                                    )
                                  }
                                  className="w-20 px-2.5 py-1 rounded border border-slate-300 font-semibold"
                                />
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => removeVariant(v.id)}
                                  className="p-1.5 rounded text-red-500 hover:bg-red-50"
                                  title="Remove Variant"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* STEP 4: PRICING & TAX */}
              {currentStep === 3 && (
                <div className="space-y-6 max-w-4xl mx-auto">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Pricing & Tax Configuration</h3>
                    <p className="text-xs text-slate-500">
                      Nari Pahanwa Price and Selling Price are maintained separately. Variant-level prices override base prices on the storefront.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Base Nari Pahanwa Price (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.nari_pehnawa_price}
                        onChange={(e) =>
                          handleFieldChange("nari_pehnawa_price", e.target.value)
                        }
                        placeholder="Seller payout / Nari Pahanwa Price"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Base Selling Price (₹) <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={form.selling_price}
                        onChange={(e) =>
                          handleFieldChange("selling_price", e.target.value)
                        }
                        placeholder="Customer storefront selling price"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        MRP (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.original_price}
                        onChange={(e) =>
                          handleFieldChange("original_price", e.target.value)
                        }
                        placeholder="Maximum Retail Price"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#b89146] outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Discount (%)
                      </label>
                      <input
                        type="number"
                        readOnly
                        value={computedDiscount}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-emerald-700"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        GST / Tax Category
                      </label>
                      <select
                        value={form.gst_rate}
                        onChange={(e) =>
                          handleFieldChange("gst_rate", Number(e.target.value))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value={0}>GST 0% (Exempt)</option>
                        <option value={5}>GST 5% (Apparel ≤ ₹1000 / Ethnic)</option>
                        <option value={12}>GST 12% (Apparel &gt; ₹1000)</option>
                        <option value={18}>GST 18% (Accessories / General)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        HSN Code
                      </label>
                      <input
                        type="text"
                        value={form.hsn_code}
                        onChange={(e) => handleFieldChange("hsn_code", e.target.value)}
                        placeholder="e.g., 5407, 6204"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* Tax & Charges Breakdown */}
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Forward Shipping (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.delivery_charge}
                        onChange={(e) => handleFieldChange("delivery_charge", e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">RTO Protection (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.rto_charge}
                        onChange={(e) => handleFieldChange("rto_charge", e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Additional Charges (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.additional_charges}
                        onChange={(e) => handleFieldChange("additional_charges", e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Applicable Tax (₹)</label>
                      <div className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800">
                        ₹{applicableTax} ({form.gst_rate}%)
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 5: INVENTORY & WAREHOUSE */}
              {currentStep === 4 && (
                <div className="space-y-6 max-w-4xl mx-auto">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Inventory & Automatic Warehouse Assignment
                    </h3>
                    <p className="text-xs text-slate-500">
                      Aggregate stock is computed directly from your variant inventory. Warehouse mapping follows platform location rules.
                    </p>
                  </div>

                  {/* Inventory Summary Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[11px] font-bold text-slate-500 uppercase">Total Stock</span>
                      <p className="text-2xl font-extrabold text-slate-900 mt-1">{aggregateStock}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[11px] font-bold text-slate-500 uppercase">Available</span>
                      <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                        {Math.max(0, aggregateStock - (Number(form.reserved_stock) || 0))}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[11px] font-bold text-slate-500 uppercase">Reserved</span>
                      <p className="text-2xl font-extrabold text-amber-600 mt-1">
                        {form.reserved_stock || 0}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <label className="text-[11px] font-bold text-slate-500 uppercase block">
                        Low Stock Alert
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={form.low_stock_threshold}
                        onChange={(e) =>
                          handleFieldChange("low_stock_threshold", e.target.value)
                        }
                        className="mt-1 w-full px-2.5 py-1 rounded-lg border border-slate-300 text-sm font-bold bg-white"
                      />
                    </div>
                  </div>

                  {/* Size-wise Breakdown */}
                  {Object.keys(sizeWiseSummary).length > 0 && (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <span className="text-xs font-bold text-slate-700 block mb-2">
                        Size-wise Stock Breakdown
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(sizeWiseSummary).map(([sz, qty]) => (
                          <span
                            key={sz}
                            className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                              qty <= 0
                                ? "bg-red-50 text-red-700 border-red-200"
                                : qty <= (Number(form.low_stock_threshold) || 5)
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-white text-slate-800 border-slate-200"
                            }`}
                          >
                            {sz}: {qty}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Warehouse & Pickup Location */}
                  <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Dispatch City / Location
                        </label>
                        <input
                          type="text"
                          value={form.dispatch_location}
                          onChange={(e) =>
                            handleFieldChange("dispatch_location", e.target.value)
                          }
                          placeholder="e.g., Jaipur, Surat, Sultanpur"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Pickup Hub Nickname
                        </label>
                        <input
                          type="text"
                          value={form.pickup_location}
                          onChange={(e) =>
                            handleFieldChange("pickup_location", e.target.value)
                          }
                          placeholder="Your registered pickup location"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                        />
                      </div>
                    </div>

                    {warehouseLoading ? (
                      <p className="text-xs text-slate-500">Resolving matching warehouse...</p>
                    ) : warehouseInfo ? (
                      <div
                        className={`p-3.5 rounded-xl border ${
                          warehouseInfo.warning
                            ? "bg-amber-50 border-amber-200 text-amber-900"
                            : "bg-emerald-50 border-emerald-200 text-emerald-900"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <Warehouse className="w-4 h-4 mt-0.5 flex-shrink-0" />
                          <div className="text-xs space-y-1">
                            <p className="font-bold">
                              Assigned Warehouse:{" "}
                              {warehouseInfo.warehouse_name || warehouseInfo.pickup_location || "Not Assigned"}
                            </p>
                            {warehouseInfo.city && (
                              <p>
                                Location: {warehouseInfo.city}
                                {warehouseInfo.state ? `, ${warehouseInfo.state}` : ""}{" "}
                                {warehouseInfo.pincode ? `- ${warehouseInfo.pincode}` : ""} (Rule:{" "}
                                {warehouseInfo.match_rule})
                              </p>
                            )}
                            {warehouseInfo.warning && (
                              <p className="font-semibold text-amber-800 flex items-center gap-1 pt-1">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {warehouseInfo.warning}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              {/* STEP 6: SHIPPING & PACKAGE */}
              {currentStep === 5 && (
                <div className="space-y-6 max-w-4xl mx-auto">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Shipping & Package Dimensions</h3>
                    <p className="text-xs text-slate-500">
                      Used for accurate Shiprocket courier weight & volumetric rate calculation.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Weight (grams)
                      </label>
                      <input
                        type="number"
                        min="10"
                        value={form.weight_grams}
                        onChange={(e) => handleFieldChange("weight_grams", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Package Length (cm)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={form.length_cm}
                        onChange={(e) => handleFieldChange("length_cm", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Package Width (cm)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={form.width_cm}
                        onChange={(e) => handleFieldChange("width_cm", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Package Height (cm)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={form.height_cm}
                        onChange={(e) => handleFieldChange("height_cm", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Shipping Category
                      </label>
                      <select
                        value={form.shipping_category}
                        onChange={(e) =>
                          handleFieldChange("shipping_category", e.target.value)
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value="Standard">Standard Apparel</option>
                        <option value="Express">Express Air</option>
                        <option value="Heavy">Heavy / Bridal Box</option>
                        <option value="Fragile">Fragile / Jewelry</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 7: STOREFRONT & SEO + LIVE PREVIEW */}
              {currentStep === 6 && (
                <div className="space-y-6 max-w-5xl mx-auto">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          Storefront & Search Engine Optimization (SEO)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Configure how this product appears on the customer storefront.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Storefront Product Title
                        </label>
                        <input
                          type="text"
                          value={form.storefront_title}
                          onChange={(e) =>
                            handleFieldChange("storefront_title", e.target.value)
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Short Storefront Description
                        </label>
                        <textarea
                          rows={2}
                          value={form.short_description}
                          onChange={(e) =>
                            handleFieldChange("short_description", e.target.value)
                          }
                          placeholder="Brief 1-2 line summary shown near the price"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          SEO Title
                        </label>
                        <input
                          type="text"
                          value={form.seo_title}
                          onChange={(e) => handleFieldChange("seo_title", e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          URL Slug
                        </label>
                        <input
                          type="text"
                          value={form.seo_slug}
                          onChange={(e) => handleFieldChange("seo_slug", slugify(e.target.value))}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          SEO Meta Description
                        </label>
                        <textarea
                          rows={2}
                          value={form.seo_description}
                          onChange={(e) =>
                            handleFieldChange("seo_description", e.target.value)
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Search Keywords
                        </label>
                        <input
                          type="text"
                          value={form.seo_keywords}
                          onChange={(e) =>
                            handleFieldChange("seo_keywords", e.target.value)
                          }
                          placeholder="e.g., banarasi saree, bridal ethnic wear"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                    </div>

                    {/* Inline Live Storefront Preview */}
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <Eye className="w-4 h-4 text-[#b89146]" /> Live Storefront Preview
                        </span>
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                          {aggregateStock > 0 ? "In Stock" : "Out of Stock"}
                        </span>
                      </div>

                      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                        <div className="aspect-[4/3] bg-slate-100 relative">
                          {validImages[previewImgIdx] ? (
                            <img
                              src={getImageUrl(validImages[previewImgIdx])}
                              alt="Preview"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                              No image uploaded yet
                            </div>
                          )}
                        </div>
                        {validImages.length > 1 && (
                          <div className="flex gap-2 p-2 bg-slate-50 border-t border-slate-100 overflow-x-auto">
                            {validImages.map((u, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setPreviewImgIdx(i)}
                                className={`w-12 h-12 rounded-lg overflow-hidden border-2 flex-shrink-0 ${
                                  previewImgIdx === i ? "border-[#b89146]" : "border-transparent"
                                }`}
                              >
                                <img src={getImageUrl(u)} alt="" className="w-full h-full object-cover" />
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="p-4 space-y-2.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#b89146]">
                            {form.brand || "Nari Pehnawa"} • {form.category || "Category"}
                          </p>
                          <h4 className="text-base font-bold text-slate-900 leading-snug">
                            {form.storefront_title || form.name || "Untitled Product"}
                          </h4>
                          {form.short_description && (
                            <p className="text-xs text-slate-600">{form.short_description}</p>
                          )}
                          <div className="flex items-baseline gap-2">
                            <span className="text-xl font-extrabold text-slate-900">
                              ₹{previewSellingPrice.toLocaleString("en-IN")}
                            </span>
                            {previewMrp > previewSellingPrice && (
                              <>
                                <span className="text-xs text-slate-400 line-through">
                                  ₹{previewMrp.toLocaleString("en-IN")}
                                </span>
                                <span className="text-xs font-bold text-emerald-700">
                                  {Math.round(((previewMrp - previewSellingPrice) / previewMrp) * 100)}% OFF
                                </span>
                              </>
                            )}
                          </div>

                          {/* Interactive Size Selector in Preview */}
                          {selectedSizes.length > 0 && (
                            <div className="pt-1">
                              <span className="text-[11px] font-bold text-slate-600 block mb-1">
                                Select Size (Stock: {previewStock})
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {selectedSizes.map((sz) => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => setPreviewSize(sz)}
                                    className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                                      (previewSize || selectedSizes[0]) === sz
                                        ? "bg-[#0a1a2f] text-white border-[#0a1a2f]"
                                        : "bg-white text-slate-700 border-slate-300"
                                    }`}
                                  >
                                    {sz}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Modal Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentStep === 0}
              onClick={() => setCurrentStep((s) => Math.max(0, s - 1))}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" /> Previous
            </button>
            <button
              type="button"
              disabled={currentStep === STEPS.length - 1}
              onClick={() => setCurrentStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Eye className="w-4 h-4 text-[#b89146]" /> Preview Product
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSave(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> Save Draft
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSave(false)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0a1a2f] text-white text-xs font-bold hover:bg-slate-800 shadow-sm disabled:opacity-50"
            >
              <Send className="w-4 h-4 text-[#e6c786]" />
              {submitting ? "Submitting..." : "Submit for Approval"}
            </button>
          </div>
        </div>
      </div>

      {/* Full Storefront Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 sticky top-0 bg-white z-10">
              <h3 className="text-sm font-bold text-slate-900">Customer Storefront Preview</h3>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <div className="aspect-[3/4] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                  {validImages[previewImgIdx] ? (
                    <img
                      src={getImageUrl(validImages[previewImgIdx])}
                      alt="Product"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                      No Image
                    </div>
                  )}
                </div>
                {validImages.length > 1 && (
                  <div className="flex gap-2 mt-2 overflow-x-auto">
                    {validImages.map((u, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPreviewImgIdx(i)}
                        className={`w-12 h-14 rounded-lg overflow-hidden border-2 ${
                          previewImgIdx === i ? "border-[#b89146]" : "border-slate-200"
                        }`}
                      >
                        <img src={getImageUrl(u)} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase text-[#b89146]">
                  {form.brand} • {form.category}
                </span>
                <h4 className="text-lg font-bold text-slate-900">
                  {form.storefront_title || form.name || "Untitled Product"}
                </h4>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold text-slate-900">
                    ₹{previewSellingPrice.toLocaleString("en-IN")}
                  </span>
                  {previewMrp > previewSellingPrice && (
                    <span className="text-sm text-slate-400 line-through">
                      ₹{previewMrp.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
                {selectedColors.length > 0 && (
                  <div>
                    <span className="text-xs font-bold text-slate-600 block mb-1">Colors</span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedColors.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPreviewColor(c)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
                            (previewColor || selectedColors[0]) === c
                              ? "border-[#b89146] bg-amber-50 text-amber-900"
                              : "border-slate-300"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {selectedSizes.length > 0 && (
                  <div>
                    <span className="text-xs font-bold text-slate-600 block mb-1">
                      Sizes (Stock: {previewStock})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedSizes.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setPreviewSize(sz)}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                            (previewSize || selectedSizes[0]) === sz
                              ? "bg-[#0a1a2f] text-white border-[#0a1a2f]"
                              : "border-slate-300"
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {form.highlights.filter(Boolean).length > 0 && (
                  <ul className="text-xs text-slate-600 list-disc pl-4 space-y-1">
                    {form.highlights.filter(Boolean).map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
