/**
 * Payment-slip rules shared by the upload form (validate as you type, D15) and the server action,
 * mirroring `upload_payment_proof` / `validate_slip` in the backend (D10). Pure functions.
 */

import type { PaymentSlipField } from "@/types/orders.type";

export const SLIP_MAX_BYTES = 5 * 1024 * 1024;
export const SLIP_MIME_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
/** The file picker's `accept` (the backend checks the real content too). */
export const SLIP_ACCEPT = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";
/** paid_from_bank / transfer_reference. */
export const SLIP_DETAIL_MAX = 140;
export const SLIP_NOTE_MAX = 1000;
/** Reasons (cancel, decline, reject, requests) - backend REASON_MAX. */
export const REASON_MAX = 1000;

const SITE_OFFSET_MS = 5.5 * 3_600_000; // Asia/Colombo, UTC+05:30

/** Today's date at the site ("YYYY-MM-DD"), whatever the browser's time zone. */
export function siteToday(now: number = Date.now()): string {
  return new Date(now + SITE_OFFSET_MS).toISOString().slice(0, 10);
}

/** Why this file can't be a slip, or null. `type` may be empty on some phones - the backend decides then. */
export function slipFileError(file: { type: string; size: number } | null | undefined): string | null {
  if (!file || file.size === 0) return "Add a photo or PDF of your payment slip.";
  if (file.type && !(SLIP_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "The slip must be a JPG, PNG or PDF file.";
  }
  if (file.size > SLIP_MAX_BYTES) return "The slip can be at most 5 MB.";
  return null;
}

export interface SlipDetails {
  amount_paid: string;
  paid_on: string;
  paid_from_bank: string;
  transfer_reference: string;
  note: string;
}

export type SlipErrors = Partial<Record<PaymentSlipField, string>>;

/**
 * Field errors for the typed payment details. `placedOn` is the order's creation date
 * ("YYYY-MM-DD..."): the payment can't be older than the order, nor in the future.
 */
export function slipDetailErrors(values: SlipDetails, placedOn: string, today: string = siteToday()): SlipErrors {
  const errors: SlipErrors = {};

  const amountText = values.amount_paid.trim();
  const amount = Number(amountText);
  if (!amountText) errors.amount_paid = "Enter the amount you paid.";
  else if (!Number.isFinite(amount) || amount <= 0) errors.amount_paid = "Enter the amount you paid.";

  const date = values.paid_on.trim();
  const placed = placedOn.slice(0, 10);
  if (!date) errors.paid_on = "Enter the date you paid.";
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.paid_on = "Enter a valid payment date.";
  else if (date > today) errors.paid_on = "The payment date can't be in the future.";
  else if (placed && date < placed) errors.paid_on = "The payment date can't be before the order was placed.";

  const bank = values.paid_from_bank.trim();
  if (!bank) errors.paid_from_bank = "Enter the bank you paid from.";
  else if (bank.length > SLIP_DETAIL_MAX) errors.paid_from_bank = "The bank name is too long.";

  const reference = values.transfer_reference.trim();
  if (!reference) errors.transfer_reference = "Enter the transfer reference from your bank slip.";
  else if (reference.length > SLIP_DETAIL_MAX) errors.transfer_reference = "The transfer reference is too long.";

  if (values.note.trim().length > SLIP_NOTE_MAX) {
    errors.note = `Please keep the note under ${SLIP_NOTE_MAX} characters.`;
  }
  return errors;
}

/** True when the typed amount differs from what is due (highlighted, never blocked - D10). */
export function amountDiffers(amountPaid: string | number, due: number): boolean {
  const amount = typeof amountPaid === "number" ? amountPaid : Number(String(amountPaid).trim());
  if (!Number.isFinite(amount) || amount <= 0) return false;
  return Math.round(amount * 100) !== Math.round(due * 100);
}

// -- where the browser fetches private order files --------------------------------------------------

/** Slip files are private, randomly named by the backend: `/private/files/ppf-<32 hex>.<ext>`. */
const SLIP_PATH = /^\/private\/files\/ppf-[0-9a-f]{32}\.(jpg|png|pdf)$/;

export function isSlipPath(path: string | null | undefined): path is string {
  return typeof path === "string" && SLIP_PATH.test(path);
}

export function slipKind(path: string): "image" | "pdf" {
  return path.endsWith(".pdf") ? "pdf" : "image";
}

/** Same-origin URL that streams a slip with the viewer's session (the browser has no Frappe cookie). */
export function slipUrl(path: string): string {
  return `/api/orders/slip?file=${encodeURIComponent(path)}`;
}

/** Same-origin URL that downloads a completed order's invoice PDF. */
export function invoiceUrl(orderName: string): string {
  return `/api/orders/${encodeURIComponent(orderName)}/invoice`;
}
