// Explicit icon map rather than `import * as Icons from "lucide-react"`, which
// would pull the entire icon set into the client bundle just to look one up by
// string. Every name here must match an `icon` in src/lib/nav.ts.

import {
  Briefcase,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Contact,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  Settings,
  Sparkles,
  Timer,
  Trophy,
  UploadCloud,
  Users,
  type LucideIcon,
} from "lucide-react";

export const NAV_ICONS: Record<string, LucideIcon> = {
  Briefcase,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Contact,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  Settings,
  Sparkles,
  Timer,
  Trophy,
  UploadCloud,
  Users,
};
