"use client";

import * as React from "react";
import { Button } from "@/components/button";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import type { Category } from "@/components/pulse/category-meta";
import { CATEGORY_OPTIONS } from "./plan-logic";

export type CategorySheetTarget = { id: string; title: string; category: Category };

/** Opens after a calendar create: the new activity starts as "Other"; this lets the user say what it is. */
export function ActivityCategorySheet({
  target,
  onClose,
  onChange,
}: {
  target: CategorySheetTarget | null;
  onClose: () => void;
  /** Resolves to an error message, or null when it saved. */
  onChange: (id: string, category: Category) => Promise<string | null>;
}) {
  const [last, setLast] = React.useState(target);
  if (target && target !== last) setLast(target);
  const shown = target ?? last;

  return (
    <Sheet
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={shown ? `What is “${shown.title}”?` : "Category"}
      description="Pick a category so it gets the right colour on your calendar."
      footer={({ close }) => (
        <Button onClick={close} className="ml-auto">
          Done
        </Button>
      )}
    >
      {shown && <CategoryForm key={shown.id} target={shown} onChange={onChange} />}
    </Sheet>
  );
}

function CategoryForm({ target, onChange }: { target: CategorySheetTarget; onChange: (id: string, category: Category) => Promise<string | null> }) {
  const [category, setCategory] = React.useState<Category>(target.category);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  return (
    <div className="space-y-3">
      <Select
        label="Category"
        value={category}
        options={CATEGORY_OPTIONS}
        disabled={saving}
        onValueChange={async (value) => {
          const previous = category;
          setCategory(value as Category);
          setSaving(true);
          const message = await onChange(target.id, value as Category);
          setSaving(false);
          if (message) {
            setCategory(previous);
            setError(message);
          } else setError(null);
        }}
        hint={saving ? "Saving…" : undefined}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
