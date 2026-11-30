/** Tempo's mark: a forest circle with a white heartbeat line. The line gently pulses while Tempo is thinking (static with reduced motion). */
export function TempoAvatar({ size = 40, thinking = false, className = "" }: { size?: number; thinking?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground ${thinking ? "animate-pulse motion-reduce:animate-none" : ""} ${className}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 12.5h4l2.2-5.5 3.6 11 2.6-7.5 1.4 2h5.2" />
      </svg>
    </span>
  );
}
