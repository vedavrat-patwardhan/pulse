"use client";

import Link from "next/link";
import { PageHeader, type PageCrumb } from "@/components/page-header";

/** Page header for the Insights screens. `breadcrumbs` defaults to a trail back to Insights; pass [] for the root. */
export function InsightsHeader({
  title,
  description,
  breadcrumbs = [{ label: "Insights", href: "/insights" }],
}: {
  title: string;
  description?: string;
  breadcrumbs?: PageCrumb[];
}) {
  return <PageHeader title={title} description={description} breadcrumbs={breadcrumbs} linkAs={Link} />;
}
