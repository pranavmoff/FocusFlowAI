import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { getLocalDateInZone, shiftDateString } from "./date-utils";
import { computeHabitStats, detectNewHabitMilestone } from "./habit-streaks";
import { fetchAllHabitCompletions, resolveUserTimeZone } from "./query-helpers.server";

export const listHabitCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await (context.supabase as any)
      .from("habit_catalog")
      .select("id,category,name,description,icon,frequency,sort_order")
      .order("sort_order", { ascending: true });
    if (error) throw new Error(error.message);
    return {
      items: (data ?? []) as Array<{
        id: string;
        category: string;
        name: string;
        description: string | null;
        icon: string | null;
        frequency: string | null;
        sort_order: number;
      }>,
    };
  });

export const listMyHabits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        timezone: z.string().max(80).optional(),
        asOfDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .optional()
      .default({})
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const todayStr = getLocalDateInZone(tz);
    const viewDate = data.asOfDate && data.asOfDate <= todayStr ? data.asOfDate : todayStr;

    const [habitsRes, allCompletions] = await Promise.all([
      (context.supabase as any)
        .from("user_habits")
        .select(
          "id,name,category,icon,description,frequency,start_date,end_date,archived,created_at",
        )
        .eq("user_id", context.userId)
        .eq("archived", false)
        .order("created_at", { ascending: true }),
      // Fetch complete completion history (never truncated to 60 days)
      fetchAllHabitCompletions(context.supabase, context.userId),
    ]);
    if (habitsRes.error) throw new Error(habitsRes.error.message);

    const completionsByHabit = new Map<string, Set<string>>();
    for (const c of allCompletions) {
      if (c.completion_date > todayStr) continue;
      if (!completionsByHabit.has(c.user_habit_id)) {
        completionsByHabit.set(c.user_habit_id, new Set());
      }
      completionsByHabit.get(c.user_habit_id)!.add(c.completion_date);
    }

    let weeklyCompleted = 0;
    let weeklyScheduled = 0;
    let monthlyCompleted = 0;
    let monthlyScheduled = 0;
    let todayCompleted = 0;
    let todayScheduled = 0;

    const items = (habitsRes.data ?? []).map((h: any) => {
      const set = completionsByHabit.get(h.id) ?? new Set<string>();
      const stats = computeHabitStats(h, set, todayStr, viewDate);

      weeklyCompleted += stats.weekly_completed;
      weeklyScheduled += stats.weekly_scheduled;
      monthlyCompleted += stats.monthly_completed;
      monthlyScheduled += stats.monthly_scheduled;
      if (stats.completed_on_date) todayCompleted++;
      const slotForView = stats.weekly_calendar.find((s) => s.date === viewDate);
      if (slotForView?.scheduled) todayScheduled++;

      return {
        ...h,
        completed_today: stats.completed_on_date,
        current_streak: stats.current_streak,
        longest_streak: stats.longest_streak,
        completion_rate_30d: stats.completion_rate_30d,
        weekly_completed: stats.weekly_completed,
        weekly_scheduled: stats.weekly_scheduled,
        weekly_rate: stats.weekly_rate,
        monthly_completed: stats.monthly_completed,
        monthly_scheduled: stats.monthly_scheduled,
        monthly_rate: stats.monthly_rate,
        weekly_calendar: stats.weekly_calendar,
        milestones_achieved: stats.milestones_achieved,
        completion_dates: Array.from(set).sort(),
      };
    });

    const weeklyRate =
      weeklyScheduled > 0
        ? Math.min(100, Math.round((weeklyCompleted / weeklyScheduled) * 100))
        : 0;
    const monthlyRate =
      monthlyScheduled > 0
        ? Math.min(100, Math.round((monthlyCompleted / monthlyScheduled) * 100))
        : 0;
    const dailyRate =
      todayScheduled > 0 ? Math.min(100, Math.round((todayCompleted / todayScheduled) * 100)) : 0;

    return {
      todayStr,
      viewDate,
      items,
      scores: {
        daily: todayCompleted,
        dailyScheduled: todayScheduled,
        dailyRate,
        weekly: weeklyCompleted,
        weeklyScheduled,
        weeklyRate,
        monthly: monthlyCompleted,
        monthlyScheduled,
        monthlyRate,
      },
    };
  });

export const addHabit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        catalog_id: z.string().uuid().optional().nullable(),
        name: z.string().trim().min(1).max(80),
        category: z.string().trim().min(1).max(40),
        icon: z.string().trim().max(40).optional().nullable(),
        description: z.string().trim().max(280).optional().nullable(),
        frequency: z.enum(["daily", "weekdays", "weekends", "weekly"]).optional().default("daily"),
        start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        end_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
      })
      .refine((v) => !v.end_date || v.end_date >= v.start_date, {
        message: "End date cannot be before start date.",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await (context.supabase as any)
      .from("user_habits")
      .insert({
        user_id: context.userId,
        catalog_id: data.catalog_id ?? null,
        name: data.name,
        category: data.category,
        icon: data.icon ?? null,
        description: data.description ?? null,
        frequency: data.frequency,
        start_date: data.start_date,
        end_date: data.end_date ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const toggleHabitCompletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        user_habit_id: z.string().uuid(),
        completion_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        timezone: z.string().max(80).optional(),
        mode: z.enum(["toggle", "check", "uncheck"]).optional().default("toggle"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const todayStr = getLocalDateInZone(tz);

    if (data.completion_date > todayStr) {
      throw new Error("Cannot check in for a future date.");
    }

    const { data: habit, error: hErr } = await (context.supabase as any)
      .from("user_habits")
      .select("id,name,frequency,start_date,end_date")
      .eq("id", data.user_habit_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (hErr) throw new Error(hErr.message);
    if (!habit) throw new Error("Habit not found.");

    if (data.completion_date < habit.start_date) {
      throw new Error("Cannot check in before the habit's start date.");
    }
    if (habit.end_date && data.completion_date > habit.end_date) {
      throw new Error("Cannot check in after the habit's end date.");
    }

    const prevCompletions = await fetchAllHabitCompletions(context.supabase, context.userId);
    const prevSet = new Set(
      prevCompletions
        .filter((c) => c.user_habit_id === habit.id && c.completion_date <= todayStr)
        .map((c) => c.completion_date),
    );
    const prevStats = computeHabitStats(habit, prevSet, todayStr, todayStr);

    const { data: existing } = await (context.supabase as any)
      .from("habit_completions")
      .select("id")
      .eq("user_habit_id", data.user_habit_id)
      .eq("user_id", context.userId)
      .eq("completion_date", data.completion_date)
      .maybeSingle();

    let completed = false;
    let duplicateBlocked = false;

    if (existing) {
      if (data.mode === "check") {
        completed = true;
        duplicateBlocked = true;
      } else {
        const { error } = await (context.supabase as any)
          .from("habit_completions")
          .delete()
          .eq("id", existing.id)
          .eq("user_id", context.userId);
        if (error) throw new Error(error.message);
        completed = false;
        prevSet.delete(data.completion_date);
      }
    } else if (data.mode !== "uncheck") {
      const { error } = await (context.supabase as any).from("habit_completions").insert({
        user_id: context.userId,
        user_habit_id: data.user_habit_id,
        completion_date: data.completion_date,
      });
      if (error) {
        if (error.code === "23505") {
          completed = true;
          duplicateBlocked = true;
        } else {
          throw new Error(error.message);
        }
      } else {
        completed = true;
        prevSet.add(data.completion_date);
      }
    }

    const nextStats = computeHabitStats(habit, prevSet, todayStr, todayStr);
    const milestoneReached = completed
      ? detectNewHabitMilestone(prevStats.current_streak, nextStats.current_streak)
      : null;

    // Also evaluate streak as of a day prior to confirm non-zero baseline
    const priorDate = shiftDateString(data.completion_date, 0);
    return {
      completed,
      duplicateBlocked,
      completion_date: priorDate,
      current_streak: nextStats.current_streak,
      longest_streak: nextStats.longest_streak,
      milestoneReached,
    };
  });

export const deleteHabit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any)
      .from("user_habits")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
