import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles, Tag } from "lucide-react";
import { resolveImageUrl } from "../utils/imageUrl";
import SmartImage from "./SmartImage";

const API_BASE_URL = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

const AdvertisementStrip = () => {
  const [ads, setAds] = useState([]);
  const [campaignTitle, setCampaignTitle] = useState("Trending Festive Collection");
  const [displayMode, setDisplayMode] = useState("slider"); // "slider" | "fixed"
  const [fixedAdId, setFixedAdId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const scrollRef = useRef(null);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const scrollLeftStart = useRef(0);
  const hasMoved = useRef(false);

  useEffect(() => {
    let activeController = null;
    const fetchSliderProducts = async () => {
      if (activeController) activeController.abort();
      activeController = new AbortController();
      const controller = activeController;
      try {
        const res = await fetch(`${API_BASE_URL}/advertisements/slider-products`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          const rawSlides = Array.isArray(data?.slides)
            ? data.slides
            : [...(data?.custom_ads || []), ...(data?.products || [])];
          if (data && data.enabled !== false && rawSlides.length > 0) {
            setDisplayMode(data.display_mode || "slider");
            setFixedAdId(data.fixed_ad_id || null);
            const normalizedSlides = [];
            const seenIds = new Set();
            for (const item of rawSlides) {
              if (item?.ad_source === "product" && Array.isArray(item.products) && item.products.length > 0) {
                for (const prod of item.products) {
                  const pid = String(prod.id || "");
                  if (!pid || seenIds.has(pid)) continue;
                  seenIds.add(pid);
                  normalizedSlides.push({
                    id: pid,
                    kind: "product",
                    title: prod.name || item.title || "Featured Style",
                    subtitle: prod.category || item.subtitle || "Authentic Ethnic Wear",
                    badge: item.badge || (prod.discount_percentage ? `${prod.discount_percentage}% OFF` : "FEATURED"),
                    cta_text: item.cta_text || "Shop Now",
                    price: prod.price,
                    original_price: prod.original_price,
                    discount_percentage: prod.discount_percentage,
                    image: prod.image || item.image || "",
                    mobile_image: prod.image || item.mobile_image || "",
                    link: prod.link || `/product/${pid}`,
                    deal_type: prod.deal_type,
                    updated_at: item.updated_at || null,
                  });
                }
              } else {
                const sid = String(item.id || "");
                if (item.kind === "product" && sid && seenIds.has(sid)) continue;
                if (item.kind === "product" && sid) seenIds.add(sid);
                normalizedSlides.push({
                  id: item.id,
                  kind: item.kind || (item.price !== undefined ? "product" : "promo"),
                  title: item.title || item.name || "Featured Style",
                  subtitle: item.subtitle || item.category || "Authentic Ethnic Wear",
                  badge: item.badge || (item.deal_type === "bogo" ? "BUY 1 GET 1 FREE" : "FEATURED"),
                  cta_text: item.cta_text || "Shop Now",
                  price: item.price,
                  original_price: item.original_price,
                  discount_percentage: item.discount_percentage,
                  image: item.image || "",
                  mobile_image: item.mobile_image || item.image || "",
                  link: item.link || `/product/${item.id}`,
                  deal_type: item.deal_type,
                  updated_at: item.updated_at || null,
                });
              }
            }
            setAds(normalizedSlides);
            if (data.campaign_title) {
              setCampaignTitle(data.campaign_title);
            }
            return;
          }
        }
        setAds([]);
      } catch (e) {
        if (e.name !== "AbortError") {
          setAds([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchSliderProducts();
    window.addEventListener("np_cache_invalidated", fetchSliderProducts);
    window.addEventListener("np_announcements_updated", fetchSliderProducts);
    return () => {
      window.removeEventListener("np_cache_invalidated", fetchSliderProducts);
      window.removeEventListener("np_announcements_updated", fetchSliderProducts);
      if (activeController) activeController.abort();
    };
  }, []);

  // Duplicate items for continuous smooth scroll
  const displayAds =
    ads.length > 0
      ? ads.length < 5
        ? [...ads, ...ads, ...ads, ...ads]
        : [...ads, ...ads]
      : [];

  // Auto-scroll loop — smooth and continuous
  useEffect(() => {
    if (loading || isPaused || displayAds.length === 0) return;
    const el = scrollRef.current;
    if (!el) return;

    let animId;
    const step = () => {
      if (!isPaused && !isDragging.current && el) {
        if (el.scrollLeft >= el.scrollWidth / 2) {
          el.scrollLeft = 0;
        } else {
          el.scrollLeft += 0.8;
        }
      }
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [loading, isPaused, displayAds.length]);

  const handlePrev = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({ left: -320, behavior: "smooth" });
    }
  };

  const handleNext = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({ left: 320, behavior: "smooth" });
    }
  };

  // Mouse / Touch drag to scroll
  const onMouseDown = (e) => {
    isDragging.current = true;
    hasMoved.current = false;
    startX.current = e.pageX - (scrollRef.current?.offsetLeft || 0);
    scrollLeftStart.current = scrollRef.current?.scrollLeft || 0;
  };

  const onMouseMove = (e) => {
    if (!isDragging.current || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - (scrollRef.current.offsetLeft || 0);
    const walk = (x - startX.current) * 1.5;
    if (Math.abs(walk) > 5) hasMoved.current = true;
    scrollRef.current.scrollLeft = scrollLeftStart.current - walk;
  };

  const onMouseUp = () => {
    isDragging.current = false;
  };

  if (!loading && displayAds.length === 0) {
    return null;
  }

  // ── Fixed / Permanent Mode: Displays a single chosen advertisement permanently without rotating ──
  if (displayMode === "fixed") {
    const fixedAd = ads.find((a) => a.id === fixedAdId) || ads[0];
    if (!fixedAd) return null;

    const rawImg = fixedAd.image || "";
    const rawMobileImg = fixedAd.mobile_image || rawImg;
    const imgSrc = resolveImageUrl(rawImg, "", fixedAd.updated_at);
    const mobileImgSrc = resolveImageUrl(rawMobileImg, "", fixedAd.updated_at);
    const targetLink = fixedAd.link || `/product/${fixedAd.id}`;
    const badgeText = fixedAd.badge || (fixedAd.deal_type === "bogo" ? "BUY 1 GET 1 FREE" : "FEATURED");
    const isExternal = targetLink.startsWith("http");

    const BannerContent = (
      <div className="relative w-full h-[140px] sm:h-[160px] md:h-[180px] rounded-2xl overflow-hidden shadow-sm hover:shadow-xl border border-stone-200/90 transition-all duration-300 group bg-stone-900 cursor-pointer">
        <SmartImage
          src={imgSrc}
          alt={fixedAd.title || "Nari Pehnawa Collection"}
          className="hidden sm:block absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
        />
        <SmartImage
          src={mobileImgSrc}
          alt={fixedAd.title || "Nari Pehnawa Collection"}
          className="sm:hidden absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/30 pointer-events-none" />
        <div className="absolute inset-0 p-4 sm:p-6 flex flex-col justify-between pointer-events-none">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider text-white bg-[#8B0000] border border-white/20 backdrop-blur-sm">
              <Sparkles className="w-3 h-3" />
              {badgeText}
            </span>
            <span className="text-xs sm:text-sm text-white/90 font-medium flex items-center gap-1 group-hover:text-white transition-colors">
              Shop Now
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </span>
          </div>

          <div>
            <h3 className="text-base sm:text-xl md:text-2xl font-bold text-white tracking-wide line-clamp-1 drop-shadow-sm font-serif">
              {fixedAd.title}
            </h3>
            <div className="flex items-center gap-3 mt-1.5">
              {fixedAd.price !== undefined && fixedAd.price !== null && (
                <span className="text-sm sm:text-base font-bold text-amber-300 font-mono">
                  ₹{Number(fixedAd.price).toLocaleString("en-IN")}
                </span>
              )}
              {fixedAd.original_price && fixedAd.original_price > fixedAd.price && (
                <span className="text-xs sm:text-sm text-stone-300 line-through font-mono">
                  ₹{Number(fixedAd.original_price).toLocaleString("en-IN")}
                </span>
              )}
              {fixedAd.subtitle && (
                <span className="text-xs text-stone-300 line-clamp-1">
                  • {fixedAd.subtitle}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );

    return (
      <section className="relative w-full py-4 bg-gradient-to-b from-stone-50 via-white to-stone-50 border-b border-stone-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          {isExternal ? (
            <a href={targetLink} target="_blank" rel="noopener noreferrer" className="block">
              {BannerContent}
            </a>
          ) : (
            <Link to={targetLink} className="block">
              {BannerContent}
            </Link>
          )}
        </div>
      </section>
    );
  }

  // ── Slider Mode: Automatically rotates advertisements, pauses on hover, smooth transitions ──
  return (
    <section className="relative w-full py-4 bg-gradient-to-b from-stone-50 via-white to-stone-50 border-b border-stone-200/80 overflow-hidden select-none">
      <div
        className="relative max-w-7xl mx-auto px-2 sm:px-6"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => {
          setIsPaused(false);
          onMouseUp();
        }}
      >
        {/* Navigation Arrows for Desktop / Tablet */}
        <button
          onClick={handlePrev}
          aria-label="Previous Slide"
          className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/95 text-stone-700 hover:text-white hover:bg-[#8B0000] border border-stone-300 shadow-md items-center justify-center transition-all cursor-pointer hover:scale-105 active:scale-95"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          onClick={handleNext}
          aria-label="Next Slide"
          className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/95 text-stone-700 hover:text-white hover:bg-[#8B0000] border border-stone-300 shadow-md items-center justify-center transition-all cursor-pointer hover:scale-105 active:scale-95"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Subtle Edge Fade Masks */}
        <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 sm:w-16 bg-gradient-to-r from-stone-50 via-stone-50/80 to-transparent z-10" />
        <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 sm:w-16 bg-gradient-to-l from-stone-50 via-stone-50/80 to-transparent z-10" />

        {/* Scrolling Cards Row */}
        <div
          ref={scrollRef}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
          className="flex items-center gap-3.5 sm:gap-4 md:gap-5 overflow-x-auto scrollbar-hide py-1 px-1 cursor-grab active:cursor-grabbing"
          style={{ scrollBehavior: "auto" }}
        >
          {displayAds.map((ad, idx) => {
            const rawImg = ad.image || "";
            const rawMobileImg = ad.mobile_image || rawImg;
            const imgSrc = resolveImageUrl(rawImg, "", ad.updated_at);
            const mobileImgSrc = resolveImageUrl(rawMobileImg, "", ad.updated_at);
            const targetLink = ad.link || `/product/${ad.id}`;
            const badgeText = ad.badge || (ad.deal_type === "bogo" ? "BUY 1 GET 1 FREE" : "FEATURED");
            const isExternal = targetLink.startsWith("http");

            const CardInner = (
              <div className="relative w-[280px] sm:w-[330px] md:w-[360px] lg:w-[380px] h-[135px] sm:h-[150px] md:h-[160px] rounded-2xl overflow-hidden shadow-xs hover:shadow-xl border border-stone-200/90 transition-all duration-300 group/card flex-shrink-0 bg-stone-900 cursor-pointer">
                {/* Background Media: Video, Image, or Text-Only */}
                {ad.video_url ? (
                  <video
                    src={resolveImageUrl(ad.video_url, "", ad.updated_at)}
                    poster={ad.video_poster_url ? resolveImageUrl(ad.video_poster_url, "", ad.updated_at) : undefined}
                    muted
                    playsInline
                    autoPlay={ad.autoplay !== false && idx < 4}
                    loop={ad.loop !== false}
                    preload={idx === 0 ? "metadata" : "none"}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                ) : ad.advertisement_type === "text" ? (
                  <div
                    className="absolute inset-0"
                    style={{ backgroundColor: ad.bg_color || "#1c1917" }}
                  />
                ) : (
                  <>
                    <SmartImage
                      src={imgSrc}
                      alt={ad.title || "Nari Pehnawa Collection"}
                      width={380}
                      height={160}
                      loading={idx === 0 ? "eager" : "lazy"}
                      decoding={idx === 0 ? "sync" : "async"}
                      fetchPriority={idx === 0 ? "high" : "low"}
                      className="hidden sm:block absolute inset-0 w-full h-full object-cover object-center group-hover/card:scale-105 transition-transform duration-700 ease-out pointer-events-none"
                    />
                    <SmartImage
                      src={mobileImgSrc}
                      alt={ad.title || "Nari Pehnawa Collection"}
                      width={320}
                      height={150}
                      loading={idx === 0 ? "eager" : "lazy"}
                      decoding={idx === 0 ? "sync" : "async"}
                      fetchPriority={idx === 0 ? "high" : "low"}
                      className="sm:hidden absolute inset-0 w-full h-full object-cover object-center group-hover/card:scale-105 transition-transform duration-700 ease-out pointer-events-none"
                    />
                  </>
                )}

                {/* Dark Luxury Gradient Overlay */}
                <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/30 z-10 pointer-events-none" />

                {/* Content Overlay */}
                <div className="absolute inset-0 z-20 p-3.5 sm:p-4 flex flex-col justify-between pointer-events-none">
                  {/* Top Badge & CTA */}
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-sm text-white bg-[#8B0000] border border-white/20 backdrop-blur-sm">
                      <Sparkles className="w-2.5 h-2.5" />
                      {badgeText}
                    </span>
                    <span className="text-[10px] sm:text-xs text-white/90 font-medium flex items-center gap-1 group-hover/card:text-white transition-colors">
                      Shop Now
                      <ArrowRight className="w-3 h-3 group-hover/card:translate-x-1 transition-transform" />
                    </span>
                  </div>

                  {/* Title & Pricing */}
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-white tracking-wide line-clamp-1 drop-shadow-sm font-serif">
                      {ad.title}
                    </h4>
                    
                    <div className="flex items-center gap-2 mt-1">
                      {ad.price !== undefined && ad.price !== null && (
                        <span className="text-xs sm:text-sm font-bold text-amber-300 font-mono">
                          ₹{Number(ad.price).toLocaleString("en-IN")}
                        </span>
                      )}
                      {ad.original_price && ad.original_price > ad.price && (
                        <span className="text-[10px] sm:text-xs text-stone-300 line-through font-mono">
                          ₹{Number(ad.original_price).toLocaleString("en-IN")}
                        </span>
                      )}
                      {ad.subtitle && (
                        <span className="text-[10px] text-stone-300 line-clamp-1">
                          • {ad.subtitle}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );

            if (isExternal) {
              return (
                <a
                  key={`${ad.id}-${idx}`}
                  href={targetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (hasMoved.current) e.preventDefault();
                  }}
                  className="block flex-shrink-0"
                >
                  {CardInner}
                </a>
              );
            }

            return (
              <Link
                key={`${ad.id}-${idx}`}
                to={targetLink}
                onClick={(e) => {
                  if (hasMoved.current) e.preventDefault();
                }}
                className="block flex-shrink-0"
              >
                {CardInner}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default AdvertisementStrip;
