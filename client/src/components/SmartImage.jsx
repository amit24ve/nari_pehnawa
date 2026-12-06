import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { ImageOff } from "lucide-react";
import { resolveImageUrl, buildResponsiveSrcSet } from "../utils/imageUrl";

const MAX_RETRIES = 2;

/**
 * Production image component:
 * - Shows a neutral skeleton while loading.
 * - Immediately marks already-cached images (`complete && naturalWidth > 0`) as loaded so cards never stay white/hidden.
 * - Uses responsive srcSet variants when available, with automatic fallback to primary src.
 * - Retries transient network errors up to 2 times with backoff and logs failed URLs for debugging.
 * - Shows a clean neutral error state only after retries fail (never swaps to a dummy/old image).
 */
export default function SmartImage({
  src,
  alt = "",
  version = null,
  sizes,
  srcSet: externalSrcSet,
  className = "",
  wrapperClassName = "w-full h-full",
  loading = "lazy",
  decoding = "async",
  width,
  height,
  onError: externalOnError,
  ...rest
}) {
  const resolved = resolveImageUrl(src, "", version);
  const computedSrcSet = externalSrcSet || buildResponsiveSrcSet(resolved);
  const imgRef = useRef(null);
  const retryTimerRef = useRef(null);

  const [status, setStatus] = useState(resolved ? "loading" : "error");
  const [disableSrcSet, setDisableSrcSet] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setStatus(resolved ? "loading" : "error");
    setDisableSrcSet(false);
    setRetryCount(0);
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [resolved]);

  useLayoutEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setStatus("loaded");
    }
  }, [resolved, disableSrcSet, retryCount]);

  const activeSrcSet = !disableSrcSet ? computedSrcSet : undefined;
  const activeSrc =
    retryCount > 0 && resolved && !resolved.startsWith("data:") && !resolved.startsWith("blob:")
      ? `${resolved}${resolved.includes("?") ? "&" : "?"}_r=${retryCount}`
      : resolved;

  return (
    <div className={`relative overflow-hidden ${wrapperClassName}`}>
      {status === "loading" && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-stone-200/70 animate-pulse"
        />
      )}

      {status === "error" || !resolved ? (
        <div
          role="img"
          aria-label={alt || "Image unavailable"}
          className="w-full h-full flex flex-col items-center justify-center bg-stone-100 text-stone-400 p-3 text-center"
        >
          <ImageOff className="w-6 h-6 mb-1 opacity-60" />
          <span className="text-[10px] font-medium opacity-75">Image unavailable</span>
        </div>
      ) : (
        <img
          ref={imgRef}
          key={`${resolved}-${disableSrcSet ? "primary" : "srcset"}-${retryCount}`}
          src={activeSrc}
          srcSet={activeSrcSet}
          sizes={activeSrcSet ? (sizes || "(max-width: 640px) 50vw, 400px") : undefined}
          alt={alt}
          width={width}
          height={height}
          loading={loading}
          decoding={decoding}
          onLoad={() => setStatus("loaded")}
          onError={(e) => {
            if (activeSrcSet && !disableSrcSet) {
              setDisableSrcSet(true);
              return;
            }
            if (retryCount < MAX_RETRIES) {
              const nextRetry = retryCount + 1;
              retryTimerRef.current = setTimeout(() => {
                setRetryCount(nextRetry);
              }, nextRetry * 500);
              return;
            }
            console.warn(`[SmartImage] Failed to load image after ${MAX_RETRIES} retries:`, resolved);
            setStatus("error");
            if (externalOnError) externalOnError(e);
          }}
          className={`block ${className} transition-opacity duration-300 ${
            status === "loaded" ? "opacity-100" : "opacity-0"
          }`}
          {...rest}
        />
      )}
    </div>
  );
}
