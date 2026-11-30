import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MacroMini } from "@/components/pulse/nutrition/macro-mini";
import { FoodsManager } from "@/components/pulse/nutrition/foods-manager";
import { LogPanel } from "@/components/pulse/nutrition/log-panel";
import { NutritionDayView } from "@/components/pulse/nutrition/nutrition-day";
import { WaterQuickAdd } from "@/components/pulse/nutrition/water-quick-add";
import type { NutritionDay } from "@/modules/nutrition/types";

vi.mock("@/app/(app)/nutrition/actions", () => ({
  logWaterAction: vi.fn(async () => ({ ok: true, data: {} })),
  undoWaterAction: vi.fn(async () => ({ ok: true, data: {} })),
  deleteEntryAction: vi.fn(async () => ({ ok: true, data: {} })),
  restoreEntryAction: vi.fn(async () => ({ ok: true, data: {} })),
  updateEntryQuantityAction: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
// Canvas-based hairline visuals are not what is under test.
vi.mock("@/components/liquid-log", () => ({ LiquidLog: ({ value, goal }: { value: number; goal: number }) => <div>vessel {value}/{goal}</div> }));
vi.mock("@/components/dot-meter", () => ({ DotMeter: ({ items }: { items: { key: string }[] }) => <div>meter {items.map((i) => i.key).join(",")}</div> }));

afterEach(cleanup);

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
});

const macros = (kcal: number, p: number) => ({ kcal, proteinG: p, carbsG: 20, fatG: 5, fibreG: 3 });
const day: NutritionDay = {
  localDate: "2026-12-07",
  targets: { kcalTarget: 2200, proteinMinG: 130, proteinMaxG: 145, fatMinG: 60, fatMaxG: 70, fibreTargetG: 30, waterTargetMl: 3000 },
  totals: macros(412, 28),
  estimateCount: 1,
  entryCount: 1,
  bands: {
    protein: { value: 28, min: 130, max: 145, status: "under" },
    fat: { value: 5, min: 60, max: 70, status: "under" },
    fibre: { value: 3, min: 30, max: null, status: "under" },
    kcal: { value: 412, min: null, max: 2200, status: "in" },
  },
  meals: [
    {
      type: "breakfast",
      mealId: "m1",
      loggedAt: "2026-12-07T04:04:00.000Z",
      plannedMinute: 570,
      totals: macros(412, 28),
      entries: [
        { id: "e1", version: 1, name: "Moong dal chilla", foodId: "f", recipeId: null, servingId: null, servingLabel: null, quantity: 2, unit: "piece", grams: 140, macros: macros(412, 28), isEstimate: true, servings: [], basis: "per_piece", gramsPerPiece: 70 },
      ],
    },
    { type: "lunch", mealId: null, loggedAt: null, plannedMinute: 810, totals: macros(0, 0), entries: [] },
  ],
  water: { totalMl: 500, targetMl: 3000, logs: [{ id: "w1", amountMl: 500, loggedAt: "2026-12-07T04:00:00.000Z" }] },
};

describe("nutrition UI smoke", () => {
  it("renders the day view with bands in words, estimates and planned times", () => {
    render(<NutritionDayView day={day} tz="Asia/Kolkata" />);
    expect(screen.getByText(/includes 1 estimate/)).toBeInTheDocument();
    expect(screen.getByText(/under \(130–145 g\)/)).toBeInTheDocument();
    expect(screen.getByText("Moong dal chilla")).toBeInTheDocument();
    expect(screen.getByText(/planned 13:30/)).toBeInTheDocument();
    expect(screen.getByLabelText("Log lunch")).toHaveAttribute("href", "/nutrition/log/lunch?date=2026-12-07");
    expect(screen.getByText(/vessel 500\/3000/)).toBeInTheDocument();
  });

  it("renders the Today components", () => {
    render(
      <>
        <MacroMini kcal={1184} kcalTarget={2200} proteinG={64} proteinMinG={130} proteinMaxG={145} />
        <WaterQuickAdd logs={[{ id: "w1", amountMl: 250, loggedAt: "2026-12-07T04:00:00.000Z" }]} targetMl={3000} />
      </>,
    );
    expect(screen.getByText(/under \(130–145 g\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+150" })).toBeInTheDocument();
    expect(screen.getByText(/Drink to thirst/)).toBeInTheDocument();
  });

  it("shows no verdict without targets", () => {
    render(<MacroMini kcal={300} kcalTarget={null} proteinG={20} proteinMinG={null} proteinMaxG={null} />);
    expect(screen.queryByText(/under|over|in range/)).toBeNull();
  });

  const curd = {
    id: "c", name: "Curd (dahi)", aliases: ["dahi"], brand: null, basis: "per_100g" as const, kcal: 60, proteinG: 3.1, carbsG: 4.5, fatG: 3.2, fibreG: 0,
    gramsPerPiece: null, dataQuality: "estimate" as const, source: "generic recipe estimate", notes: null, isOwn: false, isFavourite: true, version: 1,
    servings: [{ id: "s", label: "1 katori (150 g)", grams: 150, isDefault: true }],
  };

  it("renders the log panel with repeat, tabs and recent foods", () => {
    render(
      <LogPanel meal="lunch" date="2026-12-07" backHref="/nutrition" recent={[curd]} favourites={[]} savedMeals={[]} recipes={[]} yesterday={{ count: 3, kcal: 640 }} current={{ mealId: "m", count: 2 }} />,
    );
    expect(screen.getByRole("button", { name: /Repeat yesterday's lunch/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save this meal as/ })).toBeInTheDocument();
    expect(screen.getByText("Curd (dahi)")).toBeInTheDocument();
    expect(screen.getByText(/1 katori \(150 g\) · 90 kcal/)).toBeInTheDocument();
  });

  it("renders the foods manager", () => {
    render(<FoodsManager customFoods={[curd]} recipes={[]} savedMeals={[]} favourites={[]} />);
    expect(screen.getByText("Curd (dahi)")).toBeInTheDocument();
  });
});
