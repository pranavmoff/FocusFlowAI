import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listHabitCatalog,
  listMyHabits,
  addHabit,
  toggleHabitCompletion,
  deleteHabit,
} from "@/lib/habits.functions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { getBrowserTimeZone } from "@/lib/date-utils";
import { formatCount, formatDate, toLocalDateString } from "@/lib/format";
import {
  Loader2,
  Plus,
  Check,
  Trash2,
  Flame,
  Calendar as CalendarIcon,
  Target,
  Trophy,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/habits")({
  head: () => ({ meta: [{ title: "Habits | FocusFlow AI" }] }),
  component: HabitsPage,
});

const CATEGORY_COLORS: Record<string, string> = {
  Learning: "from-blue-500/20 to-cyan-500/20 text-blue-300",
  Fitness: "from-orange-500/20 to-red-500/20 text-orange-300",
  Health: "from-emerald-500/20 to-teal-500/20 text-emerald-300",
  Productivity: "from-violet-500/20 to-fuchsia-500/20 text-violet-300",
  Mindfulness: "from-amber-500/20 to-yellow-500/20 text-amber-300",
};

const SCHEDULE_LABELS: Record<string, string> = {
  daily: "Daily",
  weekdays: "Weekdays",
  weekends: "Weekends",
  weekly: "Weekly",
};

function HabitsPage() {
  const qc = useQueryClient();
  const tz = getBrowserTimeZone();
  const localToday = toLocalDateString();

  const [viewDate, setViewDate] = useState(localToday);

  const catalogFn = useServerFn(listHabitCatalog);
  const mineFn = useServerFn(listMyHabits);
  const addFn = useServerFn(addHabit);
  const toggleFn = useServerFn(toggleHabitCompletion);
  const delFn = useServerFn(deleteHabit);

  const catalog = useQuery({ queryKey: ["habit-catalog"], queryFn: () => catalogFn({}) });
  const mine = useQuery({
    queryKey: ["my-habits", tz, viewDate],
    queryFn: () => mineFn({ data: { timezone: tz, asOfDate: viewDate } }),
  });

  const [showAdd, setShowAdd] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState("Productivity");
  const [frequency, setFrequency] = useState<"daily" | "weekdays" | "weekends" | "weekly">("daily");
  const [startDate, setStartDate] = useState(localToday);
  const [endDate, setEndDate] = useState("");
  const [formErrors, setFormErrors] = useState<{ name?: string; endDate?: string }>({});
  const [submittingCustom, setSubmittingCustom] = useState(false);
  const [addingCatalogId, setAddingCatalogId] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{ habitName: string; milestone: number } | null>(
    null,
  );
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const customNameRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);

  const todayStr = mine.data?.todayStr ?? localToday;

  async function refresh() {
    await qc.invalidateQueries();
  }

  async function pickFromCatalog(item: any) {
    if (addingCatalogId) return;
    setAddingCatalogId(item.id);
    try {
      await addFn({
        data: {
          catalog_id: item.id,
          name: item.name,
          category: item.category,
          icon: item.icon,
          description: item.description,
          start_date: todayStr,
          end_date: null,
          frequency: (item.frequency as any) ?? "daily",
        },
      });
      toast.success(`${item.name} added to your habits`);
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to add habit");
    } finally {
      setAddingCatalogId(null);
    }
  }

  async function addCustom(e: React.FormEvent) {
    e.preventDefault();
    if (submittingCustom) return;

    const errs: { name?: string; endDate?: string } = {};
    if (!customName.trim()) {
      errs.name = "Enter a habit name.";
    }
    if (endDate && endDate < startDate) {
      errs.endDate = "End date cannot be before start date.";
    }
    setFormErrors(errs);

    if (errs.name) {
      customNameRef.current?.focus();
      return;
    }
    if (errs.endDate) {
      endDateRef.current?.focus();
      return;
    }

    setSubmittingCustom(true);
    try {
      await addFn({
        data: {
          name: customName.trim(),
          category: customCategory,
          frequency,
          start_date: startDate,
          end_date: endDate || null,
        },
      });
      toast.success("Custom habit added");
      setCustomName("");
      setEndDate("");
      setFrequency("daily");
      setStartDate(todayStr);
      setFormErrors({});
      setShowAdd(false);
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to add habit");
    } finally {
      setSubmittingCustom(false);
    }
  }

  async function onToggle(habit: any, targetDate = viewDate) {
    if (targetDate > todayStr) {
      toast.error("Future dates cannot be checked in.");
      return;
    }
    const lockKey = `${habit.id}:${targetDate}`;
    if (togglingKey === lockKey) return;
    setTogglingKey(lockKey);

    try {
      const res = await toggleFn({
        data: {
          user_habit_id: habit.id,
          completion_date: targetDate,
          timezone: tz,
        },
      });
      await refresh();
      if (res.completed) {
        if (res.milestoneReached) {
          setCelebration({ habitName: habit.name, milestone: res.milestoneReached });
          toast.success(`Milestone unlocked: ${res.milestoneReached}-day streak on ${habit.name}!`);
        } else {
          toast.success(
            `${habit.name} checked in · ${formatCount(res.current_streak, "day")} streak (Best: ${res.longest_streak}d)`,
          );
        }
      } else {
        toast.info(`Removed check-in for ${formatDate(targetDate)}`);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not update check-in");
    } finally {
      setTogglingKey(null);
    }
  }

  async function confirmDeleteHabit() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await delFn({ data: { id: pendingDelete.id } });
      toast.success(`Removed "${pendingDelete.name}"`);
      setPendingDelete(null);
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to remove habit");
    } finally {
      setDeleting(false);
    }
  }

  const items = mine.data?.items ?? [];
  const scores = mine.data?.scores ?? {
    daily: 0,
    dailyScheduled: 0,
    dailyRate: 0,
    weekly: 0,
    weeklyScheduled: 0,
    weeklyRate: 0,
    monthly: 0,
    monthlyScheduled: 0,
    monthlyRate: 0,
  };
  const cat = catalog.data?.items ?? [];
  const categories = Array.from(new Set(cat.map((c: any) => c.category)));
  const adopted = new Set(items.map((i: any) => i.name.toLowerCase()));
  const isHistoricalView = viewDate < todayStr;

  return (
    <div className="mx-auto max-w-5xl space-y-8 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            Build consistency
          </p>
          <h1 className="font-display text-3xl font-semibold">Habits</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Schedule-aware streaks and completion tracking. Every check-in adds +1 FocusFlow Score
            (up to +10/week).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>View date</span>
            <input
              type="date"
              value={viewDate}
              max={todayStr}
              aria-label="Inspect habit streaks as of date"
              onChange={(e) => setViewDate(e.target.value || todayStr)}
              className="rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
            />
          </label>
          {isHistoricalView && (
            <button
              type="button"
              onClick={() => setViewDate(todayStr)}
              className="rounded-full border border-border px-3 py-2 text-xs hover:bg-surface"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {celebration && (
        <div
          role="status"
          aria-live="polite"
          className="glass-strong flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4"
        >
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-glow">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-base font-semibold">
                {celebration.milestone}-Day Streak Milestone!
              </p>
              <p className="text-xs text-muted-foreground">
                You reached {celebration.milestone} consecutive scheduled check-ins for{" "}
                <span className="font-medium text-foreground">{celebration.habitName}</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCelebration(null)}
            className="rounded-full border border-border px-3 py-1 text-xs hover:bg-surface"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Daily, weekly, and monthly completion summaries */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          {
            label: isHistoricalView ? `On ${formatDate(viewDate)}` : "Today",
            value: scores.daily,
            scheduled: scores.dailyScheduled,
            rate: scores.dailyRate,
            icon: Flame,
          },
          {
            label: "This week",
            value: scores.weekly,
            scheduled: scores.weeklyScheduled,
            rate: scores.weeklyRate,
            icon: Target,
          },
          {
            label: "This month",
            value: scores.monthly,
            scheduled: scores.monthlyScheduled,
            rate: scores.monthlyRate,
            icon: CalendarIcon,
          },
        ].map((s) => (
          <div key={s.label} className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">{s.label}</p>
              <s.icon className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="font-display text-3xl tabular-nums">
                {s.value}
                <span className="text-base text-muted-foreground">/{s.scheduled}</span>
              </p>
              <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                {s.rate}%
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatCount(s.value, "completion")} completed
            </p>
          </div>
        ))}
      </div>

      {/* My habits */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl">
            My habits{" "}
            {isHistoricalView && (
              <span className="ml-2 text-xs font-normal text-primary">
                (Streaks as of {formatDate(viewDate)})
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={() => setShowAdd((s) => !s)}
            className="inline-flex items-center gap-1 rounded-full bg-gradient-primary px-4 py-2 text-xs font-medium text-primary-foreground"
          >
            <Plus className="h-3.5 w-3.5" /> Custom habit
          </button>
        </div>

        {showAdd && (
          <form onSubmit={addCustom} noValidate className="glass-strong space-y-3 rounded-2xl p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="custom-habit-name"
                  className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  Habit name
                </label>
                <input
                  id="custom-habit-name"
                  ref={customNameRef}
                  value={customName}
                  onChange={(e) => {
                    setCustomName(e.target.value);
                    if (formErrors.name) setFormErrors((f) => ({ ...f, name: undefined }));
                  }}
                  placeholder="e.g. Morning walk"
                  aria-invalid={Boolean(formErrors.name)}
                  className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary aria-[invalid=true]:border-destructive"
                  maxLength={80}
                />
                {formErrors.name && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                    <AlertCircle className="h-3 w-3 shrink-0" /> {formErrors.name}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="custom-habit-category"
                  className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  Category
                </label>
                <select
                  id="custom-habit-category"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm"
                >
                  {["Learning", "Fitness", "Health", "Productivity", "Mindfulness", "Custom"].map(
                    (c) => (
                      <option key={c}>{c}</option>
                    ),
                  )}
                </select>
              </div>
              <div>
                <label
                  htmlFor="custom-habit-schedule"
                  className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  Schedule
                </label>
                <select
                  id="custom-habit-schedule"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as any)}
                  className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm"
                >
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays (Mon–Fri)</option>
                  <option value="weekends">Weekends (Sat–Sun)</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="custom-habit-end"
                  className="mb-1 block text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  End date (optional)
                </label>
                <input
                  id="custom-habit-end"
                  ref={endDateRef}
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    if (formErrors.endDate) setFormErrors((f) => ({ ...f, endDate: undefined }));
                  }}
                  aria-invalid={Boolean(formErrors.endDate)}
                  className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm aria-[invalid=true]:border-destructive"
                />
                {formErrors.endDate && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                    <AlertCircle className="h-3 w-3 shrink-0" /> {formErrors.endDate}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Starts {formatDate(startDate)}. Leave end date blank for ongoing tracking.
              </p>
              <button
                type="submit"
                disabled={submittingCustom}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-primary px-5 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {submittingCustom && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submittingCustom ? "Adding…" : "Add habit"}
              </button>
            </div>
          </form>
        )}

        {mine.isLoading ? (
          <div className="glass rounded-2xl p-8 text-center text-sm text-muted-foreground">
            <Loader2 className="mx-auto h-5 w-5 animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="glass rounded-2xl p-8 text-center text-sm text-muted-foreground">
            No habits yet. Pick one from the library below or create a custom habit.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((h: any) => {
              const toggleBusy = togglingKey === `${h.id}:${viewDate}`;
              return (
                <div key={h.id} className="glass space-y-3 rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{h.name}</p>
                        <span className="rounded-full bg-surface/60 px-2 py-0.5 text-[10px] uppercase tracking-widest text-muted-foreground">
                          {h.category}
                        </span>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
                          {SCHEDULE_LABELS[h.frequency] ?? h.frequency ?? "Daily"}
                        </span>
                      </div>
                      {h.description && (
                        <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                          {h.description}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Flame className="h-3.5 w-3.5 text-orange-400" />
                          {formatCount(h.current_streak, "day")} streak
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Trophy className="h-3 w-3 text-primary" />
                          Best {formatCount(h.longest_streak, "day")}
                        </span>
                        <span>Week {h.weekly_rate}%</span>
                        <span>Month {h.monthly_rate}%</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <button
                        type="button"
                        onClick={() => onToggle(h, viewDate)}
                        disabled={toggleBusy}
                        aria-label={
                          h.completed_today
                            ? `Uncheck ${h.name} for ${viewDate}`
                            : `Check in ${h.name} for ${viewDate}`
                        }
                        className={`grid h-10 w-10 place-items-center rounded-full transition disabled:opacity-50 ${
                          h.completed_today
                            ? "bg-gradient-primary text-primary-foreground shadow-glow"
                            : "border border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {toggleBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-5 w-5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete({ id: h.id, name: h.name })}
                        aria-label={`Delete ${h.name}`}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Weekly check-in calendar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-muted-foreground">
                      <span>Weekly check-in calendar</span>
                      <span>
                        {h.weekly_completed}/{h.weekly_scheduled} this week
                      </span>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {(h.weekly_calendar ?? []).map((slot: any) => {
                        const statusStyles =
                          slot.status === "completed"
                            ? "border-primary/60 bg-primary/20 text-primary"
                            : slot.status === "missed"
                              ? "border-destructive/40 bg-destructive/10 text-destructive"
                              : slot.status === "upcoming"
                                ? "border-dashed border-primary/40 bg-surface/50 text-foreground"
                                : "border-border/40 bg-surface/20 text-muted-foreground opacity-50";
                        return (
                          <button
                            key={slot.date}
                            type="button"
                            disabled={!slot.canToggle || togglingKey === `${h.id}:${slot.date}`}
                            onClick={() => onToggle(h, slot.date)}
                            title={`${slot.date} (${slot.status.replace("_", " ")})`}
                            aria-label={`${h.name} ${slot.dayLabel} ${slot.date}: ${slot.status}`}
                            className={`flex flex-col items-center rounded-lg border py-1.5 text-[10px] transition disabled:cursor-default ${statusStyles}`}
                          >
                            <span>{slot.dayLabel}</span>
                            <span className="mt-0.5 font-semibold tabular-nums">
                              {slot.status === "completed" ? "✓" : slot.dayNumber}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Milestone badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2">
                    <div className="flex items-center gap-1.5">
                      {[7, 14, 30].map((m) => {
                        const unlocked = (h.milestones_achieved ?? []).includes(m);
                        return (
                          <span
                            key={m}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              unlocked
                                ? "bg-gradient-primary text-primary-foreground"
                                : "border border-border/60 text-muted-foreground"
                            }`}
                          >
                            {m}d {unlocked ? "★" : ""}
                          </span>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {h.completion_rate_30d}% (30d)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Catalog */}
      <section className="space-y-3">
        <h2 className="font-display text-xl">Habit library</h2>
        {categories.map((c: any) => (
          <div key={c} className="space-y-2">
            <p
              className={`bg-gradient-to-r ${CATEGORY_COLORS[c] ?? "from-slate-500/20 to-slate-500/20 text-slate-300"} inline-block rounded-full bg-clip-padding px-3 py-1 text-xs font-medium uppercase tracking-widest`}
            >
              {c}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {cat
                .filter((i: any) => i.category === c)
                .map((i: any) => {
                  const taken = adopted.has(i.name.toLowerCase());
                  const addingThis = addingCatalogId === i.id;
                  return (
                    <button
                      key={i.id}
                      type="button"
                      disabled={taken || Boolean(addingCatalogId)}
                      onClick={() => pickFromCatalog(i)}
                      className={`glass rounded-xl p-3 text-left transition ${taken ? "opacity-50" : "hover:border-primary/40"}`}
                    >
                      <p className="text-sm font-medium">{i.name}</p>
                      {i.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                          {i.description}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
                        {addingThis ? "Adding…" : taken ? "Added" : "Tap to add"}
                      </p>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(isOpen) => !isOpen && setPendingDelete(null)}
        title="Remove habit?"
        description={`Removing "${pendingDelete?.name ?? ""}" permanently deletes this habit and its historical check-in records.`}
        confirmLabel="Remove habit"
        busy={deleting}
        onConfirm={confirmDeleteHabit}
      />
    </div>
  );
}
