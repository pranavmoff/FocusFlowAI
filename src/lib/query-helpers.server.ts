import type { ActivityRow } from "./scoring";

const PAGE_BATCH_SIZE = 1000;

/**
 * Fetch all activity rows for a user within [startStr, endStr] without hitting
 * PostgREST's default 1,000-row ceiling.
 */
export async function fetchAllActivitiesInRange<T = ActivityRow>(
  supabase: any,
  userId: string,
  startStr: string,
  endStr: string,
  columns = "name,category,score,duration_minutes,activity_date",
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("activities")
      .select(columns)
      .eq("user_id", userId)
      .gte("activity_date", startStr)
      .lte("activity_date", endStr)
      .order("activity_date", { ascending: true })
      .order("created_at", { ascending: true })
      .range(offset, offset + PAGE_BATCH_SIZE - 1);

    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    all.push(...batch);
    if (batch.length < PAGE_BATCH_SIZE) break;
    offset += PAGE_BATCH_SIZE;
  }

  return all;
}

/** Fetch all habit completion records for a user within optional date bounds. */
export async function fetchAllHabitCompletions(
  supabase: any,
  userId: string,
  startStr?: string,
  endStr?: string,
): Promise<Array<{ user_habit_id: string; completion_date: string }>> {
  const all: Array<{ user_habit_id: string; completion_date: string }> = [];
  let offset = 0;

  while (true) {
    let query = supabase
      .from("habit_completions")
      .select("user_habit_id,completion_date")
      .eq("user_id", userId);
    if (startStr) query = query.gte("completion_date", startStr);
    if (endStr) query = query.lte("completion_date", endStr);

    const { data, error } = await query
      .order("completion_date", { ascending: true })
      .range(offset, offset + PAGE_BATCH_SIZE - 1);

    if (error) throw new Error(error.message);
    const batch = (data ?? []) as Array<{ user_habit_id: string; completion_date: string }>;
    all.push(...batch);
    if (batch.length < PAGE_BATCH_SIZE) break;
    offset += PAGE_BATCH_SIZE;
  }

  return all;
}

/** Resolve the stored profile timezone for a user if no explicit timezone was supplied. */
export async function resolveUserTimeZone(
  supabase: any,
  userId: string,
  requestedTimeZone?: string | null,
): Promise<string> {
  if (requestedTimeZone && requestedTimeZone.trim()) {
    return requestedTimeZone.trim();
  }
  const { data } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", userId)
    .maybeSingle();
  return data?.timezone || "UTC";
}
