/** Pure timezone-aware calendar date and reporting period helpers (client + server). */

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Return the browser's IANA timezone when available, otherwise "UTC". */
export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : "UTC";
  } catch {
    return "UTC";
  }
}

/** Validate an IANA timezone string. */
export function isValidTimeZone(tz: string | null | undefined): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Return YYYY-MM-DD in the given IANA timezone (defaults to UTC). */
export function getLocalDateInZone(timezone?: string | null, now = new Date()): string {
  const tz = isValidTimeZone(timezone) ? timezone! : "UTC";
  try {
    // en-CA formats reliably as YYYY-MM-DD
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    if (YMD_RE.test(formatted)) return formatted;
  } catch {
    // fallback below
  }
  return now.toISOString().slice(0, 10);
}

/** Parse YYYY-MM-DD into UTC midnight milliseconds (DST-free arithmetic). */
export function parseYmdUtcMs(ymd: string): number {
  const m = YMD_RE.exec(ymd);
  if (!m) return Number.NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Format UTC midnight ms back to YYYY-MM-DD. */
export function formatUtcMsToYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Shift a YYYY-MM-DD date string by deltaDays using pure calendar math. */
export function shiftDateString(ymd: string, deltaDays: number): string {
  const ms = parseYmdUtcMs(ymd);
  if (Number.isNaN(ms)) return ymd;
  return formatUtcMsToYmd(ms + deltaDays * 86_400_000);
}

/** Inclusive count of calendar days between two YYYY-MM-DD strings. */
export function daysBetweenInclusive(startYmd: string, endYmd: string): number {
  const s = parseYmdUtcMs(startYmd);
  const e = parseYmdUtcMs(endYmd);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 86_400_000) + 1;
}

/** Day of week (0 = Sun .. 6 = Sat) for a YYYY-MM-DD string. */
export function getWeekdayOfYmd(ymd: string): number {
  const ms = parseYmdUtcMs(ymd);
  return Number.isNaN(ms) ? 0 : new Date(ms).getUTCDay();
}

export type RollingPeriod = "weekly" | "monthly" | "yearly" | "month" | "quarter" | "year";

export interface PeriodRange {
  startStr: string;
  endStr: string;
  totalDays: number;
}

/** Compute exact inclusive rolling date boundaries in the user's timezone. */
export function getRollingPeriodRange(
  period: RollingPeriod,
  timezone?: string | null,
  now = new Date(),
): PeriodRange {
  const endStr = getLocalDateInZone(timezone, now);
  const lookbackDays =
    period === "weekly"
      ? 6
      : period === "month" || period === "monthly"
        ? 29
        : period === "quarter"
          ? 89
          : 364;
  const startStr = shiftDateString(endStr, -lookbackDays);
  return {
    startStr,
    endStr,
    totalDays: lookbackDays + 1,
  };
}
