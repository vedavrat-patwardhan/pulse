"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateEntryQuantityAction } from "@/app/(app)/nutrition/actions";
import { mutate } from "@/offline/mutate";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { StepperInput } from "@/components/stepper-input";
import { toast } from "@/components/toast-stack";
import { rescaleEntry } from "@/modules/nutrition/domain/nutrition";
import type { EntryView } from "@/modules/nutrition/types";
import { ESTIMATE_HINT, fmt0, macroLine } from "./format";
import { portionOptions, portionGrams, portionValue, type Portion } from "./portion";
import { QuantityPicker } from "./quantity-picker";

/** Change an entry's quantity/portion; macros preview live from the logged snapshot. */
export function EntryEditor({ entry, onClose }: { entry: EntryView | null; onClose: () => void }) {
  const [last, setLast] = useState(entry);
  if (entry && entry !== last) setLast(entry);
  const shown = entry ?? last;
  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="sm"
      title={shown?.name ?? "Edit entry"}
      description="Macros scale from what was logged; later changes to the food don't rewrite this meal."
    >
      {shown && <Form key={shown.id + shown.version} entry={shown} onClose={onClose} />}
    </Dialog>
  );
}

function Form({ entry, onClose }: { entry: EntryView; onClose: () => void }) {
  const router = useRouter();
  const food = entry.basis ? { basis: entry.basis, gramsPerPiece: entry.gramsPerPiece, servings: entry.servings } : null;
  const initialPortion: Portion | null = food
    ? (portionOptions(food).find((p) => p.value === portionValue(entry.unit, entry.servingId)) ?? portionOptions(food)[0]!)
    : null;
  const [quantity, setQuantity] = useState(entry.quantity);
  const [portion, setPortion] = useState<Portion | null>(initialPortion);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const grams = food && portion ? portionGrams(food, quantity, portion) : null;
  const preview = rescaleEntry(
    { ...entry.macros, quantity: entry.quantity, grams: entry.grams },
    { quantity, grams: food ? grams : null },
  );

  async function save() {
    setPending(true);
    setError(null);
    const input = {
      id: entry.id,
      baseVersion: entry.version,
      quantity,
      ...(portion ? { unit: portion.unit, servingId: portion.servingId } : {}),
    };
    const res = await mutate({ name: "food.updateQuantity", payload: input, fallback: undefined }, () => updateEntryQuantityAction(input));
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      if (res.code === "conflict") router.refresh();
      return;
    }
    toast.success("Updated");
    onClose();
  }

  return (
    <div className="space-y-4">
      {food && portion ? (
        <QuantityPicker food={food} quantity={quantity} portion={portion} onChange={(q, p) => (setQuantity(q), setPortion(p))} />
      ) : (
        <StepperInput label={entry.recipeId ? "Servings" : "Quantity"} value={quantity} onValueChange={setQuantity} min={0.25} max={100} step={0.5} largeStep={1} format={{ maximumFractionDigits: 2 }} />
      )}
      <p className="text-sm tabular-nums" aria-live="polite">
        {entry.isEstimate && (
          <span title={ESTIMATE_HINT} className="mr-1 text-muted-foreground">
            ≈
          </span>
        )}
        {macroLine(preview)}
        {preview.fibreG !== null && <span className="text-muted-foreground"> · fibre {fmt0(preview.fibreG)} g</span>}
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
        <Button onClick={save} loading={pending}>
          Save
        </Button>
      </div>
    </div>
  );
}
