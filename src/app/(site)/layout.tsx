import { NavBar } from "@/components/shell/nav-bar";

/**
 * Layout for every public/student-facing route (home, /me, /leaderboard,
 * /clubs, /login, /o/[id], /telegram-demo). Renders the site-wide NavBar —
 * wordmark, Opportunities/My Hours/Leaderboard/Clubs links, sign-in/out —
 * which admin routes deliberately do NOT get (see admin/layout.tsx +
 * app-shell.tsx, which render the sidebar instead). This is a route group
 * (parens don't affect the URL path), not a new root layout: the actual
 * root layout (src/app/layout.tsx) still owns <html>/<body> for the whole
 * app, including /admin/*.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NavBar />
      <main className="flex-1">{children}</main>
    </>
  );
}
