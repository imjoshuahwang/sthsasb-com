import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell, StudentShell } from "@/components/shell/app-shell";
import { Container } from "@/components/shell/container";
import { getSession } from "@/lib/auth";
import { getCachedToday } from "@/lib/data/today-cache";
import type { TodayBoard } from "@/lib/data/today";
import { schoolDateOf, schoolTimeOf } from "@/lib/opportunities/schedule";

const dateLabel = (day: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const timeLabel = (instant: string) => {
  const [hour, minute] = schoolTimeOf(instant).split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};

export default async function TodayPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/today");
  const day = schoolDateOf(new Date());
  const board = await getCachedToday(day);
  const content = <TodayContent board={board} isStaff={session.isStaff} />;
  return session.isStaff
    ? <AdminShell session={session}>{content}</AdminShell>
    : <StudentShell session={session}><main id="main" tabIndex={-1} className="outline-none"><Container className="py-6">{content}</Container></main></StudentShell>;
}

function TodayContent({ board, isStaff }: { board: TodayBoard; isStaff: boolean }) {
  const noLtaReason = board.dayType === "no_school" ? "No school" : board.dayType === "minimum" ? "Minimum day" : null;
  const empty = !board.lta && board.crews.length === 0 && board.shifts.length === 0;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="label text-muted-foreground">{dateLabel(board.day)}</p>
        <h1 className="mt-2 font-display text-3xl text-foreground">Today at lunch</h1>
        {board.note ? <p className="mt-2 text-sm text-muted-foreground">{board.note}</p> : null}
      </header>

      <section aria-labelledby="today-lta" className="border-t border-border pt-3">
        <h2 id="today-lta" className="label text-muted-foreground">LTA table</h2>
        {board.lta ? <div className="mt-3">
          <p className="font-display text-xl text-foreground">{board.lta.name}</p>
          {board.lta.memberNames.length > 0 ? <p className="mt-1 text-sm text-muted-foreground">{board.lta.memberNames.join(", ")}</p> : null}
        </div> : <div className="mt-3 text-sm text-muted-foreground">
          <p>No LTA today{noLtaReason ? ` · ${noLtaReason}` : ""}</p>
        </div>}
      </section>

      <section aria-labelledby="today-crews" className="border-t border-border pt-3">
        <h2 id="today-crews" className="label text-muted-foreground">Crews</h2>
        {board.crews.length ? <ul className="mt-2 divide-y divide-border">{board.crews.map((crew) =>
          <li key={`${crew.id}-${crew.startsAt}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
            <span className="font-medium text-foreground">{crew.name}</span>
            <span className="text-muted-foreground">{timeLabel(crew.startsAt)} · {crew.spot}</span>
          </li>,
        )}</ul> : <p className="mt-3 text-sm text-muted-foreground">No crews today</p>}
      </section>

      <section aria-labelledby="today-shifts" className="border-t border-border pt-3">
        <h2 id="today-shifts" className="label text-muted-foreground">Shifts</h2>
        {board.shifts.length ? <ul className="mt-2 divide-y divide-border">{board.shifts.map((shift) =>
          <li key={shift.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{shift.title}</p>
              {shift.roleLabel ? <p className="mt-1 text-foreground">{shift.roleLabel}</p> : null}
              <p className="mt-1 text-muted-foreground">{timeLabel(shift.startsAt)}–{timeLabel(shift.endsAt)} · {shift.location}</p>
              <p className="mt-1 text-muted-foreground">{shift.confirmedCount} of {shift.capacity} filled</p>
            </div>
            <Link href={isStaff ? `/admin/signups?opportunityId=${encodeURIComponent(shift.id)}` : `/o/${encodeURIComponent(shift.id)}`} className="shrink-0 text-primary underline-offset-4 hover:underline focus-visible:underline">
              {isStaff || shift.status !== "open" ? "View shift" : "Sign Up"}
            </Link>
          </li>,
        )}</ul> : <p className="mt-3 text-sm text-muted-foreground">No shifts today</p>}
      </section>
      {empty ? <p className="border-t border-border pt-4 text-sm text-muted-foreground">Nothing scheduled today</p> : null}
    </div>
  );
}
