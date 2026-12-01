"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { TempoAvatar } from "./tempo-avatar";
import { TempoPanel } from "./tempo-panel";

/** The floating Tempo button (above the bottom tab bar on mobile) and the sheet it opens: full height on a phone, 420 px on the right on desktop. Hidden on /tempo, which is the full page. */
export function TempoLauncher() {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const onPage = usePathname() === "/tempo";
  if (onPage) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Ask Tempo"
        aria-haspopup="dialog"
        onClick={() => {
          setEverOpened(true);
          setOpen(true);
        }}
        className="fixed right-4 z-30 flex size-14 items-center justify-center rounded-full shadow-[0_2px_12px_rgb(0_0_0/0.18)] outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.75rem)] md:bottom-6 md:right-6"
      >
        <TempoAvatar size={56} />
      </button>
      <Sheet open={open} onOpenChange={setOpen} side="right" width={420} title="Tempo" mobileFull className="overflow-hidden max-md:h-[var(--tempo-vvh,100%)]! max-md:translate-y-[var(--tempo-vvt,0px)]">
        <TempoPanel active={everOpened} voiceEnabled={open} />
      </Sheet>
    </>
  );
}
