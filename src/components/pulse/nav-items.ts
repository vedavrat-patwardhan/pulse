import { AppleIcon } from "@/components/icons/apple";
import { CalendarIcon } from "@/components/icons/calendar";
import { DumbbellIcon } from "@/components/icons/dumbbell";
import { LineChartIcon } from "@/components/icons/line-chart";
import { SunIcon } from "@/components/icons/sun";
import { UserIcon } from "@/components/icons/user";

/** Shared by the sidebar (tablet/desktop) and the bottom tab bar (mobile). */
export const PRIMARY_NAV = [
  { id: "today", label: "Today", href: "/today", icon: SunIcon },
  { id: "plan", label: "Plan", href: "/plan", icon: CalendarIcon },
  { id: "train", label: "Train", href: "/train", icon: DumbbellIcon },
  { id: "nutrition", label: "Nutrition", href: "/nutrition", icon: AppleIcon },
  { id: "insights", label: "Insights", href: "/insights", icon: LineChartIcon },
] as const;

export const ME_NAV = { id: "me", label: "Me", href: "/me", icon: UserIcon } as const;

/** The nav id whose route contains the pathname, or undefined. */
export function activeNavId(pathname: string): string | undefined {
  return [...PRIMARY_NAV, ME_NAV].find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  )?.id;
}
