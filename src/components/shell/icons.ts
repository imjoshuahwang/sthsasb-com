// Explicit icon map rather than `import * as Icons from "lucide-react"`, which
// would pull the entire icon set into the client bundle just to look one up by
// string. Every name here must match an `icon` in src/lib/nav.ts.

import {
  CalendarDays, CalendarRange, CircleCheckBig, ClipboardList, Clock, Contact,
  FileText, FolderOpen, Gauge, KeyRound, LayoutDashboard, ListChecks,
  MessageSquare, ScrollText, Sparkles, SquareCheck, Timer, Trophy, Users,
  type LucideIcon,
} from "lucide-react";

export const NAV_ICONS: Record<string, LucideIcon> = {
  CalendarDays, CalendarRange, CircleCheckBig, ClipboardList, Clock, Contact,
  FileText, FolderOpen, Gauge, KeyRound, LayoutDashboard, ListChecks,
  MessageSquare, ScrollText, Sparkles, SquareCheck, Timer, Trophy, Users,
};
