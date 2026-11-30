"use client";

import { HeartPulse } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/button";
import { PainLogSheet } from "../recovery/pain-log-sheet";

/** Trigger values the pain log understands for a session kind. */
const triggerFor = (kind: string) => (kind === "gym" || kind === "run" || kind === "yoga" ? kind : "other");

/**
 * Finish-sheet entry to the pain log, linked to the session. Replaces the plain "discomfort note":
 * nothing is stored on the session itself, the entry lives in the recovery log.
 */
export function FinishPain({ sessionId, kind }: { sessionId: string; kind: string }) {
  const [open, setOpen] = useState(false);
  const [logged, setLogged] = useState(0);
  return (
    <div>
      <Button variant="secondary" className="min-h-11" icon={<HeartPulse aria-hidden className="size-4" />} onClick={() => setOpen(true)}>
        Log pain or discomfort
      </Button>
      <p className="mt-1.5 text-[12.5px] text-muted-foreground">
        {logged > 0
          ? `${logged} logged for this session.`
          : "Optional. Persistent or sharp pain is worth a professional's opinion."}
      </p>
      <PainLogSheet
        open={open}
        onOpenChange={setOpen}
        trainingSessionId={sessionId}
        defaultTrigger={triggerFor(kind)}
        onSaved={() => setLogged((n) => n + 1)}
      />
    </div>
  );
}
