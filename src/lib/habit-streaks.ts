import { getWeekdayOfYmd, shiftDateString } from "./date-utils.ts";

export type HabitSchedule = "daily" | "weekdays" | "weekends" | "weekly";

export const HABIT_MILESTONES = [7, 14, 30] as const;

export interface HabitConfig {
  id: string;
  frequency?: string | null;
  start_date: string;
  end_date?: string | null;
}

export type DayCheckinStatus = "completed" | "missed" | "upcoming" | "rest" | "before_start";

export interface WeeklyCalendarSlot {
  date: string;
  dayLabel: string;
  dayNumber: string;
  status: DayCheckinStatus;
  scheduled: boolean;
  canToggle: boolean;
}

export interface HabitStreakSummary {
  current_streak: number;
  longest_streak: number;
  completed_on_date: boolean;
  weekly_completed: number;
  weekly_scheduled: number;
  weekly_rate: number;
  monthly_completed: number;
  monthly_scheduled: number;
  monthly_rate: number;
  completion_rate_30d: number;
  weekly_calendar: WeeklyCalendarSlot[];
  milestones_achieved: number[];
}

export function normalizeSchedule(frequency?: string | null): HabitSchedule {
  const f = (frequency ?? "daily").trim().toLowerCase();
  if (f === "weekdays" || f === "weekday") return "weekdays";
  if (f === "weekends" || f === "weekend") return "weekends";
  if (f === "weekly") return "weekly";
  return "daily";
}

/** Check whether a habit is scheduled on a given YYYY-MM-DD date. */
export function isHabitScheduledOnDate(habit: HabitConfig, dateStr: string): boolean {
  if (dateStr < habit.start_date) return false;
  if (habit.end_date && dateStr > habit.end_date) return false;

  const schedule = normalizeSchedule(habit.frequency);
  const wd = getWeekdayOfYmd(dateStr); // 0=Sun..6=Sat
  if (schedule === "weekdays") return wd >= 1 && wd <= 5;
  if (schedule === "weekends") return wd === 0 || wd === 6;
  if (schedule === "weekly") {
    // Weekly habit repeats on the weekday of start_date (or any check-in inside that week)
    return wd === getWeekdayOfYmd(habit.start_date);
  }
  return true;
}

/** Compute Sunday-to-Saturday or Mon-to-Sun? Use Monday-anchored 7-day calendar week containing referenceDate. */
export function getWeekBoundsMonday(referenceDate: string): { start: string; end: string } {
  const wd = getWeekdayOfYmd(referenceDate); // 0=Sun..6=Sat
  const offsetToMonday = wd === 0 ? -6 : 1 - wd;
  const start = shiftDateString(referenceDate, offsetToMonday);
  return { start, end: shiftDateString(start, 6) };
}

/**
 * Compute current streak, longest streak, weekly/monthly summaries, and 7-day
 * calendar slots from historical check-in records and habit schedule.
 *
 * - Never counts future dates (> todayStr) toward streaks.
 * - When viewing asOfDate === todayStr, an uncompleted scheduled today does not
 *   break yesterday's active streak yet; if yesterday's scheduled day was missed,
 *   current_streak is 0.
 * - When viewing a historical asOfDate (< todayStr), calculates the streak as of
 *   that date strictly.
 */
export function computeHabitStats(
  habit: HabitConfig,
  rawCompletionDates: Iterable<string>,
  todayStr: string,
  asOfDate = todayStr,
): HabitStreakSummary {
  const viewDate = asOfDate > todayStr ? todayStr : asOfDate;
  const schedule = normalizeSchedule(habit.frequency);

  // Filter out future check-ins and dates outside [start_date, end_date]
  const validCompletions = new Set<string>();
  for (const d of rawCompletionDates) {
    if (!d || d > todayStr) continue;
    if (d < habit.start_date) continue;
    if (habit.end_date && d > habit.end_date) continue;
    validCompletions.add(d);
  }

  let current_streak = 0;
  let longest_streak = 0;

  if (schedule === "weekly") {
    // Weekly habits: each Monday-Sunday week from start_date's week through viewDate's week
    const startWeek = getWeekBoundsMonday(habit.start_date).start;
    const viewWeek = getWeekBoundsMonday(viewDate).start;
    const todayWeek = getWeekBoundsMonday(todayStr).start;

    const completedWeeks = new Set<string>();
    for (const d of validCompletions) {
      if (d <= viewDate) {
        completedWeeks.add(getWeekBoundsMonday(d).start);
      }
    }

    // Longest streak in weeks
    let cursor = startWeek;
    let cur = 0;
    while (cursor <= viewWeek) {
      if (completedWeeks.has(cursor)) {
        cur++;
        if (cur > longest_streak) longest_streak = cur;
      } else {
        cur = 0;
      }
      cursor = shiftDateString(cursor, 7);
    }

    // Current streak in weeks as of viewDate
    let wCursor = viewWeek;
    if (!completedWeeks.has(wCursor) && viewDate >= todayWeek) {
      wCursor = shiftDateString(wCursor, -7);
    }
    while (wCursor >= startWeek) {
      if (completedWeeks.has(wCursor)) {
        current_streak++;
        wCursor = shiftDateString(wCursor, -7);
      } else {
        break;
      }
    }
  } else {
    const effectiveEnd = habit.end_date && habit.end_date < viewDate ? habit.end_date : viewDate;

    // Longest streak chronologically from start_date through effectiveEnd
    if (habit.start_date <= effectiveEnd) {
      let cursor = habit.start_date;
      let cur = 0;
      while (cursor <= effectiveEnd) {
        const scheduled = isHabitScheduledOnDate(habit, cursor);
        const done = validCompletions.has(cursor);
        if (scheduled) {
          if (done) {
            cur++;
            if (cur > longest_streak) longest_streak = cur;
          } else {
            cur = 0;
          }
        } else if (done) {
          // Optional bonus check-in on rest day preserves/extends without breaking
          cur++;
          if (cur > longest_streak) longest_streak = cur;
        }
        cursor = shiftDateString(cursor, 1);
      }
    }

    // Current streak walking backwards from effectiveEnd
    if (habit.start_date <= effectiveEnd) {
      let cursor = effectiveEnd;
      // Grace on "today" if today is still in progress and not yet checked in
      if (
        effectiveEnd === todayStr &&
        viewDate === todayStr &&
        isHabitScheduledOnDate(habit, cursor) &&
        !validCompletions.has(cursor)
      ) {
        cursor = shiftDateString(cursor, -1);
      }

      while (cursor >= habit.start_date) {
        const scheduled = isHabitScheduledOnDate(habit, cursor);
        const done = validCompletions.has(cursor);
        if (scheduled) {
          if (done) {
            current_streak++;
          } else {
            break;
          }
        } else if (done) {
          current_streak++;
        }
        cursor = shiftDateString(cursor, -1);
      }
    }
  }

  longest_streak = Math.max(longest_streak, current_streak);

  // Weekly check-in calendar (Monday..Sunday of viewDate's week)
  const { start: weekStart } = getWeekBoundsMonday(viewDate);
  const weekly_calendar: WeeklyCalendarSlot[] = [];
  let weekly_completed = 0;
  let weekly_scheduled = 0;

  for (let i = 0; i < 7; i++) {
    const d = shiftDateString(weekStart, i);
    const scheduled = isHabitScheduledOnDate(habit, d);
    const done = validCompletions.has(d);
    const beforeStart = d < habit.start_date || Boolean(habit.end_date && d > habit.end_date);
    const isFuture = d > todayStr;

    let status: DayCheckinStatus;
    if (beforeStart) {
      status = "before_start";
    } else if (done) {
      status = "completed";
    } else if (isFuture) {
      status = scheduled ? "upcoming" : "rest";
    } else if (scheduled) {
      status = d === todayStr ? "upcoming" : "missed";
    } else {
      status = "rest";
    }

    if (scheduled && d <= todayStr) {
      weekly_scheduled++;
      if (done) weekly_completed++;
    } else if (schedule === "weekly" && done && d <= todayStr) {
      weekly_completed = Math.max(weekly_completed, 1);
    }

    const dt = new Date(`${d}T12:00:00Z`);
    weekly_calendar.push({
      date: d,
      dayLabel: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
      dayNumber: d.slice(8, 10),
      status,
      scheduled,
      canToggle: !beforeStart && !isFuture,
    });
  }

  if (schedule === "weekly") {
    const weekHasAny = weekly_calendar.some((s) => s.status === "completed");
    const weekHasActiveDays =
      weekStart <= todayStr && habit.start_date <= shiftDateString(weekStart, 6);
    weekly_scheduled = weekHasActiveDays ? 1 : 0;
    weekly_completed = weekHasAny ? 1 : 0;
  }

  const weekly_rate =
    weekly_scheduled > 0
      ? Math.min(100, Math.round((weekly_completed / weekly_scheduled) * 100))
      : 0;

  // Monthly summary (calendar month of viewDate up to min(todayStr, monthEnd))
  const monthStart = `${viewDate.slice(0, 7)}-01`;
  let monthly_completed = 0;
  let monthly_scheduled = 0;

  if (schedule === "weekly") {
    const seenWeeks = new Set<string>();
    const doneWeeks = new Set<string>();
    let c = monthStart;
    while (c <= viewDate && c.slice(0, 7) === viewDate.slice(0, 7)) {
      if (c >= habit.start_date && (!habit.end_date || c <= habit.end_date)) {
        const wk = getWeekBoundsMonday(c).start;
        seenWeeks.add(wk);
        if (validCompletions.has(c)) doneWeeks.add(wk);
      }
      c = shiftDateString(c, 1);
    }
    monthly_scheduled = seenWeeks.size;
    monthly_completed = doneWeeks.size;
  } else {
    let c = monthStart;
    while (c <= viewDate && c.slice(0, 7) === viewDate.slice(0, 7)) {
      if (isHabitScheduledOnDate(habit, c)) {
        monthly_scheduled++;
        if (validCompletions.has(c)) monthly_completed++;
      }
      c = shiftDateString(c, 1);
    }
  }

  const monthly_rate =
    monthly_scheduled > 0
      ? Math.min(100, Math.round((monthly_completed / monthly_scheduled) * 100))
      : 0;

  // Last 30 days rate (respecting schedule)
  let sched30 = 0;
  let done30 = 0;
  for (let i = 29; i >= 0; i--) {
    const d = shiftDateString(viewDate, -i);
    if (isHabitScheduledOnDate(habit, d)) {
      sched30++;
      if (validCompletions.has(d)) done30++;
    }
  }
  const completion_rate_30d =
    schedule === "weekly"
      ? monthly_rate
      : sched30 > 0
        ? Math.min(100, Math.round((done30 / sched30) * 100))
        : 0;

  const milestones_achieved = HABIT_MILESTONES.filter((m) => longest_streak >= m);

  return {
    current_streak,
    longest_streak,
    completed_on_date: validCompletions.has(viewDate),
    weekly_completed,
    weekly_scheduled,
    weekly_rate,
    monthly_completed,
    monthly_scheduled,
    monthly_rate,
    completion_rate_30d,
    weekly_calendar,
    milestones_achieved,
  };
}

/** Return the newly unlocked milestone (7, 14, or 30) when crossing from prevStreak -> nextStreak. */
export function detectNewHabitMilestone(prevStreak: number, nextStreak: number): number | null {
  for (let i = HABIT_MILESTONES.length - 1; i >= 0; i--) {
    const m = HABIT_MILESTONES[i];
    if (prevStreak < m && nextStreak >= m) return m;
  }
  return null;
}
