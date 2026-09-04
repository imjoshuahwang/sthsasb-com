import { MOTION_CLASS } from "@/lib/motion"
import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(MOTION_CLASS.skeleton, "rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
