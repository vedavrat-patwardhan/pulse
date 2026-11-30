"use client";

import Link from "next/link";
import { PageHeader, type PageCrumb } from "@/components/page-header";

const TABS = [
  { id: "week", label: "Calendar", href: "/plan" },
  { id: "routines", label: "Routines", href: "/plan/routines" },
];

/** Shared header for the Plan screens: Calendar | Routines tabs, or a back trail on the editor. */
export function PlanHeader({
  title,
  description,
  tab,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  tab?: "week" | "routines";
  breadcrumbs?: PageCrumb[];
}) {
  return (
    <PageHeader
      title={title}
      description={description}
      breadcrumbs={breadcrumbs}
      tabs={tab ? TABS : undefined}
      tab={tab}
      linkAs={Link}
    />
  );
}
