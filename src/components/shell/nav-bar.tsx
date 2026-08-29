import Link from "next/link";
import { Container } from "@/components/shell/container";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/student/sign-out-button";
import { getSession } from "@/lib/auth";
import { STHS_GOOGLE_DRIVE_URL } from "@/lib/gatsby/school-context";
import { ExternalLink } from "lucide-react";

const NAV_LINKS = [
  { label: "Opportunities", href: "/" },
  { label: "My Hours", href: "/me" },
  { label: "Leaderboard", href: "/leaderboard" },
  { label: "Clubs", href: "/clubs" },
];

/**
 * Slim top nav bar: wordmark on the left, nav links + session state on the
 * right. Server Component — reads the session directly so no client fetch
 * is needed to know whether to show "Sign in" or the signed-in name.
 */
export async function NavBar() {
  const session = await getSession();

  const authControl = session ? (
    <>
      <span className="hidden text-sm text-muted-foreground sm:inline">{session.name}</span>
      <SignOutButton />
    </>
  ) : (
    <Button size="sm" nativeButton={false} render={<Link href="/login" />}>
      Sign in
    </Button>
  );

  const navLinks = (
    <>
      {NAV_LINKS.map((link) => (
        <Link
          key={link.label}
          href={link.href}
          className="whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          {link.label}
        </Link>
      ))}
    </>
  );

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      {/* Mobile: two stacked rows (wordmark+auth, then full-width nav links) so
          no link ever gets clipped. Desktop (sm+): a single row. */}
      <Container className="flex flex-col gap-2 py-2.5 sm:h-14 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:py-0">
        <div className="flex items-center justify-between gap-3 sm:contents">
          <Link
            href="/"
            className="shrink-0 text-sm font-semibold tracking-tight text-foreground"
          >
            Santa Teresa ASB
          </Link>
          <div className="flex shrink-0 items-center gap-3 sm:order-3">{authControl}</div>
        </div>
        <nav className="flex items-center gap-4 overflow-x-auto sm:flex-1 sm:justify-center sm:gap-6 sm:overflow-x-visible">
          {navLinks}
          <a
            href={STHS_GOOGLE_DRIVE_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-foreground transition-colors hover:text-primary"
          >
            STHS Drive <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </nav>
      </Container>
    </header>
  );
}
