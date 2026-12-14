import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeNotificationPreferences,
  validateProfileName,
} from "./profile-helpers.ts";
import { isValidTimeZone } from "./date-utils.ts";
import { validatePasswordStrength } from "./utils.ts";

describe("Phase 6 & 7 — Profile validation & notification preferences", () => {
  it("normalizes notification preferences safely with defaults", () => {
    assert.deepEqual(normalizeNotificationPreferences(null), DEFAULT_NOTIFICATION_PREFERENCES);
    assert.deepEqual(normalizeNotificationPreferences("invalid"), DEFAULT_NOTIFICATION_PREFERENCES);
    assert.deepEqual(
      normalizeNotificationPreferences({ dailyReminder: false, streakAlerts: 123 }),
      {
        dailyReminder: false,
        weeklyReport: true,
        streakAlerts: true,
        milestoneCelebrations: true,
      },
    );
  });

  it("validates profile display names strictly", () => {
    assert.equal(validateProfileName("").valid, false);
    assert.equal(validateProfileName("   ").valid, false);
    assert.equal(validateProfileName("A").valid, false);
    assert.equal(validateProfileName("A".repeat(81)).valid, false);
    assert.deepEqual(validateProfileName("  Pranav M  "), {
      valid: true,
      value: "Pranav M",
    });
  });

  it("validates strong passwords and rejects weak ones", () => {
    assert.ok(validatePasswordStrength("short"));
    assert.ok(validatePasswordStrength("lowercase123!"));
    assert.ok(validatePasswordStrength("UPPERCASE123!"));
    assert.ok(validatePasswordStrength("NoNumbers!!"));
    assert.ok(validatePasswordStrength("NoSymbols123"));
    assert.equal(validatePasswordStrength("StrongPass1!"), null);
  });

  it("validates IANA timezones", () => {
    assert.equal(isValidTimeZone("UTC"), true);
    assert.equal(isValidTimeZone("Asia/Kolkata"), true);
    assert.equal(isValidTimeZone("America/New_York"), true);
    assert.equal(isValidTimeZone("Invalid/Zone_Name"), false);
  });
});

describe("Phase 6 & 7 — Navigation, security & migration integrity", () => {
  it("groups sidebar navigation under Track, Insights, and Plan", () => {
    const appShell = readFileSync(resolve(process.cwd(), "src/components/AppShell.tsx"), "utf8");
    assert.match(appShell, /"Track"/);
    assert.match(appShell, /"Insights"/);
    assert.match(appShell, /"Plan"/);
    assert.match(appShell, /aria-current/);
  });

  it("keeps supabaseAdmin strictly server-only via dynamic import inside handler", () => {
    const profileFn = readFileSync(resolve(process.cwd(), "src/lib/profile.functions.ts"), "utf8");
    assert.doesNotMatch(profileFn, /^import .*client\.server/m);
    assert.match(profileFn, /await import\("@\/integrations\/supabase\/client\.server"\)/);
  });

  it("includes all required schema updates in migration 20260703000000", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20260703000000_phases3_to_7_enhancements.sql"),
      "utf8",
    );
    assert.match(sql, /ADD COLUMN IF NOT EXISTS timezone/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS notification_preferences/);
    assert.match(sql, /CREATE POLICY "own profile delete"/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS version/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS source_hash/);
    assert.doesNotMatch(sql, /\+ 25\b/);
  });
});
