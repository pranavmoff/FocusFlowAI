import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { computeMetrics, type ActivityRow } from "./scoring";
import { getLocalDateInZone } from "./date-utils";
import {
  fetchAllActivitiesInRange,
  fetchAllHabitCompletions,
  resolveUserTimeZone,
} from "./query-helpers.server";

function monthBounds(year: number, month: number) {
  const start = new Date(Date.UTC(year, month, 1));
  const end = new Date(Date.UTC(year, month + 1, 0));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function emotionColor(em: string) {
  return (
    (
      {
        happy: "#facc15",
        calm: "#3b82f6",
        excited: "#f97316",
        sad: "#a855f7",
        angry: "#ef4444",
        anxious: "#14b8a6",
        tired: "#64748b",
        frustrated: "#f43f5e",
        grateful: "#ec4899",
        confident: "#10b981",
      } as Record<string, string>
    )[em] ?? "#6b7280"
  );
}

export const getCalendarMonth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        year: z.number().int().min(2000).max(2100),
        month: z.number().int().min(0).max(11),
        timezone: z.string().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const { start, end } = monthBounds(data.year, data.month);
    const [acts, habits, tasksRes, emoRes] = await Promise.all([
      fetchAllActivitiesInRange<ActivityRow>(context.supabase, context.userId, start, end),
      fetchAllHabitCompletions(context.supabase, context.userId, start, end),
      (context.supabase as any)
        .from("tasks")
        .select("completed_at,completed")
        .eq("user_id", context.userId)
        .eq("completed", true)
        .not("completed_at", "is", null)
        .gte("completed_at", start)
        .lte("completed_at", end + "T23:59:59.999Z"),
      (context.supabase as any)
        .from("emotion_entries")
        .select("emotion,created_at")
        .eq("user_id", context.userId)
        .gte("created_at", start)
        .lte("created_at", end + "T23:59:59.999Z"),
    ]);

    const days: Record<
      string,
      {
        date: string;
        activities: number;
        total_minutes: number;
        habits_completed: number;
        tasks_completed: number;
        emotions: string[];
        activityRows: ActivityRow[];
      }
    > = {};

    function ensure(d: string) {
      days[d] ??= {
        date: d,
        activities: 0,
        total_minutes: 0,
        habits_completed: 0,
        tasks_completed: 0,
        emotions: [],
        activityRows: [],
      };
      return days[d];
    }

    for (const a of acts) {
      const d = ensure(a.activity_date);
      d.activities++;
      d.total_minutes += a.duration_minutes ?? 0;
      d.activityRows.push(a);
    }
    for (const h of habits) {
      ensure(h.completion_date).habits_completed++;
    }
    for (const t of tasksRes.data ?? []) {
      if (!t.completed_at) continue;
      const localDate = getLocalDateInZone(tz, new Date(t.completed_at));
      if (localDate >= start && localDate <= end) {
        ensure(localDate).tasks_completed++;
      }
    }
    for (const e of emoRes.data ?? []) {
      const localDate = getLocalDateInZone(tz, new Date(e.created_at));
      if (localDate >= start && localDate <= end) {
        ensure(localDate).emotions.push(e.emotion);
      }
    }

    // Use unified FocusFlow scoring methodology (windowDays = 1) per day
    const result = Object.values(days).map((d) => {
      const m = computeMetrics(d.activityRows, 1, d.habits_completed);
      const dayScore =
        d.activityRows.length > 0 && d.total_minutes > 0
          ? m.focusFlowScore
          : Math.min(10, d.habits_completed);

      const counts: Record<string, number> = {};
      for (const em of d.emotions) counts[em] = (counts[em] ?? 0) + 1;
      const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

      return {
        date: d.date,
        activities: d.activities,
        total_minutes: Math.max(0, d.total_minutes),
        habits_completed: d.habits_completed,
        tasks_completed: d.tasks_completed,
        emotions: d.emotions,
        score: dayScore,
        score_band: dayScore >= 70 ? "high" : dayScore >= 40 ? "mid" : "low",
        dominant_emotion: dominant,
        emotion_color: dominant ? emotionColor(dominant) : null,
      };
    });

    return { days: result };
  });

export const getDaySummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        timezone: z.string().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const start = data.date;
    // Widen UTC query +/-1 day then filter in user's timezone so edge hours never miss
    const [actsRes, habRes, tasksRes, emoRes] = await Promise.all([
      (context.supabase as any)
        .from("activities")
        .select("id,name,sub_activity,category,score,duration_minutes,activity_date")
        .eq("user_id", context.userId)
        .eq("activity_date", start),
      (context.supabase as any)
        .from("habit_completions")
        .select("user_habit_id")
        .eq("user_id", context.userId)
        .eq("completion_date", start),
      (context.supabase as any)
        .from("tasks")
        .select("id,title,priority,completed_at")
        .eq("user_id", context.userId)
        .eq("completed", true)
        .not("completed_at", "is", null),
      (context.supabase as any)
        .from("emotion_entries")
        .select("id,emotion,created_at")
        .eq("user_id", context.userId),
    ]);

    const dayTasks = (tasksRes.data ?? []).filter(
      (t: any) => t.completed_at && getLocalDateInZone(tz, new Date(t.completed_at)) === start,
    );
    const emotions = (emoRes.data ?? []).filter(
      (e: any) => getLocalDateInZone(tz, new Date(e.created_at)) === start,
    );

    let habitNames: any[] = [];
    if (habRes.data?.length) {
      const ids = habRes.data.map((h: any) => h.user_habit_id);
      const { data: h2 } = await (context.supabase as any)
        .from("user_habits")
        .select("id,name,icon,category")
        .in("id", ids);
      habitNames = h2 ?? [];
    }

    const acts = (actsRes.data ?? []) as Array<
      ActivityRow & { id: string; sub_activity: string | null }
    >;
    const totalMin = acts.reduce((s, a) => s + (a.duration_minutes ?? 0), 0);
    const metrics = computeMetrics(acts, 1, habRes.data?.length ?? 0);
    const score =
      acts.length > 0 && totalMin > 0
        ? metrics.focusFlowScore
        : Math.min(10, habRes.data?.length ?? 0);

    const counts: Record<string, number> = {};
    for (const e of emotions) counts[e.emotion] = (counts[e.emotion] ?? 0) + 1;
    const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    let reflection = "A quiet day. Even rest is part of growth.";
    if (score >= 70) reflection = "Strong, focused day. You executed with intention.";
    else if (score >= 40) reflection = "A balanced day. Steady progress compounds over time.";
    else if (totalMin > 0)
      reflection = "A lighter day, and that's okay. Small efforts still matter.";

    return {
      date: data.date,
      activities: acts,
      habits: habitNames,
      tasks: dayTasks,
      emotions,
      dominant_emotion: dominant,
      score,
      reflection,
    };
  });
