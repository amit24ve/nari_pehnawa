const API_BASE = import.meta.env.VITE_API_URL || "https://naripehnawa.com:7100";

let lastKnownVersion = null;
let started = false;
const SYNC_CHANNEL = "np_store_sync";
const SYNC_STORAGE_KEY = "np_store_sync_ts";

export function getLastCacheVersion() {
  return lastKnownVersion;
}

function notifyInvalidation(version, scopes = ["all"]) {
  if (version && lastKnownVersion && String(version) === String(lastKnownVersion)) {
    return;
  }
  if (version) {
    lastKnownVersion = version;
  }
  window.dispatchEvent(
    new CustomEvent("np_cache_invalidated", {
      detail: { version, scopes },
    })
  );
}

/**
 * Immediately invalidate cache in the current tab AND broadcast to all open tabs.
 */
export function broadcastCacheInvalidation(scopes = ["all"]) {
  if (typeof window === "undefined") return;
  const version = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  notifyInvalidation(version, scopes);
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(SYNC_CHANNEL);
      bc.postMessage({ version, scopes });
      bc.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
  try {
    localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify({ version, scopes, ts: Date.now() }));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Subscribe to backend SSE cache invalidation events with visibilitychange + periodic fallback.
 * Returns a cleanup function.
 */
export function startCacheSync() {
  if (started || typeof window === "undefined") {
    return () => {};
  }
  started = true;

  let es = null;
  let fallbackTimer = null;

  const checkVersionFallback = async () => {
    try {
      const res = await fetch(`${API_BASE}/cache/version`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.version) {
        if (lastKnownVersion === null) {
          lastKnownVersion = data.version;
        } else if (String(data.version) !== String(lastKnownVersion)) {
          notifyInvalidation(data.version, ["all"]);
        }
      }
    } catch {
      // ignore transient network errors
    }
  };

  if (typeof EventSource !== "undefined") {
    try {
      es = new EventSource(`${API_BASE}/cache/events`);
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data?.version) return;
          if (lastKnownVersion === null || (data.scopes || []).includes("init")) {
            lastKnownVersion = data.version;
            return;
          }
          notifyInvalidation(data.version, data.scopes || ["all"]);
        } catch {
          // ignore malformed event
        }
      };
      es.onerror = () => {
        // Browser EventSource auto-reconnects; fallback timer handles offline periods
      };
    } catch {
      es = null;
    }
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      checkVersionFallback();
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  let bc = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(SYNC_CHANNEL);
      bc.onmessage = (event) => {
        const data = event?.data;
        if (data?.version) {
          notifyInvalidation(data.version, data.scopes || ["all"]);
        }
      };
    } catch {
      bc = null;
    }
  }

  const onStorageSync = (e) => {
    if (e.key === SYNC_STORAGE_KEY && e.newValue) {
      try {
        const data = JSON.parse(e.newValue);
        if (data?.version) {
          notifyInvalidation(data.version, data.scopes || ["all"]);
        }
      } catch {
        // ignore
      }
    }
  };
  window.addEventListener("storage", onStorageSync);

  fallbackTimer = setInterval(checkVersionFallback, 60000);

  return () => {
    started = false;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("storage", onStorageSync);
    if (bc) bc.close();
    if (fallbackTimer) clearInterval(fallbackTimer);
    if (es) es.close();
  };
}
