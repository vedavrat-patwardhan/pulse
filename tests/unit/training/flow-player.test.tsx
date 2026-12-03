import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { FlowPlayer } from "@/components/pulse/training/flow-player";
import type { SessionView } from "@/modules/training/application/sessions";
import { flowSchema } from "@/modules/training/domain/flow";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/app/(app)/train/actions", () => ({
  abandonSessionAction: vi.fn(),
  finishSessionAction: vi.fn(),
  startSessionAction: vi.fn(),
}));
vi.mock("@/components/pulse/training/train-header", () => ({ TrainHeader: () => null }));
vi.mock("@/components/button", () => ({
  Button: ({ children, ...props }: ComponentProps<"button"> & { loading?: boolean; variant?: string; size?: string }) => {
    const { loading, variant, size, ...html } = props;
    void variant;
    void size;
    return <button type="button" {...html} disabled={loading || html.disabled}>{children}</button>;
  },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
});

describe("workout player", () => {
  it("pauses and resumes the timer, advances work and rest, and waits for rep-based steps", () => {
    vi.useFakeTimers();
    const flow = flowSchema.parse({
      name: "Mixed workout", kind: "gym",
      steps: [{ name: "Warm-up", durationSec: 2, restSec: 1 }, { name: "Push-ups", reps: 8 }],
    });
    const session = { id: "mixed-workout", version: 1 } as SessionView;
    render(<FlowPlayer session={session} flow={flow} />);
    act(() => vi.advanceTimersByTime(1));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(screen.getByRole("heading", { name: "Get ready" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(5750));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole("heading", { name: "Warm-up" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => vi.advanceTimersByTime(1350));
    expect(screen.getByRole("heading", { name: "Rest" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByRole("heading", { name: "Push-ups" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByRole("timer")).toHaveTextContent("8 reps");
    fireEvent.change(screen.getByLabelText("Reps completed"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Save this workout" })).toBeInTheDocument();
    expect(sessionStorage.getItem("pulse:workout-player:v1:mixed-workout")).toContain('"reps":6');
  });

  it("restarts the current timed step without counting the first attempt or losing earlier sets", () => {
    vi.useFakeTimers();
    const flow = flowSchema.parse({
      name: "Timed workout", kind: "gym",
      steps: [{ name: "Warm-up", durationSec: 2 }, { name: "Hold", durationSec: 12 }],
    });
    const session = { id: "restart-workout", version: 1 } as SessionView;
    const view = render(<FlowPlayer session={session} flow={flow} />);
    act(() => vi.advanceTimersByTime(1));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    act(() => vi.advanceTimersByTime(5000));
    act(() => vi.advanceTimersByTime(2150));
    expect(screen.getByRole("heading", { name: "Hold" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4100));
    fireEvent.click(screen.getByRole("button", { name: "Restart step" }));
    expect(screen.getByRole("timer")).toHaveTextContent("00:12");
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "1");

    act(() => vi.advanceTimersByTime(2500));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: "Restart step" }));
    view.unmount();
    render(<FlowPlayer session={session} flow={flow} />);
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole("timer")).toHaveTextContent("00:12");
    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => vi.advanceTimersByTime(12150));
    expect(screen.getByRole("heading", { name: "Save this workout" })).toBeInTheDocument();
    const saved = JSON.parse(sessionStorage.getItem("pulse:workout-player:v1:restart-workout") ?? "null");
    expect(saved.totalMs).toBe(14_000);
    expect(saved.results).toHaveLength(2);
  });
});
