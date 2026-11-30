import { PageSkeleton } from "@/components/pulse/page-skeleton";

export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 md:px-6">
      <PageSkeleton />
    </main>
  );
}
