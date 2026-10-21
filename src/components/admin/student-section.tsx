import { cn } from "@/lib/utils";

/** A hairline rule with a tiny uppercase label, then the section body. Replaces boxing sections in cards. */
export function SectionRule({
  title, tone, className, children,
}: { title: string; tone?: "danger"; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("flex flex-col gap-3", className)}>
      <h2 className={cn("rule-hairline label-eyebrow pt-3", tone === "danger" && "text-destructive")}>{title}</h2>
      {children}
    </section>
  );
}
