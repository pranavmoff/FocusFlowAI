import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Brain,
  Sparkles,
  Target,
  Zap,
  LineChart,
  MessageSquare,
  Shield,
  Lock,
  Download,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { CANONICAL_SITE_URL } from "@/lib/site-url";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "FocusFlow AI | Personal Growth Intelligence Platform" },
      {
        name: "description",
        content:
          "Log your day, get an AI productivity score, build your Productivity DNA, and track personal growth with AI-powered insights.",
      },
      { property: "og:title", content: "FocusFlow AI | Personal Growth Intelligence Platform" },
      {
        property: "og:description",
        content: "Transform daily activities into actionable personal growth intelligence.",
      },
      { property: "og:url", content: CANONICAL_SITE_URL },
      { property: "og:image", content: `${CANONICAL_SITE_URL}/og-image.png` },
      { name: "twitter:image", content: `${CANONICAL_SITE_URL}/og-image.png` },
    ],
    links: [{ rel: "canonical", href: CANONICAL_SITE_URL }],
  }),
  component: Landing,
});

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

function useCountUp(target: number, durationMs = 900, disabled = false): number {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (disabled || typeof window === "undefined") {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    setValue(0);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, disabled]);
  return value;
}

function Reveal({
  children,
  className = "",
  delayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [reduced]);

  return (
    <div
      ref={ref}
      style={reduced ? undefined : { transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-700 ${
        visible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

const FEATURES = [
  {
    icon: Zap,
    title: "One-tap logging",
    desc: "Log activity name, duration, and date with automatic 24-hour validation. Saving never depends on AI.",
  },
  {
    icon: Brain,
    title: "Productivity DNA",
    desc: "AI-generated archetype built from your tracked patterns once you reach 7 active days.",
  },
  {
    icon: LineChart,
    title: "FocusFlow Score",
    desc: "A transparent blend of productivity, consistency, focus, habit cadence, and wellness.",
  },
  {
    icon: Target,
    title: "Goals, tasks & streaks",
    desc: "Goals auto-track matching activities alongside scheduled habit check-ins and streak milestones.",
  },
  {
    icon: MessageSquare,
    title: "AI Coach",
    desc: "Streaming coaching grounded in your verified metrics and score breakdown—no generic quotes.",
  },
  {
    icon: Sparkles,
    title: "Reports & Wrapped",
    desc: "Weekly, monthly, quarterly, and annual insights with downloadable PNG share cards and PDFs.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Log your day in seconds",
    desc: "Record deep work, learning, fitness, wellness, tasks, and habits in one fast workflow with built-in daily time limits.",
  },
  {
    step: "02",
    title: "Score your consistency automatically",
    desc: "FocusFlow computes your verified FocusFlow Score, calendar heatmaps, and goal progress in real time using your local timezone.",
  },
  {
    step: "03",
    title: "Unlock deeper AI intelligence",
    desc: "Pass 7 active days for Productivity DNA, 21 days for Growth Simulator projections, and 30 days for FocusFlow Wrapped.",
  },
];

const SCREENSHOTS = [
  {
    src: "/screenshots/dashboard.png",
    alt: "FocusFlow AI Dashboard displaying the FocusFlow Score, category breakdown, and 14-day trend",
    title: "Live Productivity Dashboard",
    caption: "See your FocusFlow Score, streak status, and category balance at a glance.",
  },
  {
    src: "/screenshots/ai-coach.png",
    alt: "FocusFlow AI Coach providing data-grounded recommendations",
    title: "Data-Grounded AI Coach",
    caption: "Ask questions about dips, fatigue, or schedules with responses tied to real stats.",
  },
  {
    src: "/screenshots/reports.png",
    alt: "FocusFlow AI Reports showing activity distributions and weekly performance",
    title: "Comprehensive Reports",
    caption: "Track weekly, monthly, quarterly, and annual metrics with clean visual breakdowns.",
  },
];

type LegalDialog = "privacy" | "terms" | "contact" | null;

function Landing() {
  const reducedMotion = usePrefersReducedMotion();
  const sampleScore = useCountUp(82, 950, reducedMotion);
  const [legalDialog, setLegalDialog] = useState<LegalDialog>(null);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-border/40 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-primary shadow-glow">
              <Brain className="h-5 w-5 text-primary-foreground" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight">
              FocusFlow<span className="text-primary"> AI</span>
            </span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-4">
            <a
              href="#features"
              className="hidden text-sm text-muted-foreground transition-colors hover:text-foreground md:inline"
            >
              Features
            </a>
            <a
              href="#how"
              className="hidden text-sm text-muted-foreground transition-colors hover:text-foreground md:inline"
            >
              How it works
            </a>
            <a
              href="#screenshots"
              className="hidden text-sm text-muted-foreground transition-colors hover:text-foreground md:inline"
            >
              Screenshots
            </a>
            <a
              href="#privacy"
              className="hidden text-sm text-muted-foreground transition-colors hover:text-foreground md:inline"
            >
              Privacy
            </a>
            <Link
              to="/auth"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              to="/auth"
              className="rounded-full bg-gradient-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-glow transition hover:scale-[1.02] hover:opacity-95"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content">
        {/* Hero */}
        <section className="mx-auto max-w-5xl px-6 pt-16 pb-20 text-center">
          <div className="motion-safe:animate-fade-up mx-auto inline-flex min-h-7 items-center gap-2 rounded-full border border-border bg-surface/60 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> Powered by
            FocusFlow Intelligence Engine
          </div>
          <h1
            className="motion-safe:animate-fade-up mt-6 font-display text-5xl font-semibold leading-[1.05] tracking-tight md:text-7xl"
            style={{ animationDelay: "70ms" }}
          >
            Your day, decoded into <span className="text-gradient">focus</span>.
          </h1>
          <p
            className="motion-safe:animate-fade-up mx-auto mt-6 max-w-2xl text-base text-muted-foreground md:text-lg"
            style={{ animationDelay: "140ms" }}
          >
            Log your day in seconds. FocusFlow AI scores your productivity, builds your Productivity
            DNA, predicts your growth, and turns your habits into a personal evolution timeline.
          </p>
          <div
            className="motion-safe:animate-fade-up mt-10 flex flex-wrap items-center justify-center gap-3"
            style={{ animationDelay: "210ms" }}
          >
            <Link
              to="/auth"
              className="group inline-flex items-center gap-1.5 rounded-full bg-gradient-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-glow transition hover:scale-[1.02]"
            >
              Start your first day
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
            <a
              href="#how"
              className="rounded-full border border-border px-6 py-3 text-sm transition-colors hover:bg-surface/60"
            >
              How it works
            </a>
          </div>

          <div
            className="motion-safe:animate-fade-up relative mx-auto mt-16 max-w-4xl"
            style={{ animationDelay: "280ms" }}
          >
            <div
              className="absolute -inset-x-10 -top-10 h-64 bg-gradient-primary opacity-20 blur-3xl"
              aria-hidden="true"
            />
            <div className="glass-strong relative rounded-3xl p-6 text-left">
              <div className="mb-4 flex items-center justify-between border-b border-border/50 pb-3">
                <span className="text-xs font-medium text-muted-foreground">
                  Interactive Workspace Preview
                </span>
                <span className="rounded-full border border-border bg-surface/70 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  Sample Preview Data
                </span>
              </div>
              <div className="grid min-h-[220px] gap-4 md:grid-cols-3">
                <div className="min-h-[108px] md:col-span-1">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">
                    FocusFlow Score
                  </p>
                  <p className="mt-2 font-display text-6xl font-semibold text-gradient tabular-nums">
                    {sampleScore}
                  </p>
                  <p className="mt-1 text-xs text-success">Illustrative weekly preview</p>
                </div>
                <Stat label="Deep Work" value="6.4h" />
                <Stat label="Distractions" value="38m" tone="warn" />
                <Stat label="Learning" value="4.2h" />
                <Stat label="Fitness" value="2.0h" />
                <Stat label="Streak" value="11 days" tone="primary" />
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-6 pb-24">
          <Reveal>
            <div className="text-center">
              <p className="text-xs uppercase tracking-widest text-primary">Capabilities</p>
              <h2 className="mt-2 font-display text-3xl font-semibold">
                An intelligence layer for your time
              </h2>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {FEATURES.map((item, idx) => (
              <Reveal key={item.title} delayMs={idx * 70}>
                <Feature icon={item.icon} title={item.title} desc={item.desc} />
              </Reveal>
            ))}
          </div>
        </section>

        {/* Step-by-step How it works */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-6 pb-24">
          <Reveal>
            <div className="text-center">
              <p className="text-xs uppercase tracking-widest text-primary">How it works</p>
              <h2 className="mt-2 font-display text-3xl font-semibold">
                From daily logs to personal evolution
              </h2>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, idx) => (
              <Reveal key={s.step} delayMs={idx * 90}>
                <div className="glass h-full rounded-2xl p-6 transition hover:border-primary/40">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 font-mono text-xs font-semibold text-primary">
                    {s.step}
                  </span>
                  <h3 className="mt-4 font-display text-lg font-semibold">{s.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{s.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Genuine Application Screenshots */}
        <section id="screenshots" className="mx-auto max-w-6xl scroll-mt-20 px-6 pb-24">
          <Reveal>
            <div className="text-center">
              <p className="text-xs uppercase tracking-widest text-primary">Inside the App</p>
              <h2 className="mt-2 font-display text-3xl font-semibold">
                Built for calm, deliberate focus
              </h2>
              <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
                Real screenshots from the FocusFlow AI workspace.
              </p>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {SCREENSHOTS.map((shot, idx) => (
              <Reveal key={shot.src} delayMs={idx * 90}>
                <figure className="glass overflow-hidden rounded-2xl border border-border/60 transition hover:-translate-y-1 hover:border-primary/40">
                  <div className="aspect-video w-full overflow-hidden bg-surface/60">
                    <img
                      src={shot.src}
                      alt={shot.alt}
                      width={1280}
                      height={720}
                      loading="lazy"
                      className="h-full w-full object-cover object-top"
                    />
                  </div>
                  <figcaption className="p-5">
                    <h3 className="font-display text-base font-semibold">{shot.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{shot.caption}</p>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Data & Privacy */}
        <section id="privacy" className="mx-auto max-w-5xl scroll-mt-20 px-6 pb-24">
          <Reveal>
            <div className="glass-strong rounded-3xl p-8 md:p-10">
              <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                <div className="max-w-xl space-y-3">
                  <p className="text-xs uppercase tracking-widest text-primary">
                    Privacy & Data Handling
                  </p>
                  <h2 className="font-display text-2xl font-semibold md:text-3xl">
                    Your productivity history belongs strictly to you
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    FocusFlow AI enforces database-level Row Level Security on every table, encrypts
                    emotional reflection notes on the server before storage, and never sells or
                    shares personal logs with third-party advertisers.
                  </p>
                </div>
                <ul className="space-y-3 text-sm">
                  <li className="flex items-start gap-2.5">
                    <Shield className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>Per-user Supabase RLS isolation across all tables</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>Server-encrypted journal reflections</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Download className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>One-click full JSON export & account deletion in Settings</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>Zero fake metrics or fabricated behavioral insights</span>
                  </li>
                </ul>
              </div>
            </div>
          </Reveal>
        </section>

        {/* Closing CTA */}
        <section className="mx-auto max-w-4xl px-6 pb-24 text-center">
          <Reveal>
            <div className="glass rounded-3xl border border-primary/25 p-10">
              <h2 className="font-display text-3xl font-semibold md:text-4xl">
                Ready to see what your hours add up to?
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-sm text-muted-foreground">
                Log your first activity in under 15 seconds and start building your baseline
                FocusFlow Score today.
              </p>
              <div className="mt-7">
                <Link
                  to="/auth"
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-primary px-7 py-3 text-sm font-medium text-primary-foreground shadow-glow transition hover:scale-[1.02]"
                >
                  Create your free workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-border/60 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-xs text-muted-foreground sm:flex-row">
          <p>Developed by Pranav M · FocusFlow AI</p>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setLegalDialog("privacy")}
              className="cursor-pointer transition-colors hover:text-foreground"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalDialog("terms")}
              className="cursor-pointer transition-colors hover:text-foreground"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setLegalDialog("contact")}
              className="cursor-pointer transition-colors hover:text-foreground"
            >
              Contact
            </button>
          </div>
        </div>
      </footer>

      <Dialog open={legalDialog !== null} onOpenChange={(open) => !open && setLegalDialog(null)}>
        <DialogContent>
          {legalDialog === "privacy" && (
            <>
              <DialogHeader>
                <DialogTitle>Privacy Policy</DialogTitle>
                <DialogDescription>
                  How FocusFlow AI handles your personal records
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  All activity logs, tasks, habits, goals, emotional reflections, and AI-generated
                  stories are stored in PostgreSQL with Supabase Row Level Security scoped strictly
                  to your authenticated user ID.
                </p>
                <p>
                  Emotional reflection notes are encrypted server-side before storage. When you use
                  AI features (Coach, DNA, Life Story, Timeline, Reports), only the minimum
                  aggregated summary or relevant entries are sent to the configured AI provider to
                  generate your response.
                </p>
                <p>
                  You can export your complete dataset as JSON or permanently delete your account
                  and all associated records at any time from Settings & Profile.
                </p>
              </div>
            </>
          )}
          {legalDialog === "terms" && (
            <>
              <DialogHeader>
                <DialogTitle>Terms of Service</DialogTitle>
                <DialogDescription>FocusFlow AI usage guidelines</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  FocusFlow AI is a personal productivity analytics and reflection tool. Insights,
                  scores, and AI coaching responses are informational and do not constitute medical,
                  psychological, or financial advice.
                </p>
                <p>
                  You retain ownership of all entries you log. By using the service, you agree not
                  to abuse automated endpoints or attempt unauthorized access to other accounts.
                </p>
              </div>
            </>
          )}
          {legalDialog === "contact" && (
            <>
              <DialogHeader>
                <DialogTitle>Contact & Support</DialogTitle>
                <DialogDescription>FocusFlow AI project details</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>FocusFlow AI is built and maintained by Pranav M.</p>
                <p>
                  For bug reports, feature feedback, or account inquiries, visit the project
                  repository at{" "}
                  <a
                    href="https://github.com/pranavmoff/FocusFlowAI"
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline"
                  >
                    github.com/pranavmoff/FocusFlowAI
                  </a>
                  .
                </p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" | "primary" }) {
  const cls =
    tone === "warn" ? "text-warning" : tone === "primary" ? "text-primary" : "text-foreground";
  return (
    <div className="glass min-h-[104px] rounded-2xl p-4 transition-colors hover:border-primary/30">
      <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`mt-2 font-display text-2xl font-semibold ${cls}`}>{value}</p>
    </div>
  );
}

function Feature({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="glass group h-full rounded-2xl p-6 transition duration-300 hover:-translate-y-1 hover:border-primary/40">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-primary shadow-glow transition-transform group-hover:scale-105">
        <Icon className="h-5 w-5 text-primary-foreground" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
    </div>
  );
}
