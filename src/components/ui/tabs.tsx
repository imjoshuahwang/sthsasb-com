"use client"

import { useEffect, useRef, useState } from "react"
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

/** Position + size of the active trigger, in list-local pixels — what the
 *  sliding indicator below tweens to. */
interface IndicatorRect {
  left: number
  top: number
  width: number
  height: number
}

function TabsList({
  className,
  variant = "default",
  animatedIndicator = false,
  children,
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants> & { animatedIndicator?: boolean }) {
  const listRef = useRef<HTMLDivElement>(null)
  const [indicator, setIndicator] = useState<IndicatorRect | null>(null)

  // The sliding pill only exists for the "default" chrome — "line" already
  // has its own underline indicator (the `after:` pseudo-element on each
  // trigger). No React state threads the active tab down to this list, so
  // a MutationObserver on data-active is what tells this component when to
  // re-measure — the same DOM-driven approach transitions.dev's own
  // orchestration snippets use.
  useEffect(() => {
    const list = listRef.current
    if (!list || variant !== "default" || !animatedIndicator) {
      setIndicator(null)
      return
    }

    function measure() {
      const active = list!.querySelector<HTMLElement>('[data-slot="tabs-trigger"][data-active]')
      setIndicator(
        active
          ? { left: active.offsetLeft, top: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight }
          : null,
      )
    }

    measure()
    const mutationObserver = new MutationObserver(measure)
    mutationObserver.observe(list, { attributes: true, attributeFilter: ["data-active"], subtree: true })
    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(list)
    return () => {
      mutationObserver.disconnect()
      resizeObserver.disconnect()
    }
  }, [animatedIndicator, variant])

  return (
    <TabsPrimitive.List
      ref={listRef}
      data-slot="tabs-list"
      data-variant={variant}
      data-animated-indicator={animatedIndicator || undefined}
      className={cn(tabsListVariants({ variant }), "relative", className)}
      {...props}
    >
      {animatedIndicator && indicator && (
        <span
          aria-hidden="true"
          className="t-tabs-indicator motion-tab-indicator"
          style={{
            transform: `translate(${indicator.left}px, ${indicator.top}px)`,
            width: indicator.width,
            height: indicator.height,
          }}
        />
      )}
      {children}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative z-[1] inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-[color,background-color,border-color,box-shadow] group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=line]/tabs-list:data-active:shadow-none group-data-[animated-indicator]/tabs-list:data-active:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent group-data-[animated-indicator]/tabs-list:data-active:bg-transparent dark:group-data-[animated-indicator]/tabs-list:data-active:border-transparent dark:group-data-[animated-indicator]/tabs-list:data-active:bg-transparent",
        "data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
