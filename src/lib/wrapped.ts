import {
  computeMetrics,
  countValidActiveDays,
  derivePersona,
  type ActivityRow,
} from "./scoring.ts";
import { daysBetweenInclusive, shiftDateString } from "./date-utils.ts";

export const WRAPPED_PERIODS = ["month", "quarter", "year"] as const;
export type WrappedPeriod = (typeof WRAPPED_PERIODS)[number];

export const WRAPPED_MIN_ACTIVE_DAYS = 30;
export const SIMULATOR_MIN_ACTIVE_DAYS = 21;

function minOf(rows: ActivityRow[], pred: (r: ActivityRow) => boolean) {
  return Math.max(
    0,
    rows.filter(pred).reduce((a, r) => a + r.duration_minutes, 0),
  );
}

function longestProductiveStreak(rows: ActivityRow[]): number {
  const prodMinutesByDate = new Map<string, number>();
  for (const r of rows) {
    if (r.score >= 5) {
      prodMinutesByDate.set(
        r.activity_date,
        (prodMinutesByDate.get(r.activity_date) ?? 0) + r.duration_minutes,
      );
    }
  }
  const days = Array.from(prodMinutesByDate.entries())
    .filter(([, mins]) => mins > 0)
    .map(([d]) => d)
    .sort();

  if (days.length === 0) return 0;
  let best = 1;
  let cur = 1;
  for (let i = 1; i < days.length; i++) {
    if (shiftDateString(days[i - 1], 1) === days[i]) {
      cur++;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }
  return best;
}

/** Pure Wrapped aggregator: counts distinct valid dates, period metrics, rolling peak score, and half-period growth. */
export function computeWrappedSummary(params: {
  period: WrappedPeriod;
  startStr: string;
  endStr: string;
  totalDays: number;
  rows: ActivityRow[];
  habitCompletions: Array<{ completion_date: string }>;
}) {
  const { period, startStr, endStr, totalDays, rows, habitCompletions } = params;
  const daysActive = countValidActiveDays(rows);

  if (daysActive < WRAPPED_MIN_ACTIVE_DAYS) {
    return {
      insufficient: true as const,
      daysActive,
      requiredDays: WRAPPED_MIN_ACTIVE_DAYS,
      totalPeriodDays: totalDays,
      period,
      range: { start: startStr, end: endStr },
    };
  }

  const learningMin = minOf(
    rows,
    (r) => r.category === "learning" || (r.category === "work" && r.score >= 5),
  );
  const fitnessMin = minOf(rows, (r) => r.category === "fitness");
  const wellnessMin = minOf(rows, (r) => r.category === "wellness");
  const entertainmentMin = minOf(rows, (r) => r.category === "entertainment");

  const byDay = new Map<string, number>();
  for (const r of rows) {
    if (r.score >= 5) {
      byDay.set(
        r.activity_date,
        (byDay.get(r.activity_date) ?? 0) + r.duration_minutes * (r.score / 10),
      );
    }
  }
  let bestDay: { date: string | null; score: number } = { date: null, score: 0 };
  for (const [d, s] of byDay.entries()) {
    if (s > bestDay.score) bestDay = { date: d, score: Math.round(s) };
  }

  const byMonth = new Map<string, number>();
  for (const r of rows) {
    if (r.score > 0) {
      const k = r.activity_date.slice(0, 7);
      byMonth.set(k, (byMonth.get(k) ?? 0) + r.duration_minutes);
    }
  }
  let bestMonth: { month: string | null; minutes: number } = { month: null, minutes: 0 };
  for (const [m, v] of byMonth.entries()) {
    if (v > bestMonth.minutes) bestMonth = { month: m, minutes: v };
  }

  const metrics = computeMetrics(rows, totalDays, Math.min(10, habitCompletions.length));
  const persona = derivePersona(metrics);

  const byDateRows = new Map<string, ActivityRow[]>();
  for (const r of rows) {
    const arr = byDateRows.get(r.activity_date) ?? [];
    arr.push(r);
    byDateRows.set(r.activity_date, arr);
  }
  const habitsByDate = new Map<string, number>();
  for (const h of habitCompletions) {
    habitsByDate.set(h.completion_date, (habitsByDate.get(h.completion_date) ?? 0) + 1);
  }
  let highestScore = metrics.focusFlowScore;
  for (let i = 6; i < totalDays; i++) {
    const winEnd = shiftDateString(startStr, i);
    const winStart = shiftDateString(winEnd, -6);
    const winRows: ActivityRow[] = [];
    let winHabits = 0;
    for (let j = 0; j < 7; j++) {
      const d = shiftDateString(winStart, j);
      const dayList = byDateRows.get(d);
      if (dayList) winRows.push(...dayList);
      winHabits += habitsByDate.get(d) ?? 0;
    }
    if (winRows.length > 0) {
      const winScore = computeMetrics(winRows, 7, winHabits).focusFlowScore;
      if (winScore > highestScore) highestScore = winScore;
    }
  }

  const halfOffset = Math.floor(totalDays / 2);
  const midStr = shiftDateString(startStr, halfOffset);
  const firstHalfDays = Math.max(1, daysBetweenInclusive(startStr, shiftDateString(midStr, -1)));
  const secondHalfDays = Math.max(1, daysBetweenInclusive(midStr, endStr));

  const firstHalf = rows.filter((r) => r.activity_date < midStr);
  const secondHalf = rows.filter((r) => r.activity_date >= midStr);
  const firstHabits = habitCompletions.filter((h) => h.completion_date < midStr).length;
  const secondHabits = habitCompletions.filter((h) => h.completion_date >= midStr).length;

  const firstMetrics = computeMetrics(firstHalf, firstHalfDays, firstHabits);
  const secondMetrics = computeMetrics(secondHalf, secondHalfDays, secondHabits);

  const totalProductiveMinutes = Math.max(
    0,
    rows.filter((r) => r.score >= 3).reduce((a, r) => a + r.duration_minutes, 0),
  );
  const totalProductiveHours = +(totalProductiveMinutes / 60).toFixed(1);

  return {
    period,
    range: { start: startStr, end: endStr },
    daysActive,
    totalPeriodDays: totalDays,
    activeDayPct: Math.round((daysActive / totalDays) * 100),
    totals: {
      entries: rows.length,
      totalProductiveHours,
      learningHours: +(learningMin / 60).toFixed(1),
      fitnessHours: +(fitnessMin / 60).toFixed(1),
      wellnessHours: +(wellnessMin / 60).toFixed(1),
      entertainmentHours: +(entertainmentMin / 60).toFixed(1),
    },
    longestStreak: longestProductiveStreak(rows),
    highestScore,
    bestDay,
    bestMonth: bestMonth.month
      ? {
          label: new Date(`${bestMonth.month}-01T12:00:00Z`).toLocaleString("en-US", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }),
          hours: +(bestMonth.minutes / 60).toFixed(1),
        }
      : null,
    persona: persona.name,
    growth: {
      scoreFrom: firstMetrics.focusFlowScore,
      scoreTo: secondMetrics.focusFlowScore,
      scoreDelta: secondMetrics.focusFlowScore - firstMetrics.focusFlowScore,
      consistencyFrom: firstMetrics.consistency,
      consistencyTo: secondMetrics.consistency,
    },
  };
}
