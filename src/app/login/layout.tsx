/**
 * Minimal pre-auth chrome for /login — deliberately NOT the full student
 * sidebar shell (see src/components/shell/app-shell.tsx StudentShell): no
 * nav list, no profile footer, since there's no session yet to build either
 * from.
 *
 * There is no wordmark here any more. It used to render a small
 * `h-8` GatsbyWordmark in a bordered header, which meant the screen showed
 * the logo AND a plain-text "Gatsby" title on the card below it — two marks
 * for one product. The mark now lives once, large and centred, at the top of
 * the auth card itself (login/page.tsx), so this layout is only the frame.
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
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">{children}</main>
    </div>
  );
}
