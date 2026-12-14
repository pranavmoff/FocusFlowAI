import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listTasks,
  createTask,
  toggleTask,
  toggleSubtask,
  deleteTask,
} from "@/lib/tasks.functions";
import { HoursMinutesInput, totalMinutes } from "@/components/HoursMinutesInput";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCount, formatDate, formatDateTime, formatDuration } from "@/lib/format";
import {
  Plus,
  Trash2,
  Clock,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({ meta: [{ title: "Tasks | FocusFlow AI" }] }),
  component: TasksPage,
});

function TasksPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listTasks);
  const createFn = useServerFn(createTask);
  const toggleFn = useServerFn(toggleTask);
  const subToggle = useServerFn(toggleSubtask);
  const delFn = useServerFn(deleteTask);
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: () => listFn({}) });

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [dueDate, setDueDate] = useState("");
  const [estHours, setEstHours] = useState(0);
  const [estMinutes, setEstMinutes] = useState(0);
  const [subs, setSubs] = useState<string[]>([""]);
  const [creating, setCreating] = useState(false);
  const [formErrors, setFormErrors] = useState<{ title?: string; est?: string }>({});
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [showCompleted, setShowCompleted] = useState(true);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    subtaskCount: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function refresh() {
    await qc.invalidateQueries();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    const est = totalMinutes(estHours, estMinutes);
    const nextErrs: { title?: string; est?: string } = {};
    if (!title.trim()) {
      nextErrs.title = "Enter a task title.";
    }
    if (est > 1440) {
      nextErrs.est = "Estimated time cannot exceed 24 hours.";
    }
    setFormErrors(nextErrs);

    if (nextErrs.title) {
      titleInputRef.current?.focus();
      return;
    }
    if (nextErrs.est) {
      return;
    }
    setCreating(true);
    try {
      await createFn({
        data: {
          title: title.trim(),
          description: description.trim() || null,
          priority,
          due_date: dueDate || null,
          estimated_minutes: est > 0 ? est : null,
          subtasks: subs.map((s) => s.trim()).filter(Boolean),
        },
      });
      toast.success("Task created");
      setOpen(false);
      setTitle("");
      setDescription("");
      setDueDate("");
      setSubs([""]);
      setPriority("medium");
      setEstHours(0);
      setEstMinutes(0);
      setFormErrors({});
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to create task");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleTask(task: any, completed: boolean) {
    if (busyTaskId === task.id) return;
    setBusyTaskId(task.id);
    try {
      await toggleFn({ data: { id: task.id, completed } });
      await refresh();
      if (completed) {
        toast.success("Task moved to Completed", {
          action: {
            label: "Undo",
            onClick: () => {
              toggleFn({ data: { id: task.id, completed: false } })
                .then(() => refresh())
                .catch(() => toast.error("Could not restore task"));
            },
          },
        });
      } else {
        toast.success("Task restored to active");
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not update task");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleToggleSubtask(sid: string, completed: boolean) {
    try {
      await subToggle({ data: { id: sid, completed } });
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not update subtask");
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await delFn({ data: { id: pendingDelete.id } });
      toast.success("Task permanently deleted");
      setPendingDelete(null);
      await refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not delete task");
    } finally {
      setDeleting(false);
    }
  }

  const items = useMemo(() => tasks.data?.items ?? [], [tasks.data?.items]);
  const active = useMemo(() => items.filter((t: any) => !t.completed), [items]);
  const done = useMemo(
    () =>
      items
        .filter((t: any) => t.completed)
        .sort((a: any, b: any) => {
          const at = a.completed_at ? new Date(a.completed_at).getTime() : 0;
          const bt = b.completed_at ? new Date(b.completed_at).getTime() : 0;
          return bt - at;
        }),
    [items],
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-24">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Plan & execute</p>
          <h1 className="font-display text-3xl font-semibold">Tasks</h1>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded-full bg-gradient-primary px-4 py-2 text-xs font-medium text-primary-foreground"
        >
          <Plus className="h-3.5 w-3.5" /> New task
        </button>
      </div>

      {tasks.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs uppercase tracking-widest text-muted-foreground">
            Active ({active.length})
          </h2>
        </div>
        {active.length === 0 && !tasks.isLoading && (
          <p className="glass rounded-2xl p-6 text-center text-sm text-muted-foreground">
            {done.length > 0
              ? "All caught up. Restore a completed task below or create a new one."
              : "No active tasks. Create one to get started."}
          </p>
        )}
        {active.map((t: any) => (
          <TaskCard
            key={t.id}
            task={t}
            busy={busyTaskId === t.id}
            onToggle={(completed: boolean) => handleToggleTask(t, completed)}
            onSub={handleToggleSubtask}
            onDelete={() =>
              setPendingDelete({
                id: t.id,
                title: t.title,
                subtaskCount: t.subtasks?.length ?? 0,
              })
            }
          />
        ))}
      </section>

      {/* Dedicated Completed Tasks section */}
      <section className="glass space-y-3 rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            aria-expanded={showCompleted}
            onClick={() => setShowCompleted((s) => !s)}
            className="flex items-center gap-2 text-left"
          >
            <CheckCircle2 className="h-4 w-4 text-success" />
            <h2 className="font-display text-base font-semibold">Completed</h2>
            <span className="rounded-full bg-surface/80 px-2.5 py-0.5 text-xs text-muted-foreground">
              {formatCount(done.length, "task")}
            </span>
            {showCompleted ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
        </div>

        {showCompleted && (
          <div className="space-y-2">
            {done.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Completed tasks appear here so you can review, restore, or permanently delete them.
              </p>
            ) : (
              done.map((t: any) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  busy={busyTaskId === t.id}
                  onToggle={(completed: boolean) => handleToggleTask(t, completed)}
                  onSub={handleToggleSubtask}
                  onDelete={() =>
                    setPendingDelete({
                      id: t.id,
                      title: t.title,
                      subtaskCount: t.subtasks?.length ?? 0,
                    })
                  }
                />
              ))
            )}
          </div>
        )}
      </section>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!creating && !nextOpen) {
            setOpen(false);
            setFormErrors({});
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-lg">New task</DialogTitle>
            <DialogDescription className="sr-only">
              Create a new task with optional priority, due date, time estimate, and subtasks.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} noValidate className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="new-task-title"
                className="text-xs uppercase tracking-widest text-muted-foreground"
              >
                Title
              </label>
              <input
                id="new-task-title"
                name="title"
                ref={titleInputRef}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formErrors.title) setFormErrors((f) => ({ ...f, title: undefined }));
                }}
                placeholder="Task title"
                aria-invalid={Boolean(formErrors.title)}
                aria-describedby={formErrors.title ? "task-title-err" : undefined}
                maxLength={200}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary aria-[invalid=true]:border-destructive"
              />
              {formErrors.title && (
                <p
                  id="task-title-err"
                  role="alert"
                  className="mt-1 flex items-center gap-1 text-xs text-destructive"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {formErrors.title}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <label
                htmlFor="new-task-description"
                className="text-xs uppercase tracking-widest text-muted-foreground"
              >
                Description (optional)
              </label>
              <textarea
                id="new-task-description"
                name="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description (optional)"
                maxLength={1000}
                className="h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="new-task-priority"
                  className="text-xs uppercase tracking-widest text-muted-foreground"
                >
                  Priority
                </label>
                <select
                  id="new-task-priority"
                  name="priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="low">Low priority</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-task-due"
                  className="text-xs uppercase tracking-widest text-muted-foreground"
                >
                  Due date
                </label>
                <input
                  id="new-task-due"
                  name="due_date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-xs uppercase tracking-widest text-muted-foreground">
                Estimated time (optional)
              </legend>
              <HoursMinutesInput
                hours={estHours}
                minutes={estMinutes}
                hoursName="estimated_hours"
                minutesName="estimated_minutes"
                onChange={({ hours: h, minutes: m }) => {
                  setEstHours(h);
                  setEstMinutes(m);
                  if (formErrors.est) setFormErrors((f) => ({ ...f, est: undefined }));
                }}
              />
              {formErrors.est && (
                <p role="alert" className="mt-1 flex items-center gap-1 text-xs text-destructive">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {formErrors.est}
                </p>
              )}
            </fieldset>
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Subtasks</p>
              {subs.map((s, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    id={`new-task-subtask-${i}`}
                    name={`subtask_${i}`}
                    aria-label={`Subtask ${i + 1}`}
                    value={s}
                    onChange={(e) =>
                      setSubs((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={`Subtask ${i + 1}`}
                    maxLength={160}
                    className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
                  />
                  {subs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSubs((arr) => arr.filter((_, j) => j !== i))}
                      aria-label={`Remove subtask ${i + 1}`}
                      className="rounded-xl border border-border px-3 text-sm"
                    >
                      −
                    </button>
                  )}
                </div>
              ))}
              {subs.length < 20 && (
                <button
                  type="button"
                  onClick={() => setSubs((arr) => [...arr, ""])}
                  className="text-xs text-primary"
                >
                  + Add subtask
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-primary py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {creating ? "Creating…" : "Create"}
            </button>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(isOpen) => !isOpen && !deleting && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete task?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{pendingDelete?.title}&rdquo;
              {pendingDelete && pendingDelete.subtaskCount > 0
                ? ` and its ${formatCount(pendingDelete.subtaskCount, "subtask")}`
                : ""}
              . This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TaskCard({ task, busy, onToggle, onSub, onDelete }: any) {
  const priColor =
    task.priority === "high"
      ? "text-red-400"
      : task.priority === "medium"
        ? "text-yellow-400"
        : "text-emerald-400";
  return (
    <div
      className={`glass rounded-2xl p-4 ${task.completed ? "border-border/40 bg-surface/35" : ""}`}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={task.completed}
          disabled={busy}
          aria-label={task.completed ? `Restore ${task.title}` : `Complete ${task.title}`}
          onChange={(e) => onToggle(e.target.checked)}
          className="mt-1 h-5 w-5 accent-primary"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p
              className={`font-medium ${task.completed ? "text-muted-foreground line-through" : ""}`}
            >
              {task.title}
            </p>
            <span className={`text-[10px] uppercase tracking-widest ${priColor}`}>
              {task.priority}
            </span>
          </div>
          {task.description && (
            <p className="mt-1 text-xs text-muted-foreground">{task.description}</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {task.due_date && <span>Due {formatDate(task.due_date)}</span>}
            {task.estimated_minutes ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {formatDuration(task.estimated_minutes)}
              </span>
            ) : null}
            {task.completed && task.completed_at && (
              <span>Completed {formatDateTime(task.completed_at)}</span>
            )}
          </div>
          {task.subtasks.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface/60">
                <div
                  className="h-full bg-gradient-primary"
                  style={{ width: `${task.progress}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">{task.progress}% complete</p>
              {task.subtasks.map((s: any) => (
                <label key={s.id} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={s.completed}
                    onChange={(e) => onSub(s.id, e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className={s.completed ? "text-muted-foreground line-through" : ""}>
                    {s.title}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {task.completed && (
            <button
              type="button"
              onClick={() => onToggle(false)}
              disabled={busy}
              aria-label={`Restore ${task.title}`}
              className="inline-flex items-center gap-1 rounded-full border border-border/70 px-2.5 py-1 text-xs text-foreground transition hover:bg-surface disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" /> Restore
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
            className="rounded-lg p-1.5 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
