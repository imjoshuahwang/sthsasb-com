"use client";

import { usePathname } from "next/navigation";
import { MOTION_CLASS } from "@/lib/motion";

/**
 * A deliberately small App Router boundary.  Keying only the page-content
 * wrapper lets the persistent admin layout (sidebar, focus management, and
 * Next's built-in route announcer) remain interactive while each destination
 * gets one opacity/transform-only entrance.
 */
export function AdminRouteTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div key={pathname} className={MOTION_CLASS.routeContent} data-route-content={pathname}>
      {children}
    </div>
  );
}
