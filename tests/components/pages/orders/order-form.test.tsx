import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push, placeOrder, account, toastSuccess, toastError } = vi.hoisted(() => ({
  push: vi.fn(),
  placeOrder: vi.fn(),
  account: { current: null as null | { role: string } },
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/app/actions/orders", () => ({ placeOrder }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));
vi.mock("@/components/providers/current-user-provider", () => ({
  useCurrentUser: () => ({ account: account.current }),
}));

import { OrderForm, OrderPanel, validateOrder, type OrderFormListing } from "@/components/pages/orders/order-form";

const listing: OrderFormListing = {
  name: "LST-00001",
  unit: "kg",
  price_per_unit: 150,
  min_order_qty: 25,
  quantity_available: 500,
};

beforeEach(() => {
  vi.clearAllMocks();
  account.current = null;
  Element.prototype.scrollIntoView = vi.fn();
});

describe("validateOrder (mirrors place_order)", () => {
  it.each([
    ["", false, "", "Enter how much you want to order."],
    ["0", false, "", "Quantity must be greater than zero."],
    ["10", false, "", "The minimum order is 25 kg."],
    ["600", false, "", "Only 500 kg is available."],
  ])("quantity %s -> %s", (quantity, offer, price, message) => {
    expect(validateOrder(listing, quantity, offer, price).quantity).toBe(message);
  });

  it("accepts the bounds", () => {
    expect(validateOrder(listing, "25", false, "")).toEqual({});
    expect(validateOrder(listing, "500", false, "")).toEqual({});
  });

  it("checks the offer only when making one, and keeps it below the listed price", () => {
    expect(validateOrder(listing, "50", true, "").offer_price).toBe("Enter your offer price.");
    expect(validateOrder(listing, "50", true, "0").offer_price).toBe("Your offer price must be greater than zero.");
    expect(validateOrder(listing, "50", true, "150").offer_price).toMatch(/Offer less than the listed Rs\. 150/);
    expect(validateOrder(listing, "50", true, "120")).toEqual({});
  });
});

describe("OrderForm", () => {
  it("starts at the minimum order and shows minimum, available and a live total", async () => {
    const user = userEvent.setup();
    render(<OrderForm listing={listing} />);
    const quantity = screen.getByLabelText("Quantity (kg)");
    expect(quantity).toHaveValue(25);
    expect(screen.getByText(/Minimum 25 kg · Available 500 kg/)).toBeInTheDocument();
    expect(screen.getByText("Rs. 3,750")).toBeInTheDocument();

    await user.clear(quantity);
    await user.type(quantity, "100");
    expect(screen.getByText("Rs. 15,000")).toBeInTheDocument();
  });

  it("validates as the buyer types and clears the error once fixed", async () => {
    const user = userEvent.setup();
    render(<OrderForm listing={listing} />);
    const quantity = screen.getByLabelText("Quantity (kg)");
    await user.clear(quantity);
    await user.type(quantity, "10");
    expect(screen.getByRole("alert")).toHaveTextContent("The minimum order is 25 kg.");
    await user.type(quantity, "0");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("makes an offer: shows the price field, totals at the offer, and changes the button", async () => {
    const user = userEvent.setup();
    render(<OrderForm listing={listing} />);
    await user.click(screen.getByRole("checkbox", { name: "Make an offer" }));
    const price = screen.getByLabelText("Your price (Rs. per kg)");
    await user.type(price, "120");
    expect(screen.getByText("Total at your price")).toBeInTheDocument();
    expect(screen.getByText("Rs. 3,000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send offer/ })).toBeEnabled();
  });

  it("does not submit with errors, and focuses the first bad field", async () => {
    const user = userEvent.setup();
    render(<OrderForm listing={listing} />);
    await user.click(screen.getByRole("checkbox", { name: "Make an offer" }));
    await user.click(screen.getByRole("button", { name: /Send offer/ }));
    expect(placeOrder).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Your price (Rs. per kg)")).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your offer price.");
  });

  it("submits once, shows the pending state, then toasts and opens the new order", async () => {
    let resolve!: (value: unknown) => void;
    placeOrder.mockImplementation(() => new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    render(<OrderForm listing={listing} />);
    await user.click(screen.getByRole("button", { name: /Place order/ }));
    const button = await screen.findByRole("button", { name: /Placing order…/ });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(placeOrder).toHaveBeenCalledTimes(1);
    const sent = placeOrder.mock.calls[0][1] as FormData;
    expect(sent.get("listing")).toBe("LST-00001");
    expect(sent.get("quantity")).toBe("25");
    expect(sent.get("make_offer")).toBe("");

    resolve({ ok: true, orderName: "ORD-00007", status: "pending_confirmation" });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/buyer/orders/ORD-00007"));
    expect(toastSuccess).toHaveBeenCalledWith(expect.stringContaining("ORD-00007"));
  });

  it("toasts the backend's refusal and lets the buyer try again", async () => {
    placeOrder.mockResolvedValue({ ok: false, message: "Only 20 kg is available." });
    const user = userEvent.setup();
    render(<OrderForm listing={listing} />);
    await user.click(screen.getByRole("button", { name: /Place order/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Only 20 kg is available."));
    expect(screen.getByRole("button", { name: /Place order/ })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("OrderPanel", () => {
  const panel = (overrides: Partial<React.ComponentProps<typeof OrderPanel>> = {}) =>
    render(<OrderPanel listing={listing} viewer="public" acceptingOrders inStock {...overrides} />);

  it("asks a guest to log in as a buyer", () => {
    panel();
    expect(screen.getByRole("link", { name: /Log in as a buyer to order/ })).toHaveAttribute(
      "href",
      "/login?next=%2Fmarketplace%2FLST-00001",
    );
    expect(screen.queryByRole("button", { name: /Place order/ })).not.toBeInTheDocument();
  });

  it("shows the form to a buyer", () => {
    account.current = { role: "buyer" };
    panel();
    expect(screen.getByRole("button", { name: /Place order/ })).toBeInTheDocument();
  });

  it("hides the form from the listing's own seller", () => {
    account.current = { role: "seller" };
    panel({ viewer: "owner" });
    expect(screen.getByText(/This is your listing/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Place order/ })).not.toBeInTheDocument();
  });

  it("tells other sellers and staff only buyers can order", () => {
    account.current = { role: "seller" };
    panel();
    expect(screen.getByText("Only buyer accounts can place orders.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Place order/ })).not.toBeInTheDocument();
  });

  it("shows a disabled Out of stock button, and a note when the listing isn't taking orders", () => {
    account.current = { role: "buyer" };
    const { unmount } = panel({ inStock: false });
    expect(screen.getByRole("button", { name: "Out of stock" })).toBeDisabled();
    unmount();
    panel({ acceptingOrders: false });
    expect(screen.getByText(/isn't taking new orders/)).toBeInTheDocument();
  });
});
