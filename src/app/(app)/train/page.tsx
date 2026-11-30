import type { Metadata } from "next";
import { PageStub } from "@/components/pulse/page-stub";

export const metadata: Metadata = { title: "Train" };

export default function TrainPage() {
  return (
    <PageStub
      title="Train"
      emptyTitle="Training arrives in a coming phase"
      emptyDescription="Sessions, programmes and history will live here."
    />
  );
}
