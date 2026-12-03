"use client";

import { useState } from "react";
import { setProgrammePausedAction } from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { useTrainAction } from "./use-train-action";

export function ProgrammePause({ id, paused = false }: { id: string; paused?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const { run, pending } = useTrainAction();
  const submit = async () => {
    const result = await run(() => setProgrammePausedAction({ id, paused: !paused }));
    if (result) toast.success(result.paused ? "Programme paused" : "Programme resumed on its original dates");
    setConfirm(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" loading={pending} onClick={() => confirm || paused ? void submit() : setConfirm(true)}>
        {paused ? "Resume programme" : confirm ? "Confirm pause" : "Pause programme"}
      </Button>
      {confirm && <Button variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>Cancel</Button>}
    </div>
  );
}
