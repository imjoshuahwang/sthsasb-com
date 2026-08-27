"use client";

import { useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { format, isToday, isTomorrow } from "date-fns";
import { Check, Clock, Plus, Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/shell/empty-state";
import { completeTaskAction, createTaskAction } from "@/app/admin/ops-actions";
import { bestScore } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { AsbTask } from "@/lib/types";

interface Person { email: string; name: string; hint: string }

export function TasksBoard({
  tasks,
  people,
  opportunities,
}: {
  tasks: AsbTask[];
  people: Person[];
  opportunities: { id: string; title: string; startsAt: string }[];
}) {
  const params = useSearchParams();
  // Deep link from ⌘K (?new=1) — initial state rather than an effect.
  const [creating, setCreating] = useState(() => params.get("new") === "1");
  const [showDone, setShowDone] = useState(false);

  const visible = tasks.filter((t) => (showDone ? true : t.status !== "done"));
  const byDay = useMemo(() => {
    const map = new Map<string, AsbTask[]>();
    for (const t of visible) {
      const list = map.get(t.dueOn) ?? [];
      list.push(t);
      map.set(t.dueOn, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visible]);

  const nameByEmail = new Map(people.map((p) => [p.email, p.name]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus className="size-3.5" /> Delegate a task
        </Button>
        <button
          type="button"
          onClick={() => setShowDone((s) => !s)}
          className="rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
        >
          {showDone ? "Hide finished" : "Show finished"}
        </button>
        <p className="text-xs text-muted-foreground">
          {tasks.filter((t) => t.status === "offered").length} waiting on an answer ·{" "}
          {tasks.filter((t) => t.status === "unassigned").length} nobody assigned
        </p>
      </div>

      {byDay.length === 0 ? (
        <EmptyState
          title="Nothing on the plan."
          hint="Write down what needs doing on a given day and hand pieces of it out. Students see theirs the moment you save."
          action={<Button size="sm" onClick={() => setCreating(true)}>Delegate a task</Button>}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {byDay.map(([day, dayTasks]) => (
            <section key={day} className="flex flex-col gap-1.5">
              <h2 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                {dayLabel(day)}
              </h2>
              {dayTasks.map((t) => (
                <TaskRow key={t.id} task={t} nameByEmail={nameByEmail} />
              ))}
            </section>
          ))}
        </div>
      )}

      <CreateTaskDialog
        open={creating}
        onOpenChange={setCreating}
        people={people}
        opportunities={opportunities}
      />
    </div>
  );
}

function dayLabel(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  if (isToday(d)) return `Today · ${format(d, "EEEE, MMM d")}`;
  if (isTomorrow(d)) return `Tomorrow · ${format(d, "EEEE, MMM d")}`;
  return format(d, "EEEE, MMM d");
}

const STATUS_TONE: Record<AsbTask["status"], string> = {
  unassigned: "bg-[#fffbeb] text-[#b45309] ring-[#fde68a]",
  offered: "bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]",
  accepted: "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]",
  declined: "bg-muted text-muted-foreground ring-border",
  done: "bg-muted text-muted-foreground ring-border",
};
const STATUS_LABEL: Record<AsbTask["status"], string> = {
  unassigned: "Nobody assigned",
  offered: "Waiting on an answer",
  accepted: "Accepted",
  declined: "Everyone passed",
  done: "Done",
};

function TaskRow({ task, nameByEmail }: { task: AsbTask; nameByEmail: Map<string, string> }) {
  const [pending, startTransition] = useTransition();

  function toggleDone() {
    startTransition(async () => {
      const res = await completeTaskAction(task.id, task.status !== "done");
      if (!res.ok) toast.error(res.error);
    });
  }

  return (
    <div className={cn("flex flex-wrap items-start gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border", pending && "opacity-60")}>
      <button
        type="button"
        onClick={toggleDone}
        disabled={pending}
        aria-label={task.status === "done" ? "Mark not done" : "Mark done"}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md ring-1 transition-colors",
          task.status === "done" ? "bg-foreground text-background ring-foreground" : "text-transparent ring-border hover:bg-muted",
        )}
      >
        <Check className="size-3.5" />
      </button>

      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium text-foreground", task.status === "done" && "line-through opacity-60")}>
          {task.title}
        </p>
        {task.detail && <p className="mt-0.5 text-xs text-muted-foreground">{task.detail}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {task.assigneeEmails.length === 0 ? (
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <UserPlus className="size-3" /> unassigned
            </span>
          ) : (
            task.assigneeEmails.map((email) => {
              const accepted = task.acceptedBy.includes(email);
              const declined = task.declinedBy.includes(email);
              return (
                <span
                  key={email}
                  className={cn(
                    "flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ring-1 ring-inset",
                    accepted
                      ? "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]"
                      : declined
                        ? "bg-muted text-muted-foreground line-through ring-border"
                        : "text-muted-foreground ring-border",
                  )}
                >
                  {accepted ? <Check className="size-3" /> : declined ? <X className="size-3" /> : <Clock className="size-3" />}
                  {nameByEmail.get(email) ?? email}
                </span>
              );
            })
          )}
        </div>
      </div>

      <span
        className={cn(
          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
          STATUS_TONE[task.status],
        )}
      >
        {STATUS_LABEL[task.status]}
      </span>
    </div>
  );
}

function CreateTaskDialog({
  open,
  onOpenChange,
  people,
  opportunities,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  people: Person[];
  opportunities: { id: string; title: string; startsAt: string }[];
}) {
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [dueOn, setDueOn] = useState(new Date().toISOString().slice(0, 10));
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [linked, setLinked] = useState<string>("");
  const [pending, startTransition] = useTransition();

  const matches = useMemo(() => {
    if (!query.trim()) return people.slice(0, 8);
    return people
      .map((p) => ({ p, score: bestScore([p.name, p.email, p.hint], query.trim()) }))
      .filter((x) => x.score > 0.45)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((x) => x.p);
  }, [people, query]);

  function submit() {
    startTransition(async () => {
      const res = await createTaskAction({
        title, detail, dueOn, assigneeEmails: picked,
        opportunityId: linked || null,
      });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(picked.length ? `Sent to ${picked.length} student${picked.length === 1 ? "" : "s"}.` : "Saved — nobody assigned yet.");
      setTitle(""); setDetail(""); setPicked([]); setQuery(""); setLinked("");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Delegate a task</DialogTitle>
          <DialogDescription>
            Whoever you name sees it on their dashboard and either accepts or passes. You find out before
            the day, not during it.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto pr-1">
          <div className="grid gap-1.5">
            <Label htmlFor="task-title">What needs doing</Label>
            <Input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hang Club Rush signage" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="task-detail">Details</Label>
            <Textarea
              id="task-detail"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Six posters: quad entrance, 800 wing, gym breezeway, front office, cafeteria, library."
              rows={2}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="task-due">Day</Label>
              <Input id="task-due" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-link">For which event (optional)</Label>
              <select
                id="task-link"
                value={linked}
                onChange={(e) => setLinked(e.target.value)}
                className="h-9 rounded-md bg-background px-2 text-sm text-foreground ring-1 ring-input"
              >
                <option value="">—</option>
                {opportunities.slice(0, 30).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title} · {format(new Date(o.startsAt), "MMM d")}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Who</Label>
            {picked.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {picked.map((email) => (
                  <button
                    key={email}
                    type="button"
                    onClick={() => setPicked((p) => p.filter((x) => x !== email))}
                    className="flex items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-[11px] text-background"
                  >
                    {people.find((p) => p.email === email)?.name ?? email}
                    <X className="size-3" />
                  </button>
                ))}
              </div>
            )}
            <label className="flex h-8 items-center gap-2 rounded-lg px-2.5 ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search — try “juniors”, “officers”, or a name"
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
            <div className="flex max-h-40 flex-col overflow-y-auto rounded-lg ring-1 ring-border">
              {matches.map((p) => (
                <button
                  key={p.email}
                  type="button"
                  onClick={() => setPicked((prev) => (prev.includes(p.email) ? prev : [...prev, p.email]))}
                  className="flex items-center gap-2 border-b border-border px-2.5 py-1.5 text-left text-sm last:border-b-0 hover:bg-muted"
                >
                  <span className="min-w-0 flex-1 truncate text-foreground">{p.name}</span>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{p.hint}</span>
                </button>
              ))}
              {matches.length === 0 && <p className="px-2.5 py-3 text-sm text-muted-foreground">Nobody matches that.</p>}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending || title.trim().length < 2}>
            {pending ? "Saving…" : picked.length ? `Send to ${picked.length}` : "Save unassigned"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
