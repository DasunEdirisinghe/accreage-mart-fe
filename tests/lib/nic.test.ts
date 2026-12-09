import { describe, expect, it } from "vitest";

import { normalizeNic } from "@/lib/nic";

describe("normalizeNic", () => {
  it("accepts the old format and uppercases the suffix", () => {
    expect(normalizeNic("853400937V")).toBe("853400937V");
    expect(normalizeNic("853400937x")).toBe("853400937X");
  });

  it("accepts the new twelve-digit format", () => {
    expect(normalizeNic("198534000937")).toBe("198534000937");
  });

  it.each([
    "",
    "853400937",
    "85340093V",
    "8534009370V",
    "853400937A",
    "19853400093",
    "1985340009370",
    "198534000937V",
    "85340 0937V",
    "1985-3400-0937",
  ])("rejects %j", (value) => {
    expect(normalizeNic(value)).toBeNull();
  });
});
