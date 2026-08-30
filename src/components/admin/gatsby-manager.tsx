"use client";

import Link from "next/link";
import Image from "next/image";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ExternalLink, MessageCircle, Plus, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { AsbMessage, MessageChannel } from "@/lib/types";
import { sendGatsbyMessage } from "@/app/admin/gatsby/actions";

export function GatsbyManager({
  messages,
  driveUrl,
  driveUrlMisconfigured = false,
  advisorName = "Advisor",
  chatUrl,
}: {
  messages: AsbMessage[];
  driveUrl: string;
  driveUrlMisconfigured?: boolean;
  advisorName?: string;
  /** Base URL of the Open WebUI instance running the Gatsby chat, e.g.
   * "http://localhost:3939" — read server-side from GATSBY_CHAT_URL. Null
   * when that env var isn't set (dev without the Docker sidecar running,
   * or a deploy that hasn't wired it up yet). */
  chatUrl: string | null;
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
        {/* Chat replaces the old kanban board + paperwork tracker (both
            removed — see the commit that added this section). Embedded via
            iframe rather than a "open in new tab" link: Open WebUI serves no
            X-Frame-Options/CSP frame-ancestors header (confirmed against a
            live container before choosing this), so framing isn't blocked,
            and an inline chat is a much better fit for "manage ASB from one
            dashboard" than bouncing staff to a separate tab. The external
            link stays as a fallback for whenever the iframe can't load
            (e.g. third-party cookie restrictions in some browsers). */}
        <section className="flex min-h-[640px] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between border-b border-border p-4">
            <div className="flex items-center gap-2"><Sparkles className="size-4 text-primary" /><h3 className="font-semibold">Gatsby chat</h3></div>
            {chatUrl && (
              <Button variant="outline" size="sm" nativeButton={false} render={<a href={chatUrl} target="_blank" rel="noreferrer" />}>
                <ExternalLink /> Open in new tab
              </Button>
            )}
          </div>
          {chatUrl ? (
            <iframe
              src={chatUrl}
              title="Gatsby chat"
              className="min-h-[600px] w-full flex-1 border-0"
              allow="clipboard-write; microphone"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <Sparkles className="size-6 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">Gatsby chat isn&apos;t configured yet.</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Set <code className="rounded bg-muted px-1 py-0.5">GATSBY_CHAT_URL</code> to the Open WebUI instance
                (e.g. http://localhost:3939) to embed it here.
              </p>
            </div>
          )}
        </section>

        <section className="flex min-h-96 min-w-0 flex-col rounded-xl border border-border bg-card shadow-sm">
          <div className="border-b border-border p-4"><div className="flex items-center gap-2"><MessageCircle className="size-4 text-primary" /><h3 className="font-semibold">Messages</h3></div>
            <div className="mt-3 flex gap-1 overflow-x-auto">{channels.map((item) => <button type="button" key={item.id} onClick={() => setChannel(item.id)} className={`rounded-md px-2 py-1 text-xs font-medium ${channel === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{item.label}</button>)}</div>
          </div>
          <div className="flex-1 space-y-3 p-4">{channelMessages.length === 0 ? <p className="text-sm text-muted-foreground">Start this conversation.</p> : channelMessages.map((message) => <div key={message.id} className="rounded-lg bg-muted/60 p-3"><p className="text-sm">{message.body}</p><p className="mt-1 text-xs text-muted-foreground">{message.author}</p></div>)}</div>
          <div className="border-t border-border p-3"><div className="flex gap-2"><Input value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && body.trim()) run(async () => { const result = await sendGatsbyMessage(channel, body); if (result.ok) setBody(""); return result; }, "Message sent."); }} placeholder={`Message ${channels.find((item) => item.id === channel)?.label}`} /><Button size="icon" aria-label="Send message" disabled={pending || !body.trim()} onClick={() => run(async () => { const result = await sendGatsbyMessage(channel, body); if (result.ok) setBody(""); return result; }, "Message sent.")}><Send /></Button></div></div>
        </section>
      </div>

      <GatsbyHeroBanner />
    </div>
  );
}

/**
 * Decorative footer banner, not a card — it has no border/ring on purpose so
 * it reads as the page dissolving into an image rather than an image sitting
 * in a box. Top edge is fully transparent (mask-image) and fades to the
 * photo by mid-height, so it grows out of whatever whitespace trails the
 * last section instead of snapping in as a hard rectangle. Desaturated,
 * dimmed, and tinted with a navy pulled from the photo's own sky (see the
 * commit that added it for the sampled hex) so it reads as part of the
 * Gatsby theme instead of a stock photo dropped on top of it. The scanline +
 * grid layer is the "ASCII/techy" texture Josh asked for — a real
 * character-by-character ASCII render would need a build step to regenerate
 * any time the source image changes; a CRT-style scanline/grid overlay gets
 * the same "readout" feeling from pure CSS.
 */
function GatsbyHeroBanner() {
  return (
    <div
      aria-hidden
      className="relative h-72 w-full overflow-hidden rounded-2xl sm:h-80"
      style={{
        maskImage: "linear-gradient(to top, black 45%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to top, black 45%, transparent 100%)",
      }}
    >
      <Image
        src="/gatsby/hero-field.png"
        alt=""
        fill
        sizes="(min-width: 1280px) 1024px, 100vw"
        className="object-cover object-[50%_82%]"
        style={{ filter: "saturate(0.6) brightness(0.75) contrast(1.05)" }}
      />
      {/* Navy tint, pulled from the sky in the source photo (~#2278d3),
          darkened toward the Gatsby accent so the image sits inside the
          theme instead of fighting it — kept light enough that the field's
          gold still reads through, so it doesn't just become "a dark blue
          rectangle". */}
      <div
        className="absolute inset-0 mix-blend-multiply"
        style={{ background: "linear-gradient(180deg, rgba(15,26,45,0.22) 0%, rgba(10,20,38,0.42) 100%)" }}
      />
      <div className="absolute inset-0 bg-[#0b1830]/12" />
      {/* Scanlines + grid — the CRT/terminal texture standing in for a
          literal ASCII overlay. */}
      <div
        className="absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(180deg, rgba(255,255,255,0.5) 0px, rgba(255,255,255,0.5) 1px, transparent 1px, transparent 3px)",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(90deg, rgba(255,255,255,0.6) 0px, transparent 1px, transparent 8px), repeating-linear-gradient(0deg, rgba(255,255,255,0.6) 0px, transparent 1px, transparent 8px)",
        }}
      />
      <p className="absolute bottom-3 right-4 select-none font-mono text-[10px] tracking-widest text-white/40">
        gatsby://sths.asb
      </p>
    </div>
  );
}
