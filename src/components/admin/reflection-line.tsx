import { schoolMonthDayTime } from "@/lib/school-format";

/** A student's one-line shift reflection, read-only. Plain text only (React
 *  escapes it); renders nothing when there is none. */
export function ReflectionLine({ reflection, reflectedAt }: { reflection?: string | null; reflectedAt?: string | null }) {
  const text = reflection?.trim();
  if (!text) return null;
  return (
    <p className="text-sm text-foreground">
      <span className="whitespace-pre-wrap break-words">{text}</span>
      {reflectedAt && (
        <time dateTime={reflectedAt} className="ml-2 text-xs text-muted-foreground">{schoolMonthDayTime(reflectedAt)}</time>
      )}
    </p>
  );
}
