import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MAX_OFFERS, OfferResponse, OffersPanel, openOffer } from "@/components/pages/orders/offers-panel";
import { makeOffer, makeOrderDetail } from "../../../helpers/orders";

const history = [
  makeOffer({ name: "OFR-1", party: "Buyer", unit_price: 120, outcome: "Countered" }),
  makeOffer({ name: "OFR-2", party: "Seller", unit_price: 140, outcome: "Open" }),
];

describe("OffersPanel", () => {
  it("lists every offer with who made it and how it ended, from the viewer's side", () => {
    const order = makeOrderDetail({ status: "negotiating", offers: history });
    render(<OffersPanel order={order} perspective="buyer" />);
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("1. You offered Rs. 120/kg");
    expect(items[0]).toHaveTextContent("Countered");
    expect(items[1]).toHaveTextContent("2. Seller offered Rs. 140/kg");
    expect(items[1]).toHaveTextContent("Waiting for an answer");
    expect(screen.getByText(/Listed price Rs. 150\/kg/)).toBeInTheDocument();
  });

  it("finds the open offer", () => {
    expect(openOffer(makeOrderDetail({ offers: history }))?.name).toBe("OFR-2");
    expect(openOffer(makeOrderDetail())).toBeNull();
  });
});

describe("OfferResponse", () => {
  const order = makeOrderDetail({ status: "negotiating", offers: history });
  const offer = history[1];

  function setup(props: Partial<React.ComponentProps<typeof OfferResponse>> = {}) {
    const handlers = {
      onAccept: vi.fn(async () => undefined),
      onCounter: vi.fn(async () => null as string | null),
      onDecline: vi.fn(),
    };
    render(<OfferResponse order={order} offer={offer} {...handlers} {...props} />);
    return handlers;
  }

  it("shows the offer on the table with its total and accepts it", async () => {
    const { onAccept } = setup();
    expect(screen.getByText(/Offer on the table/)).toHaveTextContent("Offer on the table: Rs. 140/kg");
    expect(screen.getByText("Rs. 14,000 in total for 100 kg")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Accept Rs. 140\/kg/ }));
    expect(onAccept).toHaveBeenCalled();
  });

  it("validates a counter as you type: different price, live total", async () => {
    const { onCounter } = setup();
    await userEvent.click(screen.getByRole("button", { name: /Counter offer/ }));
    const input = screen.getByLabelText("Your price per kg (Rs)");
    expect(input).toHaveFocus();

    // Nothing typed yet: no error until the field is left or submitted.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.type(input, "140");
    // The same price is flagged while typing, before any submit.
    expect(screen.getByRole("alert")).toHaveTextContent("Your counter must differ from the last offer (Rs. 140).");
    await userEvent.click(screen.getByRole("button", { name: "Send counter offer" }));
    expect(onCounter).not.toHaveBeenCalled();

    await userEvent.clear(input);
    await userEvent.type(input, "130");
    expect(screen.getByText("New total: Rs. 13,000")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send counter offer" }));
    expect(onCounter).toHaveBeenCalledWith(130);
    await waitFor(() => expect(screen.queryByLabelText("Your price per kg (Rs)")).not.toBeInTheDocument());
  });

  it("keeps the counter form open when the backend refuses", async () => {
    setup({ onCounter: vi.fn(async () => "The deadline for this step has passed.") });
    await userEvent.click(screen.getByRole("button", { name: /Counter offer/ }));
    await userEvent.type(screen.getByLabelText("Your price per kg (Rs)"), "130");
    await userEvent.click(screen.getByRole("button", { name: "Send counter offer" }));
    expect(screen.getByLabelText("Your price per kg (Rs)")).toHaveValue(130);
  });

  it("only allows accept or decline after the offer cap", () => {
    const capped = makeOrderDetail({
      offers: Array.from({ length: MAX_OFFERS }, (_, i) => makeOffer({ name: `OFR-${i}`, outcome: i === MAX_OFFERS - 1 ? "Open" : "Countered" })),
    });
    render(<OfferResponse order={capped} offer={capped.offers[4]} onAccept={vi.fn()} onCounter={vi.fn()} onDecline={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Counter offer/ })).not.toBeInTheDocument();
    expect(screen.getByText(/5 offers have been made/)).toBeInTheDocument();
  });

  it("says why accept and counter are disabled, but still allows decline", async () => {
    const { onDecline } = setup({ blockedReason: "Add your bank details first" });
    expect(screen.getByText("Add your bank details first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Accept/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Counter offer/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Decline/ }));
    expect(onDecline).toHaveBeenCalled();
  });
});
