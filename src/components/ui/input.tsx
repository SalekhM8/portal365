import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "placeholder:text-muted text-ink flex h-11 w-full min-w-0 rounded-2xl border border-white/15 bg-white/[.06] px-4 py-1 text-base outline-none transition-[background-color,box-shadow,border-color] duration-180 ease-apple file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:bg-white/10 focus-visible:border-aura focus-visible:ring-[3px] focus-visible:ring-aura/20",
        "aria-invalid:ring-aura/20 aria-invalid:border-aura",
        className
      )}
      {...props}
    />
  )
}

export { Input }
