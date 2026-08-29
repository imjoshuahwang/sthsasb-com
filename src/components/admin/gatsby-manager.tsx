"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ExternalLink, MessageCircle, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { AsbMessage, AsbTask, MessageChannel, PaperworkItem, TaskStage } from "@/lib/types";
import { createGatsbyPaperwork, createGatsbyTask, moveGatsbyPaperwork, moveGatsbyTask, sendGatsbyMessage } from "@/app/admin/gatsby/actions";

const stages: { id: TaskStage; label: string }[] = [
  { id: "backlog", label: "Backlog" }, { id: "in_progress", label: "In Progress" },
  { id: "review", label: "Review" }, { id: "completed", label: "Completed" },
];

function taskForNextStage(task: AsbTask) {
  return stages[Math.min(stages.findIndex((stage) => stage.id === task.stage) + 1, stages.length - 1)].id;
}

export function GatsbyManager({
  tasks,
  messages,
  paperwork,
  driveUrl,
  driveUrlMisconfigured = false,
  advisorName = "Advisor",
}: {
  tasks: AsbTask[];
  messages: AsbMessage[];
  paperwork: PaperworkItem[];
  driveUrl: string;
  driveUrlMisconfigured?: boolean;
  advisorName?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [channel, setChannel] = useState<MessageChannel>("mr-pham");
  const [body, setBody] = useState("");
  // The "mr-pham" id is the stored channel key (see MessageChannel in
  // lib/types) — only the label shown to staff is session-aware, so it
  // reflects whoever is actually the primary admin instead of assuming Pham.
  const channels: { id: MessageChannel; label: string }[] = useMemo(
    () => [
      { id: "mr-pham", label: advisorName },
      { id: "homecoming", label: "Homecoming" },
      { id: "rallies", label: "Rallies" },
      { id: "fundraisers", label: "Fundraisers" },
    ],
    [advisorName],
  );
  const [taskTitle, setTaskTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const [paperworkTitle, setPaperworkTitle] = useState("");
  const channelMessages = useMemo(() => messages.filter((message) => message.channel === channel), [messages, channel]);

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, success: string) => startTransition(async () => {
    const result = await action();
    if (!result.ok) {
      toast.error(result.error ?? "Action failed.");
      return;
    }
    toast.success(success);
    router.refresh();
  });

  return (
    <div className="min-w-0 space-y-6 pb-4">
      <Card className="border-border bg-card shadow-sm">
        <CardContent className="flex min-w-0 flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-2xl font-semibold tracking-tight">ASB everything manager</h2>
            <p className="mt-1 text-sm text-muted-foreground">Plan events, direct the team, and keep the work moving.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button nativeButton={false} render={<Link href="/admin" />}><Plus /> Schedule event</Button>
            <Button variant="outline" nativeButton={false} render={<Link href="/admin/hours" />}>Log hours</Button>
            <Button variant="outline" nativeButton={false} render={<a href={driveUrl} target="_blank" rel="noreferrer" />}><ExternalLink /> STHS Drive</Button>
            {driveUrlMisconfigured && (
              <Tooltip>
                <TooltipTrigger
                  aria-label="STHS Drive link is not configured"
                  className="inline-flex items-center justify-center rounded-full p-1.5 text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                >
                  <AlertTriangle className="size-4" />
                </TooltipTrigger>
                <TooltipContent>
                  STHS_GOOGLE_DRIVE_URL isn&apos;t set — this links to the generic Drive homepage, not the ASB folder.
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h3 className="font-semibold">Project board</h3><p className="text-sm text-muted-foreground">Event prep, from idea to done.</p></div>
            <div className="flex flex-wrap gap-2">
              <Input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Add a task" className="h-8 min-w-0 flex-1 sm:w-40 sm:flex-none" />
              <Input value={assignee} onChange={(event) => setAssignee(event.target.value)} placeholder="Assign to" className="h-8 min-w-0 flex-1 sm:w-32 sm:flex-none" />
              <Button size="sm" disabled={pending || !taskTitle.trim()} onClick={() => run(async () => {
                const result = await createGatsbyTask({ title: taskTitle, assignee }); if (result.ok) { setTaskTitle(""); setAssignee(""); } return result;
              }, "Task assigned.")}>Add</Button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
            {stages.map((stage) => (
              <div key={stage.id} className="min-h-44 rounded-lg bg-muted/55 p-3">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{stage.label}</h4>
                <div className="space-y-2">
                  {tasks.filter((task) => task.stage === stage.id).map((task) => (
                    <article key={task.id} className="rounded-md border border-border bg-background p-3 shadow-xs">
                      <p className="text-sm font-medium">{task.title}</p>
                      {(task.event || task.assignee) && <p className="mt-1 text-xs text-muted-foreground">{[task.event, task.assignee].filter(Boolean).join(" · ")}</p>}
                      {task.stage !== "completed" && <button type="button" disabled={pending} onClick={() => run(() => moveGatsbyTask(task.id, taskForNextStage(task)), "Task moved.")} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Move forward <span aria-hidden>→</span></button>}
                      {task.stage === "completed" && <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><Check className="size-3" /> Done</span>}
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="flex min-h-96 min-w-0 flex-col rounded-xl border border-border bg-card shadow-sm">
          <div className="border-b border-border p-4"><div className="flex items-center gap-2"><MessageCircle className="size-4 text-primary" /><h3 className="font-semibold">Messages</h3></div>
            <div className="mt-3 flex gap-1 overflow-x-auto">{channels.map((item) => <button type="button" key={item.id} onClick={() => setChannel(item.id)} className={`rounded-md px-2 py-1 text-xs font-medium ${channel === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{item.label}</button>)}</div>
          </div>
          <div className="flex-1 space-y-3 p-4">{channelMessages.length === 0 ? <p className="text-sm text-muted-foreground">Start this conversation.</p> : channelMessages.map((message) => <div key={message.id} className="rounded-lg bg-muted/60 p-3"><p className="text-sm">{message.body}</p><p className="mt-1 text-xs text-muted-foreground">{message.author}</p></div>)}</div>
          <div className="border-t border-border p-3"><div className="flex gap-2"><Input value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && body.trim()) run(async () => { const result = await sendGatsbyMessage(channel, body); if (result.ok) setBody(""); return result; }, "Message sent."); }} placeholder={`Message ${channels.find((item) => item.id === channel)?.label}`} /><Button size="icon" aria-label="Send message" disabled={pending || !body.trim()} onClick={() => run(async () => { const result = await sendGatsbyMessage(channel, body); if (result.ok) setBody(""); return result; }, "Message sent.")}><Send /></Button></div></div>
        </section>
      </div>

      <section className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-semibold">Paperwork</h3><p className="text-sm text-muted-foreground">Track progress; keep source files in Drive.</p></div><div className="flex gap-2"><Input value={paperworkTitle} onChange={(event) => setPaperworkTitle(event.target.value)} placeholder="New request" className="h-8 w-52" /><Button size="sm" disabled={pending || !paperworkTitle.trim()} onClick={() => run(async () => { const result = await createGatsbyPaperwork({ title: paperworkTitle, type: "ASB request" }); if (result.ok) setPaperworkTitle(""); return result; }, "Paperwork item created.")}>Add</Button></div></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{paperwork.length === 0 ? <p className="text-sm text-muted-foreground">No active paperwork.</p> : paperwork.map((item) => <div key={item.id} className="flex items-center justify-between rounded-lg border border-border p-3"><div><p className="text-sm font-medium">{item.title}</p><p className="text-xs capitalize text-muted-foreground">{item.state.replaceAll("_", " ")}</p></div>{item.state !== "completed" && <Button size="xs" variant="outline" disabled={pending} onClick={() => run(() => moveGatsbyPaperwork(item.id, item.state === "draft" ? "submitted" : "completed"), "Paperwork updated.")}>{item.state === "draft" ? "Submit" : "Complete"}</Button>}</div>)}</div>
      </section>
    </div>
  );
}
