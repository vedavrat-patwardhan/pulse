import { AppShell } from "@/components/pulse/app-shell";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return <AppShell email={user.email}>{children}</AppShell>;
}
