import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeHabitStats, detectNewHabitMilestone } from "./habit-streaks.ts";
import { shiftDateString } from "./date-utils.ts";

describe("Phase 4: Habit streaks, schedules, timezone & milestones", () => {
  it("calculates current and longest streaks over >60 days without truncation", () => {
    const start = shiftDateString("2026-12-14", -74);
    const dates: string[] = [];
    // 40-day streak early on, then missed 5 days, then 14-day current streak ending yesterday
    for (let i = 0; i < 40; i++) dates.push(shiftDateString(start, i));
    for (let i = 1; i <= 14; i++) dates.push(shiftDateString("2026-12-14", -i));

    const stats = computeHabitStats(
      { id: "h1", frequency: "daily", start_date: start },
      dates,
      "2026-12-14",
      "2026-12-14",
    );

    assert.equal(stats.longest_streak, 40);
    // Today (Dec 14) not checked in yet -> grace preserves 14-day active streak from yesterday
    assert.equal(stats.current_streak, 14);
    assert.deepEqual(stats.milestones_achieved, [7, 14, 30]);
  });

  it("resets current streak to 0 when the previous scheduled day was missed", () => {
    const start = "2026-12-01";
    const stats = computeHabitStats(
      { id: "h2", frequency: "daily", start_date: start },
      ["2026-12-10", "2026-12-11", "2026-12-12"], // missed Dec 13
      "2026-12-14",
      "2026-12-14",
    );
    assert.equal(stats.current_streak, 0);
    assert.equal(stats.longest_streak, 3);
  });

  it("respects weekday schedules without breaking streaks over weekends", () => {
    // 2026-12-14 is Monday; Thu Dec 10, Fri Dec 11, Mon Dec 14 -> 3 consecutive scheduled weekdays!
    const stats = computeHabitStats(
      { id: "h3", frequency: "weekdays", start_date: "2026-12-07" },
      ["2026-12-10", "2026-12-11", "2026-12-14"],
      "2026-12-14",
      "2026-12-14",
    );
    assert.equal(stats.current_streak, 3);
    assert.equal(stats.longest_streak, 3);
    const sat = stats.weekly_calendar.find((s) => s.date === "2026-12-19");
    assert.equal(sat?.scheduled, false);
    assert.equal(sat?.status, "rest");
  });

  it("ignores future completion dates and recalculates historical streaks accurately", () => {
    const start = "2026-12-01";
    const completions = [
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      // Dec 11 missed
      "2026-12-12",
      "2026-12-20", // future date relative to Dec 14 -> must be ignored
    ];

    const asOf10 = computeHabitStats(
      { id: "h4", frequency: "daily", start_date: start },
      completions,
      "2026-12-14",
      "2026-12-10",
    );
    assert.equal(asOf10.current_streak, 3);

    const asOf14 = computeHabitStats(
      { id: "h4", frequency: "daily", start_date: start },
      completions,
      "2026-12-14",
      "2026-12-14",
    );
    assert.equal(asOf14.current_streak, 0);
    assert.equal(asOf14.longest_streak, 3);
  });

  it("detects 7-, 14-, and 30-day milestone crossings", () => {
    assert.equal(detectNewHabitMilestone(6, 7), 7);
    assert.equal(detectNewHabitMilestone(13, 14), 14);
    assert.equal(detectNewHabitMilestone(29, 30), 30);
    assert.equal(detectNewHabitMilestone(7, 8), null);
  });
});
