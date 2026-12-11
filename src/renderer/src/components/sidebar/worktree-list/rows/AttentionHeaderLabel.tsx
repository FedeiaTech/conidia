import React from 'react'

/** An urgency lane's title: small caps and the number of colonies waiting in it. */
export function AttentionHeaderLabel({
  label,
  count
}: {
  label: string
  count: number
}): React.JSX.Element {
  return (
    <>
      <div className="min-w-0 truncate text-[11px] font-semibold uppercase leading-4 tracking-[0.08em]">
        {label}
      </div>
      <span className="rounded-full bg-foreground/10 px-1.5 text-[10px] font-medium leading-4 tabular-nums text-muted-foreground">
        {count}
      </span>
    </>
  )
}
