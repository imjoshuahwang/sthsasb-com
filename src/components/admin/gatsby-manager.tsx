"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ExternalLink, MessageCircle, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GatsbyChat } from "@/components/admin/gatsby-chat";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { AsbMessage, MessageChannel } from "@/lib/types";
import { sendGatsbyMessage } from "@/app/admin/gatsby/actions";

/**
 * /admin/gatsby.
 *
 * Was: an Open WebUI iframe sitting on a full-bleed oil-painting sky, inside a
 * `dark gatsby-navy` theme scope that existed only for this one page. All of
 * that is gone — the sky layer, the scoped navy palette (the `.gatsby-navy`
 * block in globals.css), and the iframe. The chat is native now (see
 * gatsby-chat.tsx), it streams from OpenRouter through /api/gatsby/chat, and
 * the page inherits the app's own light/dark theme like every other admin
 * page. A chat surface should be quiet; the painting was competing with the
 * text on top of it.
 *
 * The Messages panel is unchanged and stays — it is human-to-human staff
 * messaging, unrelated to the assistant.
 */
export function GatsbyManager({
  messages,
  driveUrl,
  driveUrlMisconfigured = false,
  advisorName = "Advisor",
  showDrive = true,
  chatConfigured,
}: {
  messages: AsbMessage[];
  driveUrl: string;
  driveUrlMisconfigured?: boolean;
  advisorName?: string;
  /** Resolved server-side via canSeeDrive() — the Drive holds real district
   *  paperwork and is not visible to every staff account. */
  showDrive?: boolean;
  /** Whether OPENROUTER_API_KEY is set. Read server-side and passed down as a
   *  boolean: the key itself must never cross to the client, but the chat
   *  needs to say "not configured" up front rather than only after someone
   *  types a message and gets a 503 back. */
  chatConfigured: boolean;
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
    <div className="min-w-0 space-y-4">
      {/* A single quiet row of shortcuts instead of the old hero card. The
          page's job is the conversation; these are the three places a chat
          answer most often ends with "…go do it here". */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
        <Button size="sm" nativeButton={false} render={<Link href="/admin/opportunities" />}><Plus /> Schedule event</Button>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/admin/hours" />}>Log hours</Button>
        {showDrive && (
          <>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={driveUrl} target="_blank" rel="noreferrer" />}>
              <ExternalLink /> STHS Drive
            </Button>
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
          </>
        )}
      </div>

      {/* lg: rather than xl: — at 1024-1279px the two panels used to stack into
          ~1100px of scroll before the composer came into view. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <GatsbyChat configured={chatConfigured} />

        <section className="flex h-fit min-h-96 min-w-0 flex-col rounded-xl border border-border bg-card shadow-sm">
          <div className="border-b border-border p-4"><div className="flex items-center gap-2"><MessageCircle className="size-4 text-primary" /><h3 className="font-semibold">Messages</h3></div>
            <div className="mt-3 flex gap-1 overflow-x-auto">{channels.map((item) => <button type="button" key={item.id} onClick={() => setChannel(item.id)} className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium ${channel === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"}`}>{item.label}</button>)}</div>
          </div>
          <div className="flex-1 space-y-3 p-4">{channelMessages.length === 0 ? <p className="text-sm text-muted-foreground">Start this conversation.</p> : channelMessages.map((message) => <div key={message.id} className="rounded-lg bg-muted/70 p-3"><p className="text-sm">{message.body}</p><p className="mt-1 text-xs text-muted-foreground">{message.author}</p></div>)}</div>
          <div className="border-t border-border p-3"><div className="flex gap-2"><Input value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && body.trim()) run(async () => { const result = await sendGatsbyMessage(channel, body); if (result.ok) setBody(""); return result; }, "Message sent."); }} placeholder={`Message ${channels.find((item) => item.id === channel)?.label}`} /><Button size="icon" aria-label="Send message" disabled={pending || !body.trim()} onClick={() => run(async () => { const result = await sendGatsbyMessage(channel, body); if (result.ok) setBody(""); return result; }, "Message sent.")}><Send /></Button></div></div>
        </section>
      </div>
    </div>
  );
}
