import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateText, Output } from "ai";
import { getAiModel, aiTimeoutSignal } from "./ai-provider.server";
import type { Category, ActivityRow } from "./scoring";
import { computeMetrics, derivePersona } from "./scoring";
import { getLocalDateInZone, shiftDateString } from "./date-utils";
import {
  fetchAllActivitiesInRange,
  fetchAllHabitCompletions,
  resolveUserTimeZone,
} from "./query-helpers.server";
import {
  DAILY_MAX_MINUTES,
  DEFAULT_ACTIVITY_PAGE_SIZE,
  computePaginationMeta,
  validateDailyActivityChange,
} from "./activity-validation";

const CATEGORIES = [
  "learning",
  "work",
  "fitness",
  "wellness",
  "entertainment",
  "personal",
  "social",
  "sleep",
  "other",
] as const;

/** Deterministic keyword fallback so common activities never get stuck in "other".
 *  Returns null if no keyword matches. Order matters: most specific first. */
function keywordClassify(name: string): { category: Category; score: number } | null {
  const n = ` ${name.toLowerCase()} `;
  const has = (...words: string[]) =>
    words.some(
      (w) => n.includes(` ${w} `) || n.includes(`${w} `) || n.includes(` ${w}`) || n === ` ${w} `,
    );
  if (
    has(
      "gym",
      "workout",
      "run",
      "running",
      "jog",
      "jogging",
      "cycling",
      "cycle",
      "yoga",
      "swim",
      "swimming",
      "fitness",
      "exercise",
      "cardio",
      "lifting",
      "weights",
      "sports",
      "football",
      "basketball",
      "cricket",
      "tennis",
      "badminton",
      "walk",
      "walking",
      "hike",
      "hiking",
    )
  )
    return { category: "fitness", score: 8 };
  if (has("sleep", "sleeping", "nap", "rest")) return { category: "sleep", score: 5 };
  if (
    has(
      "meditate",
      "meditation",
      "journaling",
      "journal",
      "breathwork",
      "therapy",
      "mindfulness",
      "stretching",
      "stretch",
    )
  )
    return { category: "wellness", score: 7 };
  if (
    has(
      "study",
      "studying",
      "read",
      "reading",
      "learn",
      "learning",
      "course",
      "lecture",
      "tutorial",
      "homework",
      "revision",
      "practice",
      "coding",
      "programming",
      "leetcode",
    )
  )
    return { category: "learning", score: 9 };
  if (
    has(
      "work",
      "working",
      "meeting",
      "email",
      "emails",
      "office",
      "project",
      "client",
      "deepwork",
      "standup",
      "review",
      "design",
      "writing",
      "build",
      "building",
      "ship",
      "shipping",
    )
  )
    return { category: "work", score: 7 };
  if (
    has(
      "instagram",
      "insta",
      "reels",
      "reel",
      "tiktok",
      "youtube",
      "shorts",
      "netflix",
      "movie",
      "movies",
      "series",
      "tv",
      "show",
      "gaming",
      "game",
      "games",
      "scroll",
      "scrolling",
      "twitter",
      "x",
    )
  )
    return { category: "entertainment", score: -5 };
  if (
    has(
      "family",
      "mom",
      "dad",
      "parents",
      "temple",
      "prayer",
      "pray",
      "grocery",
      "groceries",
      "cooking",
      "cook",
      "cleaning",
      "clean",
      "laundry",
      "chores",
      "shopping",
      "errands",
    )
  )
    return { category: "personal", score: 5 };
  if (
    has(
      "friends",
      "party",
      "hangout",
      "date",
      "dinner",
      "lunch",
      "brunch",
      "social",
      "call",
      "catchup",
    )
  )
    return { category: "social", score: 4 };
  return null;
}

function formatPgActivityError(err: { code?: string; message?: string } | null): string {
  const msg = err?.message ?? "Could not save activity";
  if (err?.code === "23514" || msg.includes("Daily activity limit") || msg.includes("negative")) {
    return msg;
  }
  return msg;
}

async function fetchDayTotalMinutes(
  supabase: any,
  userId: string,
  activityDate: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("activities")
    .select("duration_minutes")
    .eq("user_id", userId)
    .eq("activity_date", activityDate);
  if (error) throw new Error(error.message);
  return (data ?? []).reduce((sum: number, row: { duration_minutes: number }) => {
    return sum + (row.duration_minutes ?? 0);
  }, 0);
}

/** Get total and remaining available minutes for a given date. */
export const getDailyActivitySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        activity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const totalMinutes = await fetchDayTotalMinutes(
      context.supabase,
      context.userId,
      data.activity_date,
    );
    return {
      activity_date: data.activity_date,
      totalMinutes,
      remainingMinutes: Math.max(0, DAILY_MAX_MINUTES - totalMinutes),
      maxMinutes: DAILY_MAX_MINUTES,
    };
  });

/** Add a single activity or valid negative correction. Enforces 1,440-minute daily cap. */
export const addActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        activity_name: z.string().trim().min(1).max(120),
        sub_activity: z.string().trim().max(120).optional().nullable(),
        hours: z.number().min(-24).max(24).optional(),
        minutes: z.number().int().min(-1440).max(1440).optional(),
        activity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .refine((v) => (v.minutes != null ? v.minutes !== 0 : (v.hours ?? 0) !== 0), {
        message: "Duration must be non-zero",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const normalized = data.activity_name.trim().toLowerCase();
    const duration_minutes =
      data.minutes != null ? Math.trunc(data.minutes) : Math.round((data.hours ?? 0) * 60);
    if (duration_minutes === 0 || Math.abs(duration_minutes) > DAILY_MAX_MINUTES) {
      throw new Error("Duration must be between -1,440 and 1,440 minutes (non-zero).");
    }

    const existingDayMinutes = await fetchDayTotalMinutes(
      context.supabase,
      context.userId,
      data.activity_date,
    );
    const check = validateDailyActivityChange({
      existingDayMinutes,
      deltaMinutes: duration_minutes,
    });
    if (!check.ok) {
      throw new Error(check.error);
    }

    let category: Category = "other";
    let score = 0;

    const { data: exact } = await context.supabase
      .from("activity_dataset")
      .select("category,score")
      .eq("activity_name", normalized)
      .maybeSingle();
    if (exact) {
      category = exact.category;
      score = exact.score;
    } else {
      const { data: kb } = await context.supabase
        .from("activity_knowledge_base")
        .select("category,score")
        .eq("activity_name", normalized)
        .maybeSingle();
      if (kb) {
        category = kb.category;
        score = kb.score;
      }
    }
    // Deterministic keyword fallback — guarantees common activities land in
    // the right category even if dataset/kb lookups return nothing or fail.
    if (category === "other" && score === 0) {
      const kw = keywordClassify(normalized);
      if (kw) {
        category = kw.category;
        score = kw.score;
      }
    }

    const { data: inserted, error } = await (context.supabase as any)
      .from("activities")
      .insert({
        user_id: context.userId,
        name: data.activity_name.trim(),
        sub_activity: data.sub_activity?.trim() || null,
        normalized_name: normalized,
        category,
        score,
        duration_minutes,
        activity_date: data.activity_date,
      })
      .select("id")
      .single();
    if (error) throw new Error(formatPgActivityError(error));

    return {
      id: inserted!.id,
      needsClassification: category === "other" && score === 0,
      dayTotalMinutes: check.newTotal,
      remainingMinutes: check.remainingMinutes,
    };
  });

/** Background-classify a stored activity. Failures are swallowed — saving must never depend on AI. */
export const classifyActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    try {
      const { data: row } = await context.supabase
        .from("activities")
        .select("id,normalized_name,category,score")
        .eq("id", data.id)
        .maybeSingle();
      if (!row) return { ok: false };
      if (row.category !== "other" || row.score !== 0) return { ok: true, cached: true };

      const name = row.normalized_name;

      // 1. Deterministic keyword fallback — fastest, never fails.
      const kw0 = keywordClassify(name);
      if (kw0) {
        await context.supabase
          .from("activities")
          .update({ category: kw0.category, score: kw0.score })
          .eq("id", row.id);
        await context.supabase
          .from("activity_knowledge_base")
          .insert({
            activity_name: name,
            category: kw0.category,
            score: kw0.score,
            confidence: 0.9,
            source: "keyword",
          })
          .then(
            () => {},
            () => {},
          );
        return { ok: true };
      }

      // 2. dataset keyword overlap
      const tokens = name.split(/\s+/).filter((t: string) => t.length > 2);
      if (tokens.length) {
        const { data: kw } = await context.supabase
          .from("activity_dataset")
          .select("category,score")
          .overlaps("keywords", tokens)
          .limit(1);
        if (kw && kw.length) {
          await context.supabase
            .from("activities")
            .update({ category: kw[0].category, score: kw[0].score })
            .eq("id", row.id);
          return { ok: true };
        }
      }

      // Gemini fallback
      const { experimental_output } = await generateText({
        model: getAiModel(),
        abortSignal: aiTimeoutSignal(),
        experimental_output: Output.object({
          schema: z.object({
            category: z.enum(CATEGORIES),
            score: z.number().int().min(-10).max(10),
          }),
        }),
        prompt: `Classify the activity "${name}" for a productivity tracker.
Categories: learning, work, fitness, wellness, entertainment, personal, social, sleep, other.
Score: -10 (very distracting) to +10 (deeply productive).
Examples: study=+10, gym=+8, instagram=-5, reels=-8, meditation=+7, sleep=+5.`,
      });

      await context.supabase
        .from("activity_knowledge_base")
        .insert({
          activity_name: name,
          category: experimental_output.category,
          score: experimental_output.score,
          confidence: 0.7,
          source: "gemini",
        })
        .then(
          () => {},
          () => {},
        );
      await context.supabase
        .from("activities")
        .update({ category: experimental_output.category, score: experimental_output.score })
        .eq("id", row.id);
      return { ok: true };
    } catch (e) {
      console.error("[classifyActivity] failed", e);
      return { ok: false };
    }
  });

/** Update name / hours / date of an existing activity. Triggers re-classification if name changed. */
export const updateActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        activity_name: z.string().trim().min(1).max(120),
        sub_activity: z.string().trim().max(120).optional().nullable(),
        hours: z.number().min(-24).max(24).optional(),
        minutes: z.number().int().min(-1440).max(1440).optional(),
        activity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .refine((v) => (v.minutes != null ? v.minutes !== 0 : (v.hours ?? 0) !== 0), {
        message: "Duration must be non-zero",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const normalized = data.activity_name.trim().toLowerCase();
    const { data: existing } = await context.supabase
      .from("activities")
      .select("id,normalized_name,duration_minutes,activity_date")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!existing) throw new Error("Activity not found");

    const nameChanged = existing.normalized_name !== normalized;

    const duration_minutes =
      data.minutes != null ? Math.trunc(data.minutes) : Math.round((data.hours ?? 0) * 60);
    if (duration_minutes === 0 || Math.abs(duration_minutes) > DAILY_MAX_MINUTES) {
      throw new Error("Duration must be between -1,440 and 1,440 minutes (non-zero).");
    }

    if (existing.activity_date !== data.activity_date && existing.duration_minutes > 0) {
      const oldDayMinutes = await fetchDayTotalMinutes(
        context.supabase,
        context.userId,
        existing.activity_date,
      );
      if (oldDayMinutes - existing.duration_minutes < 0) {
        throw new Error(
          `Cannot move this activity off ${existing.activity_date} while negative adjustments depend on its duration.`,
        );
      }
    }

    const targetDayMinutes = await fetchDayTotalMinutes(
      context.supabase,
      context.userId,
      data.activity_date,
    );
    const check = validateDailyActivityChange({
      existingDayMinutes: targetDayMinutes,
      deltaMinutes: duration_minutes,
      previousRowMinutesOnSameDate:
        existing.activity_date === data.activity_date ? existing.duration_minutes : 0,
    });
    if (!check.ok) {
      throw new Error(check.error);
    }

    const patch: any = {
      name: data.activity_name.trim(),
      sub_activity: data.sub_activity?.trim() || null,
      normalized_name: normalized,
      duration_minutes,
      activity_date: data.activity_date,
    };
    if (nameChanged) {
      patch.category = "other";
      patch.score = 0;
    }

    const { error } = await (context.supabase as any)
      .from("activities")
      .update(patch)
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(formatPgActivityError(error));
    return {
      id: data.id,
      needsClassification: nameChanged,
      dayTotalMinutes: check.newTotal,
      remainingMinutes: check.remainingMinutes,
    };
  });

/** Delete an activity. */
export const deleteActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: existing } = await context.supabase
      .from("activities")
      .select("id,activity_date,duration_minutes")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (existing && existing.duration_minutes > 0) {
      const dayTotal = await fetchDayTotalMinutes(
        context.supabase,
        context.userId,
        existing.activity_date,
      );
      if (dayTotal - existing.duration_minutes < 0) {
        throw new Error(
          "Remove or reduce negative adjustments on this date first so tracked time stays at or above 0 minutes.",
        );
      }
    }

    const { error } = await context.supabase
      .from("activities")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Dashboard data: last 30 days + computed metrics. */
export const getDashboardData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        timezone: z.string().max(80).optional(),
      })
      .optional()
      .default({})
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const todayStr = getLocalDateInZone(tz);
    const since30Str = shiftDateString(todayStr, -29);
    const since7Str = shiftDateString(todayStr, -6);

    const [rows, habitCompletions] = await Promise.all([
      fetchAllActivitiesInRange<ActivityRow & { created_at?: string }>(
        context.supabase,
        context.userId,
        since30Str,
        todayStr,
        "name,category,score,duration_minutes,activity_date,created_at",
      ),
      fetchAllHabitCompletions(context.supabase, context.userId, since7Str, todayStr),
    ]);

    const week = rows.filter((r) => r.activity_date >= since7Str && r.activity_date <= todayStr);
    const metrics = computeMetrics(week, 7, habitCompletions.length);
    const persona = derivePersona(metrics);

    let streak = 0;
    {
      const prodMinutesByDate = new Map<string, number>();
      for (const r of rows) {
        if (r.score >= 5) {
          prodMinutesByDate.set(
            r.activity_date,
            (prodMinutesByDate.get(r.activity_date) ?? 0) + r.duration_minutes,
          );
        }
      }
      let cursor = todayStr;
      while ((prodMinutesByDate.get(cursor) ?? 0) > 0) {
        streak++;
        cursor = shiftDateString(cursor, -1);
      }
    }

    return { rows, metrics, persona, streak, todayStr };
  });

const RecentActivitiesSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(DEFAULT_ACTIVITY_PAGE_SIZE),
    search: z.string().trim().max(120).optional().default(""),
    category: z
      .enum(["all", ...CATEGORIES])
      .optional()
      .default("all"),
    sortBy: z
      .enum(["newest", "oldest", "duration_desc", "duration_asc"])
      .optional()
      .default("newest"),
  })
  .optional()
  .default({});

function applyRecentFilters(
  query: any,
  userId: string,
  search: string,
  category: string,
  sortBy: "newest" | "oldest" | "duration_desc" | "duration_asc",
) {
  let q = query.eq("user_id", userId);
  if (category && category !== "all") {
    q = q.eq("category", category);
  }
  if (search) {
    const escaped = search.replace(/[%_\\]/g, "\\$&").replace(/,/g, "");
    if (escaped) {
      q = q.or(`name.ilike.%${escaped}%,sub_activity.ilike.%${escaped}%`);
    }
  }
  if (sortBy === "oldest") {
    q = q.order("activity_date", { ascending: true }).order("created_at", { ascending: true });
  } else if (sortBy === "duration_desc") {
    q = q
      .order("duration_minutes", { ascending: false })
      .order("activity_date", { ascending: false })
      .order("created_at", { ascending: false });
  } else if (sortBy === "duration_asc") {
    q = q
      .order("duration_minutes", { ascending: true })
      .order("activity_date", { ascending: false })
      .order("created_at", { ascending: false });
  } else {
    q = q.order("activity_date", { ascending: false }).order("created_at", { ascending: false });
  }
  return q;
}

/** Paginated recent activities feed with backend sorting and filtering. */
export const listRecentActivities = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RecentActivitiesSchema.parse(d))
  .handler(async ({ data, context }) => {
    const initialFrom = (data.page - 1) * data.pageSize;
    const initialTo = initialFrom + data.pageSize - 1;

    const baseQuery = (context.supabase as any)
      .from("activities")
      .select("id,name,sub_activity,category,score,duration_minutes,activity_date,created_at", {
        count: "exact",
      });
    const {
      data: rows,
      error,
      count,
    } = await applyRecentFilters(
      baseQuery,
      context.userId,
      data.search,
      data.category,
      data.sortBy,
    ).range(initialFrom, initialTo);
    if (error) throw new Error(error.message);

    const totalCount = count ?? 0;
    const meta = computePaginationMeta(totalCount, data.page, data.pageSize);
    let items = rows ?? [];

    // If requested page exceeded totalPages (e.g. after deleting last row on last page), fetch clamped page
    if (meta.page !== data.page && totalCount > 0) {
      const fallbackQuery = (context.supabase as any)
        .from("activities")
        .select("id,name,sub_activity,category,score,duration_minutes,activity_date,created_at");
      const { data: clampedRows, error: clampErr } = await applyRecentFilters(
        fallbackQuery,
        context.userId,
        data.search,
        data.category,
        data.sortBy,
      ).range(meta.fromIndex, meta.toIndex);
      if (clampErr) throw new Error(clampErr.message);
      items = clampedRows ?? [];
    }

    return {
      items,
      page: meta.page,
      pageSize: meta.pageSize,
      totalCount: meta.totalCount,
      totalPages: meta.totalPages,
      rangeStart: meta.rangeStart,
      rangeEnd: meta.rangeEnd,
    };
  });
