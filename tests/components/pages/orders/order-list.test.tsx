import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

import { OrderList } from "@/components/pages/orders/order-list";
import { RecentOrdersCard } from "@/components/pages/orders/recent-orders-card";
import { makeOrder, makeOrderList, siteDateTimeIn } from "../../../helpers/orders";

const NOW = Date.parse("2026-11-29T04:30:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  refresh.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("OrderList", () => {
  it("shows each order with what, who, how much, its status and the countdown", () => {
    const order = makeOrder({ status_deadline: siteDateTimeIn(31 * 3_600_000 + 12 * 60_000, NOW) });
    render(<OrderList perspective="buyer" data={makeOrderList([order])} filter="all" basePath="/buyer/orders" />);

    const link = screen.getByRole("link", { name: /Fresh Carrots/ });
    expect(link).toHaveAttribute("href", "/buyer/orders/ORD-00001");
    expect(within(link).getByText(/from Test Farms/)).toBeInTheDocument();
    expect(within(link).getByText("Rs. 15,000")).toBeInTheDocument();
    expect(within(link).getByText("Waiting for seller")).toBeInTheDocument();
    expect(link).toHaveTextContent("Seller must confirm the order: 1d 7h left, then this order is cancelled");
  });

  it("tells the seller it is their turn", () => {
    render(<OrderList perspective="seller" data={makeOrderList([makeOrder()])} filter="all" basePath="/seller/orders" />);
    const link = screen.getByRole("link", { name: /Fresh Carrots/ });
    expect(link).toHaveAttribute("href", "/seller/orders/ORD-00001");
    expect(link).toHaveTextContent("to Perera Traders");
    expect(link).toHaveTextContent(/You must confirm the order: \d+d \d+h left/);
  });

  it("flags a buyer's cancellation request for the seller", () => {
    const order = makeOrder({ status: "confirmed", action_by: "buyer", on_expiry: "cancel", cancel_requested: true });
    render(<OrderList perspective="seller" data={makeOrderList([order])} filter="all" basePath="/seller/orders" />);
    expect(screen.getByText(/The buyer asked to cancel/)).toBeInTheDocument();
  });

  it("has the five filter tabs, marking the current one", () => {
    render(<OrderList perspective="buyer" data={makeOrderList([makeOrder()])} filter="action_needed" basePath="/buyer/orders" />);
    const nav = screen.getByRole("navigation", { name: "Filter orders" });
    const tabs = within(nav).getAllByRole("link");
    expect(tabs.map((t) => t.textContent)).toEqual(["All", "Action needed", "In progress", "Completed", "Cancelled"]);
    expect(within(nav).getByRole("link", { name: "Action needed" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "All" })).toHaveAttribute("href", "/buyer/orders");
    expect(within(nav).getByRole("link", { name: "Completed" })).toHaveAttribute("href", "/buyer/orders?filter=completed");
  });

  it("says what to do next when empty", () => {
    const { unmount } = render(<OrderList perspective="buyer" data={makeOrderList([])} filter="all" basePath="/buyer/orders" />);
    expect(screen.getByText("No orders yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse marketplace" })).toHaveAttribute("href", "/marketplace");
    unmount();
    render(<OrderList perspective="seller" data={makeOrderList([])} filter="cancelled" basePath="/seller/orders" />);
    expect(screen.getByText("No cancelled orders")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all orders" })).toHaveAttribute("href", "/seller/orders");
  });

  it("offers a retry when the list failed to load", () => {
    render(<OrderList perspective="buyer" data={null} filter="all" basePath="/buyer/orders" />);
    expect(screen.getByText("We couldn't load your orders")).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "Try again" }).click());
    expect(refresh).toHaveBeenCalled();
  });

  it("pages with Newer / Older links that keep the filter", () => {
    render(
      <OrderList
        perspective="buyer"
        data={makeOrderList([makeOrder()], { page: 2, has_more: true, total: 50 })}
        filter="completed"
        basePath="/buyer/orders"
      />,
    );
    expect(screen.getByRole("link", { name: /Newer/ })).toHaveAttribute("href", "/buyer/orders?filter=completed");
    expect(screen.getByRole("link", { name: /Older/ })).toHaveAttribute("href", "/buyer/orders?filter=completed&page=3");
  });

  it("at zero shows \"Time's up — updating…\" and silently re-fetches every 30 s (D14)", () => {
    const order = makeOrder({ status_deadline: siteDateTimeIn(2_000, NOW) });
    render(<OrderList perspective="seller" data={makeOrderList([order])} filter="all" basePath="/seller/orders" />);
    expect(screen.getByRole("link", { name: /Fresh Carrots/ })).toHaveTextContent("0m 02s left");
    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByText("Time's up — updating…")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe("RecentOrdersCard (dashboard widget)", () => {
  it("shows the latest orders with countdowns and a link to all", () => {
    render(
      <RecentOrdersCard
        perspective="seller"
        title="Incoming orders"
        data={{ recent: [makeOrder()], total: 1, active: 1, actionNeeded: 1, value: 0 }}
        reload={vi.fn()}
      />,
    );
    expect(screen.getByRole("link", { name: /All orders/ })).toHaveAttribute("href", "/seller/orders");
    expect(screen.getByRole("link", { name: /Fresh Carrots/ })).toHaveTextContent(/You must confirm the order: /);
  });

  it("loading, failed and empty states", () => {
    const reload = vi.fn();
    const { rerender } = render(<RecentOrdersCard perspective="buyer" title="Recent orders" data={undefined} reload={reload} />);
    expect(screen.queryByRole("link", { name: /Fresh Carrots/ })).not.toBeInTheDocument();
    rerender(<RecentOrdersCard perspective="buyer" title="Recent orders" data={null} reload={reload} />);
    act(() => screen.getByRole("button", { name: "Try again" }).click());
    expect(reload).toHaveBeenCalled();
    rerender(
      <RecentOrdersCard
        perspective="buyer"
        title="Recent orders"
        data={{ recent: [], total: 0, active: 0, actionNeeded: 0, value: 0 }}
        reload={reload}
      />,
    );
    expect(screen.getByRole("link", { name: "Browse the marketplace" })).toBeInTheDocument();
  });

  it("re-loads silently once a countdown on it runs out", () => {
    const reload = vi.fn();
    render(
      <RecentOrdersCard
        perspective="buyer"
        title="Recent orders"
        data={{ recent: [makeOrder({ status_deadline: siteDateTimeIn(-1_000, NOW) })], total: 1, active: 1, actionNeeded: 0, value: 0 }}
        reload={reload}
      />,
    );
    expect(screen.getByText("Time's up — updating…")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(30_000));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
