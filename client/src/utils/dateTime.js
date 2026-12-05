/**
 * Centralized India Standard Time (IST / Asia/Kolkata) date & time utilities.
 *
 * All displayed dates and times across Admin, Seller, User, and Storefront UIs
 * must use these helpers so timestamps are consistently shown in IST (+05:30).
 */

export const APP_TIMEZONE = "Asia/Kolkata";

const HAS_TZ_REGEX = /(Z|[+-]\d{2}:?\d{2})$/i;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_NAIVE_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Parse a timestamp value safely.
 * - Date-only strings (YYYY-MM-DD) are interpreted as IST midnight (+05:30).
 * - ISO datetime strings without a timezone offset are treated as UTC (matching
 *   MongoDB/PyMongo naive UTC serialization) instead of browser-local time.
 */
export function parseTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;

    let normalized = trimmed;
    if (DATE_ONLY_REGEX.test(trimmed)) {
      normalized = `${trimmed}T00:00:00+05:30`;
    } else if (ISO_NAIVE_DATETIME_REGEX.test(trimmed) && !HAS_TZ_REGEX.test(trimmed)) {
      normalized = `${trimmed.replace(" ", "T")}Z`;
    }

    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Format as "30 Nov 2026, 10:30 AM IST".
 */
export function formatIndianDateTime(value, fallback = "-") {
  const date = parseTimestamp(value);
  if (!date) return fallback;

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
}

/**
 * Format as "30 Nov 2026" in IST.
 */
export function formatIndianDate(value, fallback = "-") {
  const date = parseTimestamp(value);
  if (!date) return fallback;

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Format as "10:30 AM IST" in IST.
 */
export function formatIndianTime(value, fallback = "-") {
  const date = parseTimestamp(value);
  if (!date) return fallback;

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
}

/**
 * Return "YYYY-MM-DD" in IST (for <input type="date"> and CSV filenames).
 */
export function getIndianDateInputValue(value = new Date()) {
  const date = parseTimestamp(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Return "YYYY-MM-DDTHH:mm" in IST (for <input type="datetime-local">).
 */
export function getIndianDateTimeInputValue(value = new Date()) {
  const date = parseTimestamp(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

/**
 * Convert a datetime-local value ("YYYY-MM-DDTHH:mm") entered in IST
 * into an ISO UTC string for backend storage.
 */
export function istDateTimeInputToUTC(localValue) {
  if (!localValue) return null;
  const normalized = localValue.length === 16 ? `${localValue}:00+05:30` : `${localValue}+05:30`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Get UTC Date bounds corresponding to Indian (IST) calendar ranges.
 * Supports: "today", "yesterday", "7d", "7days", "30d", "30days", "this_week", "this_month", "all".
 */
export function getISTDateRangeBounds(rangeKey) {
  if (!rangeKey || rangeKey === "all") {
    return { start: null, end: null };
  }
  const now = new Date();
  const todayIST = getIndianDateInputValue(now);
  const startOfTodayIST = new Date(`${todayIST}T00:00:00+05:30`);
  const endOfTodayIST = new Date(`${todayIST}T23:59:59.999+05:30`);

  const dayMs = 24 * 60 * 60 * 1000;

  if (rangeKey === "today") {
    return { start: startOfTodayIST, end: endOfTodayIST };
  }
  if (rangeKey === "yesterday") {
    return {
      start: new Date(startOfTodayIST.getTime() - dayMs),
      end: new Date(startOfTodayIST.getTime() - 1),
    };
  }
  if (rangeKey === "7d" || rangeKey === "7days") {
    return {
      start: new Date(startOfTodayIST.getTime() - 6 * dayMs),
      end: endOfTodayIST,
    };
  }
  if (rangeKey === "this_week") {
    const istDayIndex = new Date(startOfTodayIST.getTime() + 5.5 * 3600 * 1000).getUTCDay();
    const daysSinceMonday = (istDayIndex + 6) % 7;
    return {
      start: new Date(startOfTodayIST.getTime() - daysSinceMonday * dayMs),
      end: endOfTodayIST,
    };
  }
  if (rangeKey === "30d" || rangeKey === "30days") {
    return {
      start: new Date(startOfTodayIST.getTime() - 29 * dayMs),
      end: endOfTodayIST,
    };
  }
  if (rangeKey === "this_month") {
    const monthStart = `${todayIST.slice(0, 8)}01`;
    return {
      start: new Date(`${monthStart}T00:00:00+05:30`),
      end: endOfTodayIST,
    };
  }
  return { start: null, end: null };
}

/**
 * Current IST year (e.g. for copyright footer).
 */
export function getIndianYear() {
  return Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: APP_TIMEZONE,
      year: "numeric",
    }).format(new Date())
  );
}
