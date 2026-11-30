import type { Metadata } from "next";
import { PageStub } from "@/components/pulse/page-stub";

export const metadata: Metadata = { title: "Plan" };

export default function PlanPage() {
  return (
    <PageStub
      title="Plan"
      emptyTitle="Your weekly plan arrives in a coming phase"
      emptyDescription="Routines and the week calendar will live here."
    />
  );
}
