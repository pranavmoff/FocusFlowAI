import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addActivity,
  classifyActivity,
  updateActivity,
  deleteActivity,
  listRecentActivities,
  getDailyActivitySummary,
} from "@/lib/activities.functions";
import {
  ACTIVITY_PAGE_SIZE_OPTIONS,
  DAILY_MAX_MINUTES,
  DEFAULT_ACTIVITY_PAGE_SIZE,
  validateDailyActivityChange,
  type ActivitySortBy,
} from "@/lib/activity-validation";
import { HoursMinutesInput, totalMinutes, fromMinutes } from "@/components/HoursMinutesInput";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CATEGORY_META, type Category } from "@/lib/scoring";
import {
  formatCount,
  formatDate,
  formatDuration,
  formatSignedDuration,
  toLocalDateString,
} from "@/lib/format";
import {
  Loader2,
  Plus,
  Minus,
  Pencil,
  Trash2,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Search,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/log")({
  head: () => ({ meta: [{ title: "Log Activity | FocusFlow AI" }] }),
  component: LogPage,
});

function today() {
  return toLocalDateString();
}

const MAIN_SUGGESTIONS = [
  "Study",
  "Work",
  "Fitness",
  "Reading",
  "Coding",
  "Meditation",
  "Sleep",
  "Entertainment",
  "Social",
  "Other",
];

function LogPage() {
  const qc = useQueryClient();
  const add = useServerFn(addActivity);
  const classify = useServerFn(classifyActivity);
  const update = useServerFn(updateActivity);
  const del = useServerFn(deleteActivity);
  const fetchRecent = useServerFn(listRecentActivities);
  const fetchDailySummary = useServerFn(getDailyActivitySummary);

  const [main, setMain] = useState("");
  const [sub, setSub] = useState("");
  const [hours, setHours] = useState(1);
  const [minutes, setMinutes] = useState(0);
  const [isAdjustment, setIsAdjustment] = useState(false);
  const [date, setDate] = useState(today());
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [comboOpen, setComboOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);

  const filteredSuggestions = useMemo(() => {
    const q = main.trim().toLowerCase();
    if (!q) return MAIN_SUGGESTIONS;
    return MAIN_SUGGESTIONS.filter((s) => s.toLowerCase().includes(q));
  }, [main]);

  function selectSuggestion(value: string) {
    setMain(value);
    setComboOpen(false);
    setActiveSuggestionIdx(-1);
  }

  // Pagination, filtering, and sorting state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_ACTIVITY_PAGE_SIZE);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | Category>("all");
  const [sortBy, setSortBy] = useState<ActivitySortBy>("newest");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const dailySummary = useQuery({
    queryKey: ["daily-summary", date],
    queryFn: () => fetchDailySummary({ data: { activity_date: date } }),
  });

  const recent = useQuery({
    queryKey: [
      "recent",
      {
        page,
        pageSize,
        search: debouncedSearch,
        category: categoryFilter,
        sortBy,
      },
    ],
    queryFn: () =>
      fetchRecent({
        data: {
          page,
          pageSize,
          search: debouncedSearch,
          category: categoryFilter,
          sortBy,
        },
      }),
    placeholderData: keepPreviousData,
  });

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMain, setEditMain] = useState("");
  const [editSub, setEditSub] = useState("");
  const [editHours, setEditHours] = useState(1);
  const [editMinutes, setEditMinutes] = useState(0);
  const [editIsAdjustment, setEditIsAdjustment] = useState(false);
  const [editDate, setEditDate] = useState(today());
  const [editOrigDate, setEditOrigDate] = useState(today());
  const [editOrigMinutes, setEditOrigMinutes] = useState(0);
  const [savingEdit, setSavingEdit] = useState(false);

  const editDailySummary = useQuery({
    queryKey: ["daily-summary", editDate],
    queryFn: () => fetchDailySummary({ data: { activity_date: editDate } }),
    enabled: Boolean(editingId),
  });

  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const rawMinutes = totalMinutes(hours, minutes);
  const signedMinutes = isAdjustment ? -rawMinutes : rawMinutes;
  const dayTotalMinutes = dailySummary.data?.totalMinutes ?? 0;
  const dayRemainingMinutes = dailySummary.data?.remainingMinutes ?? DAILY_MAX_MINUTES;

  const durationValidation = useMemo(() => {
    if (dailySummary.isPending && !dailySummary.data) return null;
    return validateDailyActivityChange({
      existingDayMinutes: dayTotalMinutes,
      deltaMinutes: signedMinutes,
    });
  }, [dailySummary.isPending, dailySummary.data, dayTotalMinutes, signedMinutes]);

  const nameError = touched && !main.trim() ? "Enter a main activity." : null;
  const durationError =
    rawMinutes === 0
      ? touched
        ? "Enter a duration of at least 1 minute."
        : null
      : durationValidation && !durationValidation.ok
        ? durationValidation.error
        : null;

  const editRawMinutes = totalMinutes(editHours, editMinutes);
  const editSignedMinutes = editIsAdjustment ? -editRawMinutes : editRawMinutes;
  const editValidation = useMemo(() => {
    if (!editingId || (editDailySummary.isPending && !editDailySummary.data)) return null;
    return validateDailyActivityChange({
      existingDayMinutes: editDailySummary.data?.totalMinutes ?? 0,
      deltaMinutes: editSignedMinutes,
      previousRowMinutesOnSameDate: editDate === editOrigDate ? editOrigMinutes : 0,
    });
  }, [
    editingId,
    editDailySummary.isPending,
    editDailySummary.data,
    editSignedMinutes,
    editDate,
    editOrigDate,
    editOrigMinutes,
  ]);

  async function refresh() {
    await qc.invalidateQueries();
  }

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setTouched(true);

    if (!main.trim()) {
      toast.error("Enter a main activity.");
      return;
    }
    if (rawMinutes === 0) {
      toast.error("Enter a duration of at least 1 minute.");
      return;
    }
    if (durationValidation && !durationValidation.ok) {
      toast.error(durationValidation.error);
      return;
    }

    setSaving(true);
    try {
      const res = await add({
        data: {
          activity_name: main.trim(),
          sub_activity: sub.trim() || null,
          minutes: signedMinutes,
          activity_date: date,
        },
      });
      toast.success(isAdjustment ? "Time adjustment saved" : "Activity saved");
      setMain("");
      setSub("");
      setHours(1);
      setMinutes(0);
      setIsAdjustment(false);
      setTouched(false);
      await refresh();
      if (res.needsClassification) {
        classify({ data: { id: res.id } })
          .then(() => refresh())
          .catch(() => {});
      }
    } catch (err: unknown) {
      await refresh();
      toast.error(err instanceof Error ? err.message : "Could not save activity.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(item: any) {
    setEditingId(item.id);
    setEditMain(item.name);
    setEditSub(item.sub_activity ?? "");
    const absMin = Math.abs(item.duration_minutes);
    const { hours: h, minutes: m } = fromMinutes(absMin);
    setEditHours(h);
    setEditMinutes(m);
    setEditIsAdjustment(item.duration_minutes < 0);
    setEditDate(item.activity_date);
    setEditOrigDate(item.activity_date);
    setEditOrigMinutes(item.duration_minutes);
  }

  async function saveEdit() {
    if (!editingId || savingEdit) return;
    if (!editMain.trim()) {
      toast.error("Enter a main activity.");
      return;
    }
    if (editRawMinutes === 0) {
      toast.error("Enter a duration of at least 1 minute.");
      return;
    }
    if (editValidation && !editValidation.ok) {
      toast.error(editValidation.error);
      return;
    }

    setSavingEdit(true);
    try {
      const res = await update({
        data: {
          id: editingId,
          activity_name: editMain.trim(),
          sub_activity: editSub.trim() || null,
          minutes: editSignedMinutes,
          activity_date: editDate,
        },
      });
      toast.success("Activity updated");
      setEditingId(null);
      await refresh();
      if (res.needsClassification) {
        classify({ data: { id: res.id } })
          .then(() => refresh())
          .catch(() => {});
      }
    } catch (e: unknown) {
      await refresh();
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await del({ data: { id: pendingDelete.id } });
      toast.success("Activity deleted");
      setPendingDelete(null);
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  const items = (recent.data?.items ?? []) as any[];
  const currentPage = recent.data?.page ?? page;
  const totalPages = recent.data?.totalPages ?? 1;
  const totalCount = recent.data?.totalCount ?? 0;
  const rangeStart = recent.data?.rangeStart ?? 0;
  const rangeEnd = recent.data?.rangeEnd ?? 0;
  const hasActiveFilters = Boolean(debouncedSearch || categoryFilter !== "all");
  const dayCapacityPct = Math.min(
    100,
    Math.max(0, Math.round((dayTotalMinutes / DAILY_MAX_MINUTES) * 100)),
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-24">
      <div>
        <p className="text-xs uppercase tracking-widest text-muted-foreground">New entry</p>
        <h1 className="font-display text-3xl font-semibold">Log Activity</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Main + sub activity, hours, and date. Up to 24 hours (1,440m) per day.
        </p>
      </div>

      <form onSubmit={onAdd} noValidate className="glass-strong space-y-4 rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs uppercase tracking-widest text-muted-foreground">
            Entry type
          </span>
          <div className="inline-flex rounded-full border border-border/70 bg-surface/60 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setIsAdjustment(false)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition ${
                !isAdjustment
                  ? "bg-gradient-primary font-medium text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Plus className="h-3 w-3" /> Add time
            </button>
            <button
              type="button"
              onClick={() => setIsAdjustment(true)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition ${
                isAdjustment
                  ? "bg-warning/20 font-medium text-warning"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Minus className="h-3 w-3" /> Correction (−)
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="relative space-y-1.5">
            <label
              htmlFor="log-main-activity"
              className="text-xs uppercase tracking-widest text-muted-foreground"
            >
              Main activity
            </label>
            <input
              id="log-main-activity"
              name="activity_name"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={comboOpen && filteredSuggestions.length > 0}
              aria-controls="main-activity-listbox"
              aria-activedescendant={
                comboOpen && activeSuggestionIdx >= 0 && filteredSuggestions[activeSuggestionIdx]
                  ? `main-suggestion-${activeSuggestionIdx}`
                  : undefined
              }
              autoComplete="off"
              value={main}
              onFocus={() => setComboOpen(true)}
              onBlur={() => {
                setComboOpen(false);
                setActiveSuggestionIdx(-1);
              }}
              onChange={(e) => {
                setMain(e.target.value);
                setComboOpen(true);
                setActiveSuggestionIdx(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  if (!filteredSuggestions.length) return;
                  e.preventDefault();
                  setComboOpen(true);
                  setActiveSuggestionIdx((i) => (i + 1) % filteredSuggestions.length);
                } else if (e.key === "ArrowUp") {
                  if (!filteredSuggestions.length) return;
                  e.preventDefault();
                  setComboOpen(true);
                  setActiveSuggestionIdx((i) => (i <= 0 ? filteredSuggestions.length - 1 : i - 1));
                } else if (
                  e.key === "Enter" &&
                  comboOpen &&
                  activeSuggestionIdx >= 0 &&
                  filteredSuggestions[activeSuggestionIdx]
                ) {
                  e.preventDefault();
                  selectSuggestion(filteredSuggestions[activeSuggestionIdx]);
                } else if (e.key === "Escape" && comboOpen) {
                  e.preventDefault();
                  setComboOpen(false);
                  setActiveSuggestionIdx(-1);
                }
              }}
              maxLength={120}
              placeholder={isAdjustment ? "e.g. Study correction" : "e.g. Study"}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "log-main-activity-error" : undefined}
              className="w-full rounded-xl border border-border bg-surface/60 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring aria-[invalid=true]:border-destructive"
            />
            {comboOpen && filteredSuggestions.length > 0 && (
              <ul
                id="main-activity-listbox"
                role="listbox"
                aria-label="Activity suggestions"
                className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl"
              >
                {filteredSuggestions.map((s, idx) => {
                  const selected = activeSuggestionIdx === idx;
                  return (
                    <li
                      key={s}
                      id={`main-suggestion-${idx}`}
                      role="option"
                      aria-selected={selected}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectSuggestion(s);
                      }}
                      className={`cursor-pointer rounded-lg px-3 py-2 text-sm transition ${
                        selected
                          ? "bg-primary/15 font-medium text-primary"
                          : "text-popover-foreground hover:bg-surface/80"
                      }`}
                    >
                      {s}
                    </li>
                  );
                })}
              </ul>
            )}
            {nameError && (
              <p
                id="log-main-activity-error"
                role="alert"
                className="flex items-center gap-1 text-xs text-destructive"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {nameError}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="log-sub-activity"
              className="text-xs uppercase tracking-widest text-muted-foreground"
            >
              Sub activity (optional)
            </label>
            <input
              id="log-sub-activity"
              name="sub_activity"
              value={sub}
              onChange={(e) => setSub(e.target.value)}
              maxLength={120}
              placeholder="e.g. Data Structures"
              className="w-full rounded-xl border border-border bg-surface/60 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="space-y-1.5">
            <legend className="text-xs uppercase tracking-widest text-muted-foreground">
              {isAdjustment ? "Time to subtract" : "Time spent"}
            </legend>
            <HoursMinutesInput
              hours={hours}
              minutes={minutes}
              hoursName="duration_hours"
              minutesName="duration_minutes"
              onChange={({ hours: h, minutes: m }) => {
                setHours(h);
                setMinutes(m);
              }}
            />
          </fieldset>
          <div className="space-y-1.5">
            <label
              htmlFor="log-activity-date"
              className="text-xs uppercase tracking-widest text-muted-foreground"
            >
              Date
            </label>
            <input
              id="log-activity-date"
              name="activity_date"
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface/60 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        {/* Daily 24h capacity & remaining available time */}
        <div
          aria-live="polite"
          className="space-y-2 rounded-2xl border border-border/60 bg-surface/40 p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              Tracked on <span className="font-medium text-foreground">{formatDate(date)}</span>:{" "}
              <span className="font-medium tabular-nums text-foreground">
                {formatDuration(dayTotalMinutes)}
              </span>{" "}
              <span className="text-muted-foreground">({dayTotalMinutes}m / 1,440m)</span>
            </span>
            <span
              className={`font-medium tabular-nums ${
                dayRemainingMinutes === 0
                  ? "text-destructive"
                  : dayRemainingMinutes <= 120
                    ? "text-warning"
                    : "text-primary"
              }`}
            >
              {formatDuration(dayRemainingMinutes)} ({dayRemainingMinutes}m) remaining
            </span>
          </div>
          <Progress value={dayCapacityPct} />
          {durationError && (
            <p role="alert" className="flex items-start gap-1.5 pt-1 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{durationError}</span>
            </p>
          )}
          {!durationError && isAdjustment && rawMinutes > 0 && durationValidation?.ok && (
            <p className="pt-0.5 text-xs text-warning">
              After adjustment: {formatDuration(durationValidation.newTotal)} (
              {durationValidation.newTotal}m) tracked,{" "}
              {formatDuration(durationValidation.remainingMinutes)} remaining.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={saving || Boolean(durationValidation && !durationValidation.ok)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-primary py-3 text-sm font-medium text-primary-foreground shadow-glow disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isAdjustment ? (
            <Minus className="h-4 w-4" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          {saving ? "Saving…" : isAdjustment ? "Save time correction" : "Add activity"}
        </button>
      </form>

      <div className="glass rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg">Recent activities</h2>
            <p className="text-xs text-muted-foreground">
              {totalCount === 0
                ? "0 records"
                : `Showing ${rangeStart}–${rangeEnd} of ${formatCount(totalCount, "record")}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {recent.isFetching && !recent.isLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="Refreshing" />
            )}
            <label
              htmlFor="recent-activities-page-size"
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <span>Show</span>
              <select
                id="recent-activities-page-size"
                name="pageSize"
                aria-label="Activities per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-border bg-surface/60 px-2 py-1 text-xs text-foreground outline-none focus:border-primary"
              >
                {ACTIVITY_PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Search, category filter, and sort controls */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id="recent-activities-search"
              name="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search activities…"
              aria-label="Search recent activities"
              className="w-full rounded-xl border border-border bg-surface/60 py-2 pl-8 pr-3 text-xs outline-none focus:border-primary"
            />
          </div>
          <select
            id="recent-activities-category"
            name="categoryFilter"
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as "all" | Category);
              setPage(1);
            }}
            className="rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs outline-none focus:border-primary"
          >
            <option value="all">All categories</option>
            {Object.entries(CATEGORY_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
          <select
            id="recent-activities-sort"
            name="sortBy"
            aria-label="Sort activities"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as ActivitySortBy);
              setPage(1);
            }}
            className="rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs outline-none focus:border-primary"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="duration_desc">Longest duration</option>
            <option value="duration_asc">Shortest duration</option>
          </select>
        </div>

        <div className="divide-y divide-border/60">
          {recent.isLoading && (
            <div className="space-y-3 py-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-12 animate-pulse rounded-xl bg-surface/60" />
              ))}
            </div>
          )}

          {!recent.isLoading && recent.error && (
            <p className="py-8 text-center text-sm text-destructive">
              Could not load activities: {recent.error.message}
            </p>
          )}

          {!recent.isLoading && !recent.error && items.length === 0 && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {hasActiveFilters ? (
                <>
                  <p>No activities match your current filters.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setDebouncedSearch("");
                      setCategoryFilter("all");
                      setPage(1);
                    }}
                    className="mt-2 text-xs font-medium text-primary hover:underline"
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <p>Nothing logged yet. Add your first activity above.</p>
              )}
            </div>
          )}

          {items.map((item: any) => (
            <div key={item.id} className="py-3">
              {editingId === item.id ? (
                <div className="space-y-2.5 rounded-2xl border border-border/60 bg-surface/40 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">Edit entry</span>
                    <button
                      type="button"
                      onClick={() => setEditIsAdjustment((v) => !v)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                        editIsAdjustment
                          ? "border-warning/40 bg-warning/15 text-warning"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {editIsAdjustment ? "Correction (−)" : "Standard (+)"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={editMain}
                      onChange={(e) => setEditMain(e.target.value)}
                      placeholder="Main"
                      aria-label="Edit main activity"
                      className="rounded-lg border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                    <input
                      value={editSub}
                      onChange={(e) => setEditSub(e.target.value)}
                      placeholder="Sub (optional)"
                      aria-label="Edit sub activity"
                      className="rounded-lg border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <HoursMinutesInput
                    hours={editHours}
                    minutes={editMinutes}
                    onChange={({ hours: h, minutes: m }) => {
                      setEditHours(h);
                      setEditMinutes(m);
                    }}
                  />
                  {editValidation && !editValidation.ok && (
                    <p className="flex items-center gap-1 text-xs text-destructive">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {editValidation.error}
                    </p>
                  )}
                  <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                    <input
                      type="date"
                      value={editDate}
                      max={today()}
                      aria-label="Edit activity date"
                      onChange={(e) => setEditDate(e.target.value)}
                      className="rounded-lg border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={saveEdit}
                      disabled={savingEdit || Boolean(editValidation && !editValidation.ok)}
                      aria-label="Save activity changes"
                      className="rounded-lg bg-gradient-primary px-3 text-primary-foreground disabled:opacity-50"
                    >
                      {savingEdit ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel editing"
                      className="rounded-lg border border-border px-3"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium capitalize">
                        {item.name}
                        {item.sub_activity ? (
                          <span className="text-muted-foreground"> · {item.sub_activity}</span>
                        ) : null}
                      </p>
                      {item.duration_minutes < 0 && (
                        <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-medium text-warning">
                          Correction
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(item.activity_date)} ·{" "}
                      <span className="capitalize">
                        {CATEGORY_META[item.category as Category]?.label ?? item.category}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm tabular-nums ${item.duration_minutes < 0 ? "text-warning" : ""}`}
                    >
                      {formatSignedDuration(item.duration_minutes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label={`Edit ${item.name}`}
                      className="rounded-lg p-2 text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ id: item.id, name: item.name })}
                      aria-label={`Delete ${item.name}`}
                      className="rounded-lg p-2 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Pagination controls */}
        {totalCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4 text-xs">
            <span className="text-muted-foreground">
              Page <span className="font-medium text-foreground">{currentPage}</span> of{" "}
              <span className="font-medium text-foreground">{totalPages}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1 || recent.isFetching}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 font-medium transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages || recent.isFetching}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 font-medium transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => !open && !deleting && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete activity?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{pendingDelete?.name}&rdquo; and updates your tracked
              minutes for that day.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
