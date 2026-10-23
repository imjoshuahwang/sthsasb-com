import { db } from "@/lib/data";
import { currentPeriod, paceLineFor, type GradingPeriod } from "@/lib/data/core/pace-line";
import { schoolDateOf } from "@/lib/opportunities/schedule";

type Props = {
  periods: readonly GradingPeriod[];
  entries: readonly { createdAt: string; hours: number }[];
  /** School date; defaults to today. */
  today?: string;
};

/** The current or next open grading period as one sentence. Nothing when staff have set no periods. */
export async function PaceLine({ periods, entries, today = schoolDateOf(new Date()) }: Props) {
  if (!currentPeriod(periods, today)) return null;
  const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 7 ? 1 : 0);
  const calendar = await db.listSchoolDays(`${year}-07-01`, `${year + 1}-07-31`);
  const line = paceLineFor(periods, entries, calendar, today);
  return line ? <p>{line.text}</p> : null;
}
