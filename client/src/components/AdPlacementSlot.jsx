import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { resolveImageUrl } from "../utils/imageUrl";
import SmartImage from "./SmartImage";

const API_BASE = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

function trackEvent(adId, kind) {
  if (!adId || String(adId).startsWith("deal_")) return;
  const url = `${API_BASE}/advertisements/${adId}/${kind}`;
  if (kind === "click" && navigator.sendBeacon) {
    navigator.sendBeacon(url);
    return;
  }
  fetch(url, { method: "POST", keepalive: true }).catch(() => {});
}

function AdVideoPlayer({ src, poster, autoplay = true, loop = true, controls = false }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          el.pause();
        } else if (autoplay) {
          el.play().catch(() => {});
        }
      },
      { threshold: 0.25 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [autoplay]);

  return (
    <video
      ref={videoRef}
      src={resolveImageUrl(src, "")}
      poster={poster ? resolveImageUrl(poster, "") : undefined}
      muted
      playsInline
      autoPlay={autoplay}
      loop={loop}
      controls={controls}
      preload="metadata"
      className="w-full h-full object-cover"
    />
  );
}

/**
 * Dynamic placement-based advertisement renderer.
 * Supports Image, Video, Text, Image+Text, Video+Text, External Sponsored, and Custom Creative.
 */
export default function AdPlacementSlot({ placement = "between_sections", className = "" }) {
  const [ads, setAds] = useState([]);
  const trackedImpressions = useRef(new Set());

  useEffect(() => {
    let controller = new AbortController();
    const load = () => {
      controller.abort();
      controller = new AbortController();
      const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
      fetch(
        `${API_BASE}/advertisements/placements?placement=${encodeURIComponent(placement)}&device=${isMobile ? "mobile" : "desktop"}`,
        { signal: controller.signal }
      )
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((data) => setAds(Array.isArray(data?.items) ? data.items : []))
        .catch(() => {});
    };
    load();
    window.addEventListener("np_cache_invalidated", load);
    return () => {
      window.removeEventListener("np_cache_invalidated", load);
      controller.abort();
    };
  }, [placement]);

  useEffect(() => {
    ads.forEach((ad) => {
      if (ad.id && !trackedImpressions.current.has(ad.id)) {
        trackedImpressions.current.add(ad.id);
        trackEvent(ad.id, "impression");
      }
    });
  }, [ads]);

  if (!ads.length) return null;

  return (
    <section className={`max-w-7xl mx-auto px-4 sm:px-6 my-4 space-y-4 ${className}`}>
      {ads.map((ad) => {
        if ((ad.ad_source || "external").toLowerCase() === "product" && Array.isArray(ad.products) && ad.products.length > 0) {
          return (
            <div key={ad.id} className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  {ad.badge && (
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#780016] text-white mb-1">
                      {ad.badge}
                    </span>
                  )}
                  <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
                    {ad.title || ad.name || "Featured Collection"}
                  </h3>
                  {ad.subtitle && <p className="text-xs sm:text-sm text-stone-500">{ad.subtitle}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {ad.products.map((prod) => (
                  <Link
                    key={prod.id}
                    to={prod.link || `/product/${prod.id}`}
                    onClick={() => trackEvent(ad.id, "click")}
                    className="group bg-stone-50 rounded-xl border border-stone-200 overflow-hidden hover:border-[#780016] hover:shadow-md transition flex flex-col"
                  >
                    <div className="relative aspect-[3/4] bg-stone-100 overflow-hidden">
                      <SmartImage
                        src={resolveImageUrl(prod.image, "", ad.updated_at)}
                        alt={prod.name}
                        sizes="(max-width: 640px) 50vw, 25vw"
                        className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                      />
                      {prod.discount_percentage > 0 && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#780016] text-white">
                          {prod.discount_percentage}% OFF
                        </span>
                      )}
                    </div>
                    <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                      <div className="text-xs sm:text-sm font-semibold text-stone-900 line-clamp-1 group-hover:text-[#780016]">
                        {prod.name}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-bold text-[#780016]">
                          ₹{Number(prod.price || 0).toLocaleString("en-IN")}
                        </span>
                        {prod.original_price && prod.original_price > prod.price && (
                          <span className="text-[11px] text-stone-400 line-through">
                            ₹{Number(prod.original_price).toLocaleString("en-IN")}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          );
        }

        const adType = (ad.advertisement_type || "image_text").toLowerCase();
        const isTextOnly = adType === "text";
        const isVideo = adType === "video" || adType === "video_text";
        const isCreativeOnly = adType === "image" || adType === "custom_creative";
        const link = ad.link || "/category/sale";
        const isExternal = Boolean(ad.open_in_new_tab || link.startsWith("http"));

        const inner = (
          <div
            className="relative rounded-2xl overflow-hidden border border-stone-200 shadow-sm hover:shadow-lg transition-all min-h-[140px] sm:min-h-[180px]"
            style={{ backgroundColor: ad.bg_color || "#1c1917", color: ad.text_color || "#ffffff" }}
          >
            {isVideo && ad.video_url && (
              <div className="absolute inset-0">
                <AdVideoPlayer
                  src={ad.video_url}
                  poster={ad.video_poster_url || ad.image}
                  autoplay={ad.autoplay !== false}
                  loop={ad.loop !== false}
                  controls={Boolean(ad.controls)}
                />
              </div>
            )}

            {!isVideo && !isTextOnly && (ad.image || ad.mobile_image) && (
              <SmartImage
                src={resolveImageUrl(ad.image || ad.mobile_image, "", ad.updated_at)}
                alt={ad.title || ad.name || "Promotion"}
                wrapperClassName="absolute inset-0 w-full h-full"
                className="w-full h-full object-cover"
              />
            )}

            {!isCreativeOnly && !isTextOnly && (
              <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-transparent pointer-events-none" />
            )}

            {!isCreativeOnly && (
              <div className={`relative z-10 p-5 sm:p-8 flex flex-col justify-center min-h-[140px] sm:min-h-[180px] ${ad.text_align === "center" ? "items-center text-center" : "items-start text-left"}`}>
                <div className="flex items-center gap-2 mb-2">
                  {ad.is_sponsored && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white/20 backdrop-blur-xs">
                      Sponsored {ad.advertiser_name ? `• ${ad.advertiser_name}` : ""}
                    </span>
                  )}
                  {ad.badge && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#8B0000] text-white">
                      <Sparkles className="w-2.5 h-2.5" /> {ad.badge}
                    </span>
                  )}
                </div>
                {ad.title && <h3 className="text-lg sm:text-2xl font-serif font-bold">{ad.title}</h3>}
                {ad.subtitle && <p className="text-xs sm:text-sm opacity-90 mt-1 max-w-xl">{ad.subtitle}</p>}
                {ad.cta_text && (
                  <span className="mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-white text-stone-900 font-bold text-xs shadow-xs">
                    {ad.cta_text} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            )}
          </div>
        );

        return isExternal ? (
          <a key={ad.id} href={link} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent(ad.id, "click")} className="block">
            {inner}
          </a>
        ) : (
          <Link key={ad.id} to={link} onClick={() => trackEvent(ad.id, "click")} className="block">
            {inner}
          </Link>
        );
      })}
    </section>
  );
}
