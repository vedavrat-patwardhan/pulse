import type { Metadata } from "next";
import { PageStub } from "@/components/pulse/page-stub";

export const metadata: Metadata = { title: "Insights" };

export default function InsightsPage() {
  return (
    <PageStub
      title="Insights"
      emptyTitle="Insights arrive in a coming phase"
      emptyDescription="Trends and reports will appear once there is data to show."
    />
  );
}
