import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  getOrder: vi.fn(),
  getStockImpact: vi.fn(),
  getMyBankDetails: vi.fn(),
  confirmOrder: vi.fn(),
  declineOrder: vi.fn(),
  respondToOffer: vi.fn(),
  cancelOrder: vi.fn(),
  requestCancellation: vi.fn(),
  resolveCancellationRequest: vi.fn(),
  requestStaffCancellation: vi.fn(),
  reviewPaymentProof: vi.fn(),
  markDelivered: vi.fn(),
  confirmReceived: vi.fn(),
  uploadPaymentProof: vi.fn(),
}));
vi.mock("@/app/actions/orders", () => actions);
const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import { BankDetailsProvider } from "@/components/pages/orders/bank-details-context";
import { ORDER_REFRESH_MS, OrderDetailView } from "@/components/shared/order-detail-view";
import type { OrderDetail, OrderPerspective } from "@/types/orders.type";
import { BANK, makeOffer, makeOrderDetail, makeProof, siteDateTimeIn } from "../../helpers/orders";

const NOW = Date.parse("2026-11-29T04:30:00Z");
const flush = () => act(async () => {});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  for (const fn of Object.values(actions)) fn.mockReset();
  actions.getStockImpact.mockResolvedValue(null);
  actions.getOrder.mockResolvedValue(null);
  toast.success.mockClear();
  toast.error.mockClear();
});
afterEach(() => vi.useRealTimers());

function show(order: OrderDetail | null, perspective: OrderPerspective, { withBank }: { withBank?: boolean } = {}) {
  const view = (
    <OrderDetailView orderName={order?.name ?? "ORD-00001"} initialOrder={order} perspective={perspective} backHref={`/${perspective}/orders`} />
  );
  return render(withBank ? <BankDetailsProvider>{view}</BankDetailsProvider> : view);
}

describe("OrderDetailView", () => {
  it("leads with the deadline banner and the viewer's next step, for both sides", () => {
    const order = makeOrderDetail({ status_deadline: siteDateTimeIn(31 * 3_600_000, NOW) });
    const { unmount } = show(order, "seller");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Order ORD-00001");
    expect(screen.getByRole("region", { name: "Deadline" })).toHaveTextContent("You must confirm the order");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Confirm or decline this order");
    expect(screen.getByRole("button", { name: /Confirm order/ })).toBeInTheDocument();
    unmount();

    show(order, "buyer");
    expect(screen.getByRole("region", { name: "Deadline" })).toHaveTextContent("Seller must confirm the order");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Waiting for the seller to confirm your order");
    expect(screen.queryByRole("button", { name: /Confirm order/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel order" })).toBeInTheDocument();
  });

  it("has no review form (D12)", () => {
    show(makeOrderDetail({ status: "completed", action_by: "none", status_deadline: null, completed_on: "2026-11-28 10:00:00", invoice_no: "INV-0001" }), "buyer");
    expect(screen.queryByText(/Rate this transaction/)).not.toBeInTheDocument();
    expect(screen.queryByText(/review/i)).not.toBeInTheDocument();
  });

  it("confirms an order and shows the new state without a reload", async () => {
    const confirmed = makeOrderDetail({ status: "confirmed", action_by: "buyer", agreed_unit_price: 150, confirmed_on: "2026-11-29 10:00:00" });
    actions.confirmOrder.mockResolvedValueOnce({ ok: true, order: confirmed });
    show(makeOrderDetail(), "seller");
    fireEvent.click(screen.getByRole("button", { name: /Confirm order/ }));
    await flush();
    expect(actions.confirmOrder).toHaveBeenCalledWith("ORD-00001");
    expect(toast.success).toHaveBeenCalledWith("Order confirmed — the buyer has 72 hours to pay.");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Waiting for the buyer's payment");
  });

  it("shows a refusal as a toast and keeps the page as it was", async () => {
    actions.confirmOrder.mockResolvedValueOnce({ ok: false, error: "The deadline for this step has passed." });
    show(makeOrderDetail(), "seller");
    fireEvent.click(screen.getByRole("button", { name: /Confirm order/ }));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("The deadline for this step has passed.");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Confirm or decline this order");
  });

  it("tells a seller without bank details why they can't confirm, with a link to fix it", async () => {
    actions.getMyBankDetails.mockResolvedValue({ ...BANK, bank_name: null, complete: false });
    show(makeOrderDetail(), "seller", { withBank: true });
    await flush();
    expect(screen.getByRole("button", { name: /Confirm order/ })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Add bank details" })).toHaveAttribute("href", "/seller/profile#payment-details");
  });

  it("shows the seller the stock impact before they confirm (D11)", async () => {
    actions.getStockImpact.mockResolvedValue({ unit: "kg", stock_now: 500, held_by_others: 300, held_order_count: 2, this_order: 300, this_order_pending: true, projected: -100, shortfall: 100 });
    show(makeOrderDetail(), "seller");
    await flush();
    expect(actions.getStockImpact).toHaveBeenCalledWith("ORD-00001");
    expect(screen.getByText(/You are 100 kg short/)).toBeInTheDocument();
  });

  it("asks once before an irreversible action, naming the consequence", async () => {
    actions.cancelOrder.mockResolvedValueOnce({ ok: true, order: makeOrderDetail({ status: "cancelled", action_by: "none", cancel_reason: "Cancelled by the buyer." }) });
    show(makeOrderDetail(), "buyer");
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("This cancels ORD-00001 and notifies Test Farms.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel order" }));
    await flush();
    expect(actions.cancelOrder).toHaveBeenCalledWith("ORD-00001", "", { reasonRequired: false });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("This order was cancelled");
    expect(screen.getAllByText("Cancelled by the buyer.").length).toBeGreaterThan(0);
  });

  it("lets the buyer answer the seller's counter offer", async () => {
    const order = makeOrderDetail({
      status: "negotiating",
      action_by: "buyer",
      offers: [makeOffer({ outcome: "Countered" }), makeOffer({ name: "OFR-2", party: "Seller", unit_price: 140 })],
    });
    actions.respondToOffer.mockResolvedValueOnce({ ok: true, order: { ...order, status: "confirmed", agreed_unit_price: 140 } });
    show(order, "buyer");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Respond to the seller's offer");
    expect(screen.getByText("Price offers")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Accept Rs. 140\/kg/ }));
    await flush();
    expect(actions.respondToOffer).toHaveBeenCalledWith("ORD-00001", "accept");
  });

  it("shows the buyer where to pay, how much, and the slip form once confirmed", () => {
    show(makeOrderDetail({ status: "confirmed", action_by: "buyer", seller_bank_details: BANK, total_price: 15000 }), "buyer");
    expect(screen.getByText("Amount to pay")).toBeInTheDocument();
    expect(screen.getByText("1234567890")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Upload your payment slip" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask the seller to cancel" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
  });

  it("says payment details are pending for an auction win without bank details (D16)", () => {
    show(makeOrderDetail({ status: "confirmed", source: "Auction", action_by: "seller", status_deadline: null, payment_details_pending: true }), "buyer");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Waiting for the seller's payment details");
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("after a rejected slip the seller can only ask staff to cancel (D13)", () => {
    const order = makeOrderDetail({
      status: "confirmed",
      action_by: "buyer",
      on_expiry: "staff_review",
      has_submitted_proof: true,
      payment_proofs: [makeProof({ status: "Rejected", reject_category: "Payment not received", reject_reason: "Nothing arrived", reviewer_role: "seller" })],
    });
    show(order, "seller");
    expect(screen.getByRole("button", { name: "Ask staff to cancel" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
    expect(screen.getByText("Payment slips")).toBeInTheDocument();
  });

  it("lets the seller answer a cancellation request", () => {
    show(makeOrderDetail({ status: "confirmed", action_by: "buyer", cancel_requested: true, cancel_request_reason: "Ordered twice" }), "seller");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("The buyer asked to cancel this order");
    expect(screen.getByText(/Ordered twice/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel the order" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep the order" })).toBeInTheDocument();
  });

  it("reviews the waiting slip from the seller side", () => {
    show(makeOrderDetail({ status: "payment_review", action_by: "seller", status_deadline: null, has_submitted_proof: true, payment_proofs: [makeProof()] }), "seller");
    expect(screen.getByRole("button", { name: /Approve payment/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reject slip/ })).toBeInTheDocument();
  });

  it("marks delivered and confirms received, each asking once", () => {
    const { unmount } = show(makeOrderDetail({ status: "paid", action_by: "seller", status_deadline: null }), "seller");
    fireEvent.click(screen.getByRole("button", { name: /Mark delivered/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("It can't be undone.");
    unmount();
    show(makeOrderDetail({ status: "delivered", action_by: "buyer", on_expiry: "auto_complete", status_deadline: siteDateTimeIn(6 * 86_400_000, NOW) }), "buyer");
    fireEvent.click(screen.getByRole("button", { name: /Confirm you received the goods/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("This completes ORD-00001 and makes your invoice.");
  });

  it("offers the invoice once completed", () => {
    show(makeOrderDetail({ status: "completed", action_by: "none", status_deadline: null, invoice_no: "INV-2026-00001" }), "seller");
    const links = screen.getAllByRole("link", { name: /Download/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toHaveAttribute("href", "/api/orders/ORD-00001/invoice");
  });

  it("at zero hides the actions and re-fetches every 30 s until the status changes (D14)", async () => {
    const order = makeOrderDetail({ status_deadline: siteDateTimeIn(2_000, NOW) });
    actions.getOrder.mockResolvedValue(order);
    show(order, "seller");
    expect(screen.getByRole("button", { name: /Confirm order/ })).toBeInTheDocument();

    await act(async () => vi.advanceTimersByTime(3_000));
    expect(screen.queryByRole("button", { name: /Confirm order/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("Time's up — updating…").length).toBeGreaterThan(0);

    await act(async () => vi.advanceTimersByTime(ORDER_REFRESH_MS));
    expect(actions.getOrder).toHaveBeenCalledWith("ORD-00001");

    actions.getOrder.mockResolvedValue({ ...order, status: "cancelled", action_by: "none", status_deadline: null, cancel_reason: "Cancelled automatically." });
    await act(async () => vi.advanceTimersByTime(ORDER_REFRESH_MS));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("This order was cancelled");
  });

  it("refreshes silently without resetting a half-filled form", async () => {
    const order = makeOrderDetail({ status: "confirmed", action_by: "buyer", seller_bank_details: BANK, status_deadline: siteDateTimeIn(50 * 3_600_000, NOW) });
    actions.getOrder.mockResolvedValue({ ...order, modified: "2026-11-29 10:05:00" });
    show(order, "buyer");
    fireEvent.change(screen.getByLabelText("Bank you paid from"), { target: { value: "Sampath" } });
    await act(async () => vi.advanceTimersByTime(ORDER_REFRESH_MS));
    expect(actions.getOrder).toHaveBeenCalled();
    expect(screen.getByLabelText("Bank you paid from")).toHaveValue("Sampath");
  });

  it("never lets a background refresh that started before a write put the old order back", async () => {
    const order = makeOrderDetail({
      status: "negotiating",
      action_by: "seller",
      status_deadline: siteDateTimeIn(40 * 3_600_000, NOW),
      offers: [makeOffer({ name: "OFR-1", party: "Buyer", unit_price: 130 })],
    });
    const countered = {
      ...order,
      action_by: "buyer" as const,
      offers: [
        makeOffer({ name: "OFR-1", party: "Buyer", unit_price: 130, outcome: "Countered" as const }),
        makeOffer({ name: "OFR-2", party: "Seller", unit_price: 140 }),
      ],
    };
    // The background fetch starts first and only answers after the counter has landed.
    let answerStale!: (value: OrderDetail) => void;
    actions.getOrder.mockReturnValueOnce(new Promise<OrderDetail>((resolve) => (answerStale = resolve)));
    let answerCounter!: (value: unknown) => void;
    actions.respondToOffer.mockReturnValueOnce(new Promise((resolve) => (answerCounter = resolve)));

    show(order, "seller");
    await act(async () => vi.advanceTimersByTime(ORDER_REFRESH_MS));
    expect(actions.getOrder).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Counter offer/ }));
    fireEvent.change(screen.getByLabelText("Your price per kg (Rs)"), { target: { value: "140" } });
    fireEvent.click(screen.getByRole("button", { name: "Send counter offer" }));
    await act(async () => answerCounter({ ok: true, order: countered }));
    expect(screen.getByRole("heading", { level: 2 })).not.toHaveTextContent("Respond to the buyer's offer");

    await act(async () => answerStale(order));
    expect(screen.getByRole("heading", { level: 2 })).not.toHaveTextContent("Respond to the buyer's offer");
    expect(screen.queryByLabelText("Your price per kg (Rs)")).not.toBeInTheDocument();
  });

  it("marks a completed order with a done icon, not the waiting hourglass", () => {
    const { container } = show(makeOrderDetail({ status: "completed", action_by: "none", status_deadline: null }), "buyer");
    expect(screen.getByText("Where it ended")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading.querySelector(".lucide-hourglass")).toBeNull();
    expect(heading.querySelector(".lucide-circle-check-big, .lucide-check-circle-2, .lucide-circle-check")).not.toBeNull();
    expect(container).toBeTruthy();
  });

  it("shows the price behind the current total before a price is agreed, never Rs. 0", () => {
    show(makeOrderDetail({ status: "negotiating", action_by: "seller", agreed_unit_price: 0 as unknown as null, total_price: 13_000, offers: [makeOffer({ unit_price: 130 })] }), "seller");
    expect(screen.queryByText(/Rs\. 0\/kg/)).not.toBeInTheDocument();
    expect(screen.queryByText("Agreed price")).not.toBeInTheDocument();
  });

  it("stops refreshing once the order is finished", async () => {
    show(makeOrderDetail({ status: "completed", action_by: "none", status_deadline: null }), "buyer");
    await act(async () => vi.advanceTimersByTime(ORDER_REFRESH_MS * 2));
    expect(actions.getOrder).not.toHaveBeenCalled();
  });

  it("says so when the order can't be opened, with a way back and a retry", async () => {
    show(null, "buyer");
    expect(screen.getByText("We couldn't open this order")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to orders" })).toHaveAttribute("href", "/buyer/orders");
    actions.getOrder.mockResolvedValueOnce(makeOrderDetail());
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    await flush();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Order ORD-00001");
  });

  it("shows the timeline with the cancel reason", () => {
    show(makeOrderDetail({ status: "cancelled", action_by: "none", status_deadline: null, cancel_reason: "Declined by the seller. No stock." }), "buyer");
    expect(screen.getByText("Status timeline")).toBeInTheDocument();
    expect(screen.getAllByText("Cancelled")).toHaveLength(2); // status badge + timeline step
    expect(screen.getAllByText("Declined by the seller. No stock.").length).toBe(2); // next step + timeline
  });
});
