// FocusFlow scoring: pure functions, shared client + server.

export type Category =
  | "learning"
  | "work"
  | "fitness"
  | "wellness"
  | "entertainment"
  | "personal"
  | "social"
  | "sleep"
  | "other";

export interface ActivityRow {
  name: string;
  category: Category;
  score: number; // -10..+10
  duration_minutes: number;
  activity_date: string; // YYYY-MM-DD
}

const PRODUCTIVE: Category[] = ["learning", "work"];
const FOCUS: Category[] = ["learning", "work"];
const WELLNESS: Category[] = ["fitness", "wellness"];
const DISTRACTION_THRESHOLD = -2;

export interface MetricBreakdown {
  productivity: number; // 0-100
  consistency: number; // 0-100
  focus: number; // 0-100
  wellness: number; // 0-100
  learning: number; // 0-100
  distraction: number; // 0-100 (higher = more distracted)
  habitBonus: number; // 0-10
  daysWithProductive: number;
  focusFlowScore: number; // 0-100 weighted
  // Raw breakdowns (clamped >= 0):
  learningMin: number;
  deepWorkMin: number;
  fitnessMin: number;
  wellnessMin: number;
  entertainmentMin: number;
  personalMin: number;
  socialMin: number;
  sleepMin: number;
  otherMin: number;
  distractionMin: number;
  totalMin: number;
}

/**
 * Count distinct calendar dates that have net positive (> 0) tracked duration.
 * Multiple activities on the same date count as 1 day, and dates whose
 * positive entries were completely negated by corrections do not count.
 */
export function countValidActiveDays(
  rows: Array<Pick<ActivityRow, "activity_date" | "duration_minutes">>,
): number {
  const byDate = new Map<string, number>();
  for (const r of rows) {
    if (!r.activity_date) continue;
    byDate.set(r.activity_date, (byDate.get(r.activity_date) ?? 0) + (r.duration_minutes ?? 0));
  }
  let count = 0;
  for (const total of byDate.values()) {
    if (total > 0) count++;
  }
  return count;
}

export function computeMetrics(
  rows: ActivityRow[],
  windowDays = 7,
  habitCompletionsCount = 0,
): MetricBreakdown {
  const safeWindowDays = Math.max(1, Math.floor(windowDays));
  const totalMin = Math.max(0, sum(rows.map((r) => r.duration_minutes)));
  const habitBonus = clamp(Math.floor(habitCompletionsCount), 0, 10);

  if (rows.length === 0 || totalMin <= 0) {
    return {
      productivity: 0,
      consistency: 0,
      focus: 0,
      wellness: 0,
      learning: 0,
      distraction: 0,
      habitBonus: 0,
      daysWithProductive: 0,
      focusFlowScore: 0,
      learningMin: 0,
      deepWorkMin: 0,
      fitnessMin: 0,
      wellnessMin: 0,
      entertainmentMin: 0,
      personalMin: 0,
      socialMin: 0,
      sleepMin: 0,
      otherMin: 0,
      distractionMin: 0,
      totalMin: 0,
    };
  }

  const learningMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "learning"),
  );
  const deepWorkMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "work" && r.score >= 7),
  );
  const fitnessMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "fitness"),
  );
  const wellnessMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "wellness"),
  );
  const entertainmentMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "entertainment"),
  );
  const distractionMin = Math.max(
    0,
    sumBy(rows, (r) => r.score <= DISTRACTION_THRESHOLD),
  );
  const personalMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "personal"),
  );
  const socialMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "social"),
  );
  const sleepMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "sleep"),
  );
  const otherMin = Math.max(
    0,
    sumBy(rows, (r) => r.category === "other"),
  );
  const productiveMin = Math.max(
    0,
    sumBy(rows, (r) => PRODUCTIVE.includes(r.category) && r.score > 0),
  );
  const focusMin = Math.max(
    0,
    sumBy(rows, (r) => FOCUS.includes(r.category) && r.score >= 7),
  );
  const wellnessAll = Math.max(
    0,
    sumBy(rows, (r) => WELLNESS.includes(r.category)),
  );

  // Productivity: ratio of weighted-positive minutes to total. No baseline.
  const weightedPositive = Math.max(
    0,
    sum(rows.filter((r) => r.score > 0).map((r) => r.duration_minutes * (r.score / 10))),
  );
  const weightedNegative = Math.max(
    0,
    sum(rows.filter((r) => r.score < 0).map((r) => r.duration_minutes * (Math.abs(r.score) / 10))),
  );
  const productivity = clamp(
    ((weightedPositive - 0.5 * weightedNegative) / Math.max(totalMin, 60)) * 100,
    0,
    100,
  );

  // Consistency: distinct dates in window with net positive productive activity (score >= 5)
  const prodMinutesByDate = new Map<string, number>();
  for (const r of rows) {
    if (r.score >= 5) {
      prodMinutesByDate.set(
        r.activity_date,
        (prodMinutesByDate.get(r.activity_date) ?? 0) + r.duration_minutes,
      );
    }
  }
  let daysWithProductive = 0;
  for (const mins of prodMinutesByDate.values()) {
    if (mins > 0) daysWithProductive++;
  }
  const consistency = clamp((daysWithProductive / safeWindowDays) * 100, 0, 100);

  // Focus: deep work share. No baseline bonus.
  const focusDenominator = productiveMin + distractionMin;
  const focus = focusDenominator > 0 ? clamp((focusMin / focusDenominator) * 100, 0, 100) : 0;

  // Wellness: target ~60 min/day of fitness+wellness across window
  const wellness = clamp((wellnessAll / (safeWindowDays * 60)) * 100, 0, 100);

  // Learning
  const learning = clamp((learningMin / (safeWindowDays * 90)) * 100, 0, 100);

  // Distraction: scale 0-100
  const distraction = clamp((distractionMin / (safeWindowDays * 60)) * 100, 0, 100);

  // FocusFlow = 0.4P + 0.3C + 0.2F + 0.1W - 0.15*Distraction + HabitBonus (0..10)
  const base = 0.4 * productivity + 0.3 * consistency + 0.2 * focus + 0.1 * wellness;
  const focusFlowScore = clamp(base - distraction * 0.15 + habitBonus, 0, 100);

  return {
    productivity: round(productivity),
    consistency: round(consistency),
    focus: round(focus),
    wellness: round(wellness),
    learning: round(learning),
    distraction: round(distraction),
    habitBonus,
    daysWithProductive,
    focusFlowScore: round(focusFlowScore),
    learningMin,
    deepWorkMin,
    fitnessMin,
    wellnessMin,
    entertainmentMin,
    personalMin,
    socialMin,
    sleepMin,
    otherMin,
    distractionMin,
    totalMin,
  };
}

export function derivePersona(m: MetricBreakdown): { name: string; reason: string } {
  if (m.focusFlowScore >= 75 && m.consistency >= 70)
    return { name: "Consistent Grinder", reason: "High FocusFlow score and steady daily output." };
  if (m.focus >= 70 && m.learning >= 60)
    return {
      name: "Deep Learner",
      reason: "Long uninterrupted study sessions dominate your week.",
    };
  if (m.deepWorkMin >= 600 && m.focus >= 60)
    return {
      name: "Focused Builder",
      reason: "You ship: most of your time is deep building work.",
    };
  if (m.distraction >= 50 && m.productivity >= 50)
    return {
      name: "Distracted Achiever",
      reason: "You get things done but lose hours to scrolling.",
    };
  if (m.totalMin >= 10 * 60 * 7 && m.wellness < 20)
    return { name: "Burnout Risk", reason: "High output, almost zero recovery time." };
  if (m.productivity >= 55 && m.wellness >= 40)
    return { name: "Balanced Performer", reason: "Productive, but you protect your recovery." };
  return {
    name: "Finding your rhythm",
    reason: "Log a few more days to unlock a clearer persona.",
  };
}

export const CATEGORY_META: Record<Category, { label: string; color: string }> = {
  learning: { label: "Learning", color: "var(--chart-1)" },
  work: { label: "Deep Work", color: "var(--chart-2)" },
  fitness: { label: "Fitness", color: "var(--chart-3)" },
  wellness: { label: "Wellness", color: "var(--chart-4)" },
  entertainment: { label: "Entertainment", color: "var(--chart-5)" },
  personal: { label: "Personal", color: "var(--muted-foreground)" },
  social: { label: "Social", color: "var(--info)" },
  sleep: { label: "Sleep", color: "var(--muted-foreground)" },
  other: { label: "Other", color: "var(--muted-foreground)" },
};

function sum(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0);
}
function sumBy(rows: ActivityRow[], pred: (r: ActivityRow) => boolean) {
  return sum(rows.filter(pred).map((r) => r.duration_minutes));
}
function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}
function round(n: number) {
  return Math.round(n);
}
