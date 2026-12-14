import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateText, Output } from "ai";
import { z } from "zod";
import { getAiModel, aiTimeoutSignal } from "./ai-provider.server";
import { activityMatchesGoal } from "./goals.functions";
import { getLocalDateInZone, daysBetweenInclusive } from "./date-utils";
import {
  fetchAllActivitiesInRange,
  fetchAllHabitCompletions,
  resolveUserTimeZone,
} from "./query-helpers.server";
import {
  STORY_MIN_MEANINGFUL_ENTRIES,
  StoryStructuredSchema,
  buildGroundedFallbackStory,
  buildStoryEvidence,
  getStoryPeriodBounds,
} from "./story-helpers";
import type { ActivityRow } from "./scoring";

export { STORY_MIN_MEANINGFUL_ENTRIES };

const sb = (s: any) => s as any;

type Period = "weekly" | "monthly" | "yearly";

export const generateStory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        period: z.enum(["weekly", "monthly", "yearly"]),
        force: z.boolean().optional().default(false),
        timezone: z.string().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const todayStr = getLocalDateInZone(tz);
    const bounds = getStoryPeriodBounds(data.period, todayStr);

    const [currentRows, priorRows, currentHabits, priorHabits, goalsRes, emotionsRes, existingRes] =
      await Promise.all([
        fetchAllActivitiesInRange<ActivityRow>(
          context.supabase,
          context.userId,
          bounds.startStr,
          bounds.endStr,
        ),
        fetchAllActivitiesInRange<ActivityRow>(
          context.supabase,
          context.userId,
          bounds.priorStartStr,
          bounds.priorEndStr,
        ),
        fetchAllHabitCompletions(context.supabase, context.userId, bounds.startStr, bounds.endStr),
        fetchAllHabitCompletions(
          context.supabase,
          context.userId,
          bounds.priorStartStr,
          bounds.priorEndStr,
        ),
        sb(context.supabase)
          .from("goals")
          .select("id,title,activity_name,target_minutes,category,period")
          .eq("user_id", context.userId),
        sb(context.supabase)
          .from("emotion_entries")
          .select("emotion,created_at")
          .eq("user_id", context.userId)
          .gte("created_at", `${bounds.startStr}T00:00:00.000Z`)
          .lte("created_at", `${bounds.endStr}T23:59:59.999Z`),
        sb(context.supabase)
          .from("life_stories")
          .select(
            "id,period_type,period_key,narrative,stats,version,source_hash,structured_data,created_at",
          )
          .eq("user_id", context.userId)
          .eq("period_type", data.period)
          .eq("period_key", bounds.key)
          .order("version", { ascending: false })
          .limit(10),
      ]);

    const priorDays = Math.max(1, daysBetweenInclusive(bounds.priorStartStr, bounds.priorEndStr));

    const evidence = buildStoryEvidence({
      periodKey: bounds.key,
      label: bounds.label,
      totalDays: bounds.totalDays,
      priorDays,
      currentRows,
      priorRows,
      currentHabitsCount: currentHabits.length,
      priorHabitsCount: priorHabits.length,
      emotions: (emotionsRes.data ?? []) as Array<{ emotion: string }>,
      goals: (goalsRes.data ?? []) as Array<{
        title: string;
        category: string | null;
        activity_name?: string | null;
        target_minutes: number;
      }>,
      matchesGoal: activityMatchesGoal,
    });

    if (evidence.meaningfulEntries < STORY_MIN_MEANINGFUL_ENTRIES) {
      return {
        insufficient: true as const,
        meaningfulEntries: evidence.meaningfulEntries,
        requiredEntries: STORY_MIN_MEANINGFUL_ENTRIES,
        period: data.period,
        label: bounds.label,
      };
    }

    const existingVersions = (existingRes.data ?? []) as Array<{
      id: string;
      narrative: string;
      stats: any;
      version: number;
      source_hash: string | null;
      structured_data: any;
    }>;
    const latest = existingVersions[0];

    // Return cached story when source data has not changed (unless force regeneration requested)
    if (!data.force && latest && latest.source_hash === evidence.stats.source_hash) {
      return {
        period: data.period,
        key: bounds.key,
        label: bounds.label,
        narrative: latest.narrative,
        stats: latest.stats,
        structured: latest.structured_data,
        version: latest.version ?? 1,
        cached: true,
      };
    }

    let structured = buildGroundedFallbackStory(
      evidence.stats,
      evidence.topCategories,
      evidence.earlyPeriodHours,
      evidence.recentPeriodHours,
    );
    let aiGrounded = false;

    try {
      const { experimental_output } = await generateText({
        model: getAiModel(),
        abortSignal: aiTimeoutSignal(),
        experimental_output: Output.object({ schema: StoryStructuredSchema }),
        prompt: `Write a ${data.period} productivity narrative for the user. Tone: professional, insightful, second person, strictly evidence-based.
Period: ${bounds.label} (${bounds.startStr} to ${bounds.endStr}).
Verified metrics:
- Total tracked: ${evidence.stats.total_hours}h across ${evidence.stats.active_days} active days (${currentRows.length} activities)
- Earlier half vs recent half hours: ${evidence.earlyPeriodHours}h vs ${evidence.recentPeriodHours}h
- Top categories: ${evidence.topCategories.join(", ") || "none"}
- Top activities: ${evidence.topActivities.join(", ") || "none"}
- Learning: ${evidence.stats.learning_hours}h, Deep work: ${evidence.stats.deep_work_hours}h, Fitness: ${evidence.stats.fitness_hours}h, Wellness: ${evidence.stats.wellness_hours}h, Entertainment: ${evidence.stats.entertainment_hours}h
- FocusFlow Score: ${evidence.stats.focusflow_score}/100, Consistency: ${evidence.stats.consistency}/100
- Score vs prior period: ${evidence.stats.score_delta !== null ? `${evidence.stats.score_delta >= 0 ? "+" : ""}${evidence.stats.score_delta} pts` : "first baseline period"}
- Hours vs prior period: ${evidence.stats.hours_delta !== null ? `${evidence.stats.hours_delta >= 0 ? "+" : ""}${evidence.stats.hours_delta}h` : "n/a"}
- Habit check-ins: ${evidence.stats.habit_completions}, Goals completed: ${evidence.stats.completed_goals}, Longest streak: ${evidence.stats.longest_streak} days
- Emotional reflections: ${evidence.stats.emotion_entries}${evidence.stats.dominant_emotion ? ` (most frequent: ${evidence.stats.dominant_emotion})` : ""}

Strict rules:
- Cite ONLY numbers present above. NEVER invent achievements, habits, or statistics.
- Never use em-dashes. Use commas, periods, or colons instead.
- Return flowing prose (4-7 sentences) in "narrative", 2-5 concise data-backed bullets in "highlights", a 1-sentence prior-period comparison in "comparisonSummary", and a 1-sentence earlier-vs-recent shift observation in "behavioralShift".`,
      });

      const parsed = StoryStructuredSchema.safeParse(experimental_output);
      if (parsed.success) {
        structured = parsed.data;
        aiGrounded = true;
      }
    } catch (e) {
      console.error("[story] ai failed, using grounded fallback", e);
    }

    const finalStats = { ...evidence.stats, ai_grounded: aiGrounded };
    const nextVersion = (latest?.version ?? 0) + 1;

    const { error: insErr } = await sb(context.supabase).from("life_stories").insert({
      user_id: context.userId,
      period_type: data.period,
      period_key: bounds.key,
      narrative: structured.narrative.trim(),
      stats: finalStats,
      version: nextVersion,
      source_hash: evidence.stats.source_hash,
      structured_data: structured,
    });
    if (insErr) {
      // Fallback for databases where migration 20260703000000 hasn't dropped old unique constraint yet
      await sb(context.supabase).from("life_stories").upsert(
        {
          user_id: context.userId,
          period_type: data.period,
          period_key: bounds.key,
          narrative: structured.narrative.trim(),
          stats: finalStats,
        },
        { onConflict: "user_id,period_type,period_key" },
      );
    }

    return {
      period: data.period,
      key: bounds.key,
      label: bounds.label,
      narrative: structured.narrative.trim(),
      stats: finalStats,
      structured,
      version: nextVersion,
      cached: false,
    };
  });

export const listStories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await sb(context.supabase)
      .from("life_stories")
      .select("id,period_type,period_key,narrative,stats,version,structured_data,created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return {
      stories: (data ?? []) as Array<{
        id: string;
        period_type: Period;
        period_key: string;
        narrative: string;
        stats: any;
        version?: number;
        structured_data?: any;
        created_at: string;
      }>,
    };
  });
