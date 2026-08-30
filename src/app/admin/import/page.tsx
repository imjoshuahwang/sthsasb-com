import { redirect } from "next/navigation";

/**
 * Roster import moved into /admin/settings as a tab (alongside appearance,
 * security, integrations, hotkeys) rather than living as its own nav-less
 * page. This redirect keeps the old URL — bookmarks, hotkeys, anything
 * printed in a doc somewhere — from turning into a 404.
 */
export default function AdminImportPage() {
  redirect("/admin/settings?tab=roster");
}
