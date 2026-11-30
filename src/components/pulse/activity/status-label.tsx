"use client";

import { Check, Circle, CircleDot, Pause, SkipForward } from "lucide-react";
import { TextMorph } from "@/components/text-morph";
import type { ActivityStatus } from "@/modules/day/domain/status";
import { STATUS_LABEL } from "../today/activity-model";
import { useChanged } from "./use-changed";

const ICON: Record<ActivityStatus, React.ReactNode> = {
  upcoming: <Circle aria-hidden className="size-3.5" />,
  in_progress: <CircleDot aria-hidden className="size-3.5" />,
  paused: <Pause aria-hidden className="size-3.5" />,
  completed: <Check aria-hidden className="size-3.5" />,
  skipped: <SkipForward aria-hidden className="size-3.5" />,
};

/**
 * Status as an icon plus a word, never colour alone. When the status changes the word morphs
 * and the icon is redrawn (the completed check draws itself); on first paint nothing animates.
 */
export function StatusLabel({ status, className = "" }: { status: ActivityStatus; className?: string }) {
  const changed = useChanged(status);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap ${status === "in_progress" ? "font-medium text-primary" : ""} ${className}`}
    >
      <span key={status} className={changed ? `inline-flex ${status === "completed" ? "motion-draw" : "motion-fade"}` : "inline-flex"}>
        {ICON[status]}
      </span>
      <TextMorph>{STATUS_LABEL[status]}</TextMorph>
    </span>
  );
}
