import { DEFAULT_TEMPLATES, type DefaultTemplate } from "@/modules/routine/domain/defaults";
import { formatMinute } from "@/lib/time";

// Read-only preview of the weekly mapping the default templates create (Monday first).

export interface WeekdayPreview {
  /** 0 = Sunday .. 6 = Saturday, matching the template recurrence. */
  weekday: number;
  dayLabel: string;
  /** "Gym A", "Easy run", "Yoga & recovery", "Rest". */
  title: string;
  detail: string | null;
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function weeklyPreview(templates: readonly DefaultTemplate[] = DEFAULT_TEMPLATES): WeekdayPreview[] {
  const templateFor = (weekday: number) =>
    templates.find((t) => t.recurrence.type === "weekly" && t.recurrence.days.includes(weekday));
  const kindOf = (t: DefaultTemplate) => t.items.find((i) => i.links?.sessionKind)?.links?.sessionKind;

  // Gym days are lettered in week order: Gym A, Gym B, Gym C.
  const gymDays = WEEK_ORDER.filter((d) => {
    const t = templateFor(d);
    return t !== undefined && kindOf(t) === "gym";
  });

  return WEEK_ORDER.map((weekday) => {
    const tpl = templateFor(weekday);
    const dayLabel = DAY_LABELS[weekday];
    if (!tpl) return { weekday, dayLabel, title: "Free day", detail: null };
    const kind = kindOf(tpl);
    const main = tpl.items.find((i) => i.links?.sessionKind) ?? tpl.items.find((i) => i.category === "walk");
    const detail = main ? `${formatMinute(main.startMinute)} · ${main.durationMin} min` : null;
    if (kind === "gym") return { weekday, dayLabel, title: `Gym ${String.fromCharCode(65 + gymDays.indexOf(weekday))}`, detail };
    if (kind === "run") return { weekday, dayLabel, title: "Easy run", detail };
    if (kind === "yoga") return { weekday, dayLabel, title: "Yoga & recovery", detail };
    return { weekday, dayLabel, title: tpl.name.replace(/ day$/i, ""), detail };
  });
}
