import type { OrderListResponse, OrderSummary } from "@/types/orders.type";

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
