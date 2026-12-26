import { HealthAutoSync } from "@/components/pulse/wear/health-connect";
import { AppShell } from "@/components/pulse/app-shell";
import { getAppCtx } from "@/lib/get-ctx";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getAppCtx();
  return <AppShell email={user.email} userId={user.userId}><HealthAutoSync owner={user.userId} tz={user.tz} />{children}</AppShell>;
}
