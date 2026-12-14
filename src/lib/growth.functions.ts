import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { computeMetrics, countValidActiveDays, derivePersona, type ActivityRow } from "./scoring";
import { getLocalDateInZone, getRollingPeriodRange, shiftDateString } from "./date-utils";
import {
  fetchAllActivitiesInRange,
  fetchAllHabitCompletions,
  resolveUserTimeZone,
} from "./query-helpers.server";
import {
  computeWrappedSummary,
  SIMULATOR_MIN_ACTIVE_DAYS,
  WRAPPED_MIN_ACTIVE_DAYS,
  WRAPPED_PERIODS,
} from "./wrapped";
import { activityMatchesGoal } from "./goals.functions";
import { buildTimelineEvents } from "./timeline";
import { generateText, Output } from "ai";
import { getAiModel, aiTimeoutSignal } from "./ai-provider.server";

export { SIMULATOR_MIN_ACTIVE_DAYS, WRAPPED_MIN_ACTIVE_DAYS };

const sb = (s: any) => s as any;

export const getWrapped = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        period: z.enum(WRAPPED_PERIODS),
        timezone: z.string().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const { startStr, endStr, totalDays } = getRollingPeriodRange(data.period, tz);
    const [rows, habitCompletions] = await Promise.all([
      fetchAllActivitiesInRange<ActivityRow>(context.supabase, context.userId, startStr, endStr),
      fetchAllHabitCompletions(context.supabase, context.userId, startStr, endStr),
    ]);

    return computeWrappedSummary({
      period: data.period,
      startStr,
      endStr,
      totalDays,
      rows,
      habitCompletions,
    });
  });

const SimSchema = z.object({
  learningDeltaMinPerDay: z.number().min(-240).max(240).default(0),
  fitnessDeltaMinPerDay: z.number().min(-240).max(240).default(0),
  entertainmentDeltaMinPerDay: z.number().min(-240).max(240).default(0),
  wellnessDeltaMinPerDay: z.number().min(-240).max(240).default(0),
  timezone: z.string().max(80).optional(),
});

export const getSimulatorStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ timezone: z.string().max(80).optional() })
      .optional()
      .default({})
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const { startStr, endStr } = getRollingPeriodRange("month", tz);
    const rows = await fetchAllActivitiesInRange<
      Pick<ActivityRow, "activity_date" | "duration_minutes">
    >(context.supabase, context.userId, startStr, endStr, "activity_date,duration_minutes");
    const daysActive = countValidActiveDays(rows);
    return {
      daysActive,
      requiredDays: SIMULATOR_MIN_ACTIVE_DAYS,
      sufficient: daysActive >= SIMULATOR_MIN_ACTIVE_DAYS,
    };
  });

export const simulateScenario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SimSchema.parse(d))
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const { startStr, endStr } = getRollingPeriodRange("month", tz);
    const [rows, habitCompletions] = await Promise.all([
      fetchAllActivitiesInRange<ActivityRow>(context.supabase, context.userId, startStr, endStr),
      fetchAllHabitCompletions(context.supabase, context.userId, startStr, endStr),
    ]);

    const days = countValidActiveDays(rows);
    if (days < SIMULATOR_MIN_ACTIVE_DAYS) {
      return {
        insufficient: true as const,
        daysActive: days,
        requiredDays: SIMULATOR_MIN_ACTIVE_DAYS,
      };
    }

    const current = computeMetrics(rows, 30, habitCompletions.length);

    // Project: synthesize 7 extra days worth of deltas, recompute
    const synth: ActivityRow[] = [...rows];
    for (let i = 0; i < 7; i++) {
      const ds = shiftDateString(endStr, -i);
      const push = (
        mins: number,
        category: ActivityRow["category"],
        score: number,
        name: string,
      ) => {
        if (mins > 0)
          synth.push({ name, category, score, duration_minutes: mins, activity_date: ds });
      };
      push(Math.max(0, data.learningDeltaMinPerDay), "learning", 8, "Simulated learning");
      push(Math.max(0, data.fitnessDeltaMinPerDay), "fitness", 7, "Simulated fitness");
      push(Math.max(0, data.wellnessDeltaMinPerDay), "wellness", 6, "Simulated wellness");
      const entMin = data.entertainmentDeltaMinPerDay;
      if (entMin > 0) push(entMin, "entertainment", -3, "Simulated entertainment");
      else if (entMin < 0) {
        let toRemove = Math.abs(entMin);
        for (let j = 0; j < synth.length && toRemove > 0; j++) {
          const r = synth[j];
          if (r.activity_date === ds && r.category === "entertainment" && r.duration_minutes > 0) {
            const cut = Math.min(r.duration_minutes, toRemove);
            synth[j] = { ...r, duration_minutes: r.duration_minutes - cut };
            toRemove -= cut;
          }
        }
      }
    }
    const projected = computeMetrics(synth, 30, habitCompletions.length);
    const projectedPersona = derivePersona(projected);

    const extraLearningHoursPerMonth = +(
      (Math.max(0, data.learningDeltaMinPerDay) * 30) /
      60
    ).toFixed(1);

    return {
      current: {
        score: current.focusFlowScore,
        consistency: current.consistency,
        focus: current.focus,
        learningHours: +(current.learningMin / 60).toFixed(1),
      },
      projected: {
        score: projected.focusFlowScore,
        consistency: projected.consistency,
        focus: projected.focus,
        learningHours: +(projected.learningMin / 60).toFixed(1),
        persona: projectedPersona.name,
        extraLearningHoursPerMonth,
      },
      delta: {
        score: projected.focusFlowScore - current.focusFlowScore,
        consistency: projected.consistency - current.consistency,
        focus: projected.focus - current.focus,
      },
    };
  });

export const getTimeline = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const todayStr = getLocalDateInZone("UTC");
    const sinceStr = shiftDateString(todayStr, -180);
    const rows = await fetchAllActivitiesInRange<ActivityRow>(
      context.supabase,
      context.userId,
      sinceStr,
      todayStr,
    );

    const months = new Map<string, ActivityRow[]>();
    for (const r of rows) {
      const k = r.activity_date.slice(0, 7);
      if (!months.has(k)) months.set(k, []);
      months.get(k)!.push(r);
    }

    const entries: Array<{
      month: string;
      label: string;
      persona: string;
      score: number;
      consistency: number;
      learningHours: number;
      fitnessHours: number;
      entries: number;
      milestone: string | null;
    }> = [];

    let prevScore: number | null = null;
    const keys = Array.from(months.keys()).sort();
    for (const k of keys) {
      const monthRows = months.get(k)!;
      const m = computeMetrics(monthRows, 30);
      const persona = derivePersona(m);
      const learningHours = +(m.learningMin / 60).toFixed(1);
      const fitnessHours = +(m.fitnessMin / 60).toFixed(1);

      let milestone: string | null = null;
      if (prevScore !== null) {
        const delta = m.focusFlowScore - prevScore;
        if (delta >= 10) milestone = `Score jumped +${delta} from last month`;
        else if (delta <= -10) milestone = `Score dropped ${delta} from last month`;
      }
      if (!milestone && learningHours >= 40) milestone = "40+ learning hours, deep focus month";
      if (!milestone && monthRows.length >= 60) milestone = "Most active month yet";

      entries.push({
        month: k,
        label: new Date(`${k}-01T12:00:00Z`).toLocaleString("en-US", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
        persona: persona.name,
        score: m.focusFlowScore,
        consistency: m.consistency,
        learningHours,
        fitnessHours,
        entries: monthRows.length,
        milestone,
      });
      prevScore = m.focusFlowScore;
    }

    return { entries };
  });

const TimelineSummarySchema = z.object({
  headline: z.string().min(6).max(120),
  summary: z.string().min(20).max(400),
});

export const getEvolutionTimeline = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        timezone: z.string().max(80).optional(),
        refreshAi: z.boolean().optional().default(false),
      })
      .optional()
      .default({})
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const todayStr = getLocalDateInZone(tz);
    const sinceStr = shiftDateString(todayStr, -365);

    const [activities, habitCompletions, goalsRes, habitsRes, emotionsRes] = await Promise.all([
      fetchAllActivitiesInRange<ActivityRow>(context.supabase, context.userId, sinceStr, todayStr),
      fetchAllHabitCompletions(context.supabase, context.userId, sinceStr, todayStr),
      sb(context.supabase)
        .from("goals")
        .select("id,title,activity_name,target_minutes,period,created_at")
        .eq("user_id", context.userId),
      sb(context.supabase)
        .from("user_habits")
        .select("id,name,frequency,start_date")
        .eq("user_id", context.userId),
      sb(context.supabase)
        .from("emotion_entries")
        .select("id,emotion,created_at")
        .eq("user_id", context.userId)
        .gte("created_at", `${sinceStr}T00:00:00.000Z`),
    ]);

    const emotions = (
      (emotionsRes.data ?? []) as Array<{ id: string; emotion: string; created_at: string }>
    ).map((e) => ({
      id: e.id,
      emotion: e.emotion,
      date: getLocalDateInZone(tz, new Date(e.created_at)),
    }));

    const events = buildTimelineEvents({
      activities,
      goals: (goalsRes.data ?? []) as any[],
      habits: (habitsRes.data ?? []) as any[],
      habitCompletions,
      emotions,
      matchesGoal: activityMatchesGoal,
    });

    const sourceHash = `tl_${events.length}_${activities.length}_${habitCompletions.length}_${emotions.length}`;
    let aiSummary: z.infer<typeof TimelineSummarySchema> | null = null;

    if (events.length >= 2) {
      const { data: cached } = await sb(context.supabase)
        .from("ai_insights")
        .select("content")
        .eq("user_id", context.userId)
        .eq("period", `timeline:${sourceHash}`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!data.refreshAi && cached?.content) {
        const parsed = TimelineSummarySchema.safeParse(cached.content);
        if (parsed.success) aiSummary = parsed.data;
      }

      if (!aiSummary) {
        try {
          const eventList = events
            .slice(0, 15)
            .map((e) => `${e.date} [${e.category}]: ${e.title} (${e.metricLabel})`)
            .join("\n");
          const { experimental_output } = await generateText({
            model: getAiModel(),
            abortSignal: aiTimeoutSignal(),
            experimental_output: Output.object({ schema: TimelineSummarySchema }),
            prompt: `Summarize the user's chronological growth timeline based strictly on these verified events:
${eventList}

Rules: Never invent dates, metrics, or milestones. Never use em-dashes.`,
          });
          const parsed = TimelineSummarySchema.safeParse(experimental_output);
          if (parsed.success) {
            aiSummary = parsed.data;
            await sb(context.supabase)
              .from("ai_insights")
              .insert({
                user_id: context.userId,
                period: `timeline:${sourceHash}`,
                content: aiSummary,
              });
          }
        } catch (e) {
          console.error("[timeline] ai summary failed", e);
        }
      }
    }

    return {
      events,
      aiSummary,
      counts: {
        total: events.length,
        activities: activities.length,
        goals: (goalsRes.data ?? []).length,
        habits: (habitsRes.data ?? []).length,
        emotions: emotions.length,
      },
    };
  });
