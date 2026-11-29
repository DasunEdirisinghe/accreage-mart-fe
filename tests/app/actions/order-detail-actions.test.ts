import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/frappe", async () => {
  const actual = await vi.importActual<typeof import("@/lib/frappe")>("@/lib/frappe");
  return { FrappeSessionError: actual.FrappeSessionError, frappeFetch: vi.fn() };
});
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import { revalidateTag } from "next/cache";

import {
  cancelOrder,
  confirmOrder,
  confirmReceived,
  declineOrder,
  getOrder,
  getStockImpact,
  markDelivered,
  requestCancellation,
  requestStaffCancellation,
  resolveCancellationRequest,
  respondToOffer,
  reviewPaymentProof,
  uploadPaymentProof,
} from "@/app/actions/orders";
import { frappeFetch, FrappeSessionError } from "@/lib/frappe";
import { siteToday } from "@/lib/payment-slip";
import { makeOrderDetail } from "../../helpers/orders";

const mockFetch = vi.mocked(frappeFetch);
const ok = (message: unknown) => ({ json: async () => ({ message }) }) as Response;
const call = (index = 0) => mockFetch.mock.calls[index] as [string, { body: unknown; method: string }];

afterEach(() => vi.clearAllMocks());

describe("getOrder / getStockImpact", () => {
  it("reads one order, uncached", async () => {
    const order = makeOrderDetail({ name: "ORD-00007" });
    mockFetch.mockResolvedValueOnce(ok(order));
    expect(await getOrder("ORD-00007")).toEqual(order);
    expect(call()[0]).toBe("accreage_mart.api.orders.get_order");
    expect(call()[1]).toMatchObject({ method: "POST", body: { name: "ORD-00007" }, cache: "no-store" });
  });

  it("is null when the order can't be read", async () => {
    mockFetch.mockRejectedValueOnce(new FrappeSessionError(403));
    expect(await getOrder("ORD-00007")).toBeNull();
    expect(await getOrder("")).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("reads the stock impact, or null on failure", async () => {
    const impact = { unit: "kg", stock_now: 500, held_by_others: 300, held_order_count: 2, this_order: 300, this_order_pending: true, projected: -100, shortfall: 100 };
    mockFetch.mockResolvedValueOnce(ok(impact));
    expect(await getStockImpact("ORD-1")).toEqual(impact);
    expect(call()[0]).toBe("accreage_mart.api.orders.get_stock_impact");
    mockFetch.mockRejectedValueOnce(new Error("Frappe request failed: 500 x"));
    expect(await getStockImpact("ORD-1")).toBeNull();
  });
});

describe("order writes", () => {
  const order = makeOrderDetail({ status: "confirmed" });

  it.each([
    ["confirmOrder", () => confirmOrder("ORD-1"), "confirm_order", { order: "ORD-1" }],
    ["declineOrder", () => declineOrder("ORD-1", "  no stock  "), "decline_order", { order: "ORD-1", reason: "no stock" }],
    ["declineOrder (no reason)", () => declineOrder("ORD-1", " "), "decline_order", { order: "ORD-1", reason: undefined }],
    ["accept", () => respondToOffer("ORD-1", "accept"), "respond_to_offer", { order: "ORD-1", action: "accept" }],
    ["counter", () => respondToOffer("ORD-1", "counter", { price: 125.555 }), "respond_to_offer", { order: "ORD-1", action: "counter", price: 125.56 }],
    ["decline offer", () => respondToOffer("ORD-1", "decline", { reason: "too low" }), "respond_to_offer", { order: "ORD-1", action: "decline", reason: "too low" }],
    ["buyer cancel", () => cancelOrder("ORD-1", "", { reasonRequired: false }), "cancel_order", { order: "ORD-1", reason: undefined }],
    ["seller cancel", () => cancelOrder("ORD-1", "Out of stock", { reasonRequired: true }), "cancel_order", { order: "ORD-1", reason: "Out of stock" }],
    ["request cancellation", () => requestCancellation("ORD-1", "Wrong quantity"), "request_cancellation", { order: "ORD-1", reason: "Wrong quantity" }],
    ["accept request", () => resolveCancellationRequest("ORD-1", "accept", "ignored"), "resolve_cancellation_request", { order: "ORD-1", decision: "accept", reason: undefined }],
    ["refuse request", () => resolveCancellationRequest("ORD-1", "refuse", "Already packed"), "resolve_cancellation_request", { order: "ORD-1", decision: "refuse", reason: "Already packed" }],
    ["ask staff", () => requestStaffCancellation("ORD-1", "No payment arrived"), "request_staff_cancellation", { order: "ORD-1", reason: "No payment arrived" }],
    ["approve slip", () => reviewPaymentProof("PPF-1", "approve"), "review_payment_proof", { proof: "PPF-1", decision: "approve" }],
    [
      "reject slip",
      () => reviewPaymentProof("PPF-1", "reject", { category: "Payment not received", reason: " Nothing arrived " }),
      "review_payment_proof",
      { proof: "PPF-1", decision: "reject", reject_category: "Payment not received", reject_reason: "Nothing arrived" },
    ],
    ["mark delivered", () => markDelivered("ORD-1"), "mark_delivered", { order: "ORD-1" }],
    ["confirm received", () => confirmReceived("ORD-1"), "confirm_received", { order: "ORD-1" }],
  ])("%s posts to %s", async (_label, action, method, body) => {
    mockFetch.mockResolvedValueOnce(ok(order));
    expect(await action()).toEqual({ ok: true, order });
    expect(call()[0]).toBe(`accreage_mart.api.orders.${method}`);
    expect(call()[1].method).toBe("POST");
    expect(call()[1].body).toEqual(body);
    expect(revalidateTag).toHaveBeenCalledWith("order:mine");
  });

  it("refreshes the public listing pages after a payment approval (stock changed)", async () => {
    mockFetch.mockResolvedValueOnce(ok(order));
    await reviewPaymentProof("PPF-1", "approve");
    expect(revalidateTag).toHaveBeenCalledWith("listing:public");
  });

  it.each([
    ["counter without a price", () => respondToOffer("ORD-1", "counter", { price: 0 }), "Your counter price must be greater than zero."],
    ["seller cancel without a reason", () => cancelOrder("ORD-1", " ", { reasonRequired: true }), "Please give a reason for cancelling."],
    ["request without a reason", () => requestCancellation("ORD-1", ""), "Please give a reason for cancelling."],
    ["ask staff without a reason", () => requestStaffCancellation("ORD-1", ""), "Please give a reason for cancelling."],
    ["reject without a category", () => reviewPaymentProof("PPF-1", "reject", { reason: "x" }), "Choose why the slip is rejected."],
    ["reject without a reason", () => reviewPaymentProof("PPF-1", "reject", { category: "Payment not received" }), "Please give a reason for rejecting the slip."],
    ["an overlong reason", () => declineOrder("ORD-1", "x".repeat(1001)), "Please keep the reason under 1000 characters."],
  ])("refuses %s before calling the backend", async (_label, action, error) => {
    expect(await action()).toEqual({ ok: false, error });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("passes the backend's reason through", async () => {
    mockFetch.mockRejectedValueOnce(
      new Error('Frappe request failed: 417 {"_server_messages": "[\\"{\\\\\\"message\\\\\\": \\\\\\"The deadline for this step has passed.\\\\\\"}\\"]"}'),
    );
    expect(await markDelivered("ORD-1")).toEqual({ ok: false, error: "The deadline for this step has passed." });
  });

  it("explains a 403 in plain words", async () => {
    mockFetch.mockRejectedValueOnce(new FrappeSessionError(403));
    const result = await confirmOrder("ORD-1");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/Your account can't do this/);
  });
});

describe("uploadPaymentProof", () => {
  const slip = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], "slip.jpg", { type: "image/jpeg" });
  function slipForm(overrides: Record<string, string | File | null> = {}): FormData {
    const values: Record<string, string | File | null> = {
      order: "ORD-1",
      placed_on: "2020-01-01 10:00:00",
      amount_paid: "15000",
      paid_on: siteToday(),
      paid_from_bank: " Bank of Ceylon ",
      transfer_reference: "TRX-1",
      note: "",
      file: slip(),
      ...overrides,
    };
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) if (value !== null) data.set(key, value);
    return data;
  }

  it("sends the slip as multipart with the trimmed payment details", async () => {
    const order = makeOrderDetail({ status: "payment_review" });
    mockFetch.mockResolvedValueOnce(ok(order));
    expect(await uploadPaymentProof({}, slipForm())).toEqual({ ok: true, order });
    const [method, init] = call();
    expect(method).toBe("accreage_mart.api.orders.upload_payment_proof");
    const body = init.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("order")).toBe("ORD-1");
    expect(body.get("amount_paid")).toBe("15000");
    expect(body.get("paid_from_bank")).toBe("Bank of Ceylon");
    expect(body.has("note")).toBe(false);
    expect(body.has("placed_on")).toBe(false);
    expect((body.get("file") as File).name).toBe("slip.jpg");
  });

  it("returns field errors without calling the backend", async () => {
    const result = await uploadPaymentProof(
      {},
      slipForm({ file: null, amount_paid: "", transfer_reference: "", paid_on: "2019-12-31" }),
    );
    expect(result.errors).toEqual({
      file: ["Add a photo or PDF of your payment slip."],
      amount_paid: ["Enter the amount you paid."],
      paid_on: ["The payment date can't be before the order was placed."],
      transfer_reference: ["Enter the transfer reference from your bank slip."],
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("refuses a file that is too big or not a slip type", async () => {
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" });
    expect((await uploadPaymentProof({}, slipForm({ file: big }))).errors?.file).toEqual(["The slip can be at most 5 MB."]);
    const gif = new File([new Uint8Array([1])], "x.gif", { type: "image/gif" });
    expect((await uploadPaymentProof({}, slipForm({ file: gif }))).errors?.file).toEqual(["The slip must be a JPG, PNG or PDF file."]);
  });

  it("shows the backend's refusal", async () => {
    mockFetch.mockRejectedValueOnce(new Error('Frappe request failed: 417 {"message": "Your payment slip is already waiting for review."}'));
    expect(await uploadPaymentProof({}, slipForm())).toEqual({ ok: false, message: "Your payment slip is already waiting for review." });
  });
});
