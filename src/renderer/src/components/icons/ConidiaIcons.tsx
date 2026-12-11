import type { LucideProps } from 'lucide-react'

function Glyph({
  size = 24,
  strokeWidth = 2,
  className,
  children,
  ...rest
}: LucideProps & { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      {children}
    </svg>
  )
}

/** A conidium: a plump spore with three smaller spores budding from it, drawn from the Conidia logo. */
export function SporeIcon(props: LucideProps): React.JSX.Element {
  return (
    <Glyph {...props}>
      <circle cx="10.5" cy="13.5" r="5.2" />
      <circle cx="10.5" cy="13.5" r="1.6" fill="currentColor" />
      <circle cx="18.2" cy="6.2" r="2.6" />
      <circle cx="5.2" cy="5.4" r="1.9" />
      <circle cx="19.2" cy="17.8" r="1.7" />
      <path d="M14.3 10 16.4 8" />
    </Glyph>
  )
}

/** A clock wrapped by two arrows chasing each other: something that repeats on a schedule. */
export function CycleClockIcon(props: LucideProps): React.JSX.Element {
  return (
    <Glyph {...props}>
      <circle cx="12" cy="12" r="4.4" />
      <path d="M12 9.8V12l1.6 1" />
      <path d="M4.2 9.5A8.2 8.2 0 0 1 18.2 6.6" />
      <path d="M19 3.2v3.6h-3.6" />
      <path d="M19.8 14.5A8.2 8.2 0 0 1 5.8 17.4" />
      <path d="M5 20.8v-3.6h3.6" />
    </Glyph>
  )
}

/** An antique oil lamp with a living flame. */
export function OilLampIcon(props: LucideProps): React.JSX.Element {
  return (
    <Glyph {...props}>
      <path
        className="conidia-lamp-flame"
        d="M12 1.8c2 2.2 3.2 3.8 3.2 5.5a3.2 3.2 0 0 1-6.4 0c0-1.7 1.2-3.3 3.2-5.5z"
      />
      <path d="M9.6 11.2h4.8v2H9.6z" />
      <path d="M4.8 13.2h14.4c0 3.6-3 5.6-7.2 5.6s-7.2-2-7.2-5.6z" />
      <path d="M19.2 14.2c1.8 0 2.6.9 2.6 2s-.9 2-2.6 1.8" />
      <path d="M4.8 14.4 2.4 13" />
      <path d="M12 18.8v1.6M7.6 21.8h8.8" />
    </Glyph>
  )
}
