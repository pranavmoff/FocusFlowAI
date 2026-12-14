import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  GitBranch,
  Sparkles,
  Trophy,
  RefreshCw,
  Activity,
  Target,
  Repeat,
  Heart,
} from "lucide-react";
import { getEvolutionTimeline } from "@/lib/growth.functions";
import {
  filterTimelineEvents,
  groupTimelineEvents,
  type TimelineCategory,
  type TimelineGrouping,
} from "@/lib/timeline";
import { getBrowserTimeZone } from "@/lib/date-utils";
import { formatCount, formatDate } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/timeline")({
  head: () => ({ meta: [{ title: "Growth Timeline | FocusFlow AI" }] }),
  component: TimelinePage,
});

const CATEGORY_META: Record<TimelineCategory, { label: string; icon: any; badgeClass: string }> = {
  activities: {
    label: "Activities",
    icon: Activity,
    badgeClass: "bg-primary/15 text-primary",
  },
  goals: {
    label: "Goals",
    icon: Target,
    badgeClass: "bg-emerald-500/15 text-emerald-400",
  },
  habits: {
    label: "Habits",
    icon: Repeat,
    badgeClass: "bg-violet-500/15 text-violet-300",
  },
  emotions: {
    label: "Emotions",
    icon: Heart,
    badgeClass: "bg-pink-500/15 text-pink-300",
  },
  milestones: {
    label: "Milestones",
    icon: Trophy,
    badgeClass: "bg-amber-500/15 text-amber-300",
  },
};

function TimelinePage() {
  const tz = getBrowserTimeZone();
  const fn = useServerFn(getEvolutionTimeline);

  const [grouping, setGrouping] = useState<TimelineGrouping>("month");
  const [category, setCategory] = useState<TimelineCategory | "all">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const q = useQuery({
    queryKey: ["evolution-timeline", tz],
    queryFn: () => fn({ data: { timezone: tz } }),
  });

  const filtered = useMemo(() => {
    const events = q.data?.events ?? [];
    return filterTimelineEvents(events, {
      category,
      from: fromDate || undefined,
      to: toDate || undefined,
    });
  }, [q.data?.events, category, fromDate, toDate]);

  const groups = useMemo(() => groupTimelineEvents(filtered, grouping), [filtered, grouping]);
  const hasFilters = category !== "all" || Boolean(fromDate) || Boolean(toDate);

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-24">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-primary">Growth Evolution</p>
          <h1 className="font-display text-3xl font-semibold">Your personal timeline</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Verified milestones across activities, goals, habits, and emotional reflections.
          </p>
        </div>
        <button
          type="button"
          onClick={() => q.refetch()}
          disabled={q.isFetching}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium hover:bg-surface disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </header>

      {q.data?.aiSummary && (
        <Card className="glass-strong border-primary/20">
          <CardContent className="p-5">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-glow">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-widest text-primary">Timeline synthesis</p>
                <p className="mt-1 font-display text-lg">{q.data.aiSummary.headline}</p>
                <p className="mt-1 text-sm text-muted-foreground">{q.data.aiSummary.summary}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Grouping & Filtering Controls */}
      <div className="glass grid gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs">
          <span className="block uppercase tracking-widest text-muted-foreground">Group by</span>
          <select
            aria-label="Group timeline events by"
            value={grouping}
            onChange={(e) => setGrouping(e.target.value as TimelineGrouping)}
            className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs outline-none focus:border-primary"
          >
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="block uppercase tracking-widest text-muted-foreground">Category</span>
          <select
            aria-label="Filter timeline by category"
            value={category}
            onChange={(e) => setCategory(e.target.value as TimelineCategory | "all")}
            className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs outline-none focus:border-primary"
          >
            <option value="all">All categories</option>
            <option value="activities">Activities</option>
            <option value="goals">Goals</option>
            <option value="habits">Habits</option>
            <option value="emotions">Emotions</option>
            <option value="milestones">Milestones</option>
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="block uppercase tracking-widest text-muted-foreground">From</span>
          <input
            type="date"
            aria-label="Timeline start date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs outline-none focus:border-primary"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="block uppercase tracking-widest text-muted-foreground">To</span>
          <input
            type="date"
            aria-label="Timeline end date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-xs outline-none focus:border-primary"
          />
        </label>
      </div>

      {q.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-28 animate-pulse rounded-2xl bg-surface/50" />
          ))}
        </div>
      )}

      {q.error && (
        <Card className="glass">
          <CardContent className="p-8 text-center">
            <p className="text-sm text-destructive">Couldn&apos;t load your timeline.</p>
            <button
              type="button"
              onClick={() => q.refetch()}
              className="mt-3 rounded-full border border-border px-4 py-1.5 text-xs"
            >
              Try again
            </button>
          </CardContent>
        </Card>
      )}

      {!q.isLoading && !q.error && groups.length === 0 && (
        <Card className="glass">
          <CardContent className="p-8 text-center">
            <GitBranch className="mx-auto h-8 w-8 text-muted-foreground" />
            {hasFilters ? (
              <>
                <p className="mt-2 text-sm text-muted-foreground">
                  No timeline events match your current filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCategory("all");
                    setFromDate("");
                    setToDate("");
                  }}
                  className="mt-3 text-xs font-medium text-primary hover:underline"
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <p className="mt-2 font-display text-base">
                  Your timeline starts with your first log
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Log activities, build habit streaks, complete goals, or capture emotions to see
                  chronological milestones here.
                </p>
                <Link
                  to="/log"
                  className="mt-4 inline-flex rounded-full bg-gradient-primary px-4 py-2 text-xs font-medium text-primary-foreground"
                >
                  Log first activity
                </Link>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {!q.isLoading && groups.length > 0 && (
        <div className="space-y-8">
          {groups.map((grp) => (
            <section key={grp.key} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-foreground">
                  {grp.label}
                </h2>
                <span className="text-xs text-muted-foreground">
                  {formatCount(grp.events.length, "event")}
                </span>
              </div>
              <div className="relative space-y-4 border-l-2 border-border/60 pl-6">
                {grp.events.map((ev) => {
                  const meta = CATEGORY_META[ev.category];
                  const Icon = meta.icon;
                  return (
                    <div key={ev.id} className="relative">
                      <div className="absolute -left-[35px] grid h-6 w-6 place-items-center rounded-full bg-gradient-primary shadow-glow">
                        <Icon className="h-3 w-3 text-primary-foreground" />
                      </div>
                      <Card className="glass transition hover:border-primary/40">
                        <CardContent className="space-y-2 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-widest ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground">{ev.metricLabel}</span>
                              <span>·</span>
                              <span>{formatDate(ev.date)}</span>
                            </div>
                          </div>
                          <p className="font-display text-base font-semibold">{ev.title}</p>
                          <p className="text-xs text-muted-foreground">{ev.description}</p>
                        </CardContent>
                      </Card>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
