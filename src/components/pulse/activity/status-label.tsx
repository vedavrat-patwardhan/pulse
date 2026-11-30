import { Check, Circle, CircleDot, Pause, SkipForward } from "lucide-react";
import type { ActivityStatus } from "@/modules/day/domain/status";
import { STATUS_LABEL } from "../today/activity-model";

const ICON: Record<ActivityStatus, React.ReactNode> = {
  upcoming: <Circle aria-hidden className="size-3.5" />,
  in_progress: <CircleDot aria-hidden className="size-3.5" />,
  paused: <Pause aria-hidden className="size-3.5" />,
  completed: <Check aria-hidden className="size-3.5" />,
  skipped: <SkipForward aria-hidden className="size-3.5" />,
};

/** Status as an icon plus a word, never colour alone. */
export function StatusLabel({ status, className = "" }: { status: ActivityStatus; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap ${status === "in_progress" ? "font-medium text-primary" : ""} ${className}`}
    >
      {ICON[status]}
      {STATUS_LABEL[status]}
    </span>
  );
}
