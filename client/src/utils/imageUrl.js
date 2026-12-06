const API_BASE = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

export const DEFAULT_FALLBACK_IMAGE = "";

export const DEFAULT_HERO_FALLBACK = "";

/**
 * Resolves any image URL (relative uploads, API uploads, CDN, or local public files)
 * into a fully accessible absolute URL or clean public path, optionally appending a
 * cache-busting version query param when `version` is provided.
 */
export const resolveImageUrl = (img, fallback = DEFAULT_FALLBACK_IMAGE, version = null) => {
  if (!img || typeof img !== "string") return fallback;
  const trimmed = img.trim();
  if (!trimmed) return fallback;

  const appendVersion = (urlStr) => {
    if (!version || urlStr.startsWith("data:") || urlStr.startsWith("blob:")) return urlStr;
    const v = typeof version === "string" || typeof version === "number"
      ? encodeURIComponent(String(version).replace(/[^a-zA-Z0-9._-]/g, ""))
      : "";
    if (!v) return urlStr;
    return `${urlStr}${urlStr.includes("?") ? "&" : "?"}v=${v}`;
  };

  // Auto-upgrade plain http to https to prevent mixed-content blocking
  if (trimmed.startsWith("http://")) {
    return appendVersion("https://" + trimmed.slice(7));
  }

  // External, data URL or blob
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return appendVersion(trimmed);
  }

  // Local client public folder assets
  if (
    trimmed.startsWith("/hero_") ||
    trimmed.startsWith("/category_") ||
    trimmed.startsWith("/gob-") ||
    trimmed.startsWith("/logo") ||
    trimmed.startsWith("/placeholder") ||
    trimmed.startsWith("/pooja-verma") ||
    trimmed.startsWith("/assets/")
  ) {
    return trimmed;
  }

  // Backend uploads (/api/uploads/..., /uploads/...)
  let cleanPath = trimmed;
  if (!cleanPath.startsWith("/")) {
    cleanPath = `/${cleanPath}`;
  }

  while (cleanPath.startsWith("/api/api/")) {
    cleanPath = cleanPath.replace("/api/api/", "/api/");
  }

  if (cleanPath.startsWith("/uploads/")) {
    cleanPath = `/api${cleanPath}`;
  }

  const base = (API_BASE || "").trim().replace(/\/+$/, "");
  if (base === "/api" || base === "") {
    return appendVersion(cleanPath);
  }

  if (base.endsWith("/api") && cleanPath.startsWith("/api/")) {
    cleanPath = cleanPath.substring(4);
  }

  return appendVersion(`${base}${cleanPath}`);
};

/**
 * Builds a responsive srcSet string for uploaded content-addressed WebP assets
 * (`/uploads/{20hex}.webp`). Pairs the lightweight `_400w.webp` variant with
 * the resolved full image so browsers never pull oversized originals for thumbnails.
 */
export const buildResponsiveSrcSet = (resolvedUrl) => {
  if (!resolvedUrl || typeof resolvedUrl !== "string") return undefined;
  // Only 20-char content-hashed uploads have generated _400w.webp variants in /uploads/variants/
  const match = resolvedUrl.match(/^(https?:\/\/[^/]+)?(\/api)?\/uploads\/([a-f0-9]{20})\.webp(\?.*)?$/i);
  if (!match) return undefined;
  const origin = match[1] || "";
  const apiPrefix = match[2] || "/api";
  const hash = match[3];
  const qs = match[4] || "";
  const url400 = `${origin}${apiPrefix}/uploads/variants/${hash}_400w.webp${qs}`;
  return `${url400} 400w, ${resolvedUrl} 1200w`;
};
