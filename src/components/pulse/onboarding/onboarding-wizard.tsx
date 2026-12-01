"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FormProvider, useForm, type FieldErrors, type Path, type Resolver } from "react-hook-form";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { TextMorph } from "@/components/text-morph";
import { completeOnboardingAction } from "@/app/onboarding/actions";
import { AboutStep } from "./step-about";
import { BodyStep } from "./step-body";
import { NutritionStep } from "./step-nutrition";
import { RemindersStep } from "./step-reminders";
import { ReviewStep } from "./step-review";
import { RoutineStep } from "./step-routine";
import { TrainingStep } from "./step-training";
import {
  FORM_ERROR,
  REVIEW_STEP,
  STEP_FIELDS,
  STEP_IDS,
  STEP_META,
  mergeDraft,
  parseServerError,
  stepOfField,
  toOnboardingInput,
  validateValues,
  type FormValues,
} from "./form-model";

const STEP_COMPONENTS = [AboutStep, BodyStep, RoutineStep, NutritionStep, TrainingStep, RemindersStep] as const;

/** zod-backed resolver: validates the whole form; RHF only reports the fields a step asks about. */
const resolver: Resolver<FormValues> = async (values) => {
  const flat = validateValues(values);
  const keys = Object.keys(flat);
  if (keys.length === 0) return { values, errors: {} };
  const errors: Record<string, unknown> = {};
  for (const key of keys) {
    let node = errors;
    const parts = key.split(".");
    parts.slice(0, -1).forEach((p) => {
      node = (node[p] ??= {}) as Record<string, unknown>;
    });
    node[parts[parts.length - 1]] = { type: "validate", message: flat[key] };
  }
  return { values: {}, errors: errors as FieldErrors<FormValues> };
};

const draftKey = (userId: string) => `pulse:onboarding-draft:v1:${userId}`;
const readDraft = (userId: string) => {
  try {
    return window.sessionStorage.getItem(draftKey(userId));
  } catch {
    return null;
  }
};
const writeDraft = (userId: string, step: number, values: FormValues) => {
  try {
    window.sessionStorage.setItem(draftKey(userId), JSON.stringify({ step, values }));
  } catch {
    // Storage can be unavailable (private mode, blocked); the draft is only a convenience.
  }
};
const clearDraft = (userId: string) => {
  try {
    window.sessionStorage.removeItem(draftKey(userId));
  } catch {
    // ignore
  }
};

export function OnboardingWizard({ userId, initial }: { userId: string; initial: FormValues }) {
  const router = useRouter();
  const form = useForm<FormValues>({ defaultValues: initial, resolver, mode: "onSubmit", shouldFocusError: false });
  const [step, setStep] = React.useState(0);
  // Which way the last move went, so the next step slides in from that side (1 forward, -1 back).
  const [dir, setDir] = React.useState<1 | -1>(1);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const stepRef = React.useRef(step);
  const moved = React.useRef(false);

  // Restore an unfinished draft from this tab (after mount, so the server render matches).
  React.useEffect(() => {
    const draft = mergeDraft(initial, readDraft(userId));
    if (!draft) return;
    form.reset(draft.values);
    // Deferred: restoring from sessionStorage is a post-mount sync with an external store.
    queueMicrotask(() => setStep(draft.step));
  }, [form, initial, userId]);

  // Keep the draft up to date.
  React.useEffect(() => {
    stepRef.current = step;
    writeDraft(userId, step, form.getValues());
  }, [step, userId, form]);
  React.useEffect(() => {
    let timer = 0;
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: ({ name }) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => writeDraft(userId, stepRef.current, form.getValues()), 300);
      // A field that is showing an error re-checks as it changes.
      if (name && form.getFieldState(name as Path<FormValues>).error) void form.trigger(name as Path<FormValues>);
      },
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [form, userId]);

  // On a new step: top of the page, heading focused (announces the step to screen readers).
  React.useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const goTo = (next: number) => {
    moved.current = true;
    setNotice(null);
    setSaveError(null);
    setDir(next >= step ? 1 : -1);
    setStep(next);
  };

  const review = step === REVIEW_STEP;
  const id = review ? null : STEP_IDS[step];
  const meta = id ? STEP_META[id] : { label: "Review", title: "Check and finish" };

  const next = async () => {
    if (submitting) return;
    if (!review) {
      const fields = id ? STEP_FIELDS[id] : [];
      if (fields.length > 0) {
        const ok = await form.trigger(fields as Path<FormValues>[], { shouldFocus: true });
        if (!ok) return setNotice("Please check the highlighted fields before continuing.");
      }
      return goTo(step + 1);
    }

    // Finish: validate everything, then send.
    const ok = await form.trigger();
    if (!ok) {
      const bad = Object.keys(validateValues(form.getValues()))
        .map(stepOfField)
        .filter((i) => i >= 0);
      goTo(bad.length ? Math.min(...bad) : 0);
      setNotice("A few fields need another look before you finish.");
      return;
    }
    setSubmitting(true);
    setSaveError(null);
    try {
      const res = await completeOnboardingAction(toOnboardingInput(form.getValues()));
      if (res.ok) {
        clearDraft(userId);
        router.replace("/train/coach");
        return;
      }
      const mapped = parseServerError(res.error);
      if (mapped && mapped.field !== FORM_ERROR) {
        form.setError(mapped.field as Path<FormValues>, { type: "server", message: mapped.message });
        const target = stepOfField(mapped.field);
        goTo(target >= 0 ? target : step);
        setNotice("One field needs another look.");
      } else {
        setSaveError(res.error);
      }
    } catch {
      setSaveError("We couldn't reach PULSE just now. Your answers are kept; please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const StepBody = id ? STEP_COMPONENTS[step] : null;

  return (
    <FormProvider {...form}>
      <form
        noValidate
        aria-labelledby="onboarding-step-title"
        onSubmit={(e) => {
          e.preventDefault();
          void next();
        }}
      >
        <header className="mb-6">
          <p className="text-[13px] text-muted-foreground" aria-live="polite">
            {review ? "Review" : `Step ${step + 1} of ${STEP_IDS.length}`} · <TextMorph animateWidth={false}>{meta.label}</TextMorph>
          </p>
          <div className="mt-2 flex gap-1" aria-hidden="true">
            {Array.from({ length: STEP_IDS.length + 1 }, (_, i) => (
              <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none ${i <= step ? "bg-primary" : "bg-muted"}`} />
            ))}
          </div>
          <h2 id="onboarding-step-title" ref={headingRef} tabIndex={-1} className="mt-5 font-display text-[28px] leading-tight text-foreground outline-none">
            <TextMorph animateWidth={false}>{meta.title}</TextMorph>
          </h2>
        </header>

        <div key={step} className={`pb-8 ${dir > 0 ? "motion-slide-next" : "motion-slide-prev"}`}>
          {StepBody ? <StepBody /> : <ReviewStep onEdit={goTo} />}
        </div>

        {(notice || saveError) && (
          <div role="alert" className="pb-4">
            {notice && <p className="text-[13px] text-red-600">{notice}</p>}
            {saveError && (
              <Alert tone="warning" title="We couldn't finish setting up">
                {saveError}
              </Alert>
            )}
          </div>
        )}

        <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <div className="flex items-center gap-3">
            {step > 0 && (
              <Button type="button" variant="outline" className="min-h-11 min-w-24" disabled={submitting} onClick={() => goTo(step - 1)}>
                Back
              </Button>
            )}
            <Button type="submit" className="ml-auto min-h-11 min-w-32" loading={submitting}>
              {review ? "Finish setup" : "Next"}
            </Button>
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
