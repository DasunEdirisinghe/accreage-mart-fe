/**
 * Pure helpers for the staff payments queue (/admin/payments, Story 8.8): one row shape for the
 * three queues, which item opens after an action, how long an item has waited, and the
 * all-orders search.
 */

import { siteTimeMs } from "@/lib/listing-time";
import type {
  OrderSummary,
  PaymentProof,
  PaymentQueue,
  PaymentQueueTab,
} from "@/types/orders.type";

export const QUEUE_TABS: { value: PaymentQueueTab; label: string; countKey: keyof PaymentQueue["counts"] }[] = [
  { value: "slips", label: "Slips to review", countKey: "awaiting_review" },
  { value: "flagged", label: "Needs staff review", countKey: "needs_staff_review" },
  { value: "cancel_requests", label: "Cancel requests", countKey: "staff_cancel_requests" },
];

/** One queue row: the order, the slip that matters (the waiting one, or the newest), and since when it waits. */
export interface QueueRow {
  /** Stable key: the slip for "slips" (one order has one waiting slip), else the order. */
  key: string;
  order: OrderSummary;
  proof: PaymentProof | null;
  waitingSince: string;
}

/** The rows of one queue, oldest first (as the backend sends them). */
export function queueRows(queue: PaymentQueue, tab: PaymentQueueTab): QueueRow[] {
  if (tab === "slips") {
    return queue.awaiting_review.items.map(({ proof, order }) => ({
      key: proof.name,
      order,
      proof,
      waitingSince: proof.submitted_on,
    }));
  }
  const list = tab === "flagged" ? queue.needs_staff_review : queue.staff_cancel_requests;
  return list.items.map(({ order, latest_proof }) => ({
    key: order.name,
    order,
    proof: latest_proof,
    waitingSince: order.modified,
  }));
}

/**
 * The row to open once `actedKey` is done: the one now in the same position (the next oldest),
 * else the last one, else none. `fresh` is the queue after the action.
 */
export function rowAfter(fresh: QueueRow[], actedKey: string, previousIndex: number): QueueRow | null {
  const left = fresh.filter((row) => row.key !== actedKey);
  if (left.length === 0) return null;
  return left[Math.min(Math.max(previousIndex, 0), left.length - 1)];
}

/** "12m", "5h", "3d" — how long since a backend (site wall-clock) datetime. Empty if unknown. */
export function waitedFor(since: string | null | undefined, now: number): string {
  if (!since) return "";
  const ms = siteTimeMs(since);
  if (Number.isNaN(ms)) return "";
  const minutes = Math.max(0, Math.floor((now - ms) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/** The buyer as staff name them: business, else full name, else email. */
export function buyerLabel(order: OrderSummary): string {
  return order.buyer.business_name || order.buyer.full_name || order.buyer.email || "Buyer";
}

export function sellerLabel(order: OrderSummary): string {
  return order.seller.business_name || "Seller";
}

/** Search-as-you-type over order number, listing, buyer (name, business, email) and seller. */
export function matchesOrderSearch(order: OrderSummary, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    order.name,
    order.listing.title,
    order.buyer.full_name,
    order.buyer.business_name,
    order.buyer.email,
    order.seller.business_name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}
