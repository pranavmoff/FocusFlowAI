import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computeMetrics, countValidActiveDays, type ActivityRow } from "./scoring.ts";
import { getLocalDateInZone, getRollingPeriodRange, shiftDateString } from "./date-utils.ts";
import { computeWrappedSummary } from "./wrapped.ts";

describe("Phase 3: Wrapped aggregation, boundaries & scoring consistency", () => {
  it("counts distinct dates even with multiple activities per date and ignores negated days", () => {
    const rows: ActivityRow[] = [];
    // 25 distinct dates, each with 3 activities on the same date
    for (let i = 0; i < 25; i++) {
      const date = shiftDateString("2026-12-14", -i);
      rows.push(
        {
          name: "Study",
          category: "learning",
          score: 9,
          duration_minutes: 60,
          activity_date: date,
        },
        { name: "Gym", category: "fitness", score: 8, duration_minutes: 45, activity_date: date },
        { name: "Work", category: "work", score: 8, duration_minutes: 90, activity_date: date },
      );
    }
    // 26th date completely cancelled out by a negative correction -> must NOT count as active
    const cancelledDate = shiftDateString("2026-12-14", -26);
    rows.push(
      {
        name: "Study",
        category: "learning",
        score: 9,
        duration_minutes: 60,
        activity_date: cancelledDate,
      },
      {
        name: "Correction",
        category: "learning",
        score: 9,
        duration_minutes: -60,
        activity_date: cancelledDate,
      },
    );

    assert.equal(countValidActiveDays(rows), 25);

    const wrapped = computeWrappedSummary({
      period: "month",
      startStr: shiftDateString("2026-12-14", -29),
      endStr: "2026-12-14",
      totalDays: 30,
      rows,
      habitCompletions: [],
    });
    assert.equal("insufficient" in wrapped && wrapped.insufficient, true);
    if ("insufficient" in wrapped && wrapped.insufficient) {
      assert.equal(wrapped.daysActive, 25);
      assert.equal(wrapped.requiredDays, 30);
    }
  });

  it("unlocks Wrapped at 30 distinct valid dates across month, quarter, and year boundaries", () => {
    const rows: ActivityRow[] = [];
    for (let i = 0; i < 30; i++) {
      const date = shiftDateString("2026-01-10", -i); // crosses year boundary 2026 -> 2025
      rows.push({
        name: "Deep Work",
        category: "work",
        score: 8,
        duration_minutes: 120,
        activity_date: date,
      });
    }

    const wrapped = computeWrappedSummary({
      period: "quarter",
      startStr: shiftDateString("2026-01-10", -89),
      endStr: "2026-01-10",
      totalDays: 90,
      rows,
      habitCompletions: [{ completion_date: "2026-01-10" }, { completion_date: "2026-01-09" }],
    });

    assert.equal("insufficient" in wrapped, false);
    if (!("insufficient" in wrapped)) {
      assert.equal(wrapped.daysActive, 30);
      assert.equal(wrapped.totalPeriodDays, 90);
      assert.equal(wrapped.longestStreak, 30);
      assert.equal(wrapped.totals.learningHours, 60);
      assert.ok(wrapped.highestScore > 0);
    }
  });

  it("respects timezone boundaries and rolling period day counts", () => {
    // 2026-12-14T20:00:00Z is Dec 14 in UTC, but Dec 15 in Asia/Kolkata (+05:30)
    const instant = new Date("2026-12-14T20:00:00.000Z");
    assert.equal(getLocalDateInZone("UTC", instant), "2026-12-14");
    assert.equal(getLocalDateInZone("Asia/Kolkata", instant), "2026-12-15");

    const monthRange = getRollingPeriodRange("month", "Asia/Kolkata", instant);
    assert.equal(monthRange.endStr, "2026-12-15");
    assert.equal(monthRange.totalDays, 30);

    const quarterRange = getRollingPeriodRange("quarter", "UTC", instant);
    assert.equal(quarterRange.totalDays, 90);

    const yearRange = getRollingPeriodRange("year", "UTC", instant);
    assert.equal(yearRange.totalDays, 365);
  });

  it("produces consistent FocusFlow Scores with habit bonus and aligns SQL formula", () => {
    const rows: ActivityRow[] = [
      {
        name: "Study",
        category: "learning",
        score: 9,
        duration_minutes: 120,
        activity_date: "2026-12-14",
      },
      {
        name: "Gym",
        category: "fitness",
        score: 8,
        duration_minutes: 60,
        activity_date: "2026-12-14",
      },
    ];
    const withoutHabits = computeMetrics(rows, 7, 0);
    const withHabits = computeMetrics(rows, 7, 4);
    assert.equal(withHabits.habitBonus, 4);
    assert.equal(withHabits.focusFlowScore - withoutHabits.focusFlowScore, 4);

    // SQL migration removes artificial +25 baseline and aligns 6-day rolling window
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20260703000000_phases3_to_7_enhancements.sql",
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    assert.match(sql, /compute_focusflow_score/);
    assert.match(sql, /INTERVAL '6 days'/);
    assert.doesNotMatch(sql, /\+ 25/);
  });
});
