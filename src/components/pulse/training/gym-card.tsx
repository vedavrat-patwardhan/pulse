import { ArrowUpRight, Dumbbell, ChartNoAxesCombined, CalendarDays, BookOpen } from "lucide-react";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { scheduledGym } from "@/modules/gym/store";

const paths = [
  ["plan", "Plan", CalendarDays],
  ["library", "Exercises", BookOpen],
  ["stats", "Progress", ChartNoAxesCombined],
] as const;

export async function GymCard() {
  const ctx = await getAppCtx();
  const today = await scheduledGym(ctx, todayIn(ctx.tz));
  return (
    <section aria-labelledby="gym-title" className="overflow-hidden rounded-xl border border-border bg-card">
      <a href="/gym/index.html#/home" className="group flex min-h-24 items-center gap-4 p-5 hover:bg-accent/40">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
          <Dumbbell size={25} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="gym-title" className="font-display text-[22px]">
            Gym
          </h2>
          <p className="text-sm text-muted-foreground">
            {today.length
              ? "Today · " + today.map((r) => r.title).join(" + ")
              : "Build a routine, log sets and track your lifts."}
          </p>
        </div>
        <ArrowUpRight className="size-5 text-primary" aria-hidden />
      </a>
      <nav aria-label="Gym tools" className="grid grid-cols-3 divide-x divide-border border-t border-border">
        {paths.map(([slug, label, Icon]) => (
          <a
            key={slug}
            href={`/gym/index.html#/${slug}`}
            className="flex min-h-12 items-center justify-center gap-1.5 text-[13px] font-medium hover:bg-accent"
          >
            <Icon className="size-4 text-muted-foreground" aria-hidden />
            {label}
          </a>
        ))}
      </nav>
    </section>
  );
}
