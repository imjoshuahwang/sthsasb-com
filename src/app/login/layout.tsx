import Link from "next/link";

/**
 * Minimal pre-auth chrome for /login — deliberately NOT the full student
 * sidebar shell (see src/components/shell/app-shell.tsx StudentShell): no
 * nav list, no profile footer, since there's no session yet to build either
 * from. Just a wordmark header, matching what the old site-wide NavBar
 * showed here before the student sidebar replaced it everywhere else.
 *
 * This lives at the top-level src/app/login/ (not inside the (site) route
 * group) specifically so it does NOT inherit (site)/layout.tsx's sidebar —
 * route groups only skip a layout for routes outside their directory, not
 * for children within it (see node_modules/next/dist/docs/01-app/
 * 03-api-reference/03-file-conventions/route-groups.md). The URL is
 * unaffected: (site) never contributed a path segment, so this is still
 * exactly /login.
 */
export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex justify-center border-b border-border py-4">
        <Link
          href="/"
          aria-label="Santa Teresa ASB"
          className="text-lg font-extrabold tracking-tight text-foreground"
        >
          STHS <span className="text-primary">ASB</span>
        </Link>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
