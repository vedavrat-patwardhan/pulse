import type { Metadata } from "next";
import { PageStub } from "@/components/pulse/page-stub";
import { TodayHeader } from "@/components/pulse/today-header";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return (
    <PageStub
      title="Today"
      header={<TodayHeader />}
      emptyTitle="Today's command centre arrives in the next phase"
      emptyDescription="Your day's plan, quick logs and numbers will live here."
    />
  );
}
