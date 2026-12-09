/** Old cards: nine digits then V or X. New cards: twelve digits. */
const SRI_LANKAN_NIC = /^(?:\d{9}[VX]|\d{12})$/;

export const NIC_ERROR = "Enter a valid NIC number: 9 digits followed by V or X, or 12 digits.";

/** The NIC with an uppercase suffix, or null when it matches neither card format. */
export function normalizeNic(value: string): string | null {
  const nic = value.toUpperCase();
  return SRI_LANKAN_NIC.test(nic) ? nic : null;
}
