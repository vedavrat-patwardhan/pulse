"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import { searchFoodsAction } from "@/app/(app)/nutrition/actions";
import { SearchInput } from "@/components/search-input";
import { macrosFor } from "@/modules/nutrition/domain/nutrition";
import type { FoodView } from "@/modules/nutrition/types";
import { fmt0 } from "./format";
import { defaultPortion, portionGrams } from "./portion";

/** One-line description of a food at its default portion: "1 roti (40 g) · 100 kcal". */
export function foodSummary(food: FoodView): string {
  const { quantity, portion } = defaultPortion(food);
  const grams = portionGrams(food, quantity, portion);
  if (grams === null) return "";
  const m = macrosFor(food, grams);
  const label = portion.unit === "serving" || portion.unit === "piece" ? portion.label : `${quantity} ${portion.unit}`;
  return `${label} · ${fmt0(m.kcal)} kcal`;
}

export function FoodRow({ food, onPick }: { food: FoodView; onPick: (f: FoodView) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(food)}
        className="flex min-h-14 w-full items-center gap-3 border-b border-border px-1 py-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[15px] font-medium">
            <span className="truncate">{food.name}</span>
            {food.dataQuality === "estimate" && (
              <span title="Approximate values" className="shrink-0 text-[13px] text-muted-foreground">
                ≈
              </span>
            )}
            {food.isFavourite && <Star aria-label="Favourite" className="size-3.5 shrink-0 fill-current text-warning" />}
          </span>
          <span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">{foodSummary(food)}</span>
        </span>
        {food.isOwn && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Yours</span>}
      </button>
    </li>
  );
}

/** Debounced server search over app + own foods. */
export function FoodSearch({
  onPick,
  placeholder = "Search foods (dal, dahi, roti…)",
  footer,
  autoFocus,
}: {
  onPick: (f: FoodView) => void;
  placeholder?: string;
  footer?: (query: string) => React.ReactNode;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(q: string) {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults(null);
      setError(null);
      return;
    }
    setLoading(true);
    const res = await searchFoodsAction({ q: trimmed, limit: 20 });
    setLoading(false);
    if (res.ok) {
      setResults(res.data);
      setError(null);
    } else setError(res.error);
  }

  return (
    <div>
      <SearchInput
        aria-label="Search foods"
        placeholder={placeholder}
        value={query}
        onValueChange={setQuery}
        onSearch={run}
        loading={loading}
        shortcut={null}
        autoFocus={autoFocus}
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {results && (
        <div className="mt-2">
          {results.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No foods match “{query.trim()}”.</p>
          ) : (
            <ul>
              {results.map((f) => (
                <FoodRow key={f.id} food={f} onPick={onPick} />
              ))}
            </ul>
          )}
          {footer?.(query.trim())}
        </div>
      )}
    </div>
  );
}
