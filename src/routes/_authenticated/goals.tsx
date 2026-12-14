import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { listGoals, createGoal, deleteGoal, restoreGoal } from "@/lib/goals.functions";
import { CATEGORY_META, type Category } from "@/lib/scoring";
import { Target, Plus, X, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { HoursMinutesInput, totalMinutes } from "@/components/HoursMinutesInput";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatDuration } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/goals")({
  head: () => ({ meta: [{ title: "Goals | FocusFlow AI" }] }),
  component: GoalsPage,
});

function GoalsPage() {
  const list = useServerFn(listGoals);
  const create = useServerFn(createGoal);
  const remove = useServerFn(deleteGoal);
  const restore = useServerFn(restoreGoal);
  const qc = useQueryClient();

  const goalsQ = useQuery({ queryKey: ["goals"], queryFn: () => list({}) });

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [activityName, setActivityName] = useState("");
  const [category, setCategory] = useState<Category | "">("learning");
  const [hours, setHours] = useState(1);
  const [mins, setMins] = useState(0);
  const [period, setPeriod] = useState<"daily" | "weekly">("daily");
  const [errors, setErrors] = useState<{ title?: string; target?: string }>({});
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);

  const titleRef = useRef<HTMLInputElement>(null);

  const createM = useMutation({
    mutationFn: (input: any) => create({ data: input }),
    onSuccess: () => {
      toast.success("Goal created");
      qc.invalidateQueries();
      setOpen(false);
      setTitle("");
      setActivityName("");
      setHours(1);
      setMins(0);
      setErrors({});
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not create goal"),
  });

  const deleteM = useMutation({
    mutationFn: (goal: { id: string; title: string }) => remove({ data: { id: goal.id } }),
    onSuccess: (_res, goal) => {
      qc.invalidateQueries();
      setPendingDelete(null);
      toast.success(`Removed goal "${goal.title}"`, {
        action: {
          label: "Undo",
          onClick: () => {
            restore({ data: { id: goal.id } })
              .then(() => {
                qc.invalidateQueries();
                toast.success(`Restored "${goal.title}"`);
              })
              .catch(() => toast.error("Could not restore goal"));
          },
        },
      });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not remove goal"),
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (createM.isPending) return;

    const target = totalMinutes(hours, mins);
    const nextErrs: { title?: string; target?: string } = {};
    if (!title.trim()) {
      nextErrs.title = "Enter a goal title.";
    }
    if (target < 5 || target > 1440) {
      nextErrs.target = "Target time must be between 5 minutes and 24 hours.";
    }
    setErrors(nextErrs);

    if (nextErrs.title) {
      titleRef.current?.focus();
      return;
    }
    if (nextErrs.target) {
      return;
    }

    createM.mutate({
      title: title.trim(),
      category: category || null,
      activity_name: activityName.trim() || null,
      target_minutes: target,
      period,
    });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Goals</p>
          <h1 className="font-display text-3xl font-semibold">What you&apos;re chasing</h1>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-glow"
        >
          <Plus className="h-4 w-4" /> New goal
        </button>
      </div>

      {open && (
        <form onSubmit={handleCreate} noValidate className="glass-strong rounded-3xl p-5">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-muted-foreground">
                  Title
                </span>
                <input
                  ref={titleRef}
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  placeholder="e.g. Solve 10 LeetCode problems"
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? "goal-title-err" : undefined}
                  className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary aria-[invalid=true]:border-destructive"
                />
              </label>
              {errors.title && (
                <p
                  id="goal-title-err"
                  className="mt-1 flex items-center gap-1 text-xs text-destructive"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {errors.title}
                </p>
              )}
            </div>
            <Input
              label="Specific activity (optional)"
              value={activityName}
              onChange={setActivityName}
              placeholder="e.g. LeetCode — only this activity counts"
            />
            <Select
              label="Category"
              value={category}
              onChange={(v) => setCategory(v as Category)}
              options={
                [["", "Any"], ...Object.entries(CATEGORY_META).map(([k, v]) => [k, v.label])] as [
                  string,
                  string,
                ][]
              }
            />
            <div>
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-muted-foreground">
                Target time
              </span>
              <HoursMinutesInput
                hours={hours}
                minutes={mins}
                onChange={(v) => {
                  setHours(v.hours);
                  setMins(v.minutes);
                  if (errors.target) setErrors((prev) => ({ ...prev, target: undefined }));
                }}
              />
              {errors.target && (
                <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {errors.target}
                </p>
              )}
            </div>
            <Select
              label="Period"
              value={period}
              onChange={(v) => setPeriod(v as any)}
              options={[
                ["daily", "Daily"],
                ["weekly", "Weekly"],
              ]}
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Progress is tracked by activity name. By default the goal{" "}
            <span className="font-medium">title</span> is matched against logged activities (e.g. a
            goal titled &ldquo;Read Book&rdquo; advances when you log &ldquo;Read Book&rdquo;). Use{" "}
            <span className="font-medium">Specific activity</span> to override the match (e.g. title
            &ldquo;Solve 10 LeetCode Problems&rdquo;, specific activity &ldquo;LeetCode&rdquo;).
          </p>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="submit"
              disabled={createM.isPending}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {createM.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create goal"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setErrors({});
              }}
              className="rounded-full border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {goalsQ.isLoading && (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-surface/50" />
          ))}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {(goalsQ.data?.goals ?? []).map((g: any) => {
          const completed = g.pct >= 100;
          return (
            <div
              key={g.id}
              className={`glass rounded-2xl p-5 ${completed ? "border-success/40 bg-success/5" : ""}`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Target className="h-3.5 w-3.5 text-primary" />
                    <span>{g.period}</span>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                      matches: {g.activity_name ?? g.title}
                    </span>
                    {g.category ? (
                      <span className="opacity-70">
                        · {CATEGORY_META[g.category as Category].label}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="font-display text-lg">{g.title}</p>
                    {completed && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
                        <CheckCircle2 className="h-3 w-3" /> Completed
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDelete({ id: g.id, title: g.title })}
                  aria-label={`Remove goal ${g.title}`}
                  className="rounded-lg p-1 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <p className="text-sm">
                  {formatDuration(g.achieved_minutes)}
                  <span className="text-muted-foreground">
                    {" "}
                    / {formatDuration(g.target_minutes)}
                  </span>
                </p>
                <p className={`font-display text-lg ${completed ? "text-success" : ""}`}>
                  {g.pct}%
                </p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-gradient-primary transition-all"
                  style={{ width: `${g.pct}%` }}
                />
              </div>
            </div>
          );
        })}
        {!goalsQ.isLoading && (goalsQ.data?.goals ?? []).length === 0 && (
          <div className="glass rounded-2xl p-8 text-center md:col-span-2">
            <Target className="mx-auto h-8 w-8 text-primary" />
            <p className="mt-3 font-display text-base">No active goals yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Set a daily or weekly time target and Watch progress update automatically as you log
              matching activities.
            </p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gradient-primary px-4 py-2 text-xs font-medium text-primary-foreground"
            >
              <Plus className="h-3.5 w-3.5" /> Create your first goal
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(isOpen) => !isOpen && setPendingDelete(null)}
        title="Remove goal?"
        description={`Remove "${pendingDelete?.title ?? ""}" from your active goals? You can undo right after removing.`}
        confirmLabel="Remove goal"
        busy={deleteM.isPending}
        onConfirm={() => {
          if (pendingDelete) deleteM.mutate(pendingDelete);
        }}
      />
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary"
      />
    </label>
  );
}
function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-border bg-surface/60 px-3 py-2 text-sm outline-none focus:border-primary"
      >
        {options.map(([v, l]: [string, string]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
