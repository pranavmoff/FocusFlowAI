import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FlaskConical, TrendingUp, ArrowRight, Sparkles, Lock } from "lucide-react";
import { ChartReportSkeleton } from "@/components/PageSkeletons";
import {
  getSimulatorStatus,
  simulateScenario,
  SIMULATOR_MIN_ACTIVE_DAYS,
} from "@/lib/growth.functions";
import { getBrowserTimeZone } from "@/lib/date-utils";
import { formatCount, pluralize } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/simulator")({
  head: () => ({ meta: [{ title: "AI Simulator | FocusFlow AI" }] }),
  component: SimulatorPage,
});

const SLIDER_MIN = -120;
const SLIDER_MAX = 120;
const SLIDER_STEP = 5;

function SimulatorPage() {
  const [learning, setLearning] = useState(0);
  const [fitness, setFitness] = useState(0);
  const [entertainment, setEntertainment] = useState(0);
  const [wellness, setWellness] = useState(0);

  const statusFn = useServerFn(getSimulatorStatus);
  const simFn = useServerFn(simulateScenario);

  const tz = getBrowserTimeZone();
  const statusQ = useQuery({
    queryKey: ["simulator-status", tz],
    queryFn: () => statusFn({ data: { timezone: tz } }),
  });

  const sim = useMutation({
    mutationFn: () =>
      simFn({
        data: {
          learningDeltaMinPerDay: learning,
          fitnessDeltaMinPerDay: fitness,
          entertainmentDeltaMinPerDay: entertainment,
          wellnessDeltaMinPerDay: wellness,
          timezone: tz,
        },
      }),
  });

  const requiredDays = statusQ.data?.requiredDays ?? SIMULATOR_MIN_ACTIVE_DAYS;
  const daysActive = statusQ.data?.daysActive ?? 0;
  const isUnlocked = statusQ.data?.sufficient === true;
  const isLocked = statusQ.data ? !statusQ.data.sufficient : true;
  const progressPct = Math.min(100, Math.round((daysActive / requiredDays) * 100));

  const insufficientFromSim =
    sim.data && "insufficient" in sim.data && sim.data.insufficient ? sim.data : null;

  if (statusQ.isPending) {
    return <ChartReportSkeleton />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <header>
        <p className="text-xs uppercase tracking-widest text-primary">AI Simulator</p>
        <h1 className="font-display text-3xl font-semibold">What if you changed your habits?</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Predict your score, consistency, and DNA based on your last 30 days.
        </p>
      </header>

      {!statusQ.isPending && isLocked && (
        <Card className="glass border-primary/20">
          <CardContent className="space-y-4 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-strong text-primary">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    AI prediction locked until {formatCount(requiredDays, "day")} collected
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    We require at least {formatCount(requiredDays, "active day")} of logged
                    activities over the last 30 days so predictions reflect your real baseline
                    patterns rather than short-term noise.
                  </p>
                </div>
              </div>
              <Link
                to="/log"
                className="shrink-0 rounded-full bg-gradient-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow-glow"
              >
                Log activity
              </Link>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="uppercase tracking-widest text-muted-foreground">
                  Collection progress
                </span>
                <span className="font-medium tabular-nums">
                  {daysActive} / {requiredDays} {pluralize(requiredDays, "Day")} Collected
                </span>
              </div>
              <Progress value={progressPct} />
            </div>
            <div className="grid gap-3 border-t border-border/60 pt-4 text-xs text-muted-foreground sm:grid-cols-3">
              <div>
                <p className="font-medium text-foreground">Projected FocusFlow Score</p>
                <p>See expected score &amp; consistency delta per daily shift.</p>
              </div>
              <div>
                <p className="font-medium text-foreground">Archetype trajectory</p>
                <p>Preview whether routine changes shift your Productivity DNA.</p>
              </div>
              <div>
                <p className="font-medium text-foreground">Grounded in 30-day baseline</p>
                <p>Built from your real recent category mix—never generic guesses.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className={`glass ${!statusQ.isPending && isLocked ? "opacity-75" : ""}`}>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" aria-hidden="true" /> Adjust your daily
              routine
            </span>
            <span className="text-xs font-normal text-muted-foreground">
              Range: {SLIDER_MIN} to +{SLIDER_MAX} min/day
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <SliderRow
            label="Learning"
            description="Study, reading, skill practice"
            value={learning}
            setValue={setLearning}
            disabled={!isUnlocked || sim.isPending}
          />
          <SliderRow
            label="Fitness"
            description="Workouts, running, sports"
            value={fitness}
            setValue={setFitness}
            disabled={!isUnlocked || sim.isPending}
          />
          <SliderRow
            label="Wellness"
            description="Meditation, recovery, mindfulness"
            value={wellness}
            setValue={setWellness}
            disabled={!isUnlocked || sim.isPending}
          />
          <SliderRow
            label="Entertainment"
            description="Negative values reduce distraction time"
            value={entertainment}
            setValue={setEntertainment}
            disabled={!isUnlocked || sim.isPending}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => sim.mutate()}
              disabled={!isUnlocked || sim.isPending || statusQ.isPending}
              className="bg-gradient-primary text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLocked && !statusQ.isPending ? (
                <Lock className="mr-2 h-4 w-4" aria-hidden="true" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              {statusQ.isPending
                ? "Checking activity history…"
                : sim.isPending
                  ? "Predicting…"
                  : isLocked
                    ? `Collect ${formatCount(Math.max(0, requiredDays - daysActive), "more day")} to unlock`
                    : "Run AI prediction"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {insufficientFromSim && (
        <Card className="glass">
          <CardContent className="p-8 text-center">
            <FlaskConical className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-2 font-display text-lg">Simulator not available yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              We need at least {formatCount(insufficientFromSim.requiredDays, "active day")} of data
              before running a prediction.
            </p>
            <p className="mt-4 text-xs uppercase tracking-widest text-muted-foreground">
              Current progress
            </p>
            <p className="font-display text-3xl text-gradient">
              {insufficientFromSim.daysActive} / {insufficientFromSim.requiredDays}{" "}
              {pluralize(insufficientFromSim.requiredDays, "Day")} Collected
            </p>
          </CardContent>
        </Card>
      )}

      {sim.data && !("insufficient" in sim.data && sim.data.insufficient) && (
        <Card className="glass-strong">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-success" /> Predicted outcome
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-3">
              <Compare
                label="FocusFlow Score"
                from={sim.data.current!.score}
                to={sim.data.projected!.score}
              />
              <Compare
                label="Consistency"
                from={sim.data.current!.consistency}
                to={sim.data.projected!.consistency}
                suffix="%"
              />
              <Compare
                label="Focus"
                from={sim.data.current!.focus}
                to={sim.data.projected!.focus}
                suffix="%"
              />
            </div>
            <div className="rounded-2xl border border-border/40 bg-surface/40 p-4">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Expected DNA
              </p>
              <p className="mt-1 font-display text-2xl text-gradient">
                {sim.data.projected!.persona}
              </p>
            </div>
            {sim.data.projected!.extraLearningHoursPerMonth > 0 && (
              <p className="text-sm text-muted-foreground">
                Additional learning time:{" "}
                <span className="font-semibold text-foreground">
                  +{sim.data.projected!.extraLearningHoursPerMonth} hours / month
                </span>
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function SliderRow({
  label,
  description,
  value,
  setValue,
  disabled,
}: {
  label: string;
  description: string;
  value: number;
  setValue: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <p className="font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <p className="shrink-0 text-sm text-muted-foreground">
          <span
            className={`font-mono font-medium tabular-nums ${value > 0 ? "text-success" : value < 0 ? "text-warning" : "text-foreground"}`}
          >
            {value > 0 ? "+" : ""}
            {value}
          </span>{" "}
          min/day
        </p>
      </div>
      <Slider
        value={[value]}
        onValueChange={([v]) => setValue(v)}
        min={SLIDER_MIN}
        max={SLIDER_MAX}
        step={SLIDER_STEP}
        disabled={disabled}
        aria-label={`${label} adjustment in minutes per day`}
      />
      <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
        <span>{SLIDER_MIN}m</span>
        <span>0m</span>
        <span>+{SLIDER_MAX}m</span>
      </div>
    </div>
  );
}

function Compare({
  label,
  from,
  to,
  suffix = "",
}: {
  label: string;
  from: number;
  to: number;
  suffix?: string;
}) {
  const delta = to - from;
  const positive = delta >= 0;
  return (
    <div className="rounded-2xl border border-border/40 bg-surface/40 p-4">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <div className="mt-2 flex items-center gap-2 font-display text-2xl">
        <span className="text-muted-foreground">
          {from}
          {suffix}
        </span>
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
        <span className={positive ? "text-success" : "text-warning"}>
          {to}
          {suffix}
        </span>
      </div>
      <p className={`mt-1 text-xs ${positive ? "text-success" : "text-warning"}`}>
        {positive ? "+" : ""}
        {delta}
        {suffix}
      </p>
    </div>
  );
}
