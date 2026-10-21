import { Badge } from "@/components/ui/badge";

/** Derives the entity type from the "entity.verb" shape of an audit action
 *  and renders it as one quiet outline pill. The type is the label; colour is
 *  not carrying meaning, so every entity looks the same. */
export function AuditBadge({ action }: { action: string }) {
  const entity = action.split(".")[0] || "other";
  return <Badge variant="outline">{entity}</Badge>;
}
