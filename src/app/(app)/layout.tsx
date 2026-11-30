import { AppShell } from "@/components/pulse/app-shell";
import { requireOnboardedUser } from "@/lib/get-ctx";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireOnboardedUser();
  return <AppShell email={user.email} userId={user.id}>{children}</AppShell>;
}
