"use client";

import * as React from "react";
import { SegmentedControl } from "@/components/segmented-control";
import { PAIN_AREAS, PAIN_AREA_LABEL, type PainArea } from "@/modules/recovery/domain/pain";
import {
  BODY_REGIONS,
  SILHOUETTE,
  VIEW_BOX,
  viewsFor,
  type BodyView,
  type Shape,
} from "./body-map-model";

const VIEW_OPTIONS = [
  { value: "front", label: "Front" },
  { value: "back", label: "Back" },
];

function ShapeEl({ shape, className, hit }: { shape: Shape; className?: string; hit?: boolean }) {
  const extra = hit
    ? { fill: "transparent", stroke: "transparent", strokeWidth: 22, pointerEvents: "all" as const }
    : { strokeWidth: 1.5 };
  return shape.t === "ellipse" ? (
    <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} className={className} {...extra} />
  ) : (
    <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r} className={className} {...extra} />
  );
}

/**
 * Body-area picker: an SVG front/back figure plus the same areas as a plain radio group by name,
 * so keyboard and screen-reader users never need the drawing.
 */
export function BodyMap({
  value,
  onChange,
  disabled,
}: {
  value: PainArea | null;
  onChange: (area: PainArea) => void;
  disabled?: boolean;
}) {
  const [view, setView] = React.useState<BodyView>(() => (value ? (viewsFor(value)[0] ?? "front") : "front"));
  const groupName = React.useId();
  const mapRef = React.useRef<SVGSVGElement>(null);
  const regions = BODY_REGIONS[view];
  const stopArea = value && regions.some((r) => r.area === value) ? value : regions[0]!.area;

  const choose = (area: PainArea) => {
    const views = viewsFor(area);
    if (views.length > 0 && !views.includes(view)) setView(views[0]!);
    onChange(area);
  };

  const onRegionKey = (e: React.KeyboardEvent<SVGGElement>, index: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(regions[index]!.area);
      return;
    }
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = regions[(index + step + regions.length) % regions.length]!;
    mapRef.current?.querySelector<SVGGElement>(`[data-area="${next.area}"]`)?.focus();
  };

  const offView = value && value !== "other" && !viewsFor(value).includes(view);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-foreground">Where does it hurt?</span>
        <SegmentedControl label="Body view" size="md" options={VIEW_OPTIONS} value={view} onValueChange={(v) => setView(v as BodyView)} />
      </div>

      <svg
        ref={mapRef}
        viewBox={`0 0 ${VIEW_BOX.w} ${VIEW_BOX.h}`}
        role="radiogroup"
        aria-label={`Body map, ${view} view`}
        className="mx-auto block h-auto w-full max-w-60 touch-manipulation select-none"
      >
        <g aria-hidden>
          {SILHOUETTE.map((s, i) => (
            <ShapeEl key={i} shape={s} className="fill-muted stroke-border" />
          ))}
        </g>
        {regions.map((r, index) => {
          const selected = value === r.area;
          return (
            <g
              key={r.area}
              role="radio"
              aria-checked={selected}
              aria-label={PAIN_AREA_LABEL[r.area]}
              aria-disabled={disabled || undefined}
              data-area={r.area}
              tabIndex={disabled ? -1 : r.area === stopArea ? 0 : -1}
              onClick={() => !disabled && choose(r.area)}
              onKeyDown={(e) => !disabled && onRegionKey(e, index)}
              className="group cursor-pointer outline-none"
            >
              {r.shapes.map((s, i) => (
                <ShapeEl
                  key={i}
                  shape={s}
                  className={
                    selected
                      ? "fill-primary/40 stroke-primary group-focus-visible:stroke-ring group-focus-visible:stroke-[3]"
                      : "fill-foreground/5 stroke-border group-hover:fill-primary/15 group-focus-visible:stroke-ring group-focus-visible:stroke-[3] group-focus-visible:fill-primary/15"
                  }
                />
              ))}
              {r.shapes.map((s, i) => (
                <ShapeEl key={`hit-${i}`} shape={s} hit />
              ))}
            </g>
          );
        })}
      </svg>
      {offView && (
        <p className="text-center text-[12.5px] text-muted-foreground">
          {PAIN_AREA_LABEL[value]} is on the {viewsFor(value)[0]} view.
        </p>
      )}

      <fieldset className="min-w-0" disabled={disabled}>
        <legend className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Or choose by name</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PAIN_AREAS.map((area) => (
            <label key={area} className="cursor-pointer">
              <input
                type="radio"
                name={groupName}
                value={area}
                checked={value === area}
                onChange={() => choose(area)}
                className="peer sr-only"
              />
              <span className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-3.5 text-[13px] text-foreground transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-50">
                {PAIN_AREA_LABEL[area]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="sr-only" aria-live="polite">
        {value ? `Selected: ${PAIN_AREA_LABEL[value]}` : "No area selected"}
      </p>
    </div>
  );
}
