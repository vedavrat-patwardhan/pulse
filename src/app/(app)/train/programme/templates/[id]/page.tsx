import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FlowSteps, WorkoutStartButton } from "@/components/pulse/training/coach-ui";
import { readFlow } from "@/modules/training/domain/flow";
import { todayIn } from "@/lib/time";
import { TemplateEditor } from "@/components/pulse/training/template-editor";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { NotFoundError } from "@/lib/errors";
import { getAppCtx } from "@/lib/get-ctx";
import { getSessionTemplate } from "@/modules/training";

export const metadata: Metadata = { title: "Edit session" };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAppCtx();
  let template;
  try {
    template = await getSessionTemplate(ctx, id);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const flow = readFlow(template.prescription);
  return (
    <div className="py-4 md:py-6">
      <TrainHeader
        title={template.name}
        description={!flow && template.kind === "gym" ? "Sets, reps, rest and effort for each exercise" : "Session details"}
        breadcrumbs={[flow ? { label: "Trainer", href: "/train/coach" } : { label: "Programme", href: "/train/programme" }]}
      />
      <div className="mt-6 max-w-3xl">
        {flow ? <div className="space-y-4"><FlowSteps flow={flow} /><WorkoutStartButton id={template.id} kind={flow.kind} date={todayIn(ctx.tz)} /></div> : <TemplateEditor initial={template} />}
      </div>
    </div>
  );
}

export default function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<TrainSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
