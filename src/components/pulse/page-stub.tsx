import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

/** An honest placeholder for a section that is not built yet. */
export function PageStub({
  title,
  emptyTitle,
  emptyDescription,
  header,
  children,
}: {
  title: string;
  emptyTitle: string;
  emptyDescription: string;
  header?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="py-4 md:py-6">
      {header ?? <PageHeader title={title} />}
      <EmptyState scene="inbox" title={emptyTitle} description={emptyDescription} className="mt-8" />
      {children}
    </div>
  );
}
