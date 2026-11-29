import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/frappe", async () => {
  const actual = await vi.importActual<typeof import("@/lib/frappe")>("@/lib/frappe");
  return { FrappeSessionError: actual.FrappeSessionError, frappeFetch: vi.fn() };
});
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import {
  getMyBankDetails,
  getOrderDashboard,
  getOrderList,
  getOrderStats,
  placeOrder,
  updateMyBankDetails,
} from "@/app/actions/orders";
import { frappeFetch, FrappeSessionError } from "@/lib/frappe";
import { makeOrder, makeOrderList } from "../../helpers/orders";

const mockFetch = vi.mocked(frappeFetch);
const ok = (message: unknown) => ({ json: async () => ({ message }) }) as Response;
const bodyOf = (call = 0) => (mockFetch.mock.calls[call][1] as { body: Record<string, unknown> }).body;

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

afterEach(() => vi.clearAllMocks());

describe("placeOrder", () => {
  it("orders at the listed price without an offer", async () => {
    mockFetch.mockResolvedValueOnce(ok(makeOrder({ name: "ORD-00042" })));
    const result = await placeOrder({}, form({ listing: "LST-1", quantity: "50", make_offer: "", offer_price: "90" }));
    expect(result).toEqual({ ok: true, orderName: "ORD-00042", status: "pending_confirmation" });
    expect(mockFetch.mock.calls[0][0]).toBe("accreage_mart.api.orders.place_order");
    expect(bodyOf()).toEqual({ listing: "LST-1", quantity: 50, offer_price: undefined });
  });

  it("sends the offer price when the buyer makes an offer", async () => {
    mockFetch.mockResolvedValueOnce(ok(makeOrder({ name: "ORD-00043", status: "negotiating" })));
    const result = await placeOrder({}, form({ listing: "LST-1", quantity: "50", make_offer: "on", offer_price: "120.5" }));
    expect(result.status).toBe("negotiating");
    expect(bodyOf()).toEqual({ listing: "LST-1", quantity: 50, offer_price: 120.5 });
  });

  it("validates before calling the backend", async () => {
    expect((await placeOrder({}, form({ listing: "LST-1", quantity: "0" }))).errors?.quantity?.[0]).toBe(
      "Quantity must be greater than zero.",
    );
    expect((await placeOrder({}, form({ listing: "LST-1", quantity: "5", make_offer: "on", offer_price: "" }))).errors?.offer_price?.[0]).toBe(
      "Enter your offer price.",
    );
    expect((await placeOrder({}, form({ listing: "LST-1", quantity: "5", make_offer: "on", offer_price: "-3" }))).errors?.offer_price?.[0]).toBe(
      "Your offer price must be greater than zero.",
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows the backend's reason when it refuses", async () => {
    mockFetch.mockRejectedValueOnce(new Error('Frappe request failed: 417 {"message": "Only 40 kg is available."}'));
    const result = await placeOrder({}, form({ listing: "LST-1", quantity: "50" }));
    expect(result).toEqual({ ok: false, message: "Only 40 kg is available." });
  });

  it("explains a 403 instead of a generic error", async () => {
    mockFetch.mockRejectedValueOnce(new FrappeSessionError(403));
    const result = await placeOrder({}, form({ listing: "LST-1", quantity: "50" }));
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/right account/);
  });
});

describe("getOrderList", () => {
  it("reads one page of the buyer's orders for a tab", async () => {
    mockFetch.mockResolvedValueOnce(ok(makeOrderList([makeOrder()])));
    const data = await getOrderList("buyer", "completed", 2);
    expect(data?.items).toHaveLength(1);
    expect(mockFetch.mock.calls[0][0]).toBe("accreage_mart.api.orders.list_buyer_orders");
    expect(bodyOf()).toEqual({ status: "completed", page: 2, page_size: 20 });
  });

  it("uses the seller endpoint and no status filter for All", async () => {
    mockFetch.mockResolvedValueOnce(ok(makeOrderList([])));
    await getOrderList("seller", "all");
    expect(mockFetch.mock.calls[0][0]).toBe("accreage_mart.api.orders.list_seller_orders");
    expect(bodyOf()).toEqual({ status: undefined, page: 1, page_size: 20 });
  });

  it("'Action needed' keeps only the orders waiting on the viewer, across pages", async () => {
    mockFetch
      .mockResolvedValueOnce(
        ok(
          makeOrderList(
            [
              makeOrder({ name: "ORD-1", action_by: "seller" }),
              makeOrder({ name: "ORD-2", status: "confirmed", action_by: "buyer" }),
            ],
            { has_more: true, total: 3 },
          ),
        ),
      )
      .mockResolvedValueOnce(
        ok(makeOrderList([makeOrder({ name: "ORD-3", status: "paid", action_by: "seller" })], { page: 2, total: 3 })),
      );
    const data = await getOrderList("seller", "action_needed");
    expect(data?.items.map((o) => o.name)).toEqual(["ORD-1", "ORD-3"]);
    expect(data?.total).toBe(2);
    expect(bodyOf(0)).toMatchObject({
      status: "pending_confirmation,negotiating,confirmed,payment_review,paid,delivered",
      page: 1,
      page_size: 48,
    });
    expect(bodyOf(1)).toMatchObject({ page: 2 });
  });

  it("returns null on failure", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Frappe request failed: 500 boom"));
    expect(await getOrderList("buyer")).toBeNull();
  });
});

describe("getOrderDashboard", () => {
  it("buyer: latest five, active count, orders waiting on them, and spend on paid orders", async () => {
    mockFetch.mockImplementation(async (_method, init) => {
      const body = (init as { body: { status?: string; page_size: number } }).body;
      if (!body.status) return ok(makeOrderList([makeOrder()], { total: 7 }));
      if (body.status.startsWith("pending_confirmation"))
        return ok(
          makeOrderList([
            makeOrder({ name: "A", status: "confirmed", action_by: "buyer" }),
            makeOrder({ name: "B", action_by: "seller" }),
          ]),
        );
      return ok(makeOrderList([makeOrder({ total_price: 1000 }), makeOrder({ total_price: 2500 })]));
    });
    expect(await getOrderDashboard("buyer")).toEqual({
      recent: [expect.objectContaining({ name: "ORD-00001" })],
      total: 7,
      active: 2,
      actionNeeded: 1,
      value: 3500,
    });
  });

  it("seller: sales value comes from get_order_stats", async () => {
    mockFetch.mockImplementation(async (method) => {
      if (method === "accreage_mart.api.orders.get_order_stats") return ok({ paid_value: 98000 });
      return ok(makeOrderList([]));
    });
    const data = await getOrderDashboard("seller");
    expect(data?.value).toBe(98000);
    expect(mockFetch.mock.calls.some(([, init]) => (init as { body: { scope?: string } }).body.scope === "seller")).toBe(true);
  });

  it("returns null on failure", async () => {
    mockFetch.mockRejectedValue(new Error("Frappe request failed: 500 boom"));
    expect(await getOrderDashboard("buyer")).toBeNull();
    mockFetch.mockReset();
  });
});

describe("getOrderStats", () => {
  it("passes the scope", async () => {
    mockFetch.mockResolvedValueOnce(ok({ scope: "seller", total_orders: 3 }));
    expect((await getOrderStats("seller"))?.total_orders).toBe(3);
    expect(bodyOf()).toEqual({ scope: "seller" });
  });
});

describe("bank details", () => {
  it("reads the seller's own details, null on failure", async () => {
    const details = { bank_name: "BOC", bank_branch: "Kandy", account_name: "A", account_number: "12345", complete: true };
    mockFetch.mockResolvedValueOnce(ok(details));
    expect(await getMyBankDetails()).toEqual(details);
    expect(mockFetch.mock.calls[0][0]).toBe("accreage_mart.api.orders.get_my_bank_details");
    mockFetch.mockRejectedValueOnce(new FrappeSessionError(403));
    expect(await getMyBankDetails()).toBeNull();
  });

  it("saves trimmed values with the account number as digits only", async () => {
    const saved = { bank_name: "BOC", bank_branch: "Kandy", account_name: "Nimal", account_number: "0012345678", complete: true };
    mockFetch.mockResolvedValueOnce(ok(saved));
    const result = await updateMyBankDetails(
      {},
      form({ bank_name: " BOC ", bank_branch: "Kandy", account_name: "Nimal", account_number: "0012-345 678" }),
    );
    expect(result).toEqual({ ok: true, details: saved });
    expect(mockFetch.mock.calls[0][0]).toBe("accreage_mart.api.orders.update_my_bank_details");
    expect(bodyOf()).toEqual({ bank_name: "BOC", bank_branch: "Kandy", account_name: "Nimal", account_number: "0012345678" });
  });

  it("validates every field before calling the backend", async () => {
    const result = await updateMyBankDetails({}, form({ bank_name: "", bank_branch: "x", account_name: "y", account_number: "12ab" }));
    expect(result.errors?.bank_name?.[0]).toBe("Enter the bank name.");
    expect(result.errors?.account_number?.[0]).toBe("The account number should be 5 to 20 digits.");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows the backend's reason when it refuses", async () => {
    mockFetch.mockRejectedValueOnce(new Error('Frappe request failed: 417 {"message": "Branch is too long."}'));
    const result = await updateMyBankDetails({}, form({ bank_name: "B", bank_branch: "K", account_name: "N", account_number: "12345" }));
    expect(result).toEqual({ ok: false, message: "Branch is too long." });
  });
});
