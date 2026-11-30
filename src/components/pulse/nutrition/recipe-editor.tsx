"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { uuidv7 } from "uuidv7";
import { createRecipeAction, foodsByIdsAction, updateRecipeAction } from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Input } from "@/components/input";
import { Skeleton } from "@/components/skeleton";
import { macrosFor, recipePerServing } from "@/modules/nutrition/domain/nutrition";
import type { FoodView, RecipeView } from "@/modules/nutrition/types";
import { FoodSearch } from "./food-search";
import { ESTIMATE_HINT, fmt0, macroLine } from "./format";
import { defaultPortion, portionGrams, portionOptions, portionValue, type Portion } from "./portion";
import { QuantityPicker } from "./quantity-picker";

type Row = { key: string; food: FoodView; quantity: number; portion: Portion };

export function RecipeEditor({
  open,
  onOpenChange,
  recipe,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipe: RecipeView | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title={recipe ? "Edit recipe" : "New recipe"} description="Nutrition is worked out from the ingredients and shared across the servings it makes.">
      {open && <Form key={recipe?.id ?? "new"} recipe={recipe} onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function Form({ recipe, onClose }: { recipe: RecipeView | null; onClose: () => void }) {
  const [name, setName] = useState(recipe?.name ?? "");
  const [yieldText, setYieldText] = useState(recipe ? String(recipe.yieldServings) : "2");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(Boolean(recipe));
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!recipe) return;
    let alive = true;
    void foodsByIdsAction(recipe.ingredients.map((i) => i.foodId)).then((res) => {
      if (!alive) return;
      if (res.ok) {
        const byId = new Map(res.data.map((f) => [f.id, f]));
        setRows(
          recipe.ingredients.flatMap((i): Row[] => {
            const food = byId.get(i.foodId);
            if (!food) return [];
            const portion = portionOptions(food).find((p) => p.value === portionValue(i.unit, i.servingId)) ?? defaultPortion(food).portion;
            return [{ key: i.id, food, quantity: i.quantity, portion }];
          }),
        );
      } else setError(res.error);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [recipe]);

  const yieldServings = Number(yieldText);
  let per: ReturnType<typeof recipePerServing> | null = null;
  if (rows.length > 0 && yieldServings > 0) {
    const parts = rows.flatMap((r) => {
      const grams = portionGrams(r.food, r.quantity, r.portion);
      return grams === null ? [] : [{ food: r.food, grams }];
    });
    if (parts.length === rows.length) per = recipePerServing(parts, yieldServings);
  }

  async function save() {
    if (!name.trim() || !(yieldServings > 0) || rows.length === 0) return void setError("Add a name, the number of servings and at least one ingredient.");
    setPending(true);
    setError(null);
    const body = {
      name: name.trim(),
      yieldServings,
      ingredients: rows.map((r) => ({ foodId: r.food.id, quantity: r.quantity, unit: r.portion.unit, servingId: r.portion.servingId })),
    };
    const res = recipe
      ? await updateRecipeAction({ ...body, id: recipe.id, baseVersion: recipe.version })
      : await createRecipeAction({ ...body, id: uuidv7() });
    setPending(false);
    if (!res.ok) return void setError(res.error);
    onClose();
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
        <Input label="Recipe name" value={name} onValueChange={setName} maxLength={120} />
        <Input label="Makes (servings)" type="number" inputMode="decimal" min={0} value={yieldText} onValueChange={setYieldText} />
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">Ingredients</p>
        {loading && <Skeleton width="100%" height={48} />}
        {rows.map((r) => (
          <div key={r.key} className="space-y-2 rounded-[10px] border border-border p-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-[14px] font-medium">{r.food.name}</p>
              <Button variant="ghost" size="icon" aria-label={`Remove ${r.food.name}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                <X aria-hidden className="size-4" />
              </Button>
            </div>
            <QuantityPicker
              food={r.food}
              quantity={r.quantity}
              portion={r.portion}
              onChange={(q, p) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, quantity: q, portion: p } : x)))}
            />
            {(() => {
              const grams = portionGrams(r.food, r.quantity, r.portion);
              return grams === null ? null : <p className="text-[12.5px] text-muted-foreground tabular-nums">{fmt0(macrosFor(r.food, grams).kcal)} kcal</p>;
            })()}
          </div>
        ))}
        {adding ? (
          <div className="rounded-[10px] border border-border p-3">
            <FoodSearch
              autoFocus
              onPick={(food) => {
                const { quantity, portion } = defaultPortion(food);
                setRows((rs) => [...rs, { key: uuidv7(), food, quantity, portion }]);
                setAdding(false);
              }}
            />
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="sm" icon={<Plus aria-hidden className="size-4" />} onClick={() => setAdding(true)}>
            Add ingredient
          </Button>
        )}
      </div>

      <p className="text-sm tabular-nums" aria-live="polite">
        {per ? (
          <>
            <span className="text-muted-foreground">Per serving: </span>
            {per.isEstimate && (
              <span title={ESTIMATE_HINT} className="text-muted-foreground">
                ≈{" "}
              </span>
            )}
            {macroLine(per.macros)}
          </>
        ) : (
          <span className="text-muted-foreground">Add ingredients to see nutrition per serving.</span>
        )}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button onClick={() => void save()} loading={pending} disabled={loading}>
          {recipe ? "Save recipe" : "Create recipe"}
        </Button>
      </div>
    </div>
  );
}
