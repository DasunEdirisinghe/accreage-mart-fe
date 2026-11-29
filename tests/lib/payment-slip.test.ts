import { describe, expect, it } from "vitest";

import {
  amountDiffers,
  invoiceUrl,
  isSlipPath,
  siteToday,
  slipDetailErrors,
  slipFileError,
  slipKind,
  slipUrl,
} from "@/lib/payment-slip";

const valid = { amount_paid: "15000", paid_on: "2026-11-25", paid_from_bank: "BOC", transfer_reference: "T1", note: "" };

describe("slipDetailErrors", () => {
  it("accepts complete details", () => {
    expect(slipDetailErrors(valid, "2026-11-20 10:00:00", "2026-11-29")).toEqual({});
  });

  it.each([
    [{ amount_paid: "" }, "amount_paid", "Enter the amount you paid."],
    [{ amount_paid: "-5" }, "amount_paid", "Enter the amount you paid."],
    [{ paid_on: "" }, "paid_on", "Enter the date you paid."],
    [{ paid_on: "2026-11-30" }, "paid_on", "The payment date can't be in the future."],
    [{ paid_on: "2026-11-19" }, "paid_on", "The payment date can't be before the order was placed."],
    [{ paid_from_bank: " " }, "paid_from_bank", "Enter the bank you paid from."],
    [{ paid_from_bank: "x".repeat(141) }, "paid_from_bank", "The bank name is too long."],
    [{ transfer_reference: "" }, "transfer_reference", "Enter the transfer reference from your bank slip."],
    [{ note: "x".repeat(1001) }, "note", "Please keep the note under 1000 characters."],
  ])("%o", (override, field, message) => {
    expect(slipDetailErrors({ ...valid, ...override }, "2026-11-20 10:00:00", "2026-11-29")).toEqual({ [field]: message });
  });
});

describe("slip files", () => {
  it("checks presence, type and size", () => {
    expect(slipFileError(null)).toBe("Add a photo or PDF of your payment slip.");
    expect(slipFileError({ type: "image/gif", size: 10 })).toBe("The slip must be a JPG, PNG or PDF file.");
    expect(slipFileError({ type: "application/pdf", size: 5 * 1024 * 1024 + 1 })).toBe("The slip can be at most 5 MB.");
    expect(slipFileError({ type: "image/png", size: 10 })).toBeNull();
    expect(slipFileError({ type: "", size: 10 })).toBeNull();
  });

  it("only treats backend slip paths as slips", () => {
    const path = "/private/files/ppf-0123456789abcdef0123456789abcdef.pdf";
    expect(isSlipPath(path)).toBe(true);
    expect(slipKind(path)).toBe("pdf");
    expect(isSlipPath("/private/files/other.pdf")).toBe(false);
    expect(isSlipPath("/private/files/ppf-0123456789abcdef0123456789abcdef.pdf/../x")).toBe(false);
    expect(isSlipPath(null)).toBe(false);
    expect(slipUrl(path)).toBe(`/api/orders/slip?file=${encodeURIComponent(path)}`);
    expect(invoiceUrl("ORD-00001")).toBe("/api/orders/ORD-00001/invoice");
  });
});

describe("amounts and dates", () => {
  it("flags a differing amount only once one is typed", () => {
    expect(amountDiffers("15000", 15000)).toBe(false);
    expect(amountDiffers("14999.99", 15000)).toBe(true);
    expect(amountDiffers("", 15000)).toBe(false);
  });

  it("gives today's date in Sri Lanka", () => {
    // 20:00 UTC is already the next day in Colombo (UTC+05:30).
    expect(siteToday(Date.UTC(2026, 10, 28, 20, 0))).toBe("2026-11-29");
    expect(siteToday(Date.UTC(2026, 10, 28, 18, 0))).toBe("2026-11-28");
  });
});
