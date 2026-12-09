/** `0` or `+94`, then nine digits that don't start with 0. No spaces or dashes. */
const SRI_LANKAN_PHONE = /^(?:0|\+94)([1-9]\d{8})$/;

export const PHONE_ERROR = "Enter a valid Sri Lankan number, e.g. 0771234567 or +94771234567";

/** The number in `+94…` form, or null when it isn't a valid Sri Lankan number. */
export function normalizePhone(value: string): string | null {
  const match = SRI_LANKAN_PHONE.exec(value);
  return match ? `+94${match[1]}` : null;
}
