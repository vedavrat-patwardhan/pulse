"use client";

import { useState } from "react";
import { Tabs } from "@/components/tabs";
import type { BodyOverview, MetricSeries } from "@/modules/metrics/application/metrics";
import type { LengthUnit } from "@/modules/metrics/domain/units";
import { MeasurementsTab } from "./measurements-tab";
import { MetricsTab } from "./metrics-tab";
import { PhotosTab } from "./photos-tab";

export type BodyViewProps = {
  overview: BodyOverview;
  tz: string;
  today: string;
  lengthUnit: LengthUnit;
  /** Weight over the default range, rendered on the server for the first paint. */
  weightSeed: { key: string; data: MetricSeries };
};

type TabKey = "metrics" | "measurements" | "photos";

/** The three tabs of /me/body. Only the active tab is mounted, so Photos asks for fresh signed URLs each time it opens. */
export function BodyView({ overview, tz, today, lengthUnit, weightSeed }: BodyViewProps) {
  const [tab, setTab] = useState<TabKey>("metrics");
  return (
    <div>
      <Tabs
        label="Body sections"
        value={tab}
        onValueChange={(v) => setTab(v as TabKey)}
        items={[
          { value: "metrics", label: "Metrics" },
          { value: "measurements", label: "Measurements" },
          { value: "photos", label: "Photos" },
        ]}
      />
      <div className="mt-6">
        {tab === "metrics" && <MetricsTab overview={overview.metrics} tz={tz} today={today} seed={weightSeed} />}
        {tab === "measurements" && <MeasurementsTab overview={overview.measurements} tz={tz} today={today} lengthUnit={lengthUnit} />}
        {tab === "photos" && <PhotosTab tz={tz} today={today} />}
      </div>
    </div>
  );
}
