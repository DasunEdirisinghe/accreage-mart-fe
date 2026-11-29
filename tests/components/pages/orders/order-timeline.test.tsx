import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OrderTimeline, timelineSteps } from "@/components/pages/orders/order-timeline";
import { makeOffer, makeOrderDetail, makeProof } from "../../../helpers/orders";

describe("OrderTimeline", () => {
  it("includes the negotiating and delivered steps and marks the current one", () => {
    const order = makeOrderDetail({
      status: "delivered",
      offers: [makeOffer({ outcome: "Accepted" })],
      confirmed_on: "2026-11-21 10:00:00",
      has_submitted_proof: true,
      payment_proofs: [makeProof({ status: "Approved" })],
      paid_on: "2026-11-22 10:00:00",
      delivered_on: "2026-11-23 10:00:00",
    });
    expect(timelineSteps(order).steps.map((step) => [step.key, step.done])).toEqual([
      ["placed", true],
      ["negotiating", true],
      ["confirmed", true],
      ["slip", true],
      ["paid", true],
      ["delivered", true],
      ["completed", false],
    ]);
    render(<OrderTimeline order={order} />);
    expect(screen.getByText(/Receipt confirmed — completed/).closest("li")).toHaveAttribute("aria-current", "step");
    expect(screen.getByText(/Goods delivered/)).toHaveTextContent("(done)");
  });

  it("starts an auction win at the win, without a negotiation step", () => {
    const steps = timelineSteps(makeOrderDetail({ source: "Auction", status: "confirmed", confirmed_on: "2026-11-21 10:00:00" })).steps;
    expect(steps[0].label).toBe("Auction won");
    expect(steps.some((step) => step.key === "negotiating")).toBe(false);
  });

  it("ends a cancelled order with the reason, keeping only the steps it reached", () => {
    const order = makeOrderDetail({ status: "cancelled", cancel_reason: "Cancelled automatically: the seller did not confirm." });
    const { steps, cancelled } = timelineSteps(order);
    expect(steps.map((step) => step.key)).toEqual(["placed"]);
    render(<OrderTimeline order={order} />);
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText(cancelled!.note!)).toBeInTheDocument();
  });

  it("notes a staff payment approval", () => {
    const order = makeOrderDetail({ status: "paid", paid_on: "2026-11-22 10:00:00", staff_payment_approval_reason: "Bank confirmed the transfer" });
    render(<OrderTimeline order={order} />);
    expect(screen.getByText("Approved by staff: Bank confirmed the transfer")).toBeInTheDocument();
  });
});
