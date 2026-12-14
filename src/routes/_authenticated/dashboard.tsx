import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getDashboardData } from "@/lib/activities.functions";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import { getBrowserTimeZone, shiftDateString } from "@/lib/date-utils";
import { formatDuration, formatShortDate, pluralize } from "@/lib/format";
import { DashboardSkeleton } from "@/components/PageSkeletons";
import { Progress } from "@/components/ui/progress";
import {
  Flame,
  Sparkles,
  Brain,
  Dumbbell,
  Heart,
  Tv,
  GraduationCap,
  Briefcase,
  Users,
  MoreHorizontal,
  ArrowRight,
  Lock,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard | FocusFlow AI" }] }),
  component: Dashboard,
});

function Dashboard() {
  const fetchDash = useServerFn(getDashboardData);
  const tz = getBrowserTimeZone();
  const dash = useQuery({
    queryKey: ["dashboard", tz],
    queryFn: () => fetchDash({ data: { timezone: tz } }),
  });

  if (dash.error)
    return <p className="text-destructive">Couldn't load dashboard: {dash.error.message}</p>;
  if (dash.isPending || !dash.data) return <DashboardSkeleton />;
  const d = dash.data;
  const m = d.metrics;
  const hasData = d.rows.length > 0;

  // 14-day weekly trend: total hours per day by category (net clamped >= 0)
  const todayStr = d.todayStr;
  const days: {
    date: string;
    learning: number;
    fitness: number;
    wellness: number;
    entertainment: number;
  }[] = [];
  for (let i = 13; i >= 0; i--) {
    const ds = shiftDateString(todayStr, -i);
    const rows = d.rows.filter((r) => r.activity_date === ds);
    const by = (cat: string) =>
      Math.max(
        0,
        rows.filter((r) => r.category === cat).reduce((a, r) => a + r.duration_minutes, 0),
      ) / 60;
    days.push({
      date: formatShortDate(ds),
      learning: +(by("learning") + by("work")).toFixed(2),
      fitness: +by("fitness").toFixed(2),
      wellness: +by("wellness").toFixed(2),
      entertainment: +by("entertainment").toFixed(2),
    });
  }
  const nonZeroTrendDays = days.filter(
    (day) => day.learning > 0 || day.fitness > 0 || day.wellness > 0 || day.entertainment > 0,
  ).length;

  // monthly trend: last 4 weeks, constructive hours per week
  const weeks: { label: string; hours: number }[] = [];
  for (let w = 3; w >= 0; w--) {
    const endStr = shiftDateString(todayStr, -w * 7);
    const startStr = shiftDateString(endStr, -6);
    const rows = d.rows.filter((r) => r.activity_date >= startStr && r.activity_date <= endStr);
    const hrs =
      Math.max(
        0,
        rows
          .filter((r) => ["learning", "work", "fitness", "wellness"].includes(r.category))
          .reduce((a, r) => a + r.duration_minutes, 0),
      ) / 60;
    weeks.push({ label: formatShortDate(startStr), hours: +hrs.toFixed(1) });
  }
  const hasWeeklyData = weeks.some((w) => w.hours > 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Your week</p>
          <h1 className="font-display text-3xl font-semibold">Dashboard</h1>
        </div>
        <Link
          to="/log"
          className="rounded-full bg-gradient-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-glow"
        >
          + Add activity
        </Link>
      </div>

      {!hasData ? (
        <div className="space-y-6">
          <div className="glass-strong relative overflow-hidden rounded-3xl p-8">
            <div className="absolute inset-0 -z-10 bg-gradient-aurora opacity-40" />
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div className="max-w-xl space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Welcome to FocusFlow AI
                </span>
                <h2 className="font-display text-2xl font-semibold md:text-3xl">
                  Start by logging your first activity
                </h2>
                <p className="text-sm text-muted-foreground">
                  Rather than showing empty zero-score charts, your workspace adapts once you log
                  your first session of deep work, learning, fitness, or wellness.
                </p>
              </div>
              <Link
                to="/log"
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-gradient-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-glow transition hover:scale-[1.02]"
              >
                Log your first activity
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-border/60 bg-surface/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 1
                </p>
                <p className="mt-1 font-medium">Track time in under 15 seconds</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pick a category and duration—FocusFlow validates against a 24-hour daily cap.
                </p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-surface/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 2
                </p>
                <p className="mt-1 font-medium">Set goals & daily habits</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Goals auto-track matching activities and scheduled habits build reliable streaks.
                </p>
                <div className="mt-3 flex gap-3 text-xs">
                  <Link to="/habits" className="text-primary underline-offset-4 hover:underline">
                    Browse habits →
                  </Link>
                  <Link to="/goals" className="text-primary underline-offset-4 hover:underline">
                    Create a goal →
                  </Link>
                </div>
              </div>
              <div className="rounded-2xl border border-border/60 bg-surface/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 3
                </p>
                <p className="mt-1 font-medium">Unlock AI Coach & DNA</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Once activities are logged, your FocusFlow Score and AI Coach personalize to you.
                </p>
              </div>
            </div>
          </div>

          <div className="glass rounded-3xl p-6">
            <h3 className="font-display text-lg font-semibold">Feature unlock roadmap</h3>
            <p className="text-xs text-muted-foreground">
              Deeper models activate automatically as you accumulate real active days.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {[
                {
                  title: "Productivity DNA",
                  days: 7,
                  desc: "5-axis behavioral radar & primary focus archetype.",
                },
                {
                  title: "Growth Simulator",
                  days: 21,
                  desc: "What-if routine slider modeling & projected score.",
                },
                {
                  title: "FocusFlow Wrapped",
                  days: 30,
                  desc: "Shareable monthly, quarterly & annual deep-dive.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-border/60 bg-surface/40 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">{item.title}</span>
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Lock className="h-3 w-3" aria-hidden="true" /> 0/{item.days} days
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                  <Progress value={0} />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            {/* FocusFlow score hero */}
            <div className="glass-strong relative overflow-hidden rounded-3xl p-6">
              <div className="absolute inset-0 -z-10 bg-gradient-aurora opacity-50" />
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                FocusFlow Score
              </p>
              <p className="mt-2 font-display text-7xl font-semibold text-gradient">
                {m.focusFlowScore}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                last 7 days · your blended focus + consistency + wellness signal
              </p>
              <div className="mt-5 flex items-center gap-2 rounded-xl bg-surface/60 p-3">
                <Flame className="h-4 w-4 text-warning" />
                <p className="text-sm">
                  <span className="font-semibold">{d.streak}</span> {pluralize(d.streak, "day")}{" "}
                  productive streak
                </p>
              </div>
            </div>

            {/* Persona */}
            <div className="glass rounded-3xl p-6">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                Your persona
              </p>
              <p className="mt-2 font-display text-2xl text-gradient">{d.persona.name}</p>
              <p className="mt-2 text-sm text-muted-foreground">{d.persona.reason}</p>
              <Link
                to="/insights"
                className="mt-5 inline-flex items-center gap-1 text-sm text-primary"
              >
                See AI insights →
              </Link>
            </div>

            {/* Hours cards — every logged minute belongs to one of these */}
            <div className="grid grid-cols-2 gap-3">
              <HourCard icon={GraduationCap} label="Learning" min={m.learningMin} tone="primary" />
              <HourCard icon={Briefcase} label="Work" min={m.deepWorkMin} tone="primary" />
              <HourCard icon={Dumbbell} label="Fitness" min={m.fitnessMin} tone="accent" />
              <HourCard icon={Heart} label="Wellness" min={m.wellnessMin + m.sleepMin} />
              <HourCard icon={Tv} label="Entertainment" min={m.entertainmentMin} />
              <HourCard icon={Users} label="Personal" min={m.personalMin + m.socialMin} />
              <HourCard icon={MoreHorizontal} label="Other" min={m.otherMin} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="glass min-w-0 overflow-hidden rounded-2xl p-5">
              <h3 className="font-display text-lg">Weekly trend · last 14 days</h3>
              <p className="text-xs text-muted-foreground">Hours per category, per day</p>
              <div className="mt-4 h-72 w-full min-w-0">
                {nonZeroTrendDays === 0 ? (
                  <div className="grid h-full place-items-center text-sm text-muted-foreground">
                    No activity data in the last 14 days.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <AreaChart data={days} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                      <defs>
                        <linearGradient id="gL" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.74 0.17 165)" stopOpacity={0.65} />
                          <stop offset="100%" stopColor="oklch(0.74 0.17 165)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="gFit" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.78 0.15 200)" stopOpacity={0.45} />
                          <stop offset="100%" stopColor="oklch(0.78 0.15 200)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="gWell" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.8 0.12 320)" stopOpacity={0.4} />
                          <stop offset="100%" stopColor="oklch(0.8 0.12 320)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="gEnt" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.7 0.16 60)" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="oklch(0.7 0.16 60)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 6%)" />
                      <XAxis
                        dataKey="date"
                        stroke="oklch(0.7 0.025 260)"
                        fontSize={11}
                        minTickGap={18}
                      />
                      <YAxis stroke="oklch(0.7 0.025 260)" fontSize={11} unit="h" width={40} />
                      <Tooltip
                        contentStyle={{
                          background: "oklch(0.22 0.024 265)",
                          border: "1px solid oklch(1 0 0 / 10%)",
                          borderRadius: 12,
                        }}
                        formatter={(v: any) => `${v}h`}
                      />
                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                      <Area
                        type="monotone"
                        dataKey="learning"
                        name="Learning & Work"
                        stroke="oklch(0.74 0.17 165)"
                        fill="url(#gL)"
                        strokeWidth={2}
                        dot={{ r: nonZeroTrendDays <= 2 ? 3.5 : 2 }}
                        activeDot={{ r: 5 }}
                      />
                      <Area
                        type="monotone"
                        dataKey="fitness"
                        name="Fitness"
                        stroke="oklch(0.78 0.15 200)"
                        fill="url(#gFit)"
                        strokeWidth={2}
                        dot={{ r: nonZeroTrendDays <= 2 ? 3.5 : 2 }}
                        activeDot={{ r: 5 }}
                      />
                      <Area
                        type="monotone"
                        dataKey="wellness"
                        name="Wellness"
                        stroke="oklch(0.8 0.12 320)"
                        fill="url(#gWell)"
                        strokeWidth={2}
                        dot={{ r: nonZeroTrendDays <= 2 ? 3.5 : 2 }}
                        activeDot={{ r: 5 }}
                      />
                      <Area
                        type="monotone"
                        dataKey="entertainment"
                        name="Entertainment"
                        stroke="oklch(0.7 0.16 60)"
                        fill="url(#gEnt)"
                        strokeWidth={2}
                        dot={{ r: nonZeroTrendDays <= 2 ? 3.5 : 2 }}
                        activeDot={{ r: 5 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="glass min-w-0 overflow-hidden rounded-2xl p-5">
              <h3 className="font-display text-lg">Monthly trend · last 4 weeks</h3>
              <p className="text-xs text-muted-foreground">Constructive hours per week</p>
              <div className="mt-4 h-72 w-full min-w-0">
                {!hasWeeklyData ? (
                  <div className="grid h-full place-items-center text-sm text-muted-foreground">
                    No constructive activity data in the last 4 weeks.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={weeks} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 6%)" />
                      <XAxis dataKey="label" stroke="oklch(0.7 0.025 260)" fontSize={11} />
                      <YAxis stroke="oklch(0.7 0.025 260)" fontSize={11} unit="h" width={40} />
                      <Tooltip
                        contentStyle={{
                          background: "oklch(0.22 0.024 265)",
                          border: "1px solid oklch(1 0 0 / 10%)",
                          borderRadius: 12,
                        }}
                        formatter={(v: any) => `${v}h`}
                      />
                      <Bar
                        dataKey="hours"
                        fill="oklch(0.74 0.17 165)"
                        radius={[8, 8, 0, 0]}
                        maxBarSize={48}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-gradient-primary p-2">
                  <Brain className="h-5 w-5 text-primary-foreground" />
                </div>
                <div>
                  <h3 className="font-display text-lg">AI Insights</h3>
                  <p className="text-xs text-muted-foreground">
                    Weekly + monthly reports generated from your activity
                  </p>
                </div>
              </div>
              <Link to="/insights" className="rounded-full border border-border px-4 py-2 text-sm">
                Open insights
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function HourCard({
  icon: Icon,
  label,
  min,
  tone,
}: {
  icon: any;
  label: string;
  min: number;
  tone?: "primary" | "accent";
}) {
  const c =
    tone === "primary" ? "text-primary" : tone === "accent" ? "text-accent" : "text-foreground";
  return (
    <div className="glass rounded-2xl p-4">
      <Icon className={`h-4 w-4 ${c}`} />
      <p className="mt-2 text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`mt-1 font-display text-xl font-semibold ${c}`}>{formatDuration(min)}</p>
    </div>
  );
}
