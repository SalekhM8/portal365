import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Pill buttons. One motion rule everywhere: 180ms Apple ease, 1px lift on hover, 0.98 on press.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold cursor-pointer select-none transition-all duration-180 ease-apple hover:-translate-y-[1px] active:translate-y-0 active:scale-[.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-[3px] focus-visible:ring-aura/30",
  {
    variants: {
      variant: {
        default: "bg-ink text-onink hover:bg-ink/90 hover:shadow-lift",
        destructive: "bg-aura text-white hover:bg-aura-dark hover:shadow-lift",
        outline: "bg-surface text-ink shadow-[0_0_0_1px_rgba(255,255,255,.14)] hover:bg-white/10 hover:shadow-[0_0_0_1px_rgba(255,255,255,.22),0_10px_24px_rgba(0,0,0,.5)]",
        secondary: "bg-white/10 text-ink hover:bg-white/15",
        ghost: "text-ink2 hover:bg-white/10 hover:text-ink",
        link: "text-ink underline-offset-4 hover:underline font-medium hover:text-aura hover:translate-y-0",
      },
      size: {
        default: "h-11 px-6",
        sm: "h-9 px-4 text-sm",
        lg: "h-[52px] px-8 text-base",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button"
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
