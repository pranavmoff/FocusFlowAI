import { createServerFn } from "@tanstack/react-start";
import { createHash } from "crypto";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isValidTimeZone } from "@/lib/date-utils";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeNotificationPreferences,
  validateProfileName,
} from "@/lib/profile-helpers";

const sb = (s: any) => s as any;

function getJournalEncryptionKey() {
  const seed =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_URL ?? "focusflow-fallback";
  return createHash("sha256")
    .update("ff-journal:" + seed)
    .digest("hex");
}

async function fetchAllUserRows(supabase: any, table: string, userId: string, orderBy?: string) {
  const all: any[] = [];
  let from = 0;
  const pageSize = 1000;
  for (;;) {
    let q = supabase
      .from(table)
      .select("*")
      .eq("user_id", userId)
      .range(from, from + pageSize - 1);
    if (orderBy) {
      q = q.order(orderBy, { ascending: false });
    }
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Resolve auth user first so we can derive a name fallback and
    // self-heal a missing profiles row (signups before the trigger, etc).
    const { data: userRes } = await sb(context.supabase).auth.getUser();
    const authUser = userRes?.user ?? null;
    const email: string | null = authUser?.email ?? null;
    const lastSignInAt: string | null = authUser?.last_sign_in_at ?? null;
    const provider: string | null =
      (authUser?.app_metadata?.provider as string | undefined) ?? "email";

    const metaName: string | null =
      authUser?.user_metadata?.full_name ?? authUser?.user_metadata?.name ?? null;
    const emailPrefix = email ? email.split("@")[0] : null;

    let profileData: any = null;
    const primaryRes = await sb(context.supabase)
      .from("profiles")
      .select("id, full_name, persona, timezone, notification_preferences, created_at")
      .eq("id", context.userId)
      .maybeSingle();

    if (primaryRes.error) {
      // Fallback for databases where migration 20260703 has not been applied yet.
      const fallbackRes = await sb(context.supabase)
        .from("profiles")
        .select("id, full_name, persona, created_at")
        .eq("id", context.userId)
        .maybeSingle();
      if (fallbackRes.error) throw new Error(fallbackRes.error.message);
      profileData = fallbackRes.data;
    } else {
      profileData = primaryRes.data;
    }

    let profile = profileData;

    // Self-heal: if the trigger never created a row, create one now so the
    // profile page never crashes for a signed-in user.
    if (!profile) {
      const seedName = (metaName && metaName.trim()) || emailPrefix || null;
      const { data: inserted } = await sb(context.supabase)
        .from("profiles")
        .upsert({ id: context.userId, full_name: seedName }, { onConflict: "id" })
        .select("id, full_name, persona, created_at")
        .maybeSingle();
      profile = inserted ?? {
        id: context.userId,
        full_name: seedName,
        persona: null,
        timezone: "UTC",
        notification_preferences: DEFAULT_NOTIFICATION_PREFERENCES,
        created_at: null,
      };
    }

    const memberSince: string | null = authUser?.created_at ?? profile?.created_at ?? null;

    const resolvedFullName =
      (profile?.full_name && profile.full_name.trim()) ||
      (metaName && metaName.trim()) ||
      emailPrefix ||
      null;

    return {
      profile: {
        ...profile,
        full_name: resolvedFullName,
        timezone: isValidTimeZone(profile?.timezone) ? profile.timezone : "UTC",
        notification_preferences: normalizeNotificationPreferences(
          profile?.notification_preferences,
        ),
      },
      email,
      memberSince,
      lastSignInAt,
      provider,
    };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        fullName: z.string().max(100),
        timezone: z.string().max(100).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const check = validateProfileName(data.fullName);
    if (!check.valid) {
      throw new Error(check.error ?? "Invalid display name.");
    }

    const updates: Record<string, any> = { full_name: check.value };
    if (data.timezone && isValidTimeZone(data.timezone)) {
      updates.timezone = data.timezone;
    }

    const { error } = await sb(context.supabase)
      .from("profiles")
      .update(updates)
      .eq("id", context.userId);

    if (error) {
      // Retry without timezone if column not yet migrated.
      if (updates.timezone) {
        const { error: retryErr } = await sb(context.supabase)
          .from("profiles")
          .update({ full_name: check.value })
          .eq("id", context.userId);
        if (retryErr) throw new Error(retryErr.message);
      } else {
        throw new Error(error.message);
      }
    }

    await sb(context.supabase).auth.updateUser({
      data: { full_name: check.value },
    });

    return {
      full_name: check.value,
      timezone: updates.timezone ?? "UTC",
    };
  });

export const updateNotificationPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        dailyReminder: z.boolean(),
        weeklyReport: z.boolean(),
        streakAlerts: z.boolean(),
        milestoneCelebrations: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const prefs = normalizeNotificationPreferences(data);
    const { error } = await sb(context.supabase)
      .from("profiles")
      .update({ notification_preferences: prefs })
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { notification_preferences: prefs };
  });

export const exportMyData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = sb(context.supabase);
    const { data: userRes } = await supabase.auth.getUser();
    const authUser = userRes?.user ?? null;

    const [
      profileRes,
      activities,
      goals,
      habits,
      habitCompletions,
      tasks,
      subtasks,
      emotionsRaw,
      lifeStories,
      dna,
      dnaHistory,
      streaks,
      achievements,
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", context.userId).maybeSingle(),
      fetchAllUserRows(supabase, "activities", context.userId, "date"),
      fetchAllUserRows(supabase, "goals", context.userId, "created_at"),
      fetchAllUserRows(supabase, "user_habits", context.userId, "created_at"),
      fetchAllUserRows(supabase, "habit_completions", context.userId, "completed_date"),
      fetchAllUserRows(supabase, "tasks", context.userId, "created_at"),
      fetchAllUserRows(supabase, "subtasks", context.userId, "created_at"),
      fetchAllUserRows(supabase, "emotion_entries", context.userId, "created_at"),
      fetchAllUserRows(supabase, "life_stories", context.userId, "created_at"),
      fetchAllUserRows(supabase, "productivity_dna", context.userId, "created_at"),
      fetchAllUserRows(supabase, "dna_history", context.userId, "created_at"),
      fetchAllUserRows(supabase, "streaks", context.userId, "created_at"),
      fetchAllUserRows(supabase, "achievements", context.userId, "unlocked_at"),
    ]);

    if (profileRes.error) throw new Error(profileRes.error.message);

    const encKey = getJournalEncryptionKey();
    const emotions = await Promise.all(
      emotionsRaw.map(async (entry: any) => {
        let note = "";
        if (entry.note_encrypted) {
          const { data: dec } = await supabase.rpc("decrypt_note", {
            cipher: entry.note_encrypted,
            key: encKey,
          });
          note = dec ?? "";
        }
        return {
          id: entry.id,
          emotion: entry.emotion,
          note,
          created_at: entry.created_at,
        };
      }),
    );

    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: context.userId,
        email: authUser?.email ?? null,
        memberSince: authUser?.created_at ?? null,
        lastSignInAt: authUser?.last_sign_in_at ?? null,
      },
      profile: profileRes.data ?? null,
      activities,
      goals,
      habits,
      habit_completions: habitCompletions,
      tasks,
      subtasks,
      emotions,
      life_stories: lifeStories,
      productivity_dna: dna,
      dna_history: dnaHistory,
      streaks,
      achievements,
    };
  });

export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        confirmation: z.literal("DELETE"),
      })
      .parse(d),
  )
  .handler(async ({ context }) => {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        "Account deletion is unavailable because server admin credentials are not configured.",
      );
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) throw new Error(error.message);
    return { deleted: true };
  });
