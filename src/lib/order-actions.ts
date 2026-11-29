/**
 * "Your next step" on the order page (D15): the headline and exactly the actions the viewer may
 * take for the order's status and flags. Mirrors the backend guards in api/orders.py and the
 * D5 + D13 cancel rules in utils/order.py `can_transition` / `cancel_refusal`, so a button only
 * appears when the backend would accept it. Pure, so the whole table is unit-tested.
 */

import type { OrderDetail, OrderPerspective } from "@/types/orders.type";

export type OrderAction =
  /** Seller: confirm a listed-price order. */
  | "confirm"
  /** Seller: turn down a listed-price order. */
  | "decline"
  /** The party whose turn it is: accept / counter / decline the open offer. */
  | "respond_offer"
  /** Buyer: pay and upload the slip. */
  | "upload_slip"
  /** Buyer: ask the seller to cancel a confirmed order with no slip (D5). */
  | "request_cancellation"
  /** Cancel directly, where D5 / D13 allow it. */
  | "cancel"
  /** Seller: accept or refuse the buyer's cancellation request. */
  | "resolve_cancellation"
  /** Seller: after a rejected slip, ask staff to cancel (D13). */
  | "request_staff_cancellation"
  /** Seller: add bank details so the buyer can pay (D16 auction-win orders). */
  | "add_bank_details"
  /** Seller: approve / reject the waiting slip. */
  | "review_slip"
  | "mark_delivered"
  | "confirm_received"
  | "download_invoice";

export interface NextStep {
  headline: string;
  detail?: string;
  /** In order of importance; the first is the primary action. */
  actions: OrderAction[];
  /** The viewer must act (vs. waiting for someone else). */
  yourTurn: boolean;
}

/** Who made the open offer, if one is open. */
export function openOfferParty(order: Pick<OrderDetail, "offers">): "Buyer" | "Seller" | null {
  for (let i = order.offers.length - 1; i >= 0; i--) {
    if (order.offers[i].outcome === "Open") return order.offers[i].party;
  }
  return null;
}

/**
 * Whether the viewer may cancel this order directly now (D5 + D13). Before the price is agreed
 * the buyer cancels freely and the seller with a reason; once confirmed, the seller only while no
 * slip was ever sent, the buyer only after one was; never while a slip is under review or once paid.
 */
export function canCancel(order: OrderDetail, perspective: OrderPerspective): boolean {
  switch (order.status) {
    case "pending_confirmation":
    case "negotiating":
      return true;
    case "confirmed":
      return perspective === "buyer" ? order.has_submitted_proof : !order.has_submitted_proof;
    default:
      return false;
  }
}

function buyerStep(order: OrderDetail): NextStep {
  switch (order.status) {
    case "pending_confirmation":
      return { headline: "Waiting for the seller to confirm your order", actions: ["cancel"], yourTurn: false };
    case "negotiating":
      return openOfferParty(order) === "Seller"
        ? { headline: "Respond to the seller's offer", actions: ["respond_offer"], yourTurn: true }
        : { headline: "Waiting for the seller to answer your offer", actions: ["cancel"], yourTurn: false };
    case "confirmed": {
      const requested = order.cancel_requested
        ? `You asked the seller to cancel: "${order.cancel_request_reason ?? ""}". Waiting for their answer.`
        : undefined;
      const askToCancel: OrderAction[] = order.cancel_requested ? [] : ["request_cancellation"];
      if (order.payment_details_pending) {
        return {
          headline: "Waiting for the seller's payment details",
          detail: requested ?? "Nothing is due yet. You'll be told as soon as you can pay, and your 72 hours start then.",
          actions: askToCancel,
          yourTurn: false,
        };
      }
      if (order.needs_staff_review) {
        return {
          headline: "Staff are reviewing this order's payment",
          detail: "Your last slip was rejected and no new one arrived in time. You can still send a new slip, or cancel the order.",
          actions: ["upload_slip", "cancel"],
          yourTurn: false,
        };
      }
      return {
        headline: order.has_submitted_proof
          ? "Your slip was rejected — upload a new payment slip"
          : "Pay the seller and upload your payment slip",
        detail: requested,
        actions: ["upload_slip", ...(order.has_submitted_proof ? (["cancel"] as OrderAction[]) : askToCancel)],
        yourTurn: true,
      };
    }
    case "payment_review":
      return {
        headline: "The seller is checking your payment slip",
        detail: "You'll be told when it is approved or if anything is wrong.",
        actions: [],
        yourTurn: false,
      };
    case "paid":
      return { headline: "Payment approved — waiting for the seller to deliver", actions: [], yourTurn: false };
    case "delivered":
      return {
        headline: "Confirm you received the goods",
        detail: "The seller says the goods were handed over. If you don't answer, the order completes by itself after 7 days.",
        actions: ["confirm_received"],
        yourTurn: true,
      };
    case "completed":
      return { headline: "Order completed", detail: "Thank you. Your invoice is ready.", actions: ["download_invoice"], yourTurn: false };
    default:
      return { headline: "This order was cancelled", detail: order.cancel_reason ?? undefined, actions: [], yourTurn: false };
  }
}

function sellerStep(order: OrderDetail): NextStep {
  switch (order.status) {
    case "pending_confirmation":
      return { headline: "Confirm or decline this order", actions: ["confirm", "decline"], yourTurn: true };
    case "negotiating":
      return openOfferParty(order) === "Buyer"
        ? { headline: "Respond to the buyer's offer", actions: ["respond_offer"], yourTurn: true }
        : { headline: "Waiting for the buyer to answer your offer", actions: ["cancel"], yourTurn: false };
    case "confirmed": {
      if (order.cancel_requested) {
        return {
          headline: "The buyer asked to cancel this order",
          detail: order.cancel_request_reason ? `Their reason: "${order.cancel_request_reason}"` : undefined,
          actions: ["resolve_cancellation"],
          yourTurn: true,
        };
      }
      if (order.payment_details_pending) {
        return {
          headline: "Add your bank details so the buyer can pay",
          detail: "The buyer's 72 hours to pay start as soon as you save them.",
          actions: ["add_bank_details", "cancel"],
          yourTurn: true,
        };
      }
      const staffRequested = order.staff_cancel_requested
        ? `You asked staff to cancel: "${order.staff_cancel_request_reason ?? ""}". Staff will decide.`
        : undefined;
      const askStaff: OrderAction[] = order.staff_cancel_requested ? [] : ["request_staff_cancellation"];
      if (order.needs_staff_review) {
        return {
          headline: "Staff are reviewing this order's payment",
          detail: staffRequested ?? "The buyer's slip was rejected and no new one arrived in time.",
          actions: askStaff,
          yourTurn: false,
        };
      }
      if (order.has_submitted_proof) {
        return {
          headline: "Waiting for the buyer to send a new payment slip",
          detail: staffRequested ?? "A slip was sent for this order, so only the buyer or staff can cancel it now.",
          actions: askStaff,
          yourTurn: false,
        };
      }
      return { headline: "Waiting for the buyer's payment", actions: ["cancel"], yourTurn: false };
    }
    case "payment_review":
      return { headline: "Check the buyer's payment slip", actions: ["review_slip"], yourTurn: true };
    case "paid":
      return { headline: "Hand over the goods, then mark the order delivered", actions: ["mark_delivered"], yourTurn: true };
    case "delivered":
      return {
        headline: "Waiting for the buyer to confirm receipt",
        detail: "If they don't answer, the order completes by itself after 7 days.",
        actions: [],
        yourTurn: false,
      };
    case "completed":
      return { headline: "Order completed", detail: "The invoice is ready.", actions: ["download_invoice"], yourTurn: false };
    default:
      return { headline: "This order was cancelled", detail: order.cancel_reason ?? undefined, actions: [], yourTurn: false };
  }
}

export function nextStep(order: OrderDetail, perspective: OrderPerspective): NextStep {
  const step = perspective === "buyer" ? buyerStep(order) : sellerStep(order);
  // Never offer a cancel the backend would refuse.
  return { ...step, actions: step.actions.filter((action) => action !== "cancel" || canCancel(order, perspective)) };
}

/** The seller is about to commit stock (confirm / accept / approve) or still could: show the D11 note. */
export function showsStockImpact(order: OrderDetail): boolean {
  return ["pending_confirmation", "negotiating", "confirmed", "payment_review"].includes(order.status);
}
