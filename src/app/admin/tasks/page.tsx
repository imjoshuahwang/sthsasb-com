import { Wide, PageHeader } from "@/components/shell/page-header";
import { TasksBoard } from "@/components/admin/tasks-board";
import { ops } from "@/lib/data/ops";
import { db } from "@/lib/data";

/**
 * Delegation.
 *
 * The friction this removes is specific: today a job is handed off verbally or
 * in a group chat, and the only record that anyone agreed to it lives in
 * somebody's memory. Here the ask has a day, named people, and an explicit
 * accept/decline that shows up on the student's own dashboard — so "nobody
 * told me" and "I thought you had it" both stop being possible.
 */
export default async function AdminTasksPage() {
  const [tasks, opportunities] = await Promise.all([
    Promise.resolve(ops.listTasks()),
    db.listOpportunities({ includeHidden: true }),
  ]);
  const roster = ops.listStudents();

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Tasks"
        subtitle="Plan the day, hand pieces of it out, and see who actually said yes."
      />
      <TasksBoard
        tasks={tasks}
        people={roster.map((r) => ({
          email: r.email,
          name: r.name,
          hint: [r.officerRole, r.period ? `P${r.period}` : null, `Gr ${r.grade}`].filter(Boolean).join(" · "),
        }))}
        opportunities={opportunities.map((o) => ({ id: o.id, title: o.title, startsAt: o.startsAt }))}
      />
    </Wide>
  );
}
