import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/shell/container";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/student/sign-out-button";
import { getSession } from "@/lib/auth";

const NAV_LINKS = [
  { label: "Opportunities", href: "/" },
  { label: "My Hours", href: "/me" },
  { label: "Leaderboard", href: "/leaderboard" },
];

/**
 * Slim top nav bar: Gatsby logo on the left, nav links + session state on
 * the right. Server Component — reads the session directly so no client
 * fetch is needed to know whether to show "Sign in" or the signed-in name.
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
          <Link href="/" className="shrink-0">
            <Image src="/gatsby-logo.png" alt="Gatsby" width={96} height={32} priority className="h-8 w-auto" />
          </Link>
          <div className="flex shrink-0 items-center gap-3 sm:order-3">{authControl}</div>
        </div>
        <nav className="flex items-center gap-4 overflow-x-auto sm:flex-1 sm:justify-center sm:gap-6 sm:overflow-x-visible">
          {navLinks}
        </nav>
      </Container>
    </header>
  );
}
