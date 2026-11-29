/**
 * Backend response shapes for the order endpoints (accreage_mart/api/orders.py, Epic 08).
 * Field names match the backend payloads exactly — no translation layer.
 *
 * Datetimes are the site's wall-clock time ("YYYY-MM-DD HH:MM:SS[.ffffff]", Asia/Colombo);
 * read them with `siteTimeMs()` from `@/lib/listing-time`.
 */

export type OrderStatus =
  | "pending_confirmation"
  | "negotiating"
  | "confirmed"
  | "payment_review"
  | "paid"
  | "delivered"
  | "completed"
  | "cancelled";

export const ORDER_STATUSES: readonly OrderStatus[] = [
  "pending_confirmation",
  "negotiating",
  "confirmed",
  "payment_review",
  "paid",
  "delivered",
  "completed",
  "cancelled",
];

/** Everything except completed / cancelled. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  "pending_confirmation",
  "negotiating",
  "confirmed",
  "payment_review",
  "paid",
  "delivered",
];

/** Payment approved (the stock has left the listing). */
export const SALE_ORDER_STATUSES: readonly OrderStatus[] = ["paid", "delivered", "completed"];

export type OrderSource = "Direct" | "Auction";

/** Who must act on the order now (D14). */
export type OrderActionBy = "buyer" | "seller" | "staff" | "none";

/** What happens when `status_deadline` passes (D14). */
export type OrderOnExpiry = "cancel" | "staff_review" | "auto_complete" | null;

/** How the caller relates to the order. */
export type OrderViewerRole = "buyer" | "seller" | "staff";

export interface OrderListingSummary {
  name: string;
  title: string | null;
  unit: string | null;
  cover_image: string | null;
}

export interface OrderSellerSummary {
  public_id: string;
  business_name: string | null;
}

export interface OrderBuyerSummary {
  full_name: string | null;
  business_name: string | null;
  /** Staff only. */
  email?: string;
}

/** One row of list_buyer_orders / list_seller_orders / list_all_orders (`_order_summary`). */
export interface OrderSummary {
  name: string;
  listing: OrderListingSummary;
  seller: OrderSellerSummary;
  buyer: OrderBuyerSummary;
  source: OrderSource;
  auction: string | null;
  status: OrderStatus;
  status_deadline: string | null;
  action_by: OrderActionBy;
  on_expiry: OrderOnExpiry;
  offer_count: number;
  quantity: number;
  unit: string;
  listed_unit_price: number;
  agreed_unit_price: number | null;
  total_price: number;
  cancel_requested: boolean;
  cancel_request_reason: string | null;
  staff_cancel_requested: boolean;
  staff_cancel_request_reason: string | null;
  needs_staff_review: boolean;
  has_submitted_proof: boolean;
  cancel_reason: string | null;
  cancelled_by: string | null;
  confirmed_on: string | null;
  paid_on: string | null;
  /** Staff only. */
  staff_payment_approved_by?: string | null;
  staff_payment_approval_reason: string | null;
  delivered_on: string | null;
  completed_on: string | null;
  invoice_no: string | null;
  invoice_file: string | null;
  creation: string;
  modified: string;
  viewer_role: OrderViewerRole | null;
}

export type OfferParty = "Buyer" | "Seller";
export type OfferOutcome = "Open" | "Accepted" | "Countered" | "Declined" | "Expired";

export interface OrderOffer {
  name: string;
  party: OfferParty;
  unit_price: number;
  offered_on: string;
  outcome: OfferOutcome;
}

export type PaymentProofStatus = "Submitted" | "Approved" | "Rejected";
export type RejectCategory = "Slip unclear or incomplete" | "Payment not received";

export interface PaymentProof {
  name: string;
  order: string;
  file: string | null;
  status: PaymentProofStatus;
  submitted_on: string;
  amount_paid: number;
  paid_on: string;
  paid_from_bank: string;
  transfer_reference: string;
  note: string | null;
  reviewed_on: string | null;
  reject_category: RejectCategory | null;
  reject_reason: string | null;
  reviewer_role: "seller" | "staff" | null;
  expected_amount: number;
  amount_matches: boolean;
}

export interface SellerBankDetails {
  bank_name: string | null;
  bank_branch: string | null;
  account_name: string | null;
  account_number: string | null;
}

/** get_order / place_order (`_order_detail`). */
export interface OrderDetail extends OrderSummary {
  offers: OrderOffer[];
  payment_proofs: PaymentProof[];
  /** Only once the price is locked and the seller has bank details. */
  seller_bank_details: SellerBankDetails | null;
  payment_details_pending: boolean;
}

export interface OrderListResponse {
  items: OrderSummary[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

/** get_my_bank_details / update_my_bank_details. */
export interface MyBankDetails extends SellerBankDetails {
  complete: boolean;
}

/** get_order_stats. */
export interface OrderStats {
  scope: "seller" | "platform";
  counts: Record<OrderStatus, number>;
  total_orders: number;
  active_orders: number;
  awaiting_payment_review: number;
  completed_orders: number;
  completed_sales: number;
  paid_orders: number;
  paid_value: number;
}

/** The order-list filter tabs (Story 8.6). */
export type OrderFilter = "all" | "action_needed" | "in_progress" | "completed" | "cancelled";

/** Which side of the order the screen is for. */
export type OrderPerspective = "buyer" | "seller";

/** Dashboard order widget data. */
export interface OrderDashboard {
  recent: OrderSummary[];
  /** Orders not yet completed or cancelled. */
  active: number;
  /** Orders waiting on this viewer. */
  actionNeeded: number;
  /** Buyer: spend on paid/delivered/completed orders. Seller: sales value of the same. */
  value: number;
  total: number;
}

export interface PlaceOrderFormState {
  ok?: boolean;
  message?: string;
  /** The new order, on success. */
  orderName?: string;
  status?: OrderStatus;
  errors?: { quantity?: string[]; offer_price?: string[] };
}

export interface BankDetailsFormState {
  ok?: boolean;
  message?: string;
  details?: MyBankDetails;
  errors?: Partial<Record<keyof SellerBankDetails, string[]>>;
}
