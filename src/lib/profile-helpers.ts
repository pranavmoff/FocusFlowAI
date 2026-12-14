export interface NotificationPreferences {
  dailyReminder: boolean;
  weeklyReport: boolean;
  streakAlerts: boolean;
  milestoneCelebrations: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  dailyReminder: true,
  weeklyReport: true,
  streakAlerts: true,
  milestoneCelebrations: true,
};

/** Normalize arbitrary JSON/unknown input into strict boolean notification preferences. */
export function normalizeNotificationPreferences(raw: unknown): NotificationPreferences {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    dailyReminder:
      typeof obj.dailyReminder === "boolean"
        ? obj.dailyReminder
        : DEFAULT_NOTIFICATION_PREFERENCES.dailyReminder,
    weeklyReport:
      typeof obj.weeklyReport === "boolean"
        ? obj.weeklyReport
        : DEFAULT_NOTIFICATION_PREFERENCES.weeklyReport,
    streakAlerts:
      typeof obj.streakAlerts === "boolean"
        ? obj.streakAlerts
        : DEFAULT_NOTIFICATION_PREFERENCES.streakAlerts,
    milestoneCelebrations:
      typeof obj.milestoneCelebrations === "boolean"
        ? obj.milestoneCelebrations
        : DEFAULT_NOTIFICATION_PREFERENCES.milestoneCelebrations,
  };
}

/** Validate and normalize a user's display name for profile updates. */
export function validateProfileName(name: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const trimmed = name.trim();
  if (!trimmed) {
    return { valid: false, value: "", error: "Display name is required." };
  }
  if (trimmed.length < 2) {
    return {
      valid: false,
      value: trimmed,
      error: "Display name must be at least 2 characters.",
    };
  }
  if (trimmed.length > 80) {
    return {
      valid: false,
      value: trimmed,
      error: "Display name must be 80 characters or fewer.",
    };
  }
  return { valid: true, value: trimmed };
}
