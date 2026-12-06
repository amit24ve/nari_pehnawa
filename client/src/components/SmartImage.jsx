import React, { useState, useEffect } from "react";
import { ImageOff } from "lucide-react";
import { resolveImageUrl, buildResponsiveSrcSet } from "../utils/imageUrl";

/**
 * Production image component:
 * - Shows a neutral skeleton while loading.
 * - Uses responsive srcSet variants when available, with automatic fallback to primary src.
 * - Shows a clean neutral error state if the image fails to load (never swaps to a dummy/old image).
 * - Resets state whenever `src` changes so stale images never linger across product navigation.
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
  const [status, setStatus] = useState(resolved ? "loading" : "error");
  const [disableSrcSet, setDisableSrcSet] = useState(false);

  useEffect(() => {
    setStatus(resolved ? "loading" : "error");
    setDisableSrcSet(false);
  }, [resolved]);

  const activeSrcSet = !disableSrcSet ? computedSrcSet : undefined;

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
          key={`${resolved}-${disableSrcSet ? "primary" : "srcset"}`}
          src={resolved}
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
