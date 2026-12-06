import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/listing-review", () => ({
  getReviewQueue: vi.fn(async () => ({
    items: [],
    counts: { "Pending Approval": 0, Approved: 0, Rejected: 0, Hidden: 0, Suspended: 0, Archived: 0 },
    total: 0,
    page: 1,
    page_size: 12,
    has_more: false,
  })),
}));

import { AdminOverview } from "@/components/shared/admin-overview";
import { makeStats } from "../../helpers/orders";

const base = { registeredUsers: 10, sellerCount: 4, buyerCount: 5 };

describe("AdminOverview order figures (get_order_stats, D12)", () => {
  it("shows real order counts and GMV", () => {
    render(
      <AdminOverview
        {...base}
        orderStats={makeStats({ total_orders: 9, active_orders: 4, completed_orders: 2, paid_orders: 3, paid_value: 120000 })}
        paymentCounts={{ awaiting_review: 2, needs_staff_review: 1, staff_cancel_requests: 1 }}
      />,
    );
    expect(screen.getByText("Orders").parentElement).toHaveTextContent("9");
    expect(screen.getByText("Orders").parentElement).toHaveTextContent("4 in progress · 2 completed");
    expect(screen.getByText("Platform GMV").parentElement).toHaveTextContent("Rs. 120,000");
    expect(screen.getByText("Platform GMV").parentElement).toHaveTextContent("3 orders with payment approved");
  });

  it("counts everything waiting on staff in the payments queue row", () => {
    render(
      <AdminOverview
        {...base}
        orderStats={makeStats()}
        paymentCounts={{ awaiting_review: 2, needs_staff_review: 1, staff_cancel_requests: 1 }}
      />,
    );
    const row = screen.getByText(/Payments waiting on staff/).closest("a");
    expect(row).toHaveAttribute("href", "/admin/payments");
    expect(row).toHaveTextContent("4");
  });

  it("shows a dash, not a made-up zero, when the figures can't load", () => {
    render(<AdminOverview {...base} orderStats={null} paymentCounts={null} />);
    expect(screen.getByText("Platform GMV").parentElement).toHaveTextContent("–");
    expect(screen.getAllByText("Couldn't load order figures")).toHaveLength(2);
    expect(screen.getByText(/Payments waiting on staff/).closest("a")).toHaveTextContent("–");
  });
});
