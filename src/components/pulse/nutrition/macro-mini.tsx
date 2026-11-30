import Link from "next/link";
import { bandStatus, BAND_WORDS } from "@/modules/nutrition/domain/nutrition";
import { fmt0 } from "./format";

/**
 * Compact calories + protein-vs-band summary for the Today screen. Server-renderable (no state).
 * Missing targets show the figure without a verdict.
 */
export function MacroMini({
  kcal,
  kcalTarget,
  proteinG,
  proteinMinG,
  proteinMaxG,
  href = "/nutrition",
  className = "",
}: {
  kcal: number;
  kcalTarget: number | null;
  proteinG: number;
  proteinMinG: number | null;
  proteinMaxG: number | null;
  href?: string;
  className?: string;
}) {
  const status = bandStatus(proteinG, proteinMinG, proteinMaxG);
  const pct = kcalTarget ? Math.min(100, Math.round((kcal / kcalTarget) * 100)) : null;
  const band =
    proteinMinG !== null && proteinMaxG !== null
      ? `${fmt0(proteinMinG)}–${fmt0(proteinMaxG)} g`
      : proteinMinG !== null
        ? `${fmt0(proteinMinG)} g or more`
        : proteinMaxG !== null
          ? `up to ${fmt0(proteinMaxG)} g`
          : null;
  return (
    <section aria-label="Nutrition today" className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Nutrition</h2>
        <Link href={href} className="text-[13px] font-medium text-primary hover:underline">
          Open
        </Link>
      </div>
      <p className="mt-2 text-[15px] tabular-nums">
        <span className="font-display text-xl font-medium">{fmt0(kcal)}</span>
        {kcalTarget ? <span className="text-muted-foreground"> / {fmt0(kcalTarget)} kcal</span> : <span className="text-muted-foreground"> kcal</span>}
      </p>
      {pct !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${pct}% of calorie target`}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
        Protein {fmt0(proteinG)} g
        {status && band ? ` · ${BAND_WORDS[status]} (${band})` : ""}
      </p>
    </section>
  );
}
