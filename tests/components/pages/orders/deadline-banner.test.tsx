import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeadlineBanner } from "@/components/pages/orders/deadline-banner";
import { makeOrder, siteDateTimeIn } from "../../../helpers/orders";

const NOW = Date.parse("2026-11-29T04:30:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("DeadlineBanner", () => {
  it("highlights the viewer's own turn with words, not only colour", () => {
    const order = makeOrder({ status_deadline: siteDateTimeIn(31 * 3_600_000 + 12 * 60_000, NOW) });
    render(<DeadlineBanner order={order} perspective="seller" />);
    const banner = screen.getByRole("region", { name: "Deadline" });
    expect(banner).toHaveTextContent("Your turn");
    expect(banner).toHaveTextContent("You must confirm the order");
    expect(banner).toHaveTextContent("1d 7h left, then this order is cancelled.");
  });

  it("tells the other party who must act and by when", () => {
    const order = makeOrder({ status_deadline: siteDateTimeIn(5 * 3_600_000, NOW) });
    render(<DeadlineBanner order={order} perspective="buyer" />);
    const banner = screen.getByRole("region", { name: "Deadline" });
    expect(banner).not.toHaveTextContent("Your turn");
    expect(banner).toHaveTextContent("Seller must confirm the order");
    expect(banner).toHaveTextContent("5h 0m left");
  });

  it("counts minutes and seconds in the last hour", () => {
    const order = makeOrder({ status: "delivered", action_by: "buyer", on_expiry: "auto_complete", status_deadline: siteDateTimeIn(90_000, NOW) });
    render(<DeadlineBanner order={order} perspective="buyer" />);
    expect(screen.getByRole("region")).toHaveTextContent("1m 30s left, then the order completes automatically.");
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole("region")).toHaveTextContent("1m 29s left");
  });

  it("says time's up at zero and tells the page once", () => {
    const onExpire = vi.fn();
    const order = makeOrder({ status_deadline: siteDateTimeIn(2_000, NOW) });
    render(<DeadlineBanner order={order} perspective="seller" onExpire={onExpire} />);
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.getByRole("region")).toHaveTextContent("Time's up — updating…");
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("keeps showing time's up while the page waits for the new status", () => {
    render(<DeadlineBanner order={makeOrder()} perspective="seller" timesUp />);
    expect(screen.getByRole("region")).toHaveTextContent("Time's up — updating…");
  });

  it("shows a step without a timer, and nothing once the order is finished", () => {
    const { rerender } = render(
      <DeadlineBanner order={makeOrder({ status: "payment_review", status_deadline: null, on_expiry: null })} perspective="buyer" />,
    );
    expect(screen.getByRole("region")).toHaveTextContent("Seller must check the payment slip");
    rerender(<DeadlineBanner order={makeOrder({ status: "completed", action_by: "none", status_deadline: null })} perspective="buyer" />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});
