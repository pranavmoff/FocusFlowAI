import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildGroundedFallbackStory,
  buildStoryEvidence,
  computeStorySourceHash,
  StoryStructuredSchema,
} from "./story-helpers.ts";
import { buildTimelineEvents, filterTimelineEvents, groupTimelineEvents } from "./timeline.ts";
import { shiftDateString } from "./date-utils.ts";

describe("Phase 5: Life Story & Timeline reliability", () => {
  it("computes deterministic source hashes and invalidates when data changes", () => {
    const baseActs = [
      { activity_date: "2026-12-10", duration_minutes: 60, name: "Study", score: 9 },
      { activity_date: "2026-12-11", duration_minutes: 90, name: "Coding", score: 8 },
    ];
    const h1 = computeStorySourceHash({
      periodKey: "2026-12",
      activities: baseActs,
      habitCompletionsCount: 3,
      emotionCount: 2,
      completedGoals: 1,
    });
    const h2 = computeStorySourceHash({
      periodKey: "2026-12",
      activities: baseActs,
      habitCompletionsCount: 3,
      emotionCount: 2,
      completedGoals: 1,
    });
    const hChanged = computeStorySourceHash({
      periodKey: "2026-12",
      activities: [
        ...baseActs,
        { activity_date: "2026-12-12", duration_minutes: 45, name: "Gym", score: 8 },
      ],
      habitCompletionsCount: 3,
      emotionCount: 2,
      completedGoals: 1,
    });

    assert.equal(h1, h2);
    assert.notEqual(h1, hChanged);
  });

  it("validates structured story outputs and generates grounded fallback on failure", () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({
      name: i % 2 === 0 ? "Study" : "Gym",
      category: (i % 2 === 0 ? "learning" : "fitness") as "learning" | "fitness",
      score: 8,
      duration_minutes: 60,
      activity_date: shiftDateString("2026-12-14", -i),
    }));

    const evidence = buildStoryEvidence({
      periodKey: "2026-12",
      label: "December 2026",
      totalDays: 14,
      priorDays: 30,
      currentRows: rows,
      priorRows: [],
      currentHabitsCount: 5,
      priorHabitsCount: 0,
      emotions: [{ emotion: "happy" }, { emotion: "happy" }, { emotion: "calm" }],
      goals: [{ title: "Study", category: "learning", target_minutes: 300 }],
      matchesGoal: (a, g) => a.name.toLowerCase() === g.title.toLowerCase(),
    });

    assert.equal(evidence.meaningfulEntries, 15);
    assert.equal(evidence.stats.completed_goals, 1);
    assert.equal(evidence.stats.dominant_emotion, "happy");

    const fallback = buildGroundedFallbackStory(
      evidence.stats,
      evidence.topCategories,
      evidence.earlyPeriodHours,
      evidence.recentPeriodHours,
    );
    const parsed = StoryStructuredSchema.safeParse(fallback);
    assert.equal(parsed.success, true);
  });

  it("generates deduplicated multi-source timeline events and supports grouping & filtering", () => {
    const habitDates = Array.from({ length: 7 }, (_, i) => shiftDateString("2026-12-01", i));
    const events = buildTimelineEvents({
      activities: [
        {
          name: "Study",
          category: "learning",
          score: 9,
          duration_minutes: 600,
          activity_date: "2026-12-01",
        },
        {
          name: "Study",
          category: "learning",
          score: 9,
          duration_minutes: 60,
          activity_date: "2026-12-08",
        },
      ],
      goals: [
        {
          id: "g1",
          title: "Study",
          target_minutes: 60,
          period: "daily",
          created_at: "2026-12-01",
        },
      ],
      habits: [{ id: "h1", name: "Reading", frequency: "daily", start_date: "2026-12-01" }],
      habitCompletions: [
        ...habitDates.map((d) => ({ user_habit_id: "h1", completion_date: d })),
        // Duplicate date in input should not duplicate milestone
        { user_habit_id: "h1", completion_date: habitDates[6] },
      ],
      emotions: [{ id: "e1", emotion: "confident", date: "2026-12-02" }],
      matchesGoal: (a, g) => a.name.toLowerCase() === g.title.toLowerCase(),
    });

    const ids = events.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.includes("first-activity-logged"));
    assert.ok(ids.includes("learning-milestone-10h"));
    assert.ok(ids.includes("first-goal-completed"));
    assert.ok(ids.includes("habit-milestone-h1-7"));
    assert.ok(ids.includes("first-emotion-logged"));

    const habitsOnly = filterTimelineEvents(events, { category: "habits" });
    assert.equal(habitsOnly.length, 1);
    assert.equal(habitsOnly[0].id, "habit-milestone-h1-7");

    const groupedByDay = groupTimelineEvents(events, "day");
    const groupedByMonth = groupTimelineEvents(events, "month");
    assert.ok(groupedByDay.length >= 2);
    assert.equal(groupedByMonth.length, 1);
  });
});
