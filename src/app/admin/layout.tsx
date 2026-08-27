import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

/**
 * Gate for every /admin/* route. Staff, not just admins: an advisor who
 * chaperones a game needs the attendance screen, and locking the whole
 * back-of-house to two email addresses is how the old spreadsheets ended up
 * being maintained by one person.
 *
 * There is no tab bar here any more — the left rail in the app shell is the
 * navigation, and having both meant two competing answers to "where am I".
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await getSession();
  if (!session) redirect("/login?return=/admin");
  if (!session.isStaff) redirect("/dashboard");
  return <>{children}</>;
}
