"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type ComponentProps } from "react";
import { Avatar } from "@/components/avatar";
import { Sidebar, type SidebarItem } from "@/components/sidebar";
import { Toaster } from "@/components/toast-stack";
import { SessionUserProvider } from "@/offline/session-user";
import "./install/install-store";
import { AndroidReminderLogs } from "./notifications/android-reminder-logs";
import { ReminderTicker } from "./notifications/reminder-ticker";
import { TempoLauncher } from "./tempo/tempo-launcher";
import { BottomTabs } from "./bottom-tabs";
import { ConnectionStatus } from "./connection-status";
import { LocalDate } from "./local-date";
import { Logo } from "./logo";
import { ME_NAV, PRIMARY_NAV, activeNavId } from "./nav-items";

const TABLET = "(max-width: 1023px)";
const subscribeTablet = (onChange: () => void) => {
  const mq = window.matchMedia(TABLET);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

const toItem = ({ id, label, href, icon }: (typeof PRIMARY_NAV)[number] | typeof ME_NAV): SidebarItem => ({
  id,
  label,
  href,
  icon,
});
const SECTIONS = [{ id: "primary", items: PRIMARY_NAV.map(toItem) }];
const FOOTER = [toItem(ME_NAV)];

function SidebarLink(props: ComponentProps<typeof Link>) {
  const prefetch = props.href === "/today" || props.href === "/plan" ? true : props.prefetch;
  return <Link {...props} prefetch={prefetch} />;
}

function Brand() {
  return (
    <div className="leading-tight">
      <Logo size="sm" />
      <span className="mt-1 block text-[11px] text-muted-foreground">Your health. Your rhythm.</span>
    </div>
  );
}

export function AppShell({ email, userId, children }: { email: string | null; userId: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const onTempo = pathname === "/tempo";
  const mainTab = pathname === "/today" || pathname === "/plan";
  const tablet = useSyncExternalStore(
    subscribeTablet,
    () => window.matchMedia(TABLET).matches,
    () => false,
  );
  // A manual fold applies only within the breakpoint it was made in; crossing one returns to the default.
  const [manual, setManual] = useState<{ tablet: boolean; value: boolean } | null>(null);
  const collapsed = manual && manual.tablet === tablet ? manual.value : tablet;

  return (
    <SessionUserProvider userId={userId}>
    <Sidebar
      className="h-dvh max-md:[&>aside]:hidden"
      label="Primary"
      sections={SECTIONS}
      footer={FOOTER}
      value={activeNavId(pathname)}
      linkAs={SidebarLink}
      brand={<Brand />}
      collapsed={collapsed}
      onCollapsedChange={(value) => setManual({ tablet, value })}
      drawerBelow={0}
      resizable={false}
      shortcut={false}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4 md:hidden">
        <Link href="/today" aria-label="PULSE, Today" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <LocalDate className="text-[13px] text-muted-foreground tabular" />
          <ConnectionStatus />
          <Link
            href="/me"
            aria-label="Me"
            className="inline-flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Avatar name={email ?? "Me"} size="sm" />
          </Link>
        </div>
      </header>
      <div className="hidden shrink-0 justify-end px-6 pt-4 md:flex">
        <ConnectionStatus />
      </div>
      <main
        id="main"
        tabIndex={-1}
        className={`min-h-0 flex-1 overflow-y-auto outline-none md:pb-8 ${onTempo ? "max-md:pb-0" : "pb-[calc(3.5rem+env(safe-area-inset-bottom)+1rem)]"}`}
      >
        <div key={pathname} className={`mx-auto w-full max-w-[1200px] px-4 md:px-6 ${mainTab ? "" : "motion-rise"}`}>
          {children}
        </div>
      </main>
      {/* The Tempo page is a full-screen chat on a phone: its composer sits where the tabs would be. */}
      {!onTempo && <BottomTabs />}
      {/* Single toast host for the whole app; top-center keeps it clear of the mobile tab bar. */}
      <Toaster position="top-center" />
      {/* In-app reminder fallback while PULSE is open (devices without push). */}
      <ReminderTicker />
      <AndroidReminderLogs userId={userId} />
      <TempoLauncher />
    </Sidebar>
    </SessionUserProvider>
  );
}
