import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("Phase 8 — Accessibility audit invariants", () => {
  it("provides skip-to-content link, Escape handler, and ARIA labels in AppShell", () => {
    const appShell = readSrc("src/components/AppShell.tsx");
    assert.match(appShell, /href="#main-content"/);
    assert.match(appShell, /id="main-content"/);
    assert.match(appShell, /e\.key === "Escape"/);
    assert.match(appShell, /aria-label="Open menu"/);
    assert.match(appShell, /aria-label="Close menu"/);
    assert.match(appShell, /aria-label="Toggle theme"/);
    assert.match(appShell, /aria-current=/);
  });

  it("associates visible labels, id/name attributes, and accessible combobox behavior on Log Activity", () => {
    const log = readSrc("src/routes/_authenticated/log.tsx");
    const hmi = readSrc("src/components/HoursMinutesInput.tsx");

    assert.match(log, /role="combobox"/);
    assert.match(log, /aria-expanded=\{/);
    assert.match(log, /aria-controls="main-activity-listbox"/);
    assert.match(log, /aria-activedescendant=/);
    assert.match(log, /role="listbox"/);
    assert.match(log, /role="option"/);
    assert.match(log, /id="log-main-activity"/);
    assert.match(log, /name="activity_name"/);
    assert.match(log, /id="log-sub-activity"/);
    assert.match(log, /name="sub_activity"/);
    assert.match(log, /id="log-activity-date"/);
    assert.match(log, /name="activity_date"/);
    assert.match(log, /aria-live="polite"/);

    assert.match(hmi, /<label\s+htmlFor=/);
    assert.match(hmi, /hoursName/);
    assert.match(hmi, /minutesName/);
  });

  it("uses accessible Dialog modals and keyboard controls on Calendar, Emotions, and Tasks", () => {
    const cal = readSrc("src/routes/_authenticated/calendar.tsx");
    assert.match(cal, /aria-label="Previous month"/);
    assert.match(cal, /aria-label="Next month"/);
    assert.match(cal, /<Dialog\s+open=/);

    const emotions = readSrc("src/routes/_authenticated/emotions.tsx");
    assert.match(emotions, /<Dialog\s+open=\{Boolean\(active\)\}/);
    assert.match(emotions, /<Dialog\s+open=\{Boolean\(reading\)\}/);
    assert.match(emotions, /htmlFor="emotion-note-input"/);
    assert.match(emotions, /text-emerald-900 dark:text-emerald-100/);

    const tasks = readSrc("src/routes/_authenticated/tasks.tsx");
    assert.match(tasks, /aria-expanded=\{showCompleted\}/);
    assert.match(tasks, /<Dialog[\s\S]*open=\{open\}/);
    assert.match(tasks, /id="new-task-title"/);
  });

  it("defines visible focus indicators, theme contrast tokens, 404 route, and Toaster live setup", () => {
    const css = readSrc("src/styles.css");
    assert.match(css, /:focus-visible/);
    assert.match(css, /scrollbar-gutter:\s*stable/);
    assert.match(css, /--primary:\s*oklch\(0\.46/);

    const root = readSrc("src/routes/__root.tsx");
    assert.match(root, /notFoundComponent:\s*NotFoundComponent/);
    assert.match(root, /<Toaster/);
  });
});

describe("Phase 8 — Regression & security surface check", () => {
  const routesAndFns = [
    "src/lib/activities.functions.ts",
    "src/lib/goals.functions.ts",
    "src/lib/habits.functions.ts",
    "src/lib/coach.functions.ts",
    "src/lib/reports.functions.ts",
    "src/lib/growth.functions.ts",
    "src/lib/dna.functions.ts",
    "src/lib/story.functions.ts",
    "src/lib/calendar.functions.ts",
    "src/lib/profile.functions.ts",
    "src/lib/tasks.functions.ts",
    "src/lib/emotions.functions.ts",
  ];

  it("keeps all authenticated server modules gated by requireSupabaseAuth without exposing service-role keys to frontend routes", () => {
    for (const file of routesAndFns) {
      assert.ok(existsSync(resolve(process.cwd(), file)), `${file} should exist`);
      const content = readSrc(file);
      assert.match(
        content,
        /requireSupabaseAuth/,
        `${file} must enforce authentication middleware`,
      );
    }

    const clientRoutes = [
      "src/routes/index.tsx",
      "src/routes/_authenticated/dashboard.tsx",
      "src/routes/_authenticated/log.tsx",
      "src/routes/_authenticated/habits.tsx",
      "src/routes/_authenticated/emotions.tsx",
      "src/routes/_authenticated/tasks.tsx",
      "src/routes/_authenticated/goals.tsx",
      "src/routes/_authenticated/coach.tsx",
      "src/routes/_authenticated/insights.tsx",
      "src/routes/_authenticated/wrapped.tsx",
      "src/routes/_authenticated/dna.tsx",
      "src/routes/_authenticated/story.tsx",
      "src/routes/_authenticated/timeline.tsx",
      "src/routes/_authenticated/simulator.tsx",
      "src/routes/_authenticated/calendar.tsx",
      "src/routes/_authenticated/settings.tsx",
    ];
    for (const route of clientRoutes) {
      assert.ok(existsSync(resolve(process.cwd(), route)), `${route} should exist`);
      const content = readSrc(route);
      assert.doesNotMatch(
        content,
        /SUPABASE_SERVICE_ROLE_KEY|client\.server/,
        `${route} must never reference server-only credentials`,
      );
    }
  });
});
