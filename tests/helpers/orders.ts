import type { OrderDetail, OrderListResponse, OrderOffer, OrderStats, OrderSummary, PaymentProof, PaymentQueue } from "@/types/orders.type";

/** A backend datetime (site wall-clock, Asia/Colombo) `ms` from now. */
export function siteDateTimeIn(ms: number, now = Date.now()): string {
  const shifted = new Date(now + ms + 5.5 * 3_600_000); // UTC+05:30
  return shifted.toISOString().slice(0, 19).replace("T", " ");
}

export function makeOrder(overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    name: "ORD-00001",
    listing: { name: "LST-00001", title: "Fresh Carrots", unit: "kg", cover_image: null },
    seller: { public_id: "abc123", business_name: "Test Farms" },
    buyer: { full_name: "Nimal Perera", business_name: "Perera Traders" },
    source: "Direct",
    auction: null,
    status: "pending_confirmation",
    status_deadline: siteDateTimeIn(31 * 3_600_000),
    action_by: "seller",
    on_expiry: "cancel",
    offer_count: 0,
    quantity: 100,
    unit: "kg",
    listed_unit_price: 150,
    agreed_unit_price: null,
    total_price: 15000,
    cancel_requested: false,
    cancel_request_reason: null,
    staff_cancel_requested: false,
    staff_cancel_request_reason: null,
    needs_staff_review: false,
    has_submitted_proof: false,
    cancel_reason: null,
    cancelled_by: null,
    confirmed_on: null,
    paid_on: null,
    staff_payment_approval_reason: null,
    delivered_on: null,
    completed_on: null,
    invoice_no: null,
    invoice_file: null,
    creation: "2026-11-20 10:00:00",
    modified: "2026-11-20 10:00:00",
    viewer_role: "buyer",
    ...overrides,
  };
}

export function makeOrderList(items: OrderSummary[], overrides: Partial<OrderListResponse> = {}): OrderListResponse {
  return { items, total: items.length, page: 1, page_size: 20, has_more: false, ...overrides };
}

export function makeOrderDetail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    ...makeOrder(),
    offers: [],
    payment_proofs: [],
    seller_bank_details: null,
    payment_details_pending: false,
    ...overrides,
  };
}

export function makeProof(overrides: Partial<PaymentProof> = {}): PaymentProof {
  return {
    name: "PPF-00001",
    order: "ORD-00001",
    file: "/private/files/ppf-0123456789abcdef0123456789abcdef.jpg",
    status: "Submitted",
    submitted_on: "2026-11-21 09:00:00",
    amount_paid: 15000,
    paid_on: "2026-11-21",
    paid_from_bank: "Bank of Ceylon",
    transfer_reference: "TRX-778",
    note: null,
    reviewed_on: null,
    reject_category: null,
    reject_reason: null,
    reviewer_role: null,
    expected_amount: 15000,
    amount_matches: true,
    ...overrides,
  };
}

export function makeOffer(overrides: Partial<OrderOffer> = {}): OrderOffer {
  return { name: "OFR-00001", party: "Buyer", unit_price: 120, offered_on: "2026-11-20 10:00:00", outcome: "Open", ...overrides };
}

/** A confirmed order the buyer must pay, with the seller's bank details. */
export const BANK = { bank_name: "Bank of Ceylon", bank_branch: "Kandy", account_name: "Test Farms", account_number: "1234567890" };

/** list_pending_proofs with the given rows; counts default to the row counts. */
export function makeQueue({
  slips = [],
  flagged = [],
  requests = [],
}: {
  slips?: { proof: PaymentProof; order: OrderSummary }[];
  flagged?: OrderSummary[];
  requests?: OrderSummary[];
} = {}): PaymentQueue {
  return {
    awaiting_review: { items: slips, total: slips.length },
    needs_staff_review: { items: flagged.map((order) => ({ order, latest_proof: null })), total: flagged.length },
    staff_cancel_requests: { items: requests.map((order) => ({ order, latest_proof: null })), total: requests.length },
    counts: { awaiting_review: slips.length, needs_staff_review: flagged.length, staff_cancel_requests: requests.length },
  };
}

/** get_order_stats with every count zero unless given. */
export function makeStats(overrides: Partial<OrderStats> = {}): OrderStats {
  return {
    scope: "platform",
    counts: {
      pending_confirmation: 0,
      negotiating: 0,
      confirmed: 0,
      payment_review: 0,
      paid: 0,
      delivered: 0,
      completed: 0,
      cancelled: 0,
    },
    total_orders: 0,
    active_orders: 0,
    awaiting_payment_review: 0,
    completed_orders: 0,
    completed_sales: 0,
    paid_orders: 0,
    paid_value: 0,
    ...overrides,
  };
}
