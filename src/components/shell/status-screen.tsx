import { Container } from "@/components/shell/container";

/** Shared body for error and not-found: eyebrow, title, copy, actions, optional reference. */
export function StatusScreen({
  eyebrow,
  title,
  children,
  actions,
  reference,
}: {
  eyebrow?: string;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  reference?: string;
}) {
  return (
    <Container className="flex flex-col items-center gap-4 py-24 text-center">
      {eyebrow ? <p className="label text-muted-foreground">{eyebrow}</p> : null}
      <h1 className="text-2xl">{title}</h1>
      {children ? <div className="max-w-md text-sm text-muted-foreground">{children}</div> : null}
      {actions ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{actions}</div> : null}
      {reference ? <p className="mt-2 font-mono text-[11px] text-muted-foreground">Reference {reference}. Quote this if you report it.</p> : null}
    </Container>
  );
}
