import { redirect } from "next/navigation";
import { FolderKanban, History } from "lucide-react";
import { GatsbyConsole } from "@/components/gatsby/gatsby-console";
import { getSession } from "@/lib/auth";

// Fixed per weekday rather than per-request random: refreshing the page
// shouldn't reroll the greeting under you mid-thought, but it also
// shouldn't say the same line every single day forever.
const GREETINGS = [
  "Hey there",
  "Welcome back",
  "Good to see you",
  "Ready when you are",
  "What's the move today",
  "Let's get something done",
  "Back for more",
];

function greetingFor(name: string) {
  const line = GREETINGS[new Date().getDay() % GREETINGS.length];
  return `${line}, ${name}`;
}

export default async function GatsbyPage() {
  const session = await getSession();
  if (!session) redirect("/login?return=/gatsby");

  return (
    <div className="flex min-h-[calc(100dvh-3rem)]">
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-12">
        <div className="flex w-full max-w-2xl flex-col gap-6">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            {greetingFor(session.name)}
          </h1>
          <GatsbyConsole role={session.role} hideSuggestions />
        </div>
      </div>

      {/* Cosmetic for now — Gatsby doesn't persist conversations or support
          projects yet, so both sections stay empty-state until that backend
          exists. This is the shell the ChatGPT-style layout asked for. */}
      <aside className="hidden w-64 shrink-0 flex-col gap-6 border-l border-border p-4 lg:flex">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
            <History className="size-3.5" /> Chat history
          </div>
          <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground ring-1 ring-border">
            Nothing here yet — Gatsby doesn&apos;t keep a transcript. Every question starts fresh.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
            <FolderKanban className="size-3.5" /> Projects
          </div>
          <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground ring-1 ring-border">
            Not built yet.
          </p>
        </div>
      </aside>
    </div>
  );
}
