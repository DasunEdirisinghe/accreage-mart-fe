import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  getPaymentQueue: vi.fn(),
  getAllOrders: vi.fn(),
  getOrder: vi.fn(),
  getStockImpact: vi.fn(),
  reviewPaymentProof: vi.fn(),
  approveFlaggedPayment: vi.fn(),
  cancelOrder: vi.fn(),
  resolveStaffCancellationRequest: vi.fn(),
  uploadPaymentProof: vi.fn(),
}));
vi.mock("@/app/actions/orders", () => actions);
const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import { PaymentsQueue, QUEUE_REFRESH_MS } from "@/components/pages/admin-payments/payments-queue";
import type { AllOrdersResult, OrderSummary, PaymentQueue } from "@/types/orders.type";
import { makeOrder, makeOrderDetail, makeProof, makeQueue } from "../../helpers/orders";

const staffOrder = (name: string, overrides: Partial<OrderSummary> = {}) =>
  makeOrder({
    name,
    status: "confirmed",
    viewer_role: "staff",
    total_price: 15000,
    buyer: { full_name: "Nimal Perera", business_name: "Perera Traders", email: "nimal@x.lk" },
    ...overrides,
  });

const slip = (n: number, amount = 15000) => ({
  proof: makeProof({ name: `PPF-0000${n}`, order: `ORD-0000${n}`, amount_paid: amount, amount_matches: amount === 15000 }),
  order: staffOrder(`ORD-0000${n}`, { status: "payment_review" }),
});

const ALL: AllOrdersResult = { items: [], total: 0, complete: true };

function show(queue: PaymentQueue | null, orders: AllOrdersResult | null = ALL) {
  return render(<PaymentsQueue initialQueue={queue} initialOrders={orders} />);
}

const flush = () => act(async () => {});

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
  actions.getOrder.mockImplementation(async (name: string) => makeOrderDetail({ name, viewer_role: "staff" }));
  actions.getStockImpact.mockResolvedValue(null);
  actions.getPaymentQueue.mockResolvedValue(null);
  actions.getAllOrders.mockResolvedValue(ALL);
  toast.success.mockClear();
  toast.info.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("payments queue tabs", () => {
  it("shows three queues with count badges, plus all orders", () => {
    show(makeQueue({ slips: [slip(1), slip(2)], flagged: [staffOrder("ORD-00009", { needs_staff_review: true })] }));
    expect(screen.getByRole("tab", { name: /Slips to review/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /Needs staff review/ })).toHaveTextContent("1");
    expect(screen.getByRole("tab", { name: /Cancel requests/ })).toHaveTextContent("0");
    expect(screen.getByRole("tab", { name: "All orders" })).toBeInTheDocument();
  });

  it("lists slips oldest first (as sent) and flags a differing amount in words", () => {
    show(makeQueue({ slips: [slip(1), slip(2, 14000)] }));
    const items = within(screen.getByRole("tabpanel")).getAllByRole("button");
    expect(items[0]).toHaveTextContent("ORD-00001");
    expect(items[1]).toHaveTextContent("ORD-00002");
    expect(items[1]).toHaveTextContent("Amount differs");
  });

  it("says what each empty queue is for", () => {
    show(makeQueue());
    expect(screen.getByText("No slips waiting")).toBeInTheDocument();
  });

  it("offers a retry when the queue can't load", async () => {
    show(null);
    expect(screen.getByText("We couldn't load the payments queue")).toBeInTheDocument();
    actions.getPaymentQueue.mockResolvedValueOnce(makeQueue({ slips: [slip(1)] }));
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText(/ORD-00001/)).toBeInTheDocument();
  });

  it("refreshes silently every 30 s and updates the counts", async () => {
    vi.useFakeTimers();
    show(makeQueue({ slips: [slip(1)] }));
    actions.getPaymentQueue.mockResolvedValue(makeQueue({ slips: [slip(1), slip(2), slip(3)] }));
    await act(async () => {
      vi.advanceTimersByTime(QUEUE_REFRESH_MS);
    });
    expect(actions.getPaymentQueue).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("tab", { name: /Slips to review/ })).toHaveTextContent("3");
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
  });
});

describe("evidence side panel", () => {
  it("opens with the slip, paid vs expected, earlier slips and the seller-neutral copy", async () => {
    actions.getOrder.mockResolvedValue(
      makeOrderDetail({
        name: "ORD-00001",
        viewer_role: "staff",
        payment_proofs: [
          makeProof({ name: "PPF-00001" }),
          makeProof({ name: "PPF-00000", status: "Rejected", reject_category: "Payment not received", reject_reason: "Nothing arrived", reviewer_role: "seller" }),
        ],
      }),
    );
    show(makeQueue({ slips: [slip(1)] }));
    fireEvent.click(screen.getByRole("button", { name: /ORD-00001/ }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("Slips to review · 1 of 1")).toBeInTheDocument();
    expect(within(panel).getAllByText(/Amount matches/).length).toBeGreaterThan(0);
    expect(await within(panel).findByText(/Rejected by the seller/)).toBeInTheDocument();
    expect(within(panel).getByText(/Approve only when you're sure the money arrived/)).toBeInTheDocument();
  });

  it("approves a slip after one confirm, then opens the next item on its own", async () => {
    const queue = makeQueue({ slips: [slip(1), slip(2)] });
    show(queue);
    fireEvent.click(screen.getByRole("button", { name: /ORD-00001/ }));
    await screen.findByRole("dialog");
    actions.reviewPaymentProof.mockResolvedValue({ ok: true, order: makeOrderDetail({ name: "ORD-00001", status: "paid" }) });
    actions.getPaymentQueue.mockResolvedValue(makeQueue({ slips: [slip(2)] }));

    fireEvent.click(screen.getByRole("button", { name: "Approve payment" }));
    const confirm = await screen.findByRole("dialog", { name: "Approve this payment?" });
    expect(confirm).toHaveTextContent("tells Perera Traders and the seller");
    fireEvent.click(within(confirm).getByRole("button", { name: "Approve payment" }));

    await waitFor(() => expect(actions.reviewPaymentProof).toHaveBeenCalledWith("PPF-00001", "approve"));
    expect(await screen.findByText("Slips to review · 1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /ORD-00002/ })).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("ORD-00001 is paid — buyer and seller have been told.");
  });

  it("rejecting needs a category and a reason", async () => {
    show(makeQueue({ slips: [slip(1)] }));
    fireEvent.click(screen.getByRole("button", { name: /ORD-00001/ }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Reject slip" }));
    const confirm = await screen.findByRole("dialog", { name: "Reject this payment slip?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Reject slip" }));
    expect(within(confirm).getByText("Choose why the slip is rejected.")).toBeInTheDocument();
    expect(within(confirm).getByText("Please give a reason.")).toBeInTheDocument();
    expect(actions.reviewPaymentProof).not.toHaveBeenCalled();

    actions.reviewPaymentProof.mockResolvedValue({ ok: true, order: makeOrderDetail({ name: "ORD-00001" }) });
    actions.getPaymentQueue.mockResolvedValue(makeQueue());
    fireEvent.click(within(confirm).getByLabelText("Slip unclear or incomplete"));
    fireEvent.change(within(confirm).getByLabelText(/Reason for the buyer/), { target: { value: "Blurry photo" } });
    fireEvent.click(within(confirm).getByRole("button", { name: "Reject slip" }));
    await waitFor(() =>
      expect(actions.reviewPaymentProof).toHaveBeenCalledWith("PPF-00001", "reject", {
        category: "Slip unclear or incomplete",
        reason: "Blurry photo",
      }),
    );
    // last one done: the panel closes and says so
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("That queue is clear."));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the dialog open with the backend's refusal", async () => {
    show(makeQueue({ slips: [slip(1)] }));
    fireEvent.click(screen.getByRole("button", { name: /ORD-00001/ }));
    await screen.findByRole("dialog");
    actions.reviewPaymentProof.mockResolvedValue({ ok: false, error: "Already reviewed: this payment slip was approved." });
    fireEvent.click(screen.getByRole("button", { name: "Approve payment" }));
    const confirm = await screen.findByRole("dialog", { name: "Approve this payment?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Approve payment" }));
    expect(await within(confirm).findByText(/Already reviewed/)).toBeInTheDocument();
  });

  it("moves between items with Previous / Next", async () => {
    show(makeQueue({ slips: [slip(1), slip(2)] }));
    fireEvent.click(screen.getByRole("button", { name: /ORD-00001/ }));
    await screen.findByRole("dialog");
    expect(screen.getByRole("button", { name: /Previous/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByText("Slips to review · 2 of 2")).toBeInTheDocument();
    await flush();
  });
});

describe("staff decisions on flagged orders and cancel requests", () => {
  it("approving a flagged payment needs a reason", async () => {
    const flagged = staffOrder("ORD-00009", { needs_staff_review: true, has_submitted_proof: true });
    actions.getOrder.mockResolvedValue(makeOrderDetail(flagged));
    show(makeQueue({ flagged: [flagged] }));
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Needs staff review/ }));
    fireEvent.click(await screen.findByRole("button", { name: /ORD-00009/ }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText(/Flagged for staff/)).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Approve payment" }));
    const confirm = await screen.findByRole("dialog", { name: "Approve this payment?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Approve payment" }));
    expect(within(confirm).getByText("Please give a reason.")).toBeInTheDocument();

    actions.approveFlaggedPayment.mockResolvedValue({ ok: true, order: makeOrderDetail({ name: "ORD-00009", status: "paid" }) });
    actions.getPaymentQueue.mockResolvedValue(makeQueue());
    fireEvent.change(within(confirm).getByLabelText(/Reason/), { target: { value: "Seller confirmed the transfer" } });
    fireEvent.click(within(confirm).getByRole("button", { name: "Approve payment" }));
    await waitFor(() => expect(actions.approveFlaggedPayment).toHaveBeenCalledWith("ORD-00009", "Seller confirmed the transfer"));
  });

  it("cancelling a flagged order goes through cancel_order with a required reason", async () => {
    show(makeQueue({ flagged: [staffOrder("ORD-00009", { needs_staff_review: true })] }));
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Needs staff review/ }));
    fireEvent.click(await screen.findByRole("button", { name: /ORD-00009/ }));
    const panel = await screen.findByRole("dialog");
    actions.cancelOrder.mockResolvedValue({ ok: true, order: makeOrderDetail({ name: "ORD-00009", status: "cancelled" }) });
    actions.getPaymentQueue.mockResolvedValue(makeQueue());
    fireEvent.click(within(panel).getByRole("button", { name: "Cancel order" }));
    const confirm = await screen.findByRole("dialog", { name: "Cancel this order?" });
    fireEvent.change(within(confirm).getByLabelText(/Reason/), { target: { value: "No money arrived" } });
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancel order" }));
    await waitFor(() =>
      expect(actions.cancelOrder).toHaveBeenCalledWith("ORD-00009", "No money arrived", { reasonRequired: true }),
    );
  });

  it("shows the seller's reason and can refuse the request", async () => {
    const request = staffOrder("ORD-00007", {
      staff_cancel_requested: true,
      staff_cancel_request_reason: "Buyer stopped answering",
    });
    actions.getOrder.mockResolvedValue(makeOrderDetail(request));
    show(makeQueue({ requests: [request] }));
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Cancel requests/ }));
    fireEvent.click(await screen.findByRole("button", { name: /ORD-00007/ }));
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText(/The seller asks staff to cancel/).closest("p")).toHaveTextContent("Buyer stopped answering");

    actions.resolveStaffCancellationRequest.mockResolvedValue({ ok: true, order: makeOrderDetail({ name: "ORD-00007" }) });
    actions.getPaymentQueue.mockResolvedValue(makeQueue());
    fireEvent.click(within(panel).getByRole("button", { name: "Keep the order" }));
    const confirm = await screen.findByRole("dialog", { name: "Keep this order open?" });
    fireEvent.change(within(confirm).getByLabelText(/Reason/), { target: { value: "Give the buyer a day" } });
    fireEvent.click(within(confirm).getByRole("button", { name: "Keep the order" }));
    await waitFor(() =>
      expect(actions.resolveStaffCancellationRequest).toHaveBeenCalledWith("ORD-00007", "refuse", "Give the buyer a day"),
    );
  });
});

describe("all orders", () => {
  const orders: AllOrdersResult = {
    items: [
      staffOrder("ORD-00011", { listing: { name: "L1", title: "Fresh Carrots", unit: "kg", cover_image: null } }),
      staffOrder("ORD-00012", {
        status: "cancelled",
        listing: { name: "L2", title: "Red Onions", unit: "kg", cover_image: null },
        seller: { public_id: "p", business_name: "Hill Farms" },
      }),
    ],
    total: 2,
    complete: true,
  };

  const openTab = async () => {
    fireEvent.mouseDown(screen.getByRole("tab", { name: "All orders" }));
    return screen.findByLabelText("Search orders");
  };

  it("filters as you type", async () => {
    show(makeQueue(), orders);
    const search = await openTab();
    expect(screen.getByText("2 of 2 orders")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "hill" } });
    expect(screen.getByText("1 of 2 orders")).toBeInTheDocument();
    expect(screen.getAllByText("Red Onions").length).toBeGreaterThan(0);
    expect(screen.queryByText("Fresh Carrots")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "tomato" } });
    expect(screen.getByText("No orders match your search")).toBeInTheDocument();
  });

  it("re-loads from the backend when the status filter changes", async () => {
    show(makeQueue(), orders);
    await openTab();
    actions.getAllOrders.mockResolvedValue({ items: [orders.items[1]], total: 1, complete: true });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "cancelled" } });
    await waitFor(() => expect(actions.getAllOrders).toHaveBeenCalledWith("cancelled"));
    expect(await screen.findByText("1 of 1 order")).toBeInTheDocument();
  });

  it("opens a read-only order view with no decision buttons", async () => {
    show(makeQueue(), orders);
    await openTab();
    fireEvent.click(screen.getAllByRole("button", { name: /ORD-00011/ })[0]);
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("Read-only view.")).toBeInTheDocument();
    await waitFor(() => expect(actions.getOrder).toHaveBeenCalledWith("ORD-00011"));
    expect(within(panel).queryByRole("button", { name: /Approve|Cancel order|Reject/ })).not.toBeInTheDocument();
  });
});
