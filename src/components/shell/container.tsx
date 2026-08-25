import { cn } from "@/lib/utils";

/**
 * Max-width content container used across the app shell.
 * Keeps line lengths readable and content centered, Linear-style.
 */
export function Container({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("mx-auto w-full max-w-[1100px] px-6", className)}
      {...props}
    >
      {children}
    </div>
  );
}
