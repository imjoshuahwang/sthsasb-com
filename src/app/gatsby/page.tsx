import { redirect } from "next/navigation";
import { Narrow } from "@/components/shell/page-header";
import { GatsbyConsole } from "@/components/gatsby/gatsby-console";
import { getSession } from "@/lib/auth";
import { ops } from "@/lib/data/ops";
import { gatsbyConfigured, gatsbyModelName } from "@/lib/gatsby/model";

export default async function GatsbyPage() {
  const session = await getSession();
  if (!session) redirect("/login?return=/gatsby");
  const usage = ops.gatsbyUsage(session.email);

  return (
    <Narrow className="mx-auto flex max-w-2xl flex-col gap-6 py-12">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Gatsby</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          Say what you&apos;re trying to get done — not what page you want. Gatsby reads the goal,
          answers from what the site already knows, and puts the right screen in front of you.
          It never changes anything on your behalf.
        </p>
      </div>

      <GatsbyConsole role={session.role} />

      <div className="rounded-xl bg-muted/40 p-3.5 text-xs leading-relaxed text-muted-foreground ring-1 ring-border">
        <p className="font-medium text-foreground">How Gatsby is kept cheap and honest</p>
        <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
          <li>Most questions are answered by local rules with no model call at all — those don&apos;t count against anything.</li>
          <li>
            When a model is used it&apos;s <code className="font-mono">{gatsbyModelName()}</code>
            {gatsbyConfigured() ? "" : " (not configured on this deployment — routing only right now)"}, capped
            at a short answer.
          </li>
          <li>{usage.used} of {usage.limit} model-backed questions used today. Hitting the cap costs you nicer wording, never access.</li>
          <li>Gatsby has no write access. Every link it hands you is a page you could have reached from the sidebar.</li>
        </ul>
      </div>
    </Narrow>
  );
}
