"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { EASE_OUT, INTERACTION_PRESS } from "@/components/ui-interaction-motion";
import { PRIMARY_NAV, activeNavId } from "./nav-items";

export function BottomTabs() {
  const active = activeNavId(usePathname());
  const index = PRIMARY_NAV.findIndex((item) => item.id === active);
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="relative flex h-14">
        {/* The active marker glides between tabs; it is hidden on routes outside the five (e.g. Me). */}
        <li
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 motion-reduce:transition-none"
          style={{
            width: `${100 / PRIMARY_NAV.length}%`,
            transform: `translateX(${Math.max(index, 0) * 100}%)`,
            opacity: index < 0 ? 0 : 1,
            transition: `transform 300ms ${EASE_OUT}, opacity 200ms ${EASE_OUT}`,
          }}
        >
          <span className="mx-auto block h-0.5 w-8 rounded-full bg-primary" />
        </li>
        {PRIMARY_NAV.map(({ id, label, href, icon: Icon }) => {
          const current = active === id;
          return (
            <li key={id} className="flex-1">
              <Link
                href={href}
                prefetch={id === "today" || id === "plan" ? true : undefined}
                aria-current={current ? "page" : undefined}
                className={`flex h-14 min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring ${INTERACTION_PRESS} ${
                  current ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <Icon active={current} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
