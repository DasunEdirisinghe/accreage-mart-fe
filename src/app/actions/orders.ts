"use server";

import { revalidateTag } from "next/cache";
import { z } from "zod";

import { frappeFetch, FrappeSessionError } from "@/lib/frappe";
import { frappeErrorMessage } from "@/lib/frappe-error";
import { ORDER_METHODS } from "@/lib/methods";
import { needsAction, statusesForFilter } from "@/lib/order-status";
import { ORDER_TAGS } from "@/lib/tags";
import {
  ACTIVE_ORDER_STATUSES,
  SALE_ORDER_STATUSES,
  type BankDetailsFormState,
  type MyBankDetails,
  type OrderDashboard,
  type OrderDetail,
  type OrderFilter,
  type OrderListResponse,
  type OrderPerspective,
  type OrderStats,
  type OrderStatus,
  type OrderSummary,
  type PlaceOrderFormState,
} from "@/types/orders.type";

/** Rows per page on the order lists (the backend caps a page at 48). */
const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 48;
/** "Action needed" and the dashboard totals walk at most this many full pages. */
const MAX_SCAN_PAGES = 5;

/** A 403 from Frappe (e.g. "You cannot order your own listing") arrives without its body. */
function errorMessage(error: unknown): string {
  if (error instanceof FrappeSessionError && error.status === 403) {
    return "Your account can't do this. Please check you're signed in with the right account.";
  }
  return frappeErrorMessage(error);
}

function revalidateOrders() {
  revalidateTag(ORDER_TAGS.MINE);
}

// -- placing an order -------------------------------------------------------------------------------

const placeOrderSchema = z.object({
  listing: z.string().trim().min(1, "This listing can't be ordered."),
  quantity: z.coerce
    .number({ invalid_type_error: "Enter a quantity." })
    .finite("Enter a quantity.")
    .positive("Quantity must be greater than zero."),
  offer_price: z
    .union([
      z.literal(""),
      z.coerce
        .number({ invalid_type_error: "Enter your offer price." })
        .finite("Enter your offer price.")
        .positive("Your offer price must be greater than zero."),
    ])
    .optional(),
});

/**
 * Order a Direct listing as the signed-in buyer. Without an offer price the seller confirms at the
 * listed price; with a lower one a negotiation opens. Returns the new order's name; the form
 * toasts and navigates to it.
 */
export async function placeOrder(
  _prev: PlaceOrderFormState,
  formData: FormData,
): Promise<PlaceOrderFormState> {
  const makeOffer = formData.get("make_offer") === "on";
  const parsed = placeOrderSchema.safeParse({
    listing: formData.get("listing") ?? "",
    quantity: formData.get("quantity") ?? "",
    offer_price: makeOffer ? (formData.get("offer_price") ?? "") : "",
  });
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.flatten().fieldErrors };
  }
  if (makeOffer && parsed.data.offer_price === "") {
    return { ok: false, errors: { offer_price: ["Enter your offer price."] } };
  }

  try {
    const res = await frappeFetch(ORDER_METHODS.PLACE, {
      method: "POST",
      body: {
        listing: parsed.data.listing,
        quantity: parsed.data.quantity,
        offer_price: parsed.data.offer_price === "" ? undefined : parsed.data.offer_price,
      },
    });
    const order = ((await res.json()) as { message: OrderDetail }).message;
    revalidateOrders();
    return { ok: true, orderName: order.name, status: order.status };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

// -- order lists ------------------------------------------------------------------------------------

const EMPTY_LIST: OrderListResponse = { items: [], total: 0, page: 1, page_size: PAGE_SIZE, has_more: false };

async function fetchList(
  perspective: OrderPerspective,
  statuses: readonly OrderStatus[] | null,
  page: number,
  pageSize: number,
): Promise<OrderListResponse> {
  const res = await frappeFetch(
    perspective === "buyer" ? ORDER_METHODS.LIST_BUYER : ORDER_METHODS.LIST_SELLER,
    {
      method: "POST",
      body: {
        status: statuses ? statuses.join(",") : undefined,
        page,
        page_size: pageSize,
      },
      cache: "no-store",
    },
  );
  return ((await res.json()) as { message: OrderListResponse }).message ?? EMPTY_LIST;
}

/** Every row of a status set, up to MAX_SCAN_PAGES full pages. */
async function fetchAll(
  perspective: OrderPerspective,
  statuses: readonly OrderStatus[],
): Promise<{ items: OrderSummary[]; total: number; complete: boolean }> {
  const items: OrderSummary[] = [];
  let total = 0;
  for (let page = 1; page <= MAX_SCAN_PAGES; page++) {
    const data = await fetchList(perspective, statuses, page, MAX_PAGE_SIZE);
    items.push(...data.items);
    total = data.total;
    if (!data.has_more) return { items, total, complete: true };
  }
  return { items, total, complete: false };
}

/**
 * One page of the viewer's orders for a filter tab, newest first. "Action needed" is every order
 * waiting on the viewer (one page). Null on failure — the page shows a retry state.
 */
export async function getOrderList(
  perspective: OrderPerspective,
  filter: OrderFilter = "all",
  page = 1,
): Promise<OrderListResponse | null> {
  try {
    if (filter === "action_needed") {
      const { items } = await fetchAll(perspective, ACTIVE_ORDER_STATUSES);
      const waiting = items.filter((order) => needsAction(order, perspective));
      return { items: waiting, total: waiting.length, page: 1, page_size: waiting.length, has_more: false };
    }
    return await fetchList(perspective, statusesForFilter(filter), Math.max(1, Math.floor(page)), PAGE_SIZE);
  } catch {
    return null;
  }
}

/** Order counts and sales for the signed-in seller (or the platform, for staff). Null on failure. */
export async function getOrderStats(scope?: "seller" | "platform"): Promise<OrderStats | null> {
  try {
    const res = await frappeFetch(ORDER_METHODS.STATS, {
      method: "POST",
      body: { scope },
      cache: "no-store",
    });
    return ((await res.json()) as { message: OrderStats }).message ?? null;
  } catch {
    return null;
  }
}

/** The buyer / seller dashboard order widget: latest five, counts, and the money figure. */
export async function getOrderDashboard(perspective: OrderPerspective): Promise<OrderDashboard | null> {
  try {
    const [recent, active, sales] = await Promise.all([
      fetchList(perspective, null, 1, 5),
      fetchAll(perspective, ACTIVE_ORDER_STATUSES),
      perspective === "seller"
        ? getOrderStats("seller").then((stats) => stats?.paid_value ?? 0)
        : fetchAll(perspective, SALE_ORDER_STATUSES).then(({ items }) =>
            items.reduce((sum, order) => sum + (order.total_price || 0), 0),
          ),
    ]);
    return {
      recent: recent.items,
      total: recent.total,
      active: active.total,
      actionNeeded: active.items.filter((order) => needsAction(order, perspective)).length,
      value: sales,
    };
  } catch {
    return null;
  }
}

// -- seller bank details (D10, D16) -----------------------------------------------------------------

/** The signed-in seller's bank details. Null on failure (unknown — callers don't nag). */
export async function getMyBankDetails(): Promise<MyBankDetails | null> {
  try {
    const res = await frappeFetch(ORDER_METHODS.GET_MY_BANK_DETAILS, {
      method: "POST",
      cache: "no-store",
    });
    return ((await res.json()) as { message: MyBankDetails }).message ?? null;
  } catch {
    return null;
  }
}

const required = (label: string) =>
  z.string().trim().min(1, `Enter the ${label}.`).max(140, `The ${label} is too long.`);

const bankDetailsSchema = z.object({
  bank_name: required("bank name"),
  bank_branch: required("branch"),
  account_name: required("account name"),
  account_number: z
    .string()
    .transform((value) => value.replace(/[\s-]/g, ""))
    .pipe(
      z
        .string()
        .min(1, "Enter the account number.")
        .regex(/^\d{5,20}$/, "The account number should be 5 to 20 digits."),
    ),
});

/** Save the signed-in seller's bank details (all four required). */
export async function updateMyBankDetails(
  _prev: BankDetailsFormState,
  formData: FormData,
): Promise<BankDetailsFormState> {
  const parsed = bankDetailsSchema.safeParse({
    bank_name: formData.get("bank_name") ?? "",
    bank_branch: formData.get("bank_branch") ?? "",
    account_name: formData.get("account_name") ?? "",
    account_number: formData.get("account_number") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const res = await frappeFetch(ORDER_METHODS.UPDATE_MY_BANK_DETAILS, {
      method: "POST",
      body: parsed.data,
    });
    const details = ((await res.json()) as { message: MyBankDetails }).message;
    revalidateTag(ORDER_TAGS.BANK_DETAILS);
    revalidateOrders();
    return { ok: true, details };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
