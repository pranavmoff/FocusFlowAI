import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computePaginationMeta,
  DAILY_MAX_MINUTES,
  validateDailyActivityChange,
} from "./activity-validation.ts";
import { formatSignedDuration } from "./format.ts";

describe("24-hour daily activity validation", () => {
  it("allows 600 existing + 300 new minutes", () => {
    const res = validateDailyActivityChange({
      existingDayMinutes: 600,
      deltaMinutes: 300,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.newTotal, 900);
      assert.equal(res.remainingMinutes, 540);
    }
  });

  it("rejects 1200 existing + 300 new minutes", () => {
    const res = validateDailyActivityChange({
      existingDayMinutes: 1200,
      deltaMinutes: 300,
    });
    assert.equal(res.ok, false);
    assert.equal(res.remainingMinutes, 240);
  });

  it("rejects 1440 existing + 30 new minutes", () => {
    const res = validateDailyActivityChange({
      existingDayMinutes: 1440,
      deltaMinutes: 30,
    });
    assert.equal(res.ok, false);
    assert.equal(res.remainingMinutes, 0);
  });

  it("allows 1440 existing + valid negative correction of -60 minutes", () => {
    const res = validateDailyActivityChange({
      existingDayMinutes: 1440,
      deltaMinutes: -60,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.newTotal, 1380);
      assert.equal(res.remainingMinutes, 60);
    }
  });

  it("rejects negative corrections that would drop daily total below 0", () => {
    assert.equal(
      validateDailyActivityChange({ existingDayMinutes: 30, deltaMinutes: -60 }).ok,
      false,
    );
    assert.equal(
      validateDailyActivityChange({ existingDayMinutes: 0, deltaMinutes: -60 }).ok,
      false,
    );
  });

  it("handles edits on the same date without double-counting the edited row", () => {
    const reduce = validateDailyActivityChange({
      existingDayMinutes: 1440,
      deltaMinutes: 60,
      previousRowMinutesOnSameDate: 120,
    });
    assert.equal(reduce.ok, true);
    if (reduce.ok) {
      assert.equal(reduce.newTotal, 1380);
      assert.equal(reduce.remainingMinutes, 60);
    }

    const increase = validateDailyActivityChange({
      existingDayMinutes: 1440,
      deltaMinutes: 180,
      previousRowMinutesOnSameDate: 120,
    });
    assert.equal(increase.ok, false);
  });

  it("allows reducing legacy dates above 1440 while rejecting additions", () => {
    assert.equal(
      validateDailyActivityChange({ existingDayMinutes: 1600, deltaMinutes: -60 }).ok,
      true,
    );
    assert.equal(
      validateDailyActivityChange({ existingDayMinutes: 1600, deltaMinutes: 30 }).ok,
      false,
    );
  });

  it("prevents concurrent submissions from exceeding 1,440 minutes when serialized", async () => {
    let storedTotal = 0;
    let lockChain = Promise.resolve();

    const submitLocked = (deltaMinutes: number): Promise<boolean> => {
      const run = lockChain.then(async () => {
        const snapshot = storedTotal;
        await new Promise((r) => setTimeout(r, 2));
        const check = validateDailyActivityChange({
          existingDayMinutes: snapshot,
          deltaMinutes,
        });
        if (!check.ok) return false;
        storedTotal = check.newTotal;
        return true;
      });
      lockChain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    };

    const results = await Promise.all(Array.from({ length: 10 }, () => submitLocked(200)));
    const accepted = results.filter(Boolean).length;
    assert.equal(accepted, 7);
    assert.equal(storedTotal, 1400);
    assert.ok(storedTotal <= DAILY_MAX_MINUTES);
  });
});

describe("recent activities pagination and signed duration formatting", () => {
  it("computes accurate page ranges for large datasets", () => {
    const p1 = computePaginationMeta(250, 1, 10);
    assert.equal(p1.page, 1);
    assert.equal(p1.totalPages, 25);
    assert.equal(p1.fromIndex, 0);
    assert.equal(p1.toIndex, 9);
    assert.equal(p1.rangeStart, 1);
    assert.equal(p1.rangeEnd, 10);

    const p25 = computePaginationMeta(250, 25, 10);
    assert.equal(p25.rangeStart, 241);
    assert.equal(p25.rangeEnd, 250);

    const clamped = computePaginationMeta(5, 8, 10);
    assert.equal(clamped.page, 1);
    assert.equal(clamped.totalPages, 1);
    assert.equal(clamped.rangeStart, 1);
    assert.equal(clamped.rangeEnd, 5);

    const empty = computePaginationMeta(0, 3, 10);
    assert.equal(empty.page, 1);
    assert.equal(empty.totalPages, 1);
    assert.equal(empty.rangeStart, 0);
    assert.equal(empty.rangeEnd, 0);
  });

  it("formats signed durations cleanly", () => {
    assert.equal(formatSignedDuration(-60), "-1h");
    assert.equal(formatSignedDuration(-75), "-1h 15m");
    assert.equal(formatSignedDuration(90), "1h 30m");
  });
});

describe("phase 2 database migration safety", () => {
  it("defines transaction-safe advisory lock trigger and daily limit constraint", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20260702000000_activity_daily_limit_and_helpers.sql",
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    assert.match(sql, /pg_advisory_xact_lock/);
    assert.match(sql, /enforce_daily_activity_limit/);
    assert.match(sql, /trg_activities_daily_limit/);
    assert.match(sql, /activities_duration_minutes_check/);
    assert.match(sql, /1440/);
  });
});
