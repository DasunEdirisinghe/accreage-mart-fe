/**
 * Plain-word order statuses, list filters and the "who must act, by when" wording (D14, D15).
 * Pure functions so every order screen says the same thing.
 */

import { siteTimeMs } from "@/lib/listing-time";
import { formatDate } from "@/lib/utils";
import type {
  OrderFilter,
  OrderPerspective,
  OrderStatus,
  OrderSummary,
} from "@/types/orders.type";
import { ACTIVE_ORDER_STATUSES } from "@/types/orders.type";

export type OrderBadgeTone = "success" | "warning" | "info" | "muted" | "destructive";

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending_confirmation: "Waiting for seller",
  negotiating: "Negotiating price",
  confirmed: "Waiting for payment",
  payment_review: "Checking payment",
  paid: "Paid",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_TONES: Record<OrderStatus, OrderBadgeTone> = {
  pending_confirmation: "warning",
  negotiating: "info",
  confirmed: "info",
  payment_review: "warning",
  paid: "success",
  delivered: "success",
  completed: "success",
  cancelled: "muted",
};

export function orderStatusLabel(status: OrderStatus): string {
  return STATUS_LABELS[status] ?? status;
}

export function orderStatusTone(status: OrderStatus): OrderBadgeTone {
  return STATUS_TONES[status] ?? "muted";
}

// -- filters ----------------------------------------------------------------------------------------

export const ORDER_FILTERS: { value: OrderFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "action_needed", label: "Action needed" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export function parseOrderFilter(value: unknown): OrderFilter {
  const text = Array.isArray(value) ? value[0] : value;
  return ORDER_FILTERS.some((f) => f.value === text) ? (text as OrderFilter) : "all";
}

/** The backend status filter behind each tab ("action_needed" narrows further client-side). */
export function statusesForFilter(filter: OrderFilter): readonly OrderStatus[] | null {
  switch (filter) {
    case "action_needed":
    case "in_progress":
      return ACTIVE_ORDER_STATUSES;
    case "completed":
      return ["completed"];
    case "cancelled":
      return ["cancelled"];
    default:
      return null;
  }
}

/** Whether the order waits on this viewer right now. */
export function needsAction(order: OrderSummary, perspective: OrderPerspective): boolean {
  if (order.status === "completed" || order.status === "cancelled") return false;
  if (order.action_by === perspective) return true;
  // A buyer's cancellation request is the seller's to answer, whatever else is pending.
  return perspective === "seller" && order.status === "confirmed" && order.cancel_requested;
}

// -- who must act, by when (D14) --------------------------------------------------------------------

export interface DeadlineCopy {
  /** The sentence before the countdown, e.g. "You must confirm the order". */
  text: string;
  /** True when the viewer is the one who must act (highlight it). */
  yourTurn: boolean;
  /** Countdown target, or null when this step has no timer. */
  deadline: string | null;
  /** What happens at zero, e.g. "then this order is cancelled". */
  expiry: string | null;
}

const PARTY: Record<OrderPerspective, string> = { buyer: "Buyer", seller: "Seller" };

function task(order: OrderSummary): string | null {
  switch (order.status) {
    case "pending_confirmation":
      return "confirm the order";
    case "negotiating":
      return "respond to the price offer";
    case "confirmed":
      if (order.needs_staff_review) return null;
      if (!order.status_deadline) return "add bank details so the buyer can pay";
      return "upload the payment slip";
    case "payment_review":
      return "check the payment slip";
    case "paid":
      return "mark the goods delivered";
    case "delivered":
      return "confirm the goods were received";
    default:
      return null;
  }
}

function expiryText(order: OrderSummary): string | null {
  switch (order.on_expiry) {
    case "cancel":
      return "then this order is cancelled";
    case "staff_review":
      return "then staff review the order";
    case "auto_complete":
      return "then the order completes automatically";
    default:
      return null;
  }
}

/** Who must act and by when, from the viewer's side. Null when nobody has to do anything. */
export function deadlineCopy(order: OrderSummary, perspective: OrderPerspective): DeadlineCopy | null {
  if (order.status === "completed" || order.status === "cancelled") return null;

  if (order.status === "confirmed" && order.needs_staff_review) {
    return {
      text: "Staff are reviewing this order's payment",
      yourTurn: false,
      deadline: null,
      expiry: null,
    };
  }

  const what = task(order);
  if (!what || order.action_by === "none") return null;
  if (order.action_by === "staff") {
    return { text: `Staff must ${what}`, yourTurn: false, deadline: null, expiry: null };
  }

  const yourTurn = order.action_by === perspective;
  return {
    text: yourTurn ? `You must ${what}` : `${PARTY[order.action_by]} must ${what}`,
    yourTurn,
    deadline: order.status_deadline,
    expiry: order.status_deadline ? expiryText(order) : null,
  };
}

/** The other party's display name, from the viewer's side. */
export function counterpartyName(order: OrderSummary, perspective: OrderPerspective): string {
  if (perspective === "buyer") return order.seller.business_name ?? "Seller";
  return order.buyer.business_name || order.buyer.full_name || "Buyer";
}

/**
 * The unit price that applies now: the agreed one once locked. Before that, the price behind the
 * current total (the latest offer while negotiating, else the listed price). A 0 agreed price is
 * treated as "not agreed yet".
 */
export function orderUnitPrice(order: OrderSummary): number {
  if (order.agreed_unit_price) return order.agreed_unit_price;
  if (order.quantity > 0 && order.total_price > 0) return order.total_price / order.quantity;
  return order.listed_unit_price;
}

/** Stable key for an order's current deadline — changes whenever the status/deadline does. */
export function deadlineKey(order: Pick<OrderSummary, "name" | "status" | "status_deadline">): string {
  return `${order.name}|${order.status}|${order.status_deadline ?? ""}`;
}

/** "12 Nov 2026" from a backend (site wall-clock) datetime. */
export function orderDate(value: string | null | undefined): string {
  if (!value) return "";
  const ms = siteTimeMs(value);
  return Number.isNaN(ms) ? "" : formatDate(new Date(ms).toISOString());
}

/** "500 kg", without trailing zeros. */
export function orderQuantity(quantity: number, unit: string | null | undefined): string {
  return `${quantity.toLocaleString("en-LK", { maximumFractionDigits: 3 })} ${unit ?? ""}`.trim();
}
