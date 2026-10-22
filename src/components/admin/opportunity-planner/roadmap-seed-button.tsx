"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { CalendarPlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { seedRoadmapAction } from "@/app/admin/actions";

export function RoadmapSeedButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await seedRoadmapAction();
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          const { created, skipped } = r.data;
          toast.success(
            created.length
              ? `Created ${created.length} draft ${created.length === 1 ? "event" : "events"}. Edit the dates, then publish.`
              : `Already created (${skipped.length} events).`,
          );
        })
      }
    >
      <CalendarPlusIcon />
      Create this year&apos;s draft events
    </Button>
  );
}
