"use client";

import { useState } from "react";
import { ButtonRow } from "./me-rows";
import { targetsSummary, type TargetValues } from "./me-logic";
import { TargetsSheet } from "./targets-sheet";
import { UnitsSheet } from "./units-sheet";

/** The two editable settings rows of the Me hub, each opening its sheet. */
export function MeSettings({
  today,
  version,
  targets,
  timezone,
  lengthUnit,
}: {
  today: string;
  version: number;
  targets: TargetValues;
  timezone: string;
  lengthUnit: "cm" | "in";
}) {
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  return (
    <>
      <ButtonRow title="Targets" detail={targetsSummary(targets)} onClick={() => setTargetsOpen(true)} />
      <ButtonRow title="Units and timezone" detail={`${lengthUnit} / kg · ${timezone}`} onClick={() => setUnitsOpen(true)} />
      <TargetsSheet open={targetsOpen} onOpenChange={setTargetsOpen} targets={targets} version={version} today={today} />
      <UnitsSheet open={unitsOpen} onOpenChange={setUnitsOpen} timezone={timezone} lengthUnit={lengthUnit} version={version} />
    </>
  );
}
