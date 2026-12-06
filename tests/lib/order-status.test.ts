import { describe, expect, it } from "vitest";

import {
  counterpartyName,
  deadlineCopy,
  deadlineKey,
  needsAction,
  orderDate,
  orderStatusLabel,
  orderUnitPrice,
  parseOrderFilter,
  statusesForFilter,
} from "@/lib/order-status";
import { ACTIVE_ORDER_STATUSES } from "@/types/orders.type";
import { makeOrder } from "../helpers/orders";

describe("parseOrderFilter", () => {
  it.each([
    ["action_needed", "action_needed"],
    ["completed", "completed"],
    [["cancelled"], "cancelled"],
    ["nonsense", "all"],
    [undefined, "all"],
  ])("%s -> %s", (input, expected) => {
    expect(parseOrderFilter(input)).toBe(expected);
  });
});

describe("statusesForFilter", () => {
  it("maps each tab to the backend status filter", () => {
    expect(statusesForFilter("all")).toBeNull();
    expect(statusesForFilter("in_progress")).toEqual(ACTIVE_ORDER_STATUSES);
    expect(statusesForFilter("action_needed")).toEqual(ACTIVE_ORDER_STATUSES);
    expect(statusesForFilter("completed")).toEqual(["completed"]);
    expect(statusesForFilter("cancelled")).toEqual(["cancelled"]);
  });
});

describe("orderStatusLabel", () => {
  it("uses plain words", () => {
    expect(orderStatusLabel("confirmed")).toBe("Waiting for payment");
    expect(orderStatusLabel("payment_review")).toBe("Checking payment");
  });
});

describe("needsAction", () => {
  it("is the party the backend says must act", () => {
    const order = makeOrder({ action_by: "seller" });
    expect(needsAction(order, "seller")).toBe(true);
    expect(needsAction(order, "buyer")).toBe(false);
  });

  it("counts a buyer's cancellation request as the seller's to answer", () => {
    const order = makeOrder({ status: "confirmed", action_by: "buyer", cancel_requested: true });
    expect(needsAction(order, "seller")).toBe(true);
    expect(needsAction(order, "buyer")).toBe(true);
  });

  it("never for finished orders or staff-only steps", () => {
    expect(needsAction(makeOrder({ status: "completed", action_by: "none" }), "buyer")).toBe(false);
    expect(needsAction(makeOrder({ status: "confirmed", action_by: "staff", needs_staff_review: true }), "seller")).toBe(false);
  });
});

describe("deadlineCopy", () => {
  it("tells the seller it is their turn, and the buyer who they wait for, with the same deadline", () => {
    const order = makeOrder();
    expect(deadlineCopy(order, "seller")).toEqual({
      text: "You must confirm the order",
      yourTurn: true,
      deadline: order.status_deadline,
      expiry: "then this order is cancelled",
    });
    expect(deadlineCopy(order, "buyer")).toMatchObject({
      text: "Seller must confirm the order",
      yourTurn: false,
      deadline: order.status_deadline,
    });
  });

  it("covers the buyer's steps", () => {
    expect(deadlineCopy(makeOrder({ status: "confirmed", action_by: "buyer", on_expiry: "cancel" }), "buyer")?.text).toBe(
      "You must upload the payment slip",
    );
    expect(
      deadlineCopy(makeOrder({ status: "confirmed", action_by: "buyer", on_expiry: "staff_review", has_submitted_proof: true }), "buyer")?.expiry,
    ).toBe("then staff review the order");
    expect(deadlineCopy(makeOrder({ status: "delivered", action_by: "buyer", on_expiry: "auto_complete" }), "seller")).toMatchObject({
      text: "Buyer must confirm the goods were received",
      expiry: "then the order completes automatically",
    });
  });

  it("names whose turn it is in a negotiation", () => {
    const order = makeOrder({ status: "negotiating", action_by: "buyer" });
    expect(deadlineCopy(order, "buyer")?.text).toBe("You must respond to the price offer");
    expect(deadlineCopy(order, "seller")?.text).toBe("Buyer must respond to the price offer");
  });

  it("has no countdown for steps without a timer", () => {
    expect(deadlineCopy(makeOrder({ status: "paid", action_by: "seller", status_deadline: null, on_expiry: null }), "seller")).toEqual({
      text: "You must mark the goods delivered",
      yourTurn: true,
      deadline: null,
      expiry: null,
    });
  });

  it("explains an auction order waiting for the seller's bank details (no clock yet, D16)", () => {
    const order = makeOrder({ status: "confirmed", source: "Auction", action_by: "seller", status_deadline: null, on_expiry: null });
    expect(deadlineCopy(order, "buyer")?.text).toBe("Seller must add bank details so the buyer can pay");
    expect(deadlineCopy(order, "buyer")?.deadline).toBeNull();
  });

  it("says staff are reviewing a flagged order", () => {
    const order = makeOrder({ status: "confirmed", action_by: "staff", needs_staff_review: true, status_deadline: null, on_expiry: null });
    expect(deadlineCopy(order, "buyer")).toMatchObject({ text: "Staff are reviewing this order's payment", yourTurn: false });
  });

  it("is null once the order is finished", () => {
    expect(deadlineCopy(makeOrder({ status: "completed", action_by: "none", status_deadline: null }), "buyer")).toBeNull();
    expect(deadlineCopy(makeOrder({ status: "cancelled", action_by: "none", status_deadline: null }), "seller")).toBeNull();
  });
});

describe("helpers", () => {
  it("names the other party", () => {
    const order = makeOrder();
    expect(counterpartyName(order, "buyer")).toBe("Test Farms");
    expect(counterpartyName(order, "seller")).toBe("Perera Traders");
    expect(counterpartyName(makeOrder({ buyer: { full_name: "Nimal", business_name: null } }), "seller")).toBe("Nimal");
  });

  it("formats backend dates", () => {
    expect(orderDate("2026-11-20 10:00:00")).toBe("20 Nov 2026");
    expect(orderDate(null)).toBe("");
  });

  it("changes the deadline key when the status or deadline changes", () => {
    const order = makeOrder();
    expect(deadlineKey(order)).not.toBe(deadlineKey({ ...order, status: "confirmed" }));
    expect(deadlineKey(order)).not.toBe(deadlineKey({ ...order, status_deadline: "2026-12-01 10:00:00" }));
  });
});

describe("orderUnitPrice", () => {
  it("is the agreed price once locked", () => {
    expect(orderUnitPrice(makeOrder({ agreed_unit_price: 140, total_price: 14_000 }))).toBe(140);
  });

  it("before agreement, is the price behind the current total (latest offer) — never 0", () => {
    expect(orderUnitPrice(makeOrder({ agreed_unit_price: null, quantity: 50, total_price: 6_500 }))).toBe(130);
    expect(orderUnitPrice(makeOrder({ agreed_unit_price: 0 as unknown as null, quantity: 100, total_price: 15_000 }))).toBe(150);
  });

  it("falls back to the listed price when there is no total", () => {
    expect(orderUnitPrice(makeOrder({ agreed_unit_price: null, quantity: 100, total_price: 0, listed_unit_price: 150 }))).toBe(150);
  });
});
