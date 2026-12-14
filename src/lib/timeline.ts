import { shiftDateString } from "./date-utils.ts";
import {
  computeMetrics,
  countValidActiveDays,
  derivePersona,
  type ActivityRow,
} from "./scoring.ts";

export type TimelineCategory = "activities" | "goals" | "habits" | "emotions" | "milestones";
export type TimelineGrouping = "day" | "week" | "month";

export interface TimelineEvent {
  id: string;
  date: string; // YYYY-MM-DD
  category: TimelineCategory;
  title: string;
  description: string;
  metricLabel: string;
}

export interface TimelineGroup {
  key: string;
  label: string;
  events: TimelineEvent[];
}

export interface TimelineSourceInput {
  activities: ActivityRow[];
  goals: Array<{
    id: string;
    title: string;
    activity_name?: string | null;
    target_minutes: number;
    period: string;
    created_at: string;
  }>;
  habits: Array<{
    id: string;
    name: string;
    frequency?: string | null;
    start_date: string;
  }>;
  habitCompletions: Array<{ user_habit_id: string; completion_date: string }>;
  emotions: Array<{ id: string; emotion: string; date: string }>;
  matchesGoal: (
    a: { name: string },
    g: { title: string; activity_name?: string | null },
  ) => boolean;
}

const POSITIVE_EMOTIONS = new Set(["happy", "calm", "excited", "grateful", "confident"]);

function isoWeekKey(ymd: string): string {
  const dt = new Date(`${ymd}T12:00:00Z`);
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Build strictly deduplicated chronological timeline events from verified activities,
 * goals, habits, emotions, and productivity milestones.
 */
export function buildTimelineEvents(input: TimelineSourceInput): TimelineEvent[] {
  const eventsMap = new Map<string, TimelineEvent>();
  const addEvent = (ev: TimelineEvent) => {
    if (!eventsMap.has(ev.id)) {
      eventsMap.set(ev.id, ev);
    }
  };

  const sortedActs = [...input.activities].sort((a, b) =>
    a.activity_date.localeCompare(b.activity_date),
  );

  // 1. Activities: first activity logged & cumulative learning milestones
  if (sortedActs.length > 0) {
    const first = sortedActs[0];
    addEvent({
      id: "first-activity-logged",
      date: first.activity_date,
      category: "activities",
      title: `First activity logged: ${first.name}`,
      description: `Started tracking your time with ${first.duration_minutes} minutes of ${first.name}.`,
      metricLabel: `${first.duration_minutes}m`,
    });

    // Learning hour milestones (10h, 25h, 50h, 100h)
    const milestonesMin = [600, 1500, 3000, 6000];
    let cumLearning = 0;
    let nextIdx = 0;
    for (const act of sortedActs) {
      if (act.category === "learning") {
        cumLearning += act.duration_minutes;
        while (nextIdx < milestonesMin.length && cumLearning >= milestonesMin[nextIdx]) {
          const hrs = milestonesMin[nextIdx] / 60;
          addEvent({
            id: `learning-milestone-${hrs}h`,
            date: act.activity_date,
            category: "activities",
            title: `${hrs}h of learning reached`,
            description: `Cumulative learning time crossed ${hrs} hours.`,
            metricLabel: `${hrs}h total`,
          });
          nextIdx++;
        }
      }
    }

    // Active-day collection milestones (7, 21, 30 days)
    const seenDates = new Map<string, number>();
    const activeThresholds = [7, 21, 30];
    let aIdx = 0;
    for (const act of sortedActs) {
      seenDates.set(
        act.activity_date,
        (seenDates.get(act.activity_date) ?? 0) + act.duration_minutes,
      );
      const validCount = Array.from(seenDates.values()).filter((m) => m > 0).length;
      while (aIdx < activeThresholds.length && validCount >= activeThresholds[aIdx]) {
        const target = activeThresholds[aIdx];
        addEvent({
          id: `active-days-milestone-${target}`,
          date: act.activity_date,
          category: "milestones",
          title: `${target} active days collected`,
          description:
            target === 7
              ? "Unlocked Productivity DNA tracking."
              : target === 21
                ? "Unlocked AI Simulator predictions."
                : "Unlocked FocusFlow Wrapped.",
          metricLabel: `${target} days`,
        });
        aIdx++;
      }
    }
  }

  // 2. Goals: first goal completion & goal target achievements
  let firstGoalRecorded = false;
  for (const goal of input.goals) {
    if (goal.period === "daily") {
      const byDate = new Map<string, number>();
      for (const act of sortedActs) {
        if (input.matchesGoal(act, goal)) {
          byDate.set(
            act.activity_date,
            (byDate.get(act.activity_date) ?? 0) + act.duration_minutes,
          );
        }
      }
      const hitDates = Array.from(byDate.entries())
        .filter(([, mins]) => mins >= goal.target_minutes)
        .sort(([a], [b]) => a.localeCompare(b));
      if (hitDates.length > 0) {
        const [hitDate, hitMins] = hitDates[0];
        if (!firstGoalRecorded) {
          firstGoalRecorded = true;
          addEvent({
            id: "first-goal-completed",
            date: hitDate,
            category: "goals",
            title: `First goal completed: ${goal.title}`,
            description: `Reached ${hitMins}m against your ${goal.target_minutes}m target.`,
            metricLabel: `${hitMins}/${goal.target_minutes}m`,
          });
        } else {
          addEvent({
            id: `goal-completed-${goal.id}-${hitDate}`,
            date: hitDate,
            category: "goals",
            title: `Goal target achieved: ${goal.title}`,
            description: `Logged ${hitMins}m (target ${goal.target_minutes}m).`,
            metricLabel: `${hitMins}/${goal.target_minutes}m`,
          });
        }
      }
    } else {
      const byWeek = new Map<string, { mins: number; lastDate: string }>();
      for (const act of sortedActs) {
        if (input.matchesGoal(act, goal)) {
          const wk = isoWeekKey(act.activity_date);
          const cur = byWeek.get(wk) ?? { mins: 0, lastDate: act.activity_date };
          cur.mins += act.duration_minutes;
          if (act.activity_date > cur.lastDate) cur.lastDate = act.activity_date;
          byWeek.set(wk, cur);
        }
      }
      const hitWeeks = Array.from(byWeek.entries())
        .filter(([, v]) => v.mins >= goal.target_minutes)
        .sort(([a], [b]) => a.localeCompare(b));
      if (hitWeeks.length > 0) {
        const [wk, v] = hitWeeks[0];
        if (!firstGoalRecorded) {
          firstGoalRecorded = true;
          addEvent({
            id: "first-goal-completed",
            date: v.lastDate,
            category: "goals",
            title: `First goal completed: ${goal.title}`,
            description: `Achieved weekly target of ${goal.target_minutes}m (${v.mins}m logged).`,
            metricLabel: `${v.mins}/${goal.target_minutes}m`,
          });
        } else {
          addEvent({
            id: `goal-completed-${goal.id}-${wk}`,
            date: v.lastDate,
            category: "goals",
            title: `Weekly goal achieved: ${goal.title}`,
            description: `Logged ${v.mins}m during ${wk}.`,
            metricLabel: `${v.mins}/${goal.target_minutes}m`,
          });
        }
      }
    }
  }

  // 3. Habits: streak milestones (7, 14, 30 days)
  const habitNameMap = new Map(input.habits.map((h) => [h.id, h.name]));
  const compByHabit = new Map<string, string[]>();
  for (const c of input.habitCompletions) {
    const arr = compByHabit.get(c.user_habit_id) ?? [];
    arr.push(c.completion_date);
    compByHabit.set(c.user_habit_id, arr);
  }
  for (const [habitId, rawDates] of compByHabit.entries()) {
    const habitName = habitNameMap.get(habitId) ?? "Habit";
    const unique = Array.from(new Set(rawDates)).sort();
    let streak = 0;
    let prev: string | null = null;
    for (const d of unique) {
      streak = prev && shiftDateString(prev, 1) === d ? streak + 1 : 1;
      prev = d;
      if (streak === 7 || streak === 14 || streak === 30) {
        addEvent({
          id: `habit-milestone-${habitId}-${streak}`,
          date: d,
          category: "habits",
          title: `${streak}-day habit streak: ${habitName}`,
          description: `Completed ${habitName} for ${streak} consecutive days.`,
          metricLabel: `${streak}d streak`,
        });
      }
    }
  }

  // 4. Emotions: first entry & meaningful week-over-week mood shifts
  const sortedEmos = [...input.emotions].sort((a, b) => a.date.localeCompare(b.date));
  if (sortedEmos.length > 0) {
    addEvent({
      id: "first-emotion-logged",
      date: sortedEmos[0].date,
      category: "emotions",
      title: `First emotional reflection: ${sortedEmos[0].emotion}`,
      description: "Started tracking daily emotional patterns alongside productivity.",
      metricLabel: sortedEmos[0].emotion,
    });

    const emoByWeek = new Map<string, { pos: number; total: number; lastDate: string }>();
    for (const e of sortedEmos) {
      const wk = isoWeekKey(e.date);
      const cur = emoByWeek.get(wk) ?? { pos: 0, total: 0, lastDate: e.date };
      cur.total++;
      if (POSITIVE_EMOTIONS.has(e.emotion)) cur.pos++;
      if (e.date > cur.lastDate) cur.lastDate = e.date;
      emoByWeek.set(wk, cur);
    }
    const wkKeys = Array.from(emoByWeek.keys()).sort();
    for (let i = 1; i < wkKeys.length; i++) {
      const prev = emoByWeek.get(wkKeys[i - 1])!;
      const curr = emoByWeek.get(wkKeys[i])!;
      if (prev.total >= 2 && curr.total >= 2) {
        const delta = Math.round((curr.pos / curr.total - prev.pos / prev.total) * 100);
        if (Math.abs(delta) >= 25) {
          addEvent({
            id: `emotion-shift-${wkKeys[i]}`,
            date: curr.lastDate,
            category: "emotions",
            title: delta > 0 ? "Positive emotional shift" : "Heavier emotional week noticed",
            description: `Positive mood share changed by ${delta > 0 ? "+" : ""}${delta}% vs ${wkKeys[i - 1]}.`,
            metricLabel: `${delta > 0 ? "+" : ""}${delta}%`,
          });
        }
      }
    }
  }

  // 5. Productivity score milestones across months
  const actsByMonth = new Map<string, ActivityRow[]>();
  for (const r of sortedActs) {
    const mk = r.activity_date.slice(0, 7);
    const arr = actsByMonth.get(mk) ?? [];
    arr.push(r);
    actsByMonth.set(mk, arr);
  }
  const monthKeys = Array.from(actsByMonth.keys()).sort();
  let prevMonthScore: number | null = null;
  for (const mk of monthKeys) {
    const mRows = actsByMonth.get(mk)!;
    const m = computeMetrics(mRows, 30);
    const persona = derivePersona(m);
    const lastDate = mRows[mRows.length - 1]?.activity_date ?? `${mk}-01`;
    if (prevMonthScore !== null && m.focusFlowScore - prevMonthScore >= 10) {
      const jump = m.focusFlowScore - prevMonthScore;
      addEvent({
        id: `score-jump-${mk}`,
        date: lastDate,
        category: "milestones",
        title: `FocusFlow Score jumped +${jump} pts`,
        description: `Score rose from ${prevMonthScore} to ${m.focusFlowScore} (${persona.name}) across ${countValidActiveDays(mRows)} active days.`,
        metricLabel: `${m.focusFlowScore}/100`,
      });
    }
    prevMonthScore = m.focusFlowScore;
  }

  return Array.from(eventsMap.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function filterTimelineEvents(
  events: TimelineEvent[],
  filters: {
    category?: TimelineCategory | "all";
    from?: string;
    to?: string;
  },
): TimelineEvent[] {
  return events.filter((ev) => {
    if (filters.category && filters.category !== "all" && ev.category !== filters.category) {
      return false;
    }
    if (filters.from && ev.date < filters.from) return false;
    if (filters.to && ev.date > filters.to) return false;
    return true;
  });
}

export function groupTimelineEvents(
  events: TimelineEvent[],
  grouping: TimelineGrouping,
): TimelineGroup[] {
  const groups = new Map<string, { label: string; events: TimelineEvent[] }>();

  for (const ev of events) {
    let key: string;
    let label: string;
    if (grouping === "day") {
      key = ev.date;
      label = new Date(`${ev.date}T12:00:00Z`).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
    } else if (grouping === "week") {
      key = isoWeekKey(ev.date);
      label = `Week ${key}`;
    } else {
      key = ev.date.slice(0, 7);
      label = new Date(`${key}-01T12:00:00Z`).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
    }

    const g = groups.get(key) ?? { label, events: [] };
    g.events.push(ev);
    groups.set(key, g);
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, g]) => ({ key, label: g.label, events: g.events }));
}
