"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/button";
import type { FormValues } from "./form-model";
import { OnboardingWizard } from "./onboarding-wizard";

interface Props {
  userId: string;
  initial: FormValues;
  onboarded: boolean;
}

/** Shows the wizard, or, for someone already set up, a short card with an "Edit again" option. */
export function OnboardingEntry({ userId, initial, onboarded }: Props) {
  const [editing, setEditing] = React.useState(!onboarded);
  if (editing) return <OnboardingWizard userId={userId} initial={initial} />;
  return (
    <section className="rounded-[20px] border border-border bg-card p-6 text-card-foreground">
      <h2 className="font-display text-[24px] leading-tight">Your profile is set up</h2>
      <p className="mt-2 text-[14px] text-muted-foreground">Everything you entered is saved. You can change it any time.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/today"
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Go to Today
        </Link>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setEditing(true)}>
          Edit again
        </Button>
      </div>
    </section>
  );
}
