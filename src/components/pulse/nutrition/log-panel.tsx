"use client";

import { ArrowLeft, Plus, Repeat, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import {
  copyMealAction,
  deleteEntryAction,
  logFoodAction,
  logSavedMealAction,
  saveMealAsAction,
  toggleFavouriteAction,
} from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { StepperInput } from "@/components/stepper-input";
import { Tabs } from "@/components/tabs";
import { toast } from "@/components/toast-stack";
import { addDays } from "@/lib/local-date";
import { mutate } from "@/offline/mutate";
import { MEAL_LABEL, macrosFor, scaleMacros, type MealType } from "@/modules/nutrition/domain/nutrition";
import type { FoodView, RecipeView, SavedMealView } from "@/modules/nutrition/types";
import { CustomFoodDialog } from "./custom-food-dialog";
import { FoodRow, FoodSearch } from "./food-search";
import { ESTIMATE_HINT, fmt0, macroLine } from "./format";
import { defaultPortion, portionGrams, type Portion } from "./portion";
import { QuantityPicker } from "./quantity-picker";

export type LogPanelProps = {
  meal: MealType;
  date: string;
  backHref: string;
  recent: FoodView[];
  favourites: FoodView[];
  savedMeals: SavedMealView[];
  recipes: RecipeView[];
  yesterday: { count: number; kcal: number } | null;
  current: { mealId: string | null; count: number };
};

type Staged = { kind: "food"; food: FoodView } | { kind: "recipe"; recipe: RecipeView };

/** Food search and logging for one meal: search, Recent | Favourites | Saved meals | Recipes, quantity step, repeat yesterday. */
export function LogPanel(props: LogPanelProps) {
  const { meal, date, backHref } = props;
  const router = useRouter();
  const label = MEAL_LABEL[meal];
  const [staged, setStaged] = useState<Staged | null>(null);
  const [tab, setTab] = useState("recent");
  const [creating, setCreating] = useState(false);
  const [quick, setQuick] = useState(false);
  const [saveAs, setSaveAs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);

  const undoable = (name: string, id: string) =>
    toast.success(`Added ${name} to ${label.toLowerCase()}`, {
      action: {
        label: "Undo",
        onClick: () => {
          void mutate({ name: "food.delete", payload: { id, baseVersion: 1 }, fallback: undefined }, () => deleteEntryAction({ id, baseVersion: 1 })).then((r) => {
            if (r.ok) {
              setAdded((n) => Math.max(0, n - 1));
              router.refresh();
            } else toast(r.error, { type: "error" });
          });
        },
      },
    });

  async function repeat() {
    setBusy(true);
    const res = await copyMealAction({ fromDate: addDays(date, -1), fromType: meal, toDate: date, toType: meal, idPrefix: uuidv7() });
    setBusy(false);
    if (!res.ok) return void toast(res.error, { type: "error" });
    toast.success(`Repeated ${label.toLowerCase()} (${res.data.count} ${res.data.count === 1 ? "item" : "items"})`);
    router.push(backHref);
  }

  async function addSaved(m: SavedMealView) {
    setBusy(true);
    const res = await logSavedMealAction({ savedMealId: m.id, localDate: date, mealType: meal, idPrefix: uuidv7() });
    setBusy(false);
    if (!res.ok) return void toast(res.error, { type: "error" });
    setAdded((n) => n + 1);
    toast.success(`Added ${m.name} to ${label.toLowerCase()}`);
    router.refresh();
  }

  if (staged) {
    return (
      <Stage
        staged={staged}
        meal={meal}
        date={date}
        onBack={() => setStaged(null)}
        onAdded={(name, id) => {
          setAdded((n) => n + 1);
          undoable(name, id);
          setStaged(null);
          router.refresh();
        }}
      />
    );
  }

  const list = (foods: FoodView[], empty: string) =>
    foods.length === 0 ? (
      <p className="py-6 text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul>
        {foods.map((f) => (
          <FoodRow key={f.id} food={f} onPick={(food) => setStaged({ kind: "food", food })} />
        ))}
      </ul>
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {props.yesterday && (
          <Button variant="secondary" className="min-h-11" icon={<Repeat aria-hidden className="size-4" />} loading={busy} onClick={repeat}>
            Repeat yesterday&apos;s {label.toLowerCase()} · {fmt0(props.yesterday.kcal)} kcal
          </Button>
        )}
        {props.current.mealId && props.current.count > 0 && (
          <Button variant="ghost" className="min-h-11" onClick={() => setSaveAs(true)}>
            Save this meal as…
          </Button>
        )}
        <Link href={backHref} className="ml-auto inline-flex min-h-11 items-center rounded-full px-4 text-[14px] font-medium text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
          {added > 0 ? `Done (${added} added)` : "Done"}
        </Link>
      </div>

      <FoodSearch
        onPick={(food) => setStaged({ kind: "food", food })}
        footer={(q) => (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Plus aria-hidden className="size-4" />} onClick={() => setCreating(true)}>
              Create custom food{q ? ` “${q}”` : ""}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setQuick(true)}>
              Quick add (no food)
            </Button>
          </div>
        )}
      />

      <Tabs
        label="Food sources"
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "recent", label: "Recent" },
          { value: "favourites", label: "Favourites" },
          { value: "meals", label: "Saved meals" },
          { value: "recipes", label: "Recipes" },
        ]}
      />
      <div>
        {tab === "recent" && list(props.recent, "Foods you log will show up here for one-tap repeats.")}
        {tab === "favourites" && list(props.favourites, "Star a food while logging it to keep it here.")}
        {tab === "meals" &&
          (props.savedMeals.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">Log a meal, then choose “Save this meal as…” to reuse it in one tap.</p>
          ) : (
            <ul>
              {props.savedMeals.map((m) => (
                <li key={m.id} className="flex min-h-14 items-center gap-3 border-b border-border py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">
                      {m.name}
                      {m.isEstimate && (
                        <span title={ESTIMATE_HINT} className="ml-1 text-muted-foreground">
                          ≈
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">
                      {m.items.map((i) => i.name).join(" · ")} · {fmt0(m.macros.kcal)} kcal
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => void addSaved(m)}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          ))}
        {tab === "recipes" &&
          (props.recipes.length === 0 ? (
            <EmptyState scene="inbox" title="No recipes yet" description="Build one under Foods to log it by the serving." action={<Link href="/nutrition/foods" className="text-sm font-medium text-primary hover:underline">Open foods</Link>} />
          ) : (
            <ul>
              {props.recipes.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setStaged({ kind: "recipe", recipe: r })}
                    className="flex min-h-14 w-full items-center gap-3 border-b border-border py-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{r.name}</span>
                      <span className="block text-[12.5px] text-muted-foreground tabular-nums">1 serving · {fmt0(r.perServing.kcal)} kcal</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </div>

      <CustomFoodDialog open={creating} onOpenChange={setCreating} onSaved={(food) => setStaged({ kind: "food", food })} />
      <QuickAddDialog open={quick} onOpenChange={setQuick} meal={meal} date={date} onAdded={(name, id) => (setAdded((n) => n + 1), undoable(name, id), router.refresh())} />
      <SaveAsDialog open={saveAs} onOpenChange={setSaveAs} mealId={props.current.mealId} />
    </div>
  );
}

function Stage({
  staged,
  meal,
  date,
  onBack,
  onAdded,
}: {
  staged: Staged;
  meal: MealType;
  date: string;
  onBack: () => void;
  onAdded: (name: string, entryId: string) => void;
}) {
  const food = staged.kind === "food" ? staged.food : null;
  const recipe = staged.kind === "recipe" ? staged.recipe : null;
  const initial = food ? defaultPortion(food) : null;
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [portion, setPortion] = useState<Portion | null>(initial?.portion ?? null);
  const [fav, setFav] = useState(food?.isFavourite ?? false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = food?.name ?? recipe?.name ?? "";
  const grams = food && portion ? portionGrams(food, quantity, portion) : null;
  const macros = food ? (grams !== null ? macrosFor(food, grams) : null) : recipe ? scaleMacros(recipe.perServing, quantity) : null;
  const isEstimate = food ? food.dataQuality === "estimate" : (recipe?.isEstimate ?? false);

  async function add() {
    setPending(true);
    setError(null);
    const id = uuidv7();
    const input = {
      id,
      localDate: date,
      mealType: meal,
      ...(food && portion ? { foodId: food.id, unit: portion.unit, servingId: portion.servingId } : { recipeId: recipe!.id, unit: "serving" as const }),
      quantity,
    };
    const res = await mutate({ name: "food.log", payload: input, fallback: undefined }, () => logFoodAction(input));
    setPending(false);
    if (!res.ok) return void setError(res.error);
    onAdded(name, id);
  }

  async function toggleFav() {
    if (!food) return;
    const next = !fav;
    setFav(next);
    const res = await toggleFavouriteAction({ foodId: food.id, favourite: next });
    if (!res.ok) {
      setFav(!next);
      toast(res.error, { type: "error" });
    }
  }

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" icon={<ArrowLeft aria-hidden className="size-4" />} onClick={onBack}>
        Back to search
      </Button>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-medium">
            {name}
            {isEstimate && (
              <span title={ESTIMATE_HINT} className="ml-1.5 text-muted-foreground">
                ≈
              </span>
            )}
          </h2>
          <p className="text-[13px] text-muted-foreground">
            {isEstimate ? "≈ estimate. " : ""}
            {food ? `${food.source}${food.brand ? ` · ${food.brand}` : ""}` : "Recipe"}
          </p>
        </div>
        {food && (
          <Button variant="ghost" size="icon" aria-label={fav ? "Remove from favourites" : "Add to favourites"} aria-pressed={fav} onClick={() => void toggleFav()}>
            <Star aria-hidden className={`size-5 ${fav ? "fill-current text-warning" : ""}`} />
          </Button>
        )}
      </div>

      {food && portion ? (
        <QuantityPicker food={food} quantity={quantity} portion={portion} onChange={(q, p) => (setQuantity(q), setPortion(p))} />
      ) : (
        <StepperInput label="Servings" value={quantity} onValueChange={setQuantity} min={0.25} max={100} step={0.5} largeStep={1} format={{ maximumFractionDigits: 2 }} />
      )}

      <p className="text-[15px] tabular-nums" aria-live="polite">
        {macros ? macroLine(macros) : "Pick a size that fits this food."}
        {macros?.fibreG != null && <span className="text-muted-foreground"> · fibre {fmt0(macros.fibreG)} g</span>}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button className="min-h-11" onClick={() => void add()} loading={pending} disabled={!macros}>
        Add to {MEAL_LABEL[meal].toLowerCase()}
      </Button>
    </div>
  );
}

function QuickAddDialog({
  open,
  onOpenChange,
  meal,
  date,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  meal: MealType;
  date: string;
  onAdded: (name: string, id: string) => void;
}) {
  const [f, setF] = useState({ name: "", kcal: "", p: "", c: "", fat: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    if (!f.name.trim() || f.kcal.trim() === "") return void setError("Add a name and the calories.");
    setPending(true);
    setError(null);
    const id = uuidv7();
    const input = {
      id,
      localDate: date,
      mealType: meal,
      custom: { name: f.name.trim(), kcal: Number(f.kcal), proteinG: Number(f.p || 0), carbsG: Number(f.c || 0), fatG: Number(f.fat || 0) },
      quantity: 1,
      unit: "serving" as const,
    };
    const res = await mutate({ name: "food.log", payload: input, fallback: undefined }, () => logFoodAction(input));
    setPending(false);
    if (!res.ok) return void setError(res.error);
    onAdded(f.name.trim(), id);
    setF({ name: "", kcal: "", p: "", c: "", fat: "" });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="sm" title="Quick add" description="A one-off entry without saving a food. It is counted as an estimate.">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input label="What did you have?" value={f.name} onValueChange={set("name")} maxLength={120} required />
        <div className="grid grid-cols-2 gap-3">
          <Input label="kcal" type="number" inputMode="decimal" min={0} value={f.kcal} onValueChange={set("kcal")} required />
          <Input label="Protein g" type="number" inputMode="decimal" min={0} value={f.p} onValueChange={set("p")} />
          <Input label="Carbs g" type="number" inputMode="decimal" min={0} value={f.c} onValueChange={set("c")} />
          <Input label="Fat g" type="number" inputMode="decimal" min={0} value={f.fat} onValueChange={set("fat")} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            Add
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SaveAsDialog({ open, onOpenChange, mealId }: { open: boolean; onOpenChange: (o: boolean) => void; mealId: string | null }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!mealId || !name.trim()) return void setError("Give the meal a name.");
    setPending(true);
    setError(null);
    const res = await saveMealAsAction({ id: uuidv7(), mealId, name: name.trim() });
    setPending(false);
    if (!res.ok) return void setError(res.error);
    toast.success(`Saved “${res.data.name}”`);
    setName("");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="sm" title="Save this meal as…" description="Foods and recipes in this meal become a bundle you can add in one tap.">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input label="Name" placeholder="Usual breakfast" value={name} onValueChange={setName} maxLength={120} required />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
