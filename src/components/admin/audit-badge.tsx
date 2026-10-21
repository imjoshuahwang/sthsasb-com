import { cn } from "@/lib/utils";

// A small, muted palette keyed by the entity type prefix of an audit action
// ("opportunity.create" -> "opportunity"). Kept generic and reusable — the
// full /admin/audit table uses this same component, not just the dashboard.
const ENTITY_STYLES: Record<string, string> = {
  opportunity: "bg-blue-500/10 text-blue-700 ",
  signup: "bg-emerald-500/10 text-emerald-700 ",
  hours: "bg-amber-500/10 text-amber-700 ",
  account: "bg-purple-500/10 text-purple-700 ",
  club: "bg-pink-500/10 text-pink-700 ",
  announcement: "bg-cyan-500/10 text-cyan-700 ",
  task: "bg-indigo-500/10 text-indigo-700 ",
  paperwork: "bg-orange-500/10 text-orange-700 ",
};

const DEFAULT_STYLE = "bg-muted text-muted-foreground";

/** Derives the entity type from the "entity.verb" shape of an audit action
 *  and renders it as a small colored pill, e.g. "opportunity.create" -> "opportunity". */
export function AuditBadge({ action }: { action: string }) {
  const entity = action.split(".")[0] || "other";
  const style = ENTITY_STYLES[entity] ?? DEFAULT_STYLE;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium capitalize leading-none",
        style,
      )}
    >
      {entity}
    </span>
  );
}
