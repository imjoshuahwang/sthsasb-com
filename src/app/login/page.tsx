import { redirect } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shell/container";
import { GatsbyWordmark } from "@/components/shell/brand";
import { allowedStudentDomain, getSession } from "@/lib/auth";
import { safeNextPath, resolveRedirect } from "@/lib/auth/redirect";
import { LoginCard } from "./login-card";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  // `next` is current; `return` is accepted for any link built before the
  // rename (see safeNextPath for the same-origin hardening both share).
  const rawNext =
    (typeof searchParams.next === "string" && searchParams.next) ||
    (typeof searchParams.return === "string" && searchParams.return) ||
    null;
  const next = safeNextPath(rawNext);

  const session = await getSession();
  if (session) redirect(resolveRedirect(next, session.role));

  return (
    <Container className="flex flex-1 items-center justify-center py-16">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <header className="flex flex-col items-center gap-1 text-center">
          {/* The one and only mark on this screen. login/layout.tsx used to
              render a small copy in a bordered header above the card and this
              slot held a plain-text "Gatsby" echo of it; the header is gone,
              so the wordmark can be the title instead of competing with one.
              `` lives inside GatsbyWordmark and is load-bearing —
              the asset is black-on-transparent PNG with no vector source, so
              inverting is the only way it survives dark mode. Read the header
              comment in src/components/shell/brand.tsx before changing it.
              Sized here, at the call site, so the shared component keeps
              behaving for the admin sidebar and student shell. */}
          <h1 className="mx-auto">
            <Link href="/" aria-label="Gatsby — Santa Teresa ASB" className="block">
              <GatsbyWordmark priority className="h-14 w-auto sm:h-16" />
            </Link>
          </h1>
        </header>
        <div className="border-t pt-8">
          {/* Empty string, not "/" — an explicit "/" would override
              role-based redirect for every sign-in with no ?next= at all. */}
          <LoginCard next={next ?? ""} studentDomain={allowedStudentDomain()} />
        </div>
      </div>
    </Container>
  );
}
