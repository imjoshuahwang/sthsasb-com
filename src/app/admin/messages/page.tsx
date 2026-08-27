import { redirect } from "next/navigation";
import { Wide, PageHeader } from "@/components/shell/page-header";
import { MessagesView } from "@/components/admin/messages-view";
import { getSession } from "@/lib/auth";
import { ops } from "@/lib/data/ops";
import { suggestReplies } from "@/lib/gatsby/replies";

/**
 * Group messaging.
 *
 * The research on how ASB actually coordinates was blunt: iMessage has beaten
 * four replacement attempts, and this is not a fifth. The goal is narrower —
 * be the place where an ask that needs Mr. Pham lives, so it stops being
 * buried in a group chat he isn't in. He joins the threads that need him and
 * no others.
 */
export default async function AdminMessagesPage(props: PageProps<"/admin/messages">) {
  const session = await getSession();
  if (!session) redirect("/login?return=/admin/messages");

  const searchParams = await props.searchParams;
  const requested = typeof searchParams.group === "string" ? searchParams.group : null;

  const groups = ops.listGroups();
  const selected = groups.find((g) => g.id === requested) ?? groups[0] ?? null;
  const messages = selected ? ops.listMessages(selected.id) : [];
  const last = messages[messages.length - 1] ?? null;

  const roster = ops.listStudents();
  const nameByEmail = new Map<string, string>(roster.map((r) => [r.email, r.name]));
  for (const s of ops.listStaff()) nameByEmail.set(s.email, s.name);

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Messages"
        subtitle="Threads with officers, classes and clubs — plus every student who asked you something directly."
      />
      <MessagesView
        me={{ email: session.email, name: session.name }}
        groups={groups.map((g) => {
          const msgs = ops.listMessages(g.id);
          return {
            id: g.id,
            name: g.name,
            kind: g.kind,
            memberCount: g.memberEmails.length,
            lastBody: msgs[msgs.length - 1]?.body ?? null,
            lastAt: msgs[msgs.length - 1]?.createdAt ?? g.createdAt,
          };
        })}
        selectedId={selected?.id ?? null}
        members={(selected?.memberEmails ?? []).map((e) => ({ email: e, name: nameByEmail.get(e) ?? e }))}
        messages={messages}
        suggestions={suggestReplies(last?.body ?? null, last?.authorName ?? "")}
        people={roster.map((r) => ({ email: r.email, name: r.name, hint: r.officerRole ?? `Gr ${r.grade}` }))}
      />
    </Wide>
  );
}
