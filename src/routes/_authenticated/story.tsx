import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BookOpen,
  Download,
  Sparkles,
  Brain,
  RefreshCw,
  History,
  CheckCircle2,
} from "lucide-react";
import { generateStory, listStories } from "@/lib/story.functions";
import { downloadElementAsPng, cardFilename } from "@/lib/downloads";
import { getBrowserTimeZone } from "@/lib/date-utils";
import { formatCount, formatDateTime, pluralize } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/story")({
  head: () => ({ meta: [{ title: "Life Story | FocusFlow AI" }] }),
  component: StoryPage,
});

type Period = "weekly" | "monthly" | "yearly";

function StoryPage() {
  const qc = useQueryClient();
  const tz = getBrowserTimeZone();
  const [period, setPeriod] = useState<Period>("monthly");
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const listFn = useServerFn(listStories);
  const genFn = useServerFn(generateStory);

  const list = useQuery({ queryKey: ["stories"], queryFn: () => listFn({}) });
  const gen = useMutation({
    mutationFn: (force: boolean) => genFn({ data: { period, force, timezone: tz } }),
    onSuccess: (res) => {
      setSelectedArchiveId(null);
      qc.invalidateQueries({ queryKey: ["stories"] });
      if ("insufficient" in res && res.insufficient) {
        toast.info(
          `Need ${res.requiredEntries - res.meaningfulEntries} more meaningful activities to unlock your ${period} story.`,
        );
      } else if (res.cached) {
        toast.info("Your story is already up to date with your latest data.");
      } else {
        toast.success(`Generated ${period} story (v${res.version ?? 1})`);
      }
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Could not generate story. Please try again.");
    },
  });

  const periodStories = (list.data?.stories ?? []).filter((s) => s.period_type === period);
  const current =
    (selectedArchiveId ? periodStories.find((s) => s.id === selectedArchiveId) : undefined) ??
    periodStories[0];
  const lastGen = gen.data;
  const insufficient =
    lastGen && "insufficient" in lastGen && lastGen.insufficient ? lastGen : null;

  async function downloadCard() {
    if (!cardRef.current) return;
    await downloadElementAsPng(
      cardRef.current,
      cardFilename("LifeStory", current?.stats?.period_label ?? period),
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-primary">Life story</p>
          <h1 className="font-display text-3xl font-semibold">AI Narrative</h1>
          <p className="text-sm text-muted-foreground">
            Your productivity, habits, goals, and emotional patterns grounded in actual numbers.
          </p>
        </div>
        <Tabs
          value={period}
          onValueChange={(v) => {
            setPeriod(v as Period);
            setSelectedArchiveId(null);
          }}
        >
          <TabsList>
            <TabsTrigger value="weekly">Weekly</TabsTrigger>
            <TabsTrigger value="monthly">Monthly</TabsTrigger>
            <TabsTrigger value="yearly">Year in Review</TabsTrigger>
          </TabsList>
        </Tabs>
      </header>

      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => gen.mutate(Boolean(current))}
          disabled={gen.isPending}
          className="bg-gradient-primary text-primary-foreground"
        >
          {current ? (
            <RefreshCw className={`mr-2 h-4 w-4 ${gen.isPending ? "animate-spin" : ""}`} />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          {gen.isPending
            ? "Analyzing history & writing…"
            : current
              ? `Regenerate ${period} story`
              : `Generate ${period} story`}
        </Button>
        {current && (
          <Button variant="outline" onClick={downloadCard}>
            <Download className="mr-2 h-4 w-4" /> Download share card
          </Button>
        )}
      </div>

      {insufficient && (
        <Card className="glass">
          <CardContent className="p-8 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-2 font-display text-lg">No Life Story available yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              We need at least{" "}
              {formatCount(
                insufficient.requiredEntries,
                "meaningful logged activity",
                "meaningful logged activities",
              )}{" "}
              before generating your story.
            </p>
            <p className="mt-4 text-xs uppercase tracking-widest text-muted-foreground">
              Current progress
            </p>
            <p className="font-display text-3xl text-gradient">
              {insufficient.meaningfulEntries} / {insufficient.requiredEntries}{" "}
              {pluralize(insufficient.requiredEntries, "Entry", "Entries")}
            </p>
          </CardContent>
        </Card>
      )}

      {!current && !insufficient && (
        <Card className="glass">
          <CardContent className="p-8 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-2 font-display text-lg">No {period} story yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Click &ldquo;Generate {period} story&rdquo; above, and we&apos;ll write a narrative
              from your real data.
            </p>
          </CardContent>
        </Card>
      )}

      {current && (
        <div className="space-y-6">
          <Card className="glass">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>{current.stats?.period_label ?? period}</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Version {current.version ?? 1} · Generated {formatDateTime(current.created_at)}
                </p>
              </div>
              {current.stats?.score_delta !== null && current.stats?.score_delta !== undefined && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    current.stats.score_delta >= 0
                      ? "bg-success/15 text-success"
                      : "bg-warning/15 text-warning"
                  }`}
                >
                  {current.stats.score_delta >= 0 ? "+" : ""}
                  {current.stats.score_delta} score vs prior
                </span>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Total hours" value={current.stats?.total_hours} suffix="h" />
                <Stat label="Learning" value={current.stats?.learning_hours} suffix="h" />
                <Stat label="Deep work" value={current.stats?.deep_work_hours} suffix="h" />
                <Stat label="Fitness" value={current.stats?.fitness_hours} suffix="h" />
                <Stat label="FocusFlow" value={current.stats?.focusflow_score} suffix="/100" />
                <Stat label="Consistency" value={current.stats?.consistency} suffix="%" />
                <Stat label="Habits" value={current.stats?.habit_completions ?? 0} />
                <Stat label="Best streak" value={current.stats?.longest_streak} suffix="d" />
              </div>

              <article className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground/90">
                {current.narrative}
              </article>

              {Array.isArray(current.structured_data?.highlights) &&
                current.structured_data.highlights.length > 0 && (
                  <div className="rounded-2xl border border-border/60 bg-surface/40 p-4 space-y-2">
                    <p className="text-xs uppercase tracking-widest text-muted-foreground">
                      Key evidence highlights
                    </p>
                    <ul className="space-y-1.5 text-sm">
                      {current.structured_data.highlights.map((h: string, idx: number) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                    {current.structured_data.behavioralShift && (
                      <p className="pt-1 text-xs text-muted-foreground">
                        {current.structured_data.behavioralShift}
                      </p>
                    )}
                  </div>
                )}
            </CardContent>
          </Card>

          {/* Shareable card */}
          <div className="overflow-hidden rounded-2xl border border-border/60">
            <div
              ref={cardRef}
              className="relative aspect-[1.91/1] w-full"
              style={{
                background: "linear-gradient(135deg, oklch(0.2 0.04 270), oklch(0.16 0.04 220))",
                padding: 40,
                color: "#f5f7fb",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "linear-gradient(135deg,#34d3a3,#b985ff)",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <Brain size={18} color="#0f1729" />
                </div>
                <span style={{ fontFamily: "Space Grotesk, Inter, sans-serif", fontWeight: 600 }}>
                  FocusFlow AI
                </span>
              </div>
              <div
                style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: 2, opacity: 0.7 }}
              >
                {current.stats?.period_label ?? period}
              </div>
              <div
                style={{
                  fontFamily: "Space Grotesk, Inter, sans-serif",
                  fontSize: 44,
                  fontWeight: 700,
                  lineHeight: 1.05,
                  marginTop: 6,
                }}
              >
                {current.stats?.total_hours ?? 0}h tracked · score{" "}
                {current.stats?.focusflow_score ?? 0}
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: 16,
                  marginTop: 28,
                }}
              >
                <CardStat label="Learning" value={`${current.stats?.learning_hours ?? 0}h`} />
                <CardStat label="Deep work" value={`${current.stats?.deep_work_hours ?? 0}h`} />
                <CardStat label="Goals done" value={`${current.stats?.completed_goals ?? 0}`} />
                <CardStat label="Best streak" value={`${current.stats?.longest_streak ?? 0}d`} />
              </div>
              <div
                style={{ position: "absolute", bottom: 16, right: 24, fontSize: 11, opacity: 0.6 }}
              >
                Generated by FocusFlow AI
              </div>
            </div>
          </div>
        </div>
      )}

      {list.data && list.data.stories.length > 0 && (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" /> Story archive & versions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border/40">
              {list.data.stories.map((s) => {
                const isActive = current?.id === s.id;
                return (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <span className="text-xs uppercase tracking-widest text-muted-foreground">
                        {s.period_type}
                      </span>
                      <span className="ml-2 font-medium">{s.period_key}</span>
                      <span className="ml-2 rounded-full bg-surface/80 px-2 py-0.5 text-[10px] text-muted-foreground">
                        v{s.version ?? 1}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        {s.stats?.total_hours ?? 0}h · score {s.stats?.focusflow_score ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(s.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPeriod(s.period_type);
                          setSelectedArchiveId(s.id);
                        }}
                        className={`rounded-full px-3 py-1 text-xs ${
                          isActive
                            ? "bg-primary/20 text-primary"
                            : "border border-border hover:bg-surface"
                        }`}
                      >
                        {isActive ? "Viewing" : "View"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, suffix }: { label: string; value: any; suffix?: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-surface/40 p-3">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="font-display text-xl font-semibold tabular-nums">
        {value ?? 0}
        {suffix ?? ""}
      </p>
    </div>
  );
}

function CardStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: 12, padding: "12px 14px" }}>
      <div style={{ fontSize: 10, opacity: 0.6, textTransform: "uppercase", letterSpacing: 1.5 }}>
        {label}
      </div>
      <div
        style={{ fontFamily: "Space Grotesk, Inter, sans-serif", fontSize: 22, fontWeight: 700 }}
      >
        {value}
      </div>
    </div>
  );
}
