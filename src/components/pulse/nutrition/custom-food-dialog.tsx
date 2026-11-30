"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { createCustomFoodAction, updateCustomFoodAction } from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import type { FoodView } from "@/modules/nutrition/types";

type Basis = "per_100g" | "per_100ml" | "per_piece";
type Row = { id?: string; label: string; grams: string };

const num = (s: string) => (s.trim() === "" ? null : Number(s));
const BASIS_LABEL: Record<Basis, string> = { per_100g: "Per 100 g", per_100ml: "Per 100 ml", per_piece: "Per piece" };

/** Create (or edit) a custom food with its serving sizes. */
export function CustomFoodDialog({
  open,
  onOpenChange,
  food,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  food?: FoodView | null;
  onSaved: (food: FoodView) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={food ? "Edit custom food" : "Create custom food"}
      description="Values are for the basis you choose (per 100 g, per 100 ml or per piece). Past meals keep the numbers they were logged with."
    >
      {open && <Form key={food?.id ?? "new"} food={food ?? null} onClose={() => onOpenChange(false)} onSaved={onSaved} />}
    </Dialog>
  );
}

function Form({ food, onClose, onSaved }: { food: FoodView | null; onClose: () => void; onSaved: (f: FoodView) => void }) {
  const [name, setName] = useState(food?.name ?? "");
  const [aliases, setAliases] = useState(food?.aliases.join(", ") ?? "");
  const [basis, setBasis] = useState<Basis>(food?.basis ?? "per_100g");
  const [kcal, setKcal] = useState(food ? String(food.kcal) : "");
  const [protein, setProtein] = useState(food ? String(food.proteinG) : "");
  const [carbs, setCarbs] = useState(food ? String(food.carbsG) : "");
  const [fat, setFat] = useState(food ? String(food.fatG) : "");
  const [fibre, setFibre] = useState(food?.fibreG != null ? String(food.fibreG) : "");
  const [gpp, setGpp] = useState(food?.gramsPerPiece ? String(food.gramsPerPiece) : "");
  const [quality, setQuality] = useState<"label" | "estimate">(food?.dataQuality === "label" ? "label" : "estimate");
  const [rows, setRows] = useState<Row[]>(food?.servings.map((s) => ({ id: s.id, label: s.label, grams: String(s.grams) })) ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const body = {
      name,
      aliases: aliases.split(",").map((a) => a.trim()).filter(Boolean),
      basis,
      kcal: Number(kcal),
      proteinG: Number(protein || 0),
      carbsG: Number(carbs || 0),
      fatG: Number(fat || 0),
      fibreG: num(fibre),
      gramsPerPiece: basis === "per_piece" ? num(gpp) : null,
      dataQuality: quality,
      servings: rows
        .filter((r) => r.label.trim() && r.grams.trim())
        .map((r, i) => ({ id: r.id, label: r.label.trim(), grams: Number(r.grams), isDefault: i === 0 })),
    };
    if (!name.trim() || kcal.trim() === "" || Number.isNaN(Number(kcal))) {
      setError("Add a name and the calories.");
      return;
    }
    setPending(true);
    const res = food
      ? await updateCustomFoodAction({ ...body, id: food.id, baseVersion: food.version })
      : await createCustomFoodAction({ ...body, id: uuidv7() });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(res.data);
    onClose();
  }

  const unitWord = basis === "per_100ml" ? "ml" : "g";
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Input label="Name" value={name} onValueChange={setName} maxLength={120} required />
      <Input label="Also known as" hint="Comma separated, e.g. dahi, yogurt" value={aliases} onValueChange={setAliases} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="Values are" value={basis} onValueChange={(v) => setBasis(v as Basis)} options={(Object.keys(BASIS_LABEL) as Basis[]).map((b) => ({ value: b, label: BASIS_LABEL[b] }))} />
        {basis === "per_piece" && (
          <Input label="Grams in one piece" type="number" inputMode="decimal" min={0} value={gpp} onValueChange={setGpp} required />
        )}
        <Select
          label="Source of values"
          value={quality}
          onValueChange={(v) => setQuality(v as "label" | "estimate")}
          options={[
            { value: "label", label: "Packet label" },
            { value: "estimate", label: "My estimate" },
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Input label="kcal" type="number" inputMode="decimal" min={0} value={kcal} onValueChange={setKcal} required />
        <Input label="Protein g" type="number" inputMode="decimal" min={0} value={protein} onValueChange={setProtein} />
        <Input label="Carbs g" type="number" inputMode="decimal" min={0} value={carbs} onValueChange={setCarbs} />
        <Input label="Fat g" type="number" inputMode="decimal" min={0} value={fat} onValueChange={setFat} />
        <Input label="Fibre g" type="number" inputMode="decimal" min={0} value={fibre} onValueChange={setFibre} hint="Optional" />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Serving sizes</p>
        <p className="text-[12.5px] text-muted-foreground">The first one is the default, e.g. “1 katori” = 150 {unitWord}.</p>
        {rows.map((r, i) => (
          <div key={r.id ?? i} className="flex items-end gap-2">
            <Input className="flex-1" label={i === 0 ? "Label" : undefined} aria-label="Serving label" placeholder="1 katori" value={r.label} onValueChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, label: v } : x)))} />
            <Input className="w-28" label={i === 0 ? `${unitWord}` : undefined} aria-label={`Serving ${unitWord}`} type="number" inputMode="decimal" min={0} value={r.grams} onValueChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, grams: v } : x)))} />
            <Button type="button" variant="ghost" size="icon" aria-label="Remove serving" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
              <X aria-hidden className="size-4" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="secondary" size="sm" icon={<Plus aria-hidden className="size-4" />} onClick={() => setRows((rs) => [...rs, { label: "", grams: "" }])}>
          Add serving size
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {food ? "Save changes" : "Create food"}
        </Button>
      </div>
    </form>
  );
}
