import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PlanHeader } from "@/components/pulse/plan/plan-header";
import { EditorSkeleton } from "@/components/pulse/plan/plan-skeletons";
import { TemplateEditor, type EditorTemplate } from "@/components/pulse/plan/template-editor";
import type { Category } from "@/components/pulse/category-meta";
import { NotFoundError } from "@/lib/errors";
import { getAppCtx } from "@/lib/get-ctx";
import { getTemplate, parseRecurrence } from "@/modules/routine";
import { getWeekStartsOn } from "../../data";

export const metadata: Metadata = { title: "Edit routine", robots: { index: false, follow: false } };

type Params = Promise<{ id: string }>;

async function EditorContent({ params }: { params: Params }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await getAppCtx();
  const template = await getTemplate(ctx, id).catch((err: unknown) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const weekStartsOn = await getWeekStartsOn(ctx.userId);

  const editable: EditorTemplate = {
    id: template.id,
    version: template.version,
    name: template.name,
    active: template.active,
    priority: template.priority,
    recurrence: parseRecurrence(template.recurrence) ?? { type: "daily" },
    items: template.items.map((i) => ({
      id: i.id,
      version: i.version,
      title: i.title,
      category: i.category as Category,
      startMinute: i.startMinute,
      durationMin: i.durationMin,
      isFixed: i.isFixed,
      isOptional: i.isOptional,
    })),
  };
  return (
    <div className="motion-fade">
      <TemplateEditor template={editable} weekStartsOn={weekStartsOn} />
    </div>
  );
}

export default function RoutineEditorPage({ params }: { params: Params }) {
  return (
    <div className="py-4 md:py-6">
      <PlanHeader title="Edit routine" breadcrumbs={[{ label: "Routines", href: "/plan/routines" }]} />
      <Suspense fallback={<EditorSkeleton />}>
        <EditorContent params={params} />
      </Suspense>
    </div>
  );
}
