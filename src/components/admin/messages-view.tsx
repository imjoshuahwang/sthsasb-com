"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ArrowUp, Plus, Sparkles, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/shell/empty-state";
import { postMessageAction } from "@/components/student/actions";
import { createGroupAction } from "@/app/admin/ops-actions";
import { bestScore } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { Message, MessageGroup } from "@/lib/types";
import type { Suggestion } from "@/lib/gatsby/replies";

interface GroupSummary {
  id: string;
  name: string;
  kind: MessageGroup["kind"];
  memberCount: number;
  lastBody: string | null;
  lastAt: string;
}

const KIND_LABEL: Record<MessageGroup["kind"], string> = {
  class: "Class",
  club: "Club",
  committee: "Committee",
  dm: "Direct",
};

export function MessagesView({
  me,
  groups,
  selectedId,
  members,
  messages,
  suggestions,
  people,
}: {
  me: { email: string; name: string };
  groups: GroupSummary[];
  selectedId: string | null;
  members: { email: string; name: string }[];
  messages: Message[];
  suggestions: Suggestion[];
  people: { email: string; name: string; hint: string }[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [body, setBody] = useState("");
  // Deep link from ⌘K (?new=1). Initial state, not an effect — the param is
  // readable on the first render, so an effect would just re-render for nothing.
  const [creating, setCreating] = useState(() => params.get("new") === "1");
  const [pending, startTransition] = useTransition();

  const selected = groups.find((g) => g.id === selectedId) ?? null;

  function send(text: string, viaSuggestion = false) {
    if (!selectedId || !text.trim()) return;
    startTransition(async () => {
      const res = await postMessageAction(selectedId, text);
      if (!res.ok) { toast.error(res.error); return; }
      setBody("");
      if (viaSuggestion) toast.success("Sent.");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      {/* Threads */}
      <aside className="flex flex-col gap-2">
        <Button size="sm" variant="outline" onClick={() => setCreating(true)} className="justify-start">
          <Plus className="size-3.5" /> New group
        </Button>
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          {groups.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No threads yet.</p>
          ) : (
            groups.map((g) => (
              <Link
                key={g.id}
                href={`/admin/messages?group=${g.id}`}
                className={cn(
                  "flex flex-col gap-0.5 border-b border-border px-3 py-2.5 transition-colors last:border-b-0",
                  g.id === selectedId ? "bg-foreground/[0.06]" : "hover:bg-muted/50",
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{g.name}</span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                    {KIND_LABEL[g.kind]}
                  </span>
                </span>
                <span className="truncate text-xs text-muted-foreground">{g.lastBody ?? "No messages yet"}</span>
              </Link>
            ))
          )}
        </div>
      </aside>

      {/* Thread */}
      {selected ? (
        <div className="flex min-h-[520px] flex-col overflow-hidden rounded-xl bg-card ring-1 ring-border">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium tracking-tight text-foreground">{selected.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {members.map((m) => m.name).join(", ")}
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] text-muted-foreground">
              <Users className="size-3" /> {selected.memberCount}
            </span>
          </div>

          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <p className="my-auto text-center text-sm text-muted-foreground">
                Nothing here yet. Say the thing you&apos;d otherwise text them.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.authorEmail === me.email;
                return (
                  <div key={m.id} className={cn("flex flex-col gap-0.5", mine && "items-end")}>
                    <span className="px-1 text-[11px] text-muted-foreground">
                      {mine ? "You" : m.authorName} · {format(new Date(m.createdAt), "MMM d, h:mm a")}
                    </span>
                    <span
                      className={cn(
                        "max-w-[80%] rounded-2xl px-3 py-2 text-sm",
                        mine ? "bg-foreground text-background" : "bg-muted text-foreground",
                      )}
                    >
                      {m.body}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Gatsby's suggested replies — deterministic, no model call, so they
              are always there and never eat the daily cap. */}
          {suggestions.length > 0 && messages.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-4 py-2">
              <Sparkles className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="mr-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Gatsby suggests
              </span>
              {suggestions.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  disabled={pending}
                  onClick={() => setBody(s.text)}
                  title={s.text}
                  className="rounded-full px-2.5 py-1 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => { e.preventDefault(); send(body); }}
            className="flex items-end gap-2 border-t border-border p-3"
          >
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(body); } }}
              rows={2}
              placeholder="Write a message…"
              className="min-h-0 w-full resize-none rounded-lg bg-background px-3 py-2 text-sm text-foreground outline-none ring-1 ring-border focus:ring-2 focus:ring-foreground/70"
            />
            <button
              type="submit"
              disabled={pending || !body.trim()}
              aria-label="Send"
              className="mb-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-background transition-opacity disabled:opacity-30"
            >
              <ArrowUp className="size-4" />
            </button>
          </form>
        </div>
      ) : (
        <EmptyState title="No thread selected." hint="Create a group to get started." />
      )}

      <NewGroupDialog open={creating} onOpenChange={setCreating} people={people} />
    </div>
  );
}

function NewGroupDialog({
  open,
  onOpenChange,
  people,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  people: { email: string; name: string; hint: string }[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<MessageGroup["kind"]>("committee");
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  const matches = query.trim()
    ? people.filter((p) => bestScore([p.name, p.email, p.hint], query.trim()) > 0.45).slice(0, 8)
    : people.slice(0, 8);

  function submit() {
    startTransition(async () => {
      const res = await createGroupAction(name, kind, picked);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`“${res.data.name}” created.`);
      setName(""); setPicked([]); setQuery("");
      onOpenChange(false);
      router.push(`/admin/messages?group=${res.data.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New group</DialogTitle>
          <DialogDescription>
            You&apos;re added automatically. Everyone else you pick can see the whole thread.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="group-name">Name</Label>
            <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Homecoming Committee" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="group-kind">Kind</Label>
            <select
              id="group-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as MessageGroup["kind"])}
              className="h-9 rounded-md bg-background px-2 text-sm text-foreground ring-1 ring-input"
            >
              <option value="committee">Committee</option>
              <option value="class">Class</option>
              <option value="club">Club</option>
              <option value="dm">Direct</option>
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label>Members</Label>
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
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search students" className="h-8" />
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
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending || name.trim().length < 2 || picked.length === 0}>
            {pending ? "Creating…" : "Create group"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
