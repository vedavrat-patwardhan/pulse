"use client";

import Link from "next/link";
import { PageHeader, type PageCrumb } from "@/components/page-header";

const TABS = [
  { id: "today", label: "Train", href: "/train" },
  { id: "coach", label: "Trainer", href: "/train/coach" },
  { id: "programme", label: "Programme", href: "/train/programme" },
  { id: "history", label: "History", href: "/train/history" },
  { id: "library", label: "Library", href: "/train/library" },
];

export function TrainHeader({
  title,
  description,
  tab,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  tab?: "today" | "coach" | "programme" | "history" | "library";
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
