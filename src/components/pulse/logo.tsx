import { cn } from "@/lib/utils";

const SIZES = {
  sm: { mark: 24, word: "text-[17px]", tracking: "tracking-[0.18em]" },
  md: { mark: 32, word: "text-[22px]", tracking: "tracking-[0.2em]" },
  lg: { mark: 48, word: "text-[34px]", tracking: "tracking-[0.24em]" },
} as const;

/** The PULSE heartbeat-line mark (same artwork as `public/icons/icon.svg`). Decorative. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
    >
      <rect width="512" height="512" rx="112" className="fill-primary" />
      <g transform="translate(256 256) scale(1.4) translate(-258 -271)">
        <path
          d="M132 276 H212 L238 196 L276 346 L304 276 H340"
          fill="none"
          stroke="white"
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="372" cy="276" r="14" fill="white" />
      </g>
    </svg>
  );
}

/** Mark plus the PULSE wordmark. Pass `markOnly` where space is tight. */
export function Logo({
  size = "md",
  markOnly = false,
  className,
}: {
  size?: keyof typeof SIZES;
  markOnly?: boolean;
  className?: string;
}) {
  const s = SIZES[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={s.mark} />
      {markOnly ? (
        <span className="sr-only">PULSE</span>
      ) : (
        <span className={cn("font-display font-medium leading-none text-foreground", s.word, s.tracking)}>PULSE</span>
      )}
    </span>
  );
}
