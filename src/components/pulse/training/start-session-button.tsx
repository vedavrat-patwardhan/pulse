"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { startSessionForActivityAction } from "@/app/(app)/train/actions";
import { Button, type ButtonProps } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { sessionHref } from "./routes";

const TRAINING = new Set(["gym", "run", "yoga", "mobility", "breathwork"]);

/** True when a planned activity of this category can open a training session. */
export const isTrainingCategory = (category: string) => TRAINING.has(category);

/**
 * Starts (or reopens) the training session linked to a planned activity and goes to it.
 * Renders nothing for categories that aren't training.
 */
export function StartSessionButton({
  activityId,
  category,
  label,
  variant = "primary",
  size,
  className,
}: {
  activityId: string;
  category: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!isTrainingCategory(category)) return null;

  const start = async () => {
    setBusy(true);
    try {
      const res = await startSessionForActivityAction({ activityId, sessionId: uuidv7() });
      if (res.ok) router.push(sessionHref(res.data.kind, res.data.id));
      else if (res.code === "conflict") {
        toast("Changed elsewhere — refreshed");
        router.refresh();
      } else toast(res.error, { type: "error" });
    } catch {
      toast("Couldn't reach the server. Try again.", { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant={variant} size={size} className={className ?? "min-h-11"} loading={busy} icon={<Play aria-hidden className="size-4" />} onClick={() => void start()}>
      {label ?? "Start session"}
    </Button>
  );
}
