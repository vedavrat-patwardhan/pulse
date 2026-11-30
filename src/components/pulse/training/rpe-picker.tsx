"use client";

/** 1–10 effort buttons. Tapping the chosen value again clears it. */
export function RpePicker({ value, onChange, label = "Effort (RPE)" }: { value: number | null; onChange: (v: number | null) => void; label?: string }) {
  return (
    <div>
      <p id="rpe-label" className="text-[13px] font-medium">{label}</p>
      <div role="radiogroup" aria-labelledby="rpe-label" className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={`min-h-11 rounded-[8px] text-[15px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
              value === n ? "bg-primary text-primary-foreground" : "border border-border hover:bg-accent"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-muted-foreground">1 is very easy, 10 is as hard as it gets.</p>
    </div>
  );
}
