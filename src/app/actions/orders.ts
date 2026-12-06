"use server";

import { revalidateTag } from "next/cache";
import { z } from "zod";

import { frappeFetch, FrappeSessionError } from "@/lib/frappe";
import { frappeErrorMessage } from "@/lib/frappe-error";
import { ORDER_METHODS } from "@/lib/methods";
import { needsAction, statusesForFilter } from "@/lib/order-status";
import { REASON_MAX, slipDetailErrors, slipFileError, type SlipDetails } from "@/lib/payment-slip";
import { LISTING_TAGS, ORDER_TAGS } from "@/lib/tags";
import {
  ACTIVE_ORDER_STATUSES,
  SALE_ORDER_STATUSES,
  REJECT_CATEGORIES,
  type BankDetailsFormState,
  type CancellationDecision,
  type MyBankDetails,
  type OfferResponse,
  type AllOrdersResult,
  type OrderActionResult,
  type OrderDashboard,
  type OrderDetail,
  type OrderFilter,
  type OrderListResponse,
  type OrderPerspective,
  type OrderStats,
  type OrderStatus,
  type OrderSummary,
  type PaymentQueue,
  type PaymentSlipFormState,
  type PlaceOrderFormState,
  type ProofDecision,
  type RejectCategory,
  type StaffCancellationDecision,
  type StockImpact,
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

// -- one order (Story 8.7) --------------------------------------------------------------------------

/** One order as the signed-in buyer / seller sees it. Null when it can't be read (missing, not theirs, offline). */
export async function getOrder(name: string): Promise<OrderDetail | null> {
  if (!name) return null;
  try {
    const res = await frappeFetch(ORDER_METHODS.GET, {
      method: "POST",
      body: { name },
      cache: "no-store",
    });
    return ((await res.json()) as { message: OrderDetail }).message ?? null;
  } catch {
    return null;
  }
}

/** The D11 stock-impact figures for the seller. Null on failure (the note is simply not shown). */
export async function getStockImpact(order: string): Promise<StockImpact | null> {
  try {
    const res = await frappeFetch(ORDER_METHODS.GET_STOCK_IMPACT, {
      method: "POST",
      body: { order },
      cache: "no-store",
    });
    return ((await res.json()) as { message: StockImpact }).message ?? null;
  } catch {
    return null;
  }
}

/** POST one order write; every one returns the order as it is now. */
async function orderWrite(
  method: ORDER_METHODS,
  body: Record<string, unknown>,
  { stockChanged = false }: { stockChanged?: boolean } = {},
): Promise<OrderActionResult> {
  try {
    const res = await frappeFetch(method, { method: "POST", body });
    const order = ((await res.json()) as { message: OrderDetail }).message;
    revalidateOrders();
    if (stockChanged) revalidateTag(LISTING_TAGS.PUBLIC);
    return { ok: true, order };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

const trimmed = (value: string | null | undefined) => (value ?? "").trim();

function reasonError(reason: string, required: boolean, what = "a reason"): string | null {
  if (required && !reason) return `Please give ${what}.`;
  if (reason.length > REASON_MAX) return `Please keep the reason under ${REASON_MAX} characters.`;
  return null;
}

/** Answer the open offer: accept, counter with a new unit price, or decline (cancels the order). */
export async function respondToOffer(
  order: string,
  action: OfferResponse,
  options: { price?: number; reason?: string } = {},
): Promise<OrderActionResult> {
  if (action === "counter") {
    const price = Number(options.price);
    if (!Number.isFinite(price) || price <= 0) {
      return { ok: false, error: "Your counter price must be greater than zero." };
    }
    return orderWrite(ORDER_METHODS.RESPOND_TO_OFFER, { order, action, price: Math.round(price * 100) / 100 });
  }
  if (action === "decline") {
    const reason = trimmed(options.reason);
    const error = reasonError(reason, false);
    if (error) return { ok: false, error };
    return orderWrite(ORDER_METHODS.RESPOND_TO_OFFER, { order, action, reason: reason || undefined });
  }
  return orderWrite(ORDER_METHODS.RESPOND_TO_OFFER, { order, action: "accept" });
}

/** The seller confirms a listed-price order (the buyer's 72 h payment clock starts). */
export async function confirmOrder(order: string): Promise<OrderActionResult> {
  return orderWrite(ORDER_METHODS.CONFIRM, { order });
}

/** The seller turns down a listed-price order; it is cancelled. */
export async function declineOrder(order: string, reason?: string): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, false);
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.DECLINE, { order, reason: why || undefined });
}

/** Cancel the order (D5 + D13 decide who may); a reason is required unless the buyer cancels. */
export async function cancelOrder(
  order: string,
  reason: string | undefined,
  { reasonRequired }: { reasonRequired: boolean },
): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, reasonRequired, "a reason for cancelling");
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.CANCEL, { order, reason: why || undefined });
}

/** The buyer asks the seller to cancel a confirmed order (no slip sent yet, D5). */
export async function requestCancellation(order: string, reason: string): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, true, "a reason for cancelling");
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.REQUEST_CANCELLATION, { order, reason: why });
}

/** The seller accepts (cancels the order) or refuses the buyer's cancellation request. */
export async function resolveCancellationRequest(
  order: string,
  decision: CancellationDecision,
  reason?: string,
): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, false);
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.RESOLVE_CANCELLATION_REQUEST, {
    order,
    decision,
    reason: decision === "refuse" && why ? why : undefined,
  });
}

/** After a rejected slip the seller can't cancel alone; they ask staff (D13). */
export async function requestStaffCancellation(order: string, reason: string): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, true, "a reason for cancelling");
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.REQUEST_STAFF_CANCELLATION, { order, reason: why });
}

/** Approve (order paid, stock drops) or reject (category + reason, buyer gets a fresh 72 h) the waiting slip. */
export async function reviewPaymentProof(
  proof: string,
  decision: ProofDecision,
  options: { category?: RejectCategory | ""; reason?: string } = {},
): Promise<OrderActionResult> {
  if (decision === "approve") {
    return orderWrite(ORDER_METHODS.REVIEW_PAYMENT_PROOF, { proof, decision }, { stockChanged: true });
  }
  const category = options.category ?? "";
  if (!(REJECT_CATEGORIES as readonly string[]).includes(category)) {
    return { ok: false, error: "Choose why the slip is rejected." };
  }
  const why = trimmed(options.reason);
  const error = reasonError(why, true, "a reason for rejecting the slip");
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.REVIEW_PAYMENT_PROOF, {
    proof,
    decision,
    reject_category: category,
    reject_reason: why,
  });
}

/** The seller has handed the goods over (the buyer then has 7 days to confirm). */
export async function markDelivered(order: string): Promise<OrderActionResult> {
  return orderWrite(ORDER_METHODS.MARK_DELIVERED, { order });
}

/** The buyer confirms the goods arrived: the order completes and the invoice is made. */
export async function confirmReceived(order: string): Promise<OrderActionResult> {
  return orderWrite(ORDER_METHODS.CONFIRM_RECEIVED, { order });
}

/**
 * The buyer's bank slip (multipart `file`) and payment details (D10). Validated with the same
 * rules the form uses; the backend re-checks the file's real content.
 */
export async function uploadPaymentProof(
  _prev: PaymentSlipFormState,
  formData: FormData,
): Promise<PaymentSlipFormState> {
  const order = String(formData.get("order") ?? "");
  const placedOn = String(formData.get("placed_on") ?? "");
  const file = formData.get("file");
  const details: SlipDetails = {
    amount_paid: String(formData.get("amount_paid") ?? ""),
    paid_on: String(formData.get("paid_on") ?? ""),
    paid_from_bank: String(formData.get("paid_from_bank") ?? ""),
    transfer_reference: String(formData.get("transfer_reference") ?? ""),
    note: String(formData.get("note") ?? ""),
  };

  const fieldErrors = slipDetailErrors(details, placedOn);
  const fileError = slipFileError(file instanceof File ? file : null);
  if (fileError) fieldErrors.file = fileError;
  if (!order) return { ok: false, message: "This order can't take a payment slip." };
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      errors: Object.fromEntries(Object.entries(fieldErrors).map(([key, value]) => [key, [value]])),
    };
  }

  const body = new FormData();
  body.append("order", order);
  body.append("amount_paid", String(Number(details.amount_paid.trim())));
  body.append("paid_on", details.paid_on.trim());
  body.append("paid_from_bank", details.paid_from_bank.trim());
  body.append("transfer_reference", details.transfer_reference.trim());
  if (details.note.trim()) body.append("note", details.note.trim());
  const slip = file as File;
  body.append("file", slip, slip.name || "payment-slip");

  try {
    const res = await frappeFetch(ORDER_METHODS.UPLOAD_PAYMENT_PROOF, { method: "POST", body });
    const updated = ((await res.json()) as { message: OrderDetail }).message;
    revalidateOrders();
    return { ok: true, order: updated };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}

// -- staff payments queue and all orders (Story 8.8) ------------------------------------------------

/** The staff payments queue (three lists, oldest first, live counts). Null on failure. */
export async function getPaymentQueue(limit?: number): Promise<PaymentQueue | null> {
  try {
    const res = await frappeFetch(ORDER_METHODS.LIST_PENDING_PROOFS, {
      method: "POST",
      body: { limit },
      cache: "no-store",
    });
    return ((await res.json()) as { message: PaymentQueue }).message ?? null;
  } catch {
    return null;
  }
}

/** How many rows the staff all-orders list loads at most (the backend pages at 48). */
const ALL_ORDERS_MAX_PAGES = 5;

/**
 * Every order on the platform for staff, newest first, optionally one status. Loads up to
 * ALL_ORDERS_MAX_PAGES full pages so the list can be searched as you type; `complete` is false
 * when there were more. Null on failure.
 */
export async function getAllOrders(status: OrderStatus | "all" = "all"): Promise<AllOrdersResult | null> {
  try {
    const items: OrderSummary[] = [];
    let total = 0;
    for (let page = 1; page <= ALL_ORDERS_MAX_PAGES; page++) {
      const res = await frappeFetch(ORDER_METHODS.LIST_ALL, {
        method: "POST",
        body: { status: status === "all" ? undefined : status, page, page_size: MAX_PAGE_SIZE },
        cache: "no-store",
      });
      const data = ((await res.json()) as { message: OrderListResponse }).message ?? EMPTY_LIST;
      items.push(...data.items);
      total = data.total;
      if (!data.has_more) return { items, total, complete: true };
    }
    return { items, total, complete: false };
  } catch {
    return null;
  }
}

/** Staff approve the payment on an order flagged after a rejected slip (D13). Reason required. */
export async function approveFlaggedPayment(order: string, reason: string): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, true, "a reason for approving the payment");
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.APPROVE_FLAGGED_PAYMENT, { order, reason: why }, { stockChanged: true });
}

/** Staff cancel the order, or refuse the seller's request to cancel it (D13). Reason required either way. */
export async function resolveStaffCancellationRequest(
  order: string,
  decision: StaffCancellationDecision,
  reason: string,
): Promise<OrderActionResult> {
  const why = trimmed(reason);
  const error = reasonError(why, true);
  if (error) return { ok: false, error };
  return orderWrite(ORDER_METHODS.RESOLVE_STAFF_CANCELLATION_REQUEST, { order, decision, reason: why });
}
