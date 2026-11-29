import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TimeLeft } from "@/components/shared/time-left";
import { siteDateTimeIn } from "../../helpers/orders";

const NOW = Date.parse("2026-11-29T04:30:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("TimeLeft", () => {
  it("shows hours and minutes, refreshed every 30 s", () => {
    render(<TimeLeft endTime={siteDateTimeIn(2 * 3_600_000 + 10 * 60_000, NOW)} prefix="closes in " />);
    expect(screen.getByText("closes in 2h 10m left")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(29_000));
    expect(screen.getByText("closes in 2h 10m left")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(31_000));
    expect(screen.getByText("closes in 2h 9m left")).toBeInTheDocument();
  });

  it("reads the backend time as Sri Lanka time", () => {
    // 10:00 Colombo = 04:30 UTC = now, plus 3 hours.
    render(<TimeLeft endTime="2026-11-29 13:00:00" />);
    expect(screen.getByText("3h 0m left")).toBeInTheDocument();
  });

  it("switches to minutes and seconds in the last hour and ticks every second", () => {
    render(<TimeLeft endTime={siteDateTimeIn(3_600_000 + 20_000, NOW)} />);
    expect(screen.getByText("1h 0m left")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByText("1h 0m left")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText("59m 59s left")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText("59m 58s left")).toBeInTheDocument();
  });

  it("shows the expired label at zero and calls onExpire once", () => {
    const onExpire = vi.fn();
    render(
      <TimeLeft
        endTime={siteDateTimeIn(3_000, NOW)}
        suffix=", then this order is cancelled"
        expiredLabel="Time's up — updating…"
        onExpire={onExpire}
      />,
    );
    expect(screen.getByText("0m 03s left, then this order is cancelled")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.getByText("Time's up — updating…")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(120_000));
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("keeps 'Ended' as the default for auctions", () => {
    render(<TimeLeft endTime={siteDateTimeIn(-60_000, NOW)} />);
    expect(screen.getByText("Ended")).toBeInTheDocument();
  });
});
