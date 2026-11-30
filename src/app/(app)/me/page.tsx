import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Me" };

export default async function MePage() {
  const user = await requireUser();
  return (
    <div className="py-4 md:py-6">
      <PageHeader title="Me" />
      <section aria-labelledby="account-heading" className="mt-6 border-t border-border pt-4">
        <h2 id="account-heading" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Account
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">Signed in as</p>
        <p className="break-all text-base">{user.email ?? "Unknown email"}</p>
        <form action="/auth/signout" method="post" className="mt-4">
          <button
            type="submit"
            className="inline-flex h-11 items-center rounded-md border border-border bg-card px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign out
          </button>
        </form>
      </section>
      <EmptyState
        scene="inbox"
        title="Profile and settings arrive in a coming phase"
        description="Targets, notifications and preferences will live here."
        className="mt-8"
      />
    </div>
  );
}
