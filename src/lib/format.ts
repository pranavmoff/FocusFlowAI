/** Shared date, time, duration, and singular/plural formatting helpers. */

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse a YYYY-MM-DD string as local calendar midnight (avoids UTC shift) or ISO timestamp. */
export function parseDateValue(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const match = DATE_ONLY_RE.exec(value.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const local = new Date(year, month, day);
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Return local YYYY-MM-DD string for a Date (defaults to today). */
export function toLocalDateString(d = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Standardized date format, e.g. "Dec 14, 2026". */
export function formatDate(value: string | Date | null | undefined, fallback = "—"): string {
  const d = parseDateValue(value);
  if (!d) return fallback;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Standardized long date format, e.g. "Monday, Dec 14, 2026". */
export function formatLongDate(value: string | Date | null | undefined, fallback = "—"): string {
  const d = parseDateValue(value);
  if (!d) return fallback;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Standardized short date format for chart axes, e.g. "Dec 14". */
export function formatShortDate(value: string | Date | null | undefined, fallback = "—"): string {
  const d = parseDateValue(value);
  if (!d) return fallback;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/** Standardized date and time format, e.g. "Dec 14, 2026, 9:30 PM". */
export function formatDateTime(value: string | Date | null | undefined, fallback = "—"): string {
  const d = parseDateValue(value);
  if (!d) return fallback;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Standardized duration format, e.g. "1h 30m", "2h", "45m". */
export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

/** Signed duration format preserving negative adjustments, e.g. "-1h", "45m". */
export function formatSignedDuration(minutes: number): string {
  const rounded = Math.round(minutes || 0);
  if (rounded < 0) return `-${formatDuration(Math.abs(rounded))}`;
  return formatDuration(rounded);
}

/** Return singular or plural noun based on count. */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

/** Format count + noun with automatic singular/plural handling, e.g. "1 entry", "3 entries". */
export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${pluralize(count, singular, plural)}`;
}
