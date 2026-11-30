"use client";

import * as React from "react";
import { useFormContext, type Path } from "react-hook-form";
import { Input } from "@/components/input";
import type { FormValues } from "./form-model";

/** Reads `a.b.c` from a nested object (form values or RHF errors). */
export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), obj);
}

/** The current error message for a field name, if any. */
export function useFieldError(name: string): string | undefined {
  const { formState } = useFormContext<FormValues>();
  const err = getPath(formState.errors, name) as { message?: unknown } | undefined;
  return typeof err?.message === "string" ? err.message : undefined;
}

/** Sets a form value and marks it dirty; revalidation of fields in error happens in the wizard. */
export function useSetValue() {
  const { setValue } = useFormContext<FormValues>();
  return React.useCallback(
    (name: string, value: unknown) => setValue(name as Path<FormValues>, value as never, { shouldDirty: true }),
    [setValue],
  );
}

interface TextFieldProps {
  name: string;
  label: string;
  hint?: React.ReactNode;
  /** Unit shown after the value, e.g. "cm". */
  unit?: string;
  /** Numeric keyboard + number input. */
  numeric?: boolean;
  /** Allow decimals (default for numeric). */
  integer?: boolean;
  placeholder?: string;
  autoComplete?: string;
  maxLength?: number;
  required?: boolean;
}

/** A labelled text/number input registered with the form. */
export function TextField({ name, label, hint, unit, numeric, integer, placeholder, autoComplete, maxLength, required }: TextFieldProps) {
  const { register } = useFormContext<FormValues>();
  const error = useFieldError(name);
  return (
    <Input
      {...register(name as Path<FormValues>)}
      label={label}
      hint={hint}
      error={error}
      required={required}
      type={numeric ? "number" : "text"}
      inputMode={numeric ? (integer ? "numeric" : "decimal") : undefined}
      step={numeric ? (integer ? 1 : "any") : undefined}
      placeholder={placeholder}
      autoComplete={autoComplete ?? "off"}
      maxLength={maxLength}
      trailing={unit ? <span className="text-[12px]">{unit}</span> : undefined}
    />
  );
}

/** A section heading used inside a step. */
export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{children}</h3>;
}
