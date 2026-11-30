"use client";

import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  deleteCustomFoodAction,
  deleteRecipeAction,
  deleteSavedMealAction,
  renameSavedMealAction,
  toggleFavouriteAction,
} from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Tabs } from "@/components/tabs";
import { toast } from "@/components/toast-stack";
import type { FoodView, RecipeView, SavedMealView } from "@/modules/nutrition/types";
import { CustomFoodDialog } from "./custom-food-dialog";
import { foodSummary } from "./food-search";
import { ESTIMATE_HINT, fmt0, macroLine } from "./format";
import { RecipeEditor } from "./recipe-editor";

type Confirm = { title: string; body: string; run: () => Promise<{ ok: boolean; error?: string }> } | null;

/** Custom foods, recipes, saved meals and favourites. */
export function FoodsManager({
  customFoods,
  recipes,
  savedMeals,
  favourites,
}: {
  customFoods: FoodView[];
  recipes: RecipeView[];
  savedMeals: SavedMealView[];
  favourites: FoodView[];
}) {
  const [tab, setTab] = useState("foods");
  const [foodDialog, setFoodDialog] = useState<{ food: FoodView | null } | null>(null);
  const [recipeDialog, setRecipeDialog] = useState<{ recipe: RecipeView | null } | null>(null);
  const [rename, setRename] = useState<SavedMealView | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  async function unfavourite(f: FoodView) {
    const res = await toggleFavouriteAction({ foodId: f.id, favourite: false });
    if (!res.ok) toast(res.error, { type: "error" });
  }

  const rowCls = "flex min-h-14 items-center gap-3 border-b border-border py-2";
  const iconBtn = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <Button variant="ghost" size="icon" aria-label={label} onClick={onClick}>
      {icon}
    </Button>
  );

  return (
    <div className="space-y-5">
      <Tabs
        label="Foods"
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "foods", label: "My foods", count: customFoods.length },
          { value: "recipes", label: "Recipes", count: recipes.length },
          { value: "meals", label: "Saved meals", count: savedMeals.length },
          { value: "favourites", label: "Favourites", count: favourites.length },
        ]}
      />

      {tab === "foods" && (
        <div>
          <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} className="min-h-11" onClick={() => setFoodDialog({ food: null })}>
            Create custom food
          </Button>
          {customFoods.length === 0 ? (
            <EmptyState scene="inbox" title="No custom foods yet" description="Add packaged or home foods with their own serving sizes (for example 1 katori)." className="mt-6" />
          ) : (
            <ul className="mt-3">
              {customFoods.map((f) => (
                <li key={f.id} className={rowCls}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">
                      {f.name}
                      {f.dataQuality === "estimate" && (
                        <span title={ESTIMATE_HINT} className="ml-1 text-muted-foreground">
                          ≈
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">{foodSummary(f)}</p>
                  </div>
                  {iconBtn("Edit", <Pencil aria-hidden className="size-4" />, () => setFoodDialog({ food: f }))}
                  {iconBtn("Delete", <Trash2 aria-hidden className="size-4" />, () =>
                    setConfirm({
                      title: `Delete ${f.name}?`,
                      body: "Meals you already logged keep their numbers. You can't undo this.",
                      run: async () => deleteCustomFoodAction({ id: f.id, baseVersion: f.version }),
                    }),
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "recipes" && (
        <div>
          <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} className="min-h-11" onClick={() => setRecipeDialog({ recipe: null })}>
            New recipe
          </Button>
          {recipes.length === 0 ? (
            <EmptyState scene="inbox" title="No recipes yet" description="Combine foods into a dish and log it by the serving." className="mt-6" />
          ) : (
            <ul className="mt-3">
              {recipes.map((r) => (
                <li key={r.id} className={rowCls}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">
                      {r.name}
                      {r.isEstimate && (
                        <span title={ESTIMATE_HINT} className="ml-1 text-muted-foreground">
                          ≈
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">
                      Per serving: {macroLine(r.perServing)} · makes {r.yieldServings}
                    </p>
                  </div>
                  {iconBtn("Edit", <Pencil aria-hidden className="size-4" />, () => setRecipeDialog({ recipe: r }))}
                  {iconBtn("Delete", <Trash2 aria-hidden className="size-4" />, () =>
                    setConfirm({
                      title: `Delete ${r.name}?`,
                      body: "Meals you already logged keep their numbers.",
                      run: async () => deleteRecipeAction({ id: r.id, baseVersion: r.version }),
                    }),
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "meals" &&
        (savedMeals.length === 0 ? (
          <EmptyState scene="inbox" title="No saved meals yet" description="Open a meal's log screen and choose “Save this meal as…”." />
        ) : (
          <ul>
            {savedMeals.map((m) => (
              <li key={m.id} className={rowCls}>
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
                {iconBtn("Rename", <Pencil aria-hidden className="size-4" />, () => setRename(m))}
                {iconBtn("Delete", <Trash2 aria-hidden className="size-4" />, () =>
                  setConfirm({
                    title: `Delete ${m.name}?`,
                    body: "Meals you already logged are not affected.",
                    run: async () => deleteSavedMealAction({ id: m.id, baseVersion: m.version }),
                  }),
                )}
              </li>
            ))}
          </ul>
        ))}

      {tab === "favourites" &&
        (favourites.length === 0 ? (
          <EmptyState scene="inbox" title="No favourites yet" description="Star a food while logging it and it will be easy to find here." />
        ) : (
          <ul>
            {favourites.map((f) => (
              <li key={f.id} className={rowCls}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">{f.name}</p>
                  <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">{foodSummary(f)}</p>
                </div>
                {iconBtn("Remove from favourites", <Star aria-hidden className="size-4 fill-current text-warning" />, () => void unfavourite(f))}
              </li>
            ))}
          </ul>
        ))}

      <CustomFoodDialog open={foodDialog !== null} onOpenChange={(o) => !o && setFoodDialog(null)} food={foodDialog?.food} onSaved={() => toast.success("Saved")} />
      <RecipeEditor open={recipeDialog !== null} onOpenChange={(o) => !o && setRecipeDialog(null)} recipe={recipeDialog?.recipe ?? null} />
      <RenameDialog meal={rename} onClose={() => setRename(null)} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

function RenameDialog({ meal, onClose }: { meal: SavedMealView | null; onClose: () => void }) {
  return (
    <Dialog open={meal !== null} onOpenChange={(o) => !o && onClose()} size="sm" title="Rename saved meal">
      {meal && <RenameForm key={meal.id} meal={meal} onClose={onClose} />}
    </Dialog>
  );
}

function RenameForm({ meal, onClose }: { meal: SavedMealView; onClose: () => void }) {
  const [name, setName] = useState(meal.name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setPending(true);
        const res = await renameSavedMealAction({ id: meal.id, baseVersion: meal.version, name: name.trim() });
        setPending(false);
        if (!res.ok) return void setError(res.error);
        onClose();
      }}
    >
      <Input label="Name" value={name} onValueChange={setName} maxLength={120} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Save
        </Button>
      </div>
    </form>
  );
}

function ConfirmDialog({ confirm, onClose }: { confirm: Confirm; onClose: () => void }) {
  const [last, setLast] = useState(confirm);
  if (confirm && confirm !== last) setLast(confirm);
  const shown = confirm ?? last;
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={confirm !== null} onOpenChange={(o) => !o && onClose()} size="sm" title={shown?.title ?? ""} description={shown?.body}>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          loading={pending}
          onClick={async () => {
            if (!shown) return;
            setPending(true);
            const res = await shown.run();
            setPending(false);
            if (!res.ok) toast(res.error ?? "Couldn't delete.", { type: "error" });
            else toast.success("Deleted");
            onClose();
          }}
        >
          Delete
        </Button>
      </div>
    </Dialog>
  );
}
