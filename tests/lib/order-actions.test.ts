import { describe, expect, it } from "vitest";

import { canCancel, nextStep, openOfferParty, showsStockImpact } from "@/lib/order-actions";
import type { OrderDetail } from "@/types/orders.type";
import { makeOffer, makeOrderDetail } from "../helpers/orders";

const actions = (order: OrderDetail, perspective: "buyer" | "seller") => nextStep(order, perspective).actions;

describe("nextStep — what the viewer may do now", () => {
  it.each<[string, Partial<OrderDetail>, string[], string[]]>([
    // label, order, buyer actions, seller actions
    ["listed price, waiting for the seller", { status: "pending_confirmation" }, ["cancel"], ["confirm", "decline"]],
    [
      "buyer's offer open",
      { status: "negotiating", offers: [makeOffer({ party: "Buyer" })] },
      ["cancel"],
      ["respond_offer"],
    ],
    [
      "seller's counter open",
      { status: "negotiating", offers: [makeOffer({ outcome: "Countered" }), makeOffer({ name: "OFR-2", party: "Seller" })] },
      ["respond_offer"],
      ["cancel"],
    ],
    ["confirmed, no slip yet", { status: "confirmed" }, ["upload_slip", "request_cancellation"], ["cancel"]],
    [
      "confirmed, buyer asked to cancel",
      { status: "confirmed", cancel_requested: true, cancel_request_reason: "Changed plans" },
      ["upload_slip"],
      ["resolve_cancellation"],
    ],
    [
      "confirmed after a rejected slip (D13)",
      { status: "confirmed", has_submitted_proof: true },
      ["upload_slip", "cancel"],
      ["request_staff_cancellation"],
    ],
    [
      "rejected slip, seller already asked staff",
      { status: "confirmed", has_submitted_proof: true, staff_cancel_requested: true, staff_cancel_request_reason: "x" },
      ["upload_slip", "cancel"],
      [],
    ],
    [
      "flagged for staff review (D13)",
      { status: "confirmed", has_submitted_proof: true, needs_staff_review: true, status_deadline: null },
      ["upload_slip", "cancel"],
      ["request_staff_cancellation"],
    ],
    [
      "auction win, seller has no bank details (D16)",
      { status: "confirmed", source: "Auction", payment_details_pending: true, status_deadline: null },
      ["request_cancellation"],
      ["add_bank_details", "cancel"],
    ],
    ["slip under review", { status: "payment_review", has_submitted_proof: true }, [], ["review_slip"]],
    ["paid", { status: "paid" }, [], ["mark_delivered"]],
    ["delivered", { status: "delivered" }, ["confirm_received"], []],
    ["completed", { status: "completed" }, ["download_invoice"], ["download_invoice"]],
    ["cancelled", { status: "cancelled", cancel_reason: "Declined by the seller." }, [], []],
  ])("%s", (_label, overrides, buyer, seller) => {
    const order = makeOrderDetail(overrides);
    expect(actions(order, "buyer")).toEqual(buyer);
    expect(actions(order, "seller")).toEqual(seller);
  });

  it("says whose turn it is and shows reasons", () => {
    expect(nextStep(makeOrderDetail({ status: "paid" }), "seller").yourTurn).toBe(true);
    expect(nextStep(makeOrderDetail({ status: "paid" }), "buyer").yourTurn).toBe(false);
    expect(nextStep(makeOrderDetail({ status: "cancelled", cancel_reason: "Out of stock" }), "buyer").detail).toBe("Out of stock");
    expect(
      nextStep(makeOrderDetail({ status: "confirmed", cancel_requested: true, cancel_request_reason: "Wrong qty" }), "seller").detail,
    ).toContain("Wrong qty");
  });
});

describe("canCancel (D5 + D13)", () => {
  it.each<[Partial<OrderDetail>, boolean, boolean]>([
    [{ status: "pending_confirmation" }, true, true],
    [{ status: "negotiating" }, true, true],
    [{ status: "confirmed" }, false, true],
    [{ status: "confirmed", has_submitted_proof: true }, true, false],
    [{ status: "payment_review", has_submitted_proof: true }, false, false],
    [{ status: "paid" }, false, false],
    [{ status: "delivered" }, false, false],
    [{ status: "completed" }, false, false],
    [{ status: "cancelled" }, false, false],
  ])("%o -> buyer %s, seller %s", (overrides, buyer, seller) => {
    const order = makeOrderDetail(overrides);
    expect(canCancel(order, "buyer")).toBe(buyer);
    expect(canCancel(order, "seller")).toBe(seller);
  });
});

describe("helpers", () => {
  it("finds the open offer's party", () => {
    expect(openOfferParty(makeOrderDetail())).toBeNull();
    expect(openOfferParty(makeOrderDetail({ offers: [makeOffer({ outcome: "Countered" }), makeOffer({ party: "Seller" })] }))).toBe("Seller");
  });

  it("shows the stock impact until the stock has been taken", () => {
    expect(showsStockImpact(makeOrderDetail({ status: "payment_review" }))).toBe(true);
    expect(showsStockImpact(makeOrderDetail({ status: "paid" }))).toBe(false);
  });
});
