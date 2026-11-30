"use client";

import Link from "next/link";
import { PageHeader } from "@/components/page-header";

/** Header for the Me sub-screens: a back trail to /me. */
export function MeHeader({ title, description }: { title: string; description?: string }) {
  return <PageHeader title={title} description={description} breadcrumbs={[{ label: "Me", href: "/me" }]} linkAs={Link} />;
}
