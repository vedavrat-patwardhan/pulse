import type { Metadata } from "next";
import { Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { getMeSummary } from "@/components/pulse/me/me-data";
import { profileLine, sleepRowSummary, stepsRowSummary } from "@/components/pulse/me/me-logic";
import { LinkRow, MeSection } from "@/components/pulse/me/me-rows";
import { MeSettings } from "@/components/pulse/me/me-settings";
import { MeSkeleton } from "@/components/pulse/me/me-skeleton";
import { getAppCtx } from "@/lib/get-ctx";

export const metadata: Metadata = { title: "Me", robots: { index: false, follow: false } };

async function MeContent() {
  const ctx = await getAppCtx();
  const me = await getMeSummary(ctx);
  const { targets } = me.settings;

  return (
    <div className="motion-fade space-y-8">
      <div className="flex items-center gap-3">
        <Avatar name={me.displayName?.trim() || ctx.email || "Me"} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-[17px] font-medium">{profileLine(me)}</p>
          <p className="truncate text-[13px] text-muted-foreground">{ctx.email ?? "Unknown email"}</p>
        </div>
      </div>

      <MeSection title="Health">
        <LinkRow href="/me/sleep" title="Sleep" detail={sleepRowSummary(targets)} />
        <LinkRow href="/me/recovery" title="Recovery" detail="Check-ins and pain log" />
        <LinkRow href="/me/body" title="Body" detail="Weight, measurements and photos" />
        <LinkRow href="/me/steps" title="Steps" detail={stepsRowSummary(targets.stepsTarget)} />
      </MeSection>

      <MeSection title="Settings">
        <MeSettings
          today={me.today}
          version={me.settings.version}
          targets={targets}
          timezone={me.settings.timezone}
          lengthUnit={me.settings.lengthUnit}
        />
        <LinkRow href="/me/notifications" title="Notifications" detail="Reminders, quiet hours and pausing" />
        <LinkRow href="/me/sync" title="Sync & offline" detail="Pending changes and conflicts" />
        <LinkRow href="/me/export" title="Data export" detail="Download your data as JSON or CSV" />
        <LinkRow href="/me/api" title="API access" detail="Personal tokens for reading your data" />
      </MeSection>

      <MeSection title="Account">
        <form action="/auth/signout" method="post" className="py-3">
          <button
            type="submit"
            className="inline-flex h-11 items-center rounded-md border border-border bg-card px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign out
          </button>
        </form>
        <p className="border-t border-border py-3 text-[12.5px] leading-relaxed text-muted-foreground">
          About PULSE: a personal planning and tracking tool. It is not medical advice. Talk to a doctor or other qualified professional before
          changing your training, diet or sleep, or if something worries you.
        </p>
      </MeSection>
    </div>
  );
}

export default function MePage() {
  return (
    <div className="py-4 md:py-6">
      <PageHeader title="Me" />
      <div className="mt-6">
        <Suspense fallback={<MeSkeleton />}>
          <MeContent />
        </Suspense>
      </div>
    </div>
  );
}
