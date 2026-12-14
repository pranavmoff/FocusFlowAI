import { formatDuration } from "./format.ts";

export const DAILY_MAX_MINUTES = 1440;
export const DEFAULT_ACTIVITY_PAGE_SIZE = 10;
export const ACTIVITY_PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

export type ActivitySortBy = "newest" | "oldest" | "duration_desc" | "duration_asc";

export interface DailyLimitCheckInput {
  /** Sum of all currently stored duration_minutes on the target activity_date. */
  existingDayMinutes: number;
  /** New signed duration_minutes being inserted or updated. */
  deltaMinutes: number;
  /** When updating an existing row on the same activity_date, pass its previous duration_minutes. */
  previousRowMinutesOnSameDate?: number;
}

export type DailyLimitCheckResult =
  | {
      ok: true;
      otherMinutes: number;
      newTotal: number;
      remainingMinutes: number;
    }
  | {
      ok: false;
      error: string;
      otherMinutes: number;
      remainingMinutes: number;
    };

/** Validate that a daily activity insert or update keeps the day's total within [0, 1440] minutes. */
export function validateDailyActivityChange({
  existingDayMinutes,
  deltaMinutes,
  previousRowMinutesOnSameDate = 0,
}: DailyLimitCheckInput): DailyLimitCheckResult {
  const otherMinutes = Math.round(existingDayMinutes - previousRowMinutesOnSameDate);
  const remainingMinutes = Math.max(0, DAILY_MAX_MINUTES - otherMinutes);

  if (!Number.isFinite(deltaMinutes) || deltaMinutes === 0) {
    return {
      ok: false,
      error: "Duration must be a non-zero number of minutes.",
      otherMinutes,
      remainingMinutes,
    };
  }

  if (Math.abs(deltaMinutes) > DAILY_MAX_MINUTES) {
    return {
      ok: false,
      error: "A single entry cannot exceed 24 hours (1,440 minutes).",
      otherMinutes,
      remainingMinutes,
    };
  }

  const newTotal = otherMinutes + deltaMinutes;

  if (newTotal < 0) {
    return {
      ok: false,
      error:
        otherMinutes <= 0
          ? "Cannot log a negative correction on a date with 0 tracked minutes."
          : `Correction exceeds tracked time: only ${formatDuration(otherMinutes)} (${otherMinutes}m) logged on this date.`,
      otherMinutes,
      remainingMinutes,
    };
  }

  if (newTotal > DAILY_MAX_MINUTES) {
    // Allow valid reductions on legacy dates that exceeded 1,440m prior to migration
    const isValidLegacyReduction =
      deltaMinutes < previousRowMinutesOnSameDate && newTotal < existingDayMinutes;
    if (!isValidLegacyReduction) {
      return {
        ok: false,
        error:
          remainingMinutes === 0
            ? "Daily limit of 24 hours (1,440m) reached for this date. Edit an existing entry or log a negative correction."
            : `Exceeds the 24-hour daily limit: ${formatDuration(remainingMinutes)} (${remainingMinutes}m) remaining on this date.`,
        otherMinutes,
        remainingMinutes,
      };
    }
  }

  return {
    ok: true,
    otherMinutes,
    newTotal,
    remainingMinutes: Math.max(0, DAILY_MAX_MINUTES - newTotal),
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  fromIndex: number;
  toIndex: number;
  rangeStart: number;
  rangeEnd: number;
}

/** Compute clamped page metadata and Supabase inclusive range bounds. */
export function computePaginationMeta(
  totalCount: number,
  requestedPage: number,
  pageSize: number,
): PaginationMeta {
  const safeTotal = Math.max(0, Math.floor(totalCount));
  const safePageSize = Math.max(1, Math.min(100, Math.floor(pageSize)));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safePageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(requestedPage)));
  const fromIndex = (page - 1) * safePageSize;
  const toIndex = fromIndex + safePageSize - 1;
  const rangeStart = safeTotal === 0 ? 0 : fromIndex + 1;
  const rangeEnd = safeTotal === 0 ? 0 : Math.min(safeTotal, fromIndex + safePageSize);

  return {
    page,
    pageSize: safePageSize,
    totalCount: safeTotal,
    totalPages,
    fromIndex,
    toIndex,
    rangeStart,
    rangeEnd,
  };
}
