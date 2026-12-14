import { z } from "zod";
import { daysBetweenInclusive, shiftDateString } from "./date-utils.ts";
import { computeMetrics, countValidActiveDays, type ActivityRow } from "./scoring.ts";

export const STORY_MIN_MEANINGFUL_ENTRIES = 14;

export type StoryPeriod = "weekly" | "monthly" | "yearly";

export const StoryStructuredSchema = z.object({
  narrative: z.string().min(40).max(2000),
  highlights: z.array(z.string().min(4).max(180)).min(2).max(5),
  comparisonSummary: z.string().min(10).max(400),
  behavioralShift: z.string().min(10).max(400),
});

export type StoryStructuredOutput = z.infer<typeof StoryStructuredSchema>;

export function getStoryPeriodBounds(
  period: StoryPeriod,
  todayStr: string,
): {
  startStr: string;
  endStr: string;
  priorStartStr: string;
  priorEndStr: string;
  key: string;
  label: string;
  totalDays: number;
} {
  if (period === "weekly") {
    const startStr = shiftDateString(todayStr, -6);
    const priorEndStr = shiftDateString(startStr, -1);
    const priorStartStr = shiftDateString(priorEndStr, -6);
    const dt = new Date(`${todayStr}T12:00:00Z`);
    const onejan = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const wk = String(
      Math.ceil(((dt.getTime() - onejan.getTime()) / 86400000 + onejan.getUTCDay() + 1) / 7),
    ).padStart(2, "0");
    const startLabel = new Date(`${startStr}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    return {
      startStr,
      endStr: todayStr,
      priorStartStr,
      priorEndStr,
      key: `${dt.getUTCFullYear()}-W${wk}`,
      label: `Week of ${startLabel}`,
      totalDays: 7,
    };
  }

  if (period === "monthly") {
    const startStr = `${todayStr.slice(0, 7)}-01`;
    const totalDays = Math.max(1, daysBetweenInclusive(startStr, todayStr));
    const priorEndStr = shiftDateString(startStr, -1);
    const priorStartStr = `${priorEndStr.slice(0, 7)}-01`;
    const label = new Date(`${startStr}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    return {
      startStr,
      endStr: todayStr,
      priorStartStr,
      priorEndStr,
      key: todayStr.slice(0, 7),
      label,
      totalDays,
    };
  }

  const year = todayStr.slice(0, 4);
  const startStr = `${year}-01-01`;
  const totalDays = Math.max(1, daysBetweenInclusive(startStr, todayStr));
  const priorYear = String(Number(year) - 1);
  return {
    startStr,
    endStr: todayStr,
    priorStartStr: `${priorYear}-01-01`,
    priorEndStr: `${priorYear}-12-31`,
    key: year,
    label: `${year} Year in Review`,
    totalDays,
  };
}

/** Deterministic fingerprint of underlying data so cached stories invalidate whenever source records change. */
export function computeStorySourceHash(input: {
  periodKey: string;
  activities: Array<{
    activity_date: string;
    duration_minutes: number;
    name: string;
    score: number;
  }>;
  habitCompletionsCount: number;
  emotionCount: number;
  completedGoals: number;
}): string {
  const actSum = input.activities.reduce((a, r) => a + r.duration_minutes, 0);
  const lastDate = input.activities.reduce(
    (max, r) => (r.activity_date > max ? r.activity_date : max),
    "",
  );
  const raw = [
    input.periodKey,
    input.activities.length,
    actSum,
    lastDate,
    input.habitCompletionsCount,
    input.emotionCount,
    input.completedGoals,
  ].join("|");
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `v2_${(hash >>> 0).toString(16)}`;
}

export interface StoryEvidenceStats {
  total_hours: number;
  learning_hours: number;
  deep_work_hours: number;
  fitness_hours: number;
  wellness_hours: number;
  entertainment_hours: number;
  focusflow_score: number;
  consistency: number;
  active_days: number;
  completed_goals: number;
  habit_completions: number;
  emotion_entries: number;
  dominant_emotion: string | null;
  longest_streak: number;
  score_delta: number | null;
  hours_delta: number | null;
  period_label: string;
  source_hash: string;
  ai_grounded: boolean;
}

export function buildStoryEvidence(params: {
  periodKey: string;
  label: string;
  totalDays: number;
  priorDays: number;
  currentRows: ActivityRow[];
  priorRows: ActivityRow[];
  currentHabitsCount: number;
  priorHabitsCount: number;
  emotions: Array<{ emotion: string }>;
  goals: Array<{
    title: string;
    category: string | null;
    activity_name?: string | null;
    target_minutes: number;
  }>;
  matchesGoal: (
    a: { name: string },
    g: { title: string; activity_name?: string | null },
  ) => boolean;
}): {
  stats: StoryEvidenceStats;
  meaningfulEntries: number;
  topCategories: string[];
  topActivities: string[];
  earlyPeriodHours: number;
  recentPeriodHours: number;
} {
  const {
    periodKey,
    label,
    totalDays,
    priorDays,
    currentRows,
    priorRows,
    currentHabitsCount,
    priorHabitsCount,
    emotions,
    goals,
    matchesGoal,
  } = params;

  const meaningfulEntries = currentRows.filter(
    (r) => Math.abs(r.duration_minutes) >= 10 && r.score !== 0,
  ).length;
  const m = computeMetrics(currentRows, totalDays, Math.min(10, currentHabitsCount));
  const priorM =
    priorRows.length > 0
      ? computeMetrics(priorRows, Math.max(1, priorDays), Math.min(10, priorHabitsCount))
      : null;

  const completedGoals = goals.filter((g) => {
    const min = currentRows
      .filter((r) => matchesGoal(r, g))
      .reduce((a, r) => a + r.duration_minutes, 0);
    return min >= g.target_minutes;
  }).length;

  const prodDays = new Map<string, number>();
  for (const r of currentRows) {
    if (r.score >= 5) {
      prodDays.set(r.activity_date, (prodDays.get(r.activity_date) ?? 0) + r.duration_minutes);
    }
  }
  const sortedProd = Array.from(prodDays.entries())
    .filter(([, mins]) => mins > 0)
    .map(([d]) => d)
    .sort();
  let best = sortedProd.length ? 1 : 0;
  let cur = sortedProd.length ? 1 : 0;
  for (let i = 1; i < sortedProd.length; i++) {
    if (shiftDateString(sortedProd[i - 1], 1) === sortedProd[i]) {
      cur++;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }

  const emoCounts = new Map<string, number>();
  for (const e of emotions) emoCounts.set(e.emotion, (emoCounts.get(e.emotion) ?? 0) + 1);
  const dominantEmotion =
    Array.from(emoCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const byCat = new Map<string, number>();
  const byAct = new Map<string, number>();
  for (const r of currentRows) {
    byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.duration_minutes);
    byAct.set(r.name, (byAct.get(r.name) ?? 0) + r.duration_minutes);
  }
  const topCategories = Array.from(byCat.entries())
    .filter(([, mins]) => mins > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, mins]) => `${k} (${+(mins / 60).toFixed(1)}h)`);
  const topActivities = Array.from(byAct.entries())
    .filter(([, mins]) => mins > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, mins]) => `${k} (${+(mins / 60).toFixed(1)}h)`);

  const sortedRows = [...currentRows].sort((a, b) =>
    a.activity_date.localeCompare(b.activity_date),
  );
  const midIdx = Math.floor(sortedRows.length / 2);
  const earlyPeriodHours = +(
    Math.max(
      0,
      sortedRows.slice(0, midIdx).reduce((a, r) => a + r.duration_minutes, 0),
    ) / 60
  ).toFixed(1);
  const recentPeriodHours = +(
    Math.max(
      0,
      sortedRows.slice(midIdx).reduce((a, r) => a + r.duration_minutes, 0),
    ) / 60
  ).toFixed(1);

  const totalHours = +(m.totalMin / 60).toFixed(1);
  const priorHours = priorM ? +(priorM.totalMin / 60).toFixed(1) : null;

  const sourceHash = computeStorySourceHash({
    periodKey,
    activities: currentRows,
    habitCompletionsCount: currentHabitsCount,
    emotionCount: emotions.length,
    completedGoals,
  });

  return {
    meaningfulEntries,
    topCategories,
    topActivities,
    earlyPeriodHours,
    recentPeriodHours,
    stats: {
      total_hours: totalHours,
      learning_hours: +(m.learningMin / 60).toFixed(1),
      deep_work_hours: +(m.deepWorkMin / 60).toFixed(1),
      fitness_hours: +(m.fitnessMin / 60).toFixed(1),
      wellness_hours: +(m.wellnessMin / 60).toFixed(1),
      entertainment_hours: +(m.entertainmentMin / 60).toFixed(1),
      focusflow_score: m.focusFlowScore,
      consistency: m.consistency,
      active_days: countValidActiveDays(currentRows),
      completed_goals: completedGoals,
      habit_completions: currentHabitsCount,
      emotion_entries: emotions.length,
      dominant_emotion: dominantEmotion,
      longest_streak: best,
      score_delta: priorM ? m.focusFlowScore - priorM.focusFlowScore : null,
      hours_delta: priorHours !== null ? +(totalHours - priorHours).toFixed(1) : null,
      period_label: label,
      source_hash: sourceHash,
      ai_grounded: true,
    },
  };
}

export function buildGroundedFallbackStory(
  stats: StoryEvidenceStats,
  topCategories: string[],
  earlyHours: number,
  recentHours: number,
): StoryStructuredOutput {
  const deltaText =
    stats.score_delta !== null
      ? `Compared with the previous period, your FocusFlow Score shifted by ${stats.score_delta >= 0 ? "+" : ""}${stats.score_delta} points.`
      : "This is your baseline period for future comparisons.";
  const emotionText = stats.dominant_emotion
    ? `Across ${stats.emotion_entries} emotional check-ins, your most frequent mood was ${stats.dominant_emotion}.`
    : "No emotional check-ins were logged during this period.";

  return {
    narrative: `During ${stats.period_label}, you tracked ${stats.total_hours}h across ${stats.active_days} active days with a FocusFlow Score of ${stats.focusflow_score}/100 and ${stats.consistency}% consistency. Your core output centered on ${stats.learning_hours}h of learning, ${stats.deep_work_hours}h of deep work, and ${stats.fitness_hours}h of fitness, alongside ${stats.habit_completions} habit check-ins and ${stats.completed_goals} completed goals. ${deltaText} ${emotionText}`,
    highlights: [
      `Top categories: ${topCategories.slice(0, 3).join(", ") || "no categories recorded"}`,
      `Longest productive streak in window: ${stats.longest_streak} days`,
      `Habit check-ins completed: ${stats.habit_completions}`,
    ],
    comparisonSummary: deltaText,
    behavioralShift: `Earlier half totaled ${earlyHours}h compared to ${recentHours}h in the recent half.`,
  };
}
