"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PRIMARY_NAV, activeNavId } from "./nav-items";

export function BottomTabs() {
  const active = activeNavId(usePathname());
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex h-14">
        {PRIMARY_NAV.map(({ id, label, href, icon: Icon }) => {
          const current = active === id;
          return (
            <li key={id} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`flex h-14 min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring ${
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
