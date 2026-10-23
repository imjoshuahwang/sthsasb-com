"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { markMyNotificationsRead } from "@/components/student/actions";
import type { Notification } from "@/lib/types";

/** Student bell: unread count badge, list in a popover capped to the viewport, marks read on open. */
export function NotificationBell({ notifications }: { notifications: Notification[] }) {
  const [cleared, setCleared] = useState(false);
  const unread = cleared ? 0 : notifications.filter((n) => !n.readAt).length;

  return (
    <Popover
      onOpenChange={(open) => {
        if (open && unread > 0) {
          setCleared(true);
          void markMyNotificationsRead();
        }
      }}
    >
      <PopoverTrigger
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative flex size-11 items-center justify-center rounded-sm text-foreground outline-none hover:bg-muted lg:size-8"
      >
        <Bell className="size-5 lg:size-4" aria-hidden />
        {unread > 0 ? (
          <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-foreground px-1 font-mono text-[10px] leading-4 text-background">
            {unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Notifications" className="max-h-[70dvh] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto">
        {notifications.length === 0 ? (
          <p className="px-1 py-2 text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {notifications.map((n) => (
              <li key={n.id} className="px-1 py-2">
                <p className="text-sm text-foreground">{n.body}</p>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                  {new Date(n.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
