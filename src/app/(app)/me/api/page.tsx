import type { Metadata } from "next";
import { Suspense } from "react";
import { ApiView } from "@/components/pulse/api/api-view";
import { MeHeader } from "@/components/pulse/me/me-header";
import { getAppCtx } from "@/lib/get-ctx";
import { listTokens } from "@/modules/api-access";

export const metadata: Metadata = { title: "API access", robots: { index: false, follow: false } };

async function ApiContent() {
  const ctx = await getAppCtx();
  const tokens = await listTokens(ctx);
  return (
    <div className="motion-fade">
      <ApiView tokens={tokens} tz={ctx.tz} />
    </div>
  );
}

export default function ApiPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="API access" description="Read your own data from your own scripts and tools. Read-only." />
      <div className="mt-6">
        <Suspense>
          <ApiContent />
        </Suspense>
      </div>
    </div>
  );
}
