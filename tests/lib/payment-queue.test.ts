import { describe, expect, it } from "vitest";

import { matchesOrderSearch, queueRows, rowAfter, waitedFor, type QueueRow } from "@/lib/payment-queue";
import { makeOrder, makeProof, makeQueue, siteDateTimeIn } from "../helpers/orders";

const row = (key: string): QueueRow => ({ key, order: makeOrder({ name: key }), proof: null, waitingSince: "" });

describe("queueRows", () => {
  it("keys slips by the slip and waits from when it was sent", () => {
    const proof = makeProof({ name: "PPF-9", submitted_on: "2026-11-21 09:00:00" });
    const rows = queueRows(makeQueue({ slips: [{ proof, order: makeOrder() }] }), "slips");
    expect(rows).toEqual([{ key: "PPF-9", order: makeOrder(), proof, waitingSince: "2026-11-21 09:00:00" }]);
  });

  it("keys flagged orders and cancel requests by the order", () => {
    const queue = makeQueue({ flagged: [makeOrder({ name: "ORD-1" })], requests: [makeOrder({ name: "ORD-2" })] });
    expect(queueRows(queue, "flagged").map((r) => r.key)).toEqual(["ORD-1"]);
    expect(queueRows(queue, "cancel_requests").map((r) => r.key)).toEqual(["ORD-2"]);
  });
});

describe("rowAfter", () => {
  it("opens the row now in the same place (the next oldest)", () => {
    expect(rowAfter([row("a"), row("c")], "b", 1)?.key).toBe("c");
    // the acted row is still in a stale list: skip it
    expect(rowAfter([row("a"), row("b"), row("c")], "b", 1)?.key).toBe("c");
  });

  it("falls back to the last row, then to none", () => {
    expect(rowAfter([row("a")], "b", 1)?.key).toBe("a");
    expect(rowAfter([row("b")], "b", 0)).toBeNull();
  });
});

describe("waitedFor", () => {
  const now = Date.now();
  it.each([
    [10 * 60_000, "10m"],
    [5 * 3_600_000, "5h"],
    [72 * 3_600_000, "3d"],
  ])("%i ms ago reads %s", (ago, text) => {
    expect(waitedFor(siteDateTimeIn(-ago, now), now)).toBe(text);
  });

  it("is empty for a missing or broken time", () => {
    expect(waitedFor(null, now)).toBe("");
    expect(waitedFor("soon", now)).toBe("");
  });
});

describe("matchesOrderSearch", () => {
  const order = makeOrder({
    name: "ORD-00042",
    listing: { name: "L", title: "Fresh Carrots", unit: "kg", cover_image: null },
    buyer: { full_name: "Nimal Perera", business_name: "Perera Traders", email: "nimal@x.lk" },
    seller: { public_id: "p", business_name: "Hill Farms" },
  });

  it.each(["", "ord-00042", "carrots", "perera", "nimal@x", "hill farms", "carrots hill"])("finds %s", (q) => {
    expect(matchesOrderSearch(order, q)).toBe(true);
  });

  it("needs every word to match", () => {
    expect(matchesOrderSearch(order, "carrots tomato")).toBe(false);
  });
});
