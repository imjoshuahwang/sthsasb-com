import { db } from "@/lib/data";
import { pickDefaultOpportunity } from "./default-opportunity";

export async function loadSignupsContentData(requestedId?: string) {
  // A selected opportunity is the usual route here (the calendar and event
  // board both link with ?opportunityId=). Start its roster query alongside
  // the selector data instead of paying two database round trips in series.
  const opportunitiesPromise = db.listOpportunities({ includeHidden: true });
  const [opportunities, roster] = requestedId
    ? await Promise.all([opportunitiesPromise, db.listSignups(requestedId)])
    : await opportunitiesPromise.then(async (items) => {
        const firstId = pickDefaultOpportunity(items);
        return [items, firstId ? await db.listSignups(firstId) : []] as const;
      });
  const selectedId = requestedId ?? pickDefaultOpportunity(opportunities);
  const selectedOpportunity = opportunities.find((o) => o.id === selectedId) ?? null;

  return { opportunities, roster, selectedOpportunity };
}
