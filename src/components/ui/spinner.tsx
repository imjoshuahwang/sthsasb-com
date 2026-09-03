import { LoaderCircle } from "lucide-react"

import { cn } from "@/lib/utils"

/** Inline loading indicator. Pure CSS spin (Tailwind's animate-spin), no JS
 *  animation library — pairs with Button's `loading` prop. */
function Spinner({ className, ...props }: React.ComponentProps<typeof LoaderCircle>) {
  return (
    <LoaderCircle
      role="status"
      aria-label="Loading"
      className={cn("animate-spin motion-reduce:animate-none", className)}
      {...props}
    />
  )
}

export { Spinner }
