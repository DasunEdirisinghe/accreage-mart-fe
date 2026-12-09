import { describe, expect, it } from "vitest";

import { normalizePhone } from "@/lib/phone";

describe("normalizePhone", () => {
  it.each([
    ["0771234567", "+94771234567"],
    ["+94771234567", "+94771234567"],
    ["0112345678", "+94112345678"],
  ])("accepts %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each([
    "",
    "077 123 4567",
    "077-123-4567",
    "+94 771234567",
    "771234567",
    "94771234567",
    "0094771234567",
    "+940771234567",
    "0000000000",
    "077123456",
    "07712345678",
    "077123456a",
  ])("rejects %j", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});
