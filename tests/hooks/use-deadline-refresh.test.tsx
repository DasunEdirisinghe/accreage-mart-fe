import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDeadlineRefresh } from "@/hooks/use-deadline-refresh";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useDeadlineRefresh", () => {
  it("does nothing until a countdown expires", () => {
    const refresh = vi.fn();
    renderHook(() => useDeadlineRefresh(["a|x|1"], refresh));
    act(() => vi.advanceTimersByTime(120_000));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("re-fetches every 30 s while an expired key is on screen, and stops once it moves on", () => {
    const refresh = vi.fn();
    const { result, rerender } = renderHook(({ keys }) => useDeadlineRefresh(keys, refresh), {
      initialProps: { keys: ["a|pending_confirmation|1", "b|paid|"] },
    });
    act(() => result.current("a|pending_confirmation|1"));
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(2);

    // Same order, still past its deadline: keep polling.
    rerender({ keys: ["a|pending_confirmation|1", "b|paid|"] });
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(3);

    // The scheduler cancelled it: new key, polling stops.
    rerender({ keys: ["a|cancelled|", "b|paid|"] });
    act(() => vi.advanceTimersByTime(90_000));
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});
