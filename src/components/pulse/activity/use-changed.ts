import { useState } from "react";

/**
 * False until `value` first differs from what it was on mount, then true for good. Lets a
 * transition animate only when something actually changes, never on the first paint.
 */
export function useChanged<T>(value: T): boolean {
  const [initial] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && !Object.is(initial, value)) setChanged(true);
  return changed;
}
