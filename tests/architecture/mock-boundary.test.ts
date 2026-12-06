import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The line between real (Frappe-backed) code and demo (mock-store) code.
 *
 * Real listing code must never reach the in-memory mock store, and the mock store must never
 * reach into real code. Mock listings, orders, auctions and chats still exist for pages whose
 * epics are not built yet; this keeps them from leaking into, or breaking, the real ones.
 */

const ROOT = join(__dirname, "..", "..", "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const importsOf = (path: string): string[] =>
  [...readFileSync(path, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);

const rel = (path: string) => relative(ROOT, path).split("\\").join("/");

/** Everything that reads real listing data. */
const REAL_PATHS = [
  "app/actions",
  "components/pages",
  "types",
  "lib/listing-constants.ts",
  "lib/listing-edit.ts",
  "lib/listing-schema.ts",
  "lib/listing-status.ts",
  "lib/listing-time.ts",
  "lib/marketplace-format.ts",
  "lib/marketplace-query.ts",
  "lib/price-suggestion.ts",
  "lib/review-tabs.ts",
  "lib/maps.ts",
  "lib/media.ts",
  "app/seller/listings",
  "app/seller/inventory",
  "app/admin/approvals",
  "app/(site)/marketplace",
  "app/(site)/sellers",
  "app/(site)/page.tsx",
  "app/(site)/auctions/[id]",
  "app/seller/auctions",
  "app/admin/auctions",
  "app/buyer/bids",
  "app/buyer/orders",
  "app/seller/orders",
  "app/api/orders",
  "components/shared/order-detail-view.tsx",
  "lib/order-actions.ts",
  "lib/payment-slip.ts",
  "app/seller/listings/new",
  "lib/order-status.ts",
  "hooks/use-deadline-refresh.ts",
  "hooks/use-order-dashboard.ts",
  "app/admin/payments",
  "app/seller/reports/page.tsx",
  "lib/payment-queue.ts",
];

/** Real pages that still show one demo thing alongside real data. Each is listed with why. */
const ALLOWED_MOCK_USE: Record<string, string> = {
  // The landing page's announcements (web content, a later module) still come from the mock store.
  "components/pages/landing/landing-content.tsx": "announcements",
};

const MOCK_MODULE = /^@\/(lib\/store|lib\/mock-data|lib\/services\/|hooks\/use-db)/;

const realFiles = REAL_PATHS.flatMap((entry) => {
  const path = join(ROOT, entry);
  return statSync(path).isDirectory() ? sourceFiles(path) : [path];
});

describe("real code does not use the mock store", () => {
  it("covers a sensible number of files (the path list is not stale)", () => {
    expect(realFiles.length).toBeGreaterThan(40);
  });

  it("imports nothing from the store, mock data, mock services or the demo data hook", () => {
    const offenders = realFiles
      .filter((file) => !(rel(file) in ALLOWED_MOCK_USE))
      .flatMap((file) =>
        importsOf(file).filter((spec) => MOCK_MODULE.test(spec)).map((spec) => `${rel(file)} -> ${spec}`),
      );
    expect(offenders).toEqual([]);
  });

  it("does not mention the mock listing type", () => {
    const offenders = realFiles
      .filter((file) => /\bMockListing(Status)?\b/.test(readFileSync(file, "utf8")))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it("lists every allowed exception only while it is still needed", () => {
    for (const [file, why] of Object.entries(ALLOWED_MOCK_USE)) {
      const uses = importsOf(join(ROOT, file)).some((spec) => MOCK_MODULE.test(spec));
      expect(uses, `${file} (${why}) no longer uses the mock store: remove it from the allow-list`).toBe(true);
    }
  });
});

describe("the mock store does not use real code", () => {
  const mockFiles = [
    "lib/store.ts",
    "lib/mock-data.ts",
    ...sourceFiles(join(ROOT, "lib/services")).map(rel),
  ].map((entry) => join(ROOT, entry));

  it("imports no server action and none of the real listing types", () => {
    const offenders = mockFiles.flatMap((file) =>
      importsOf(file)
        .filter((spec) => /^@\/(app\/actions|types\/|components\/pages|lib\/(listing-|marketplace-|price-|review-))/.test(spec))
        .map((spec) => `${rel(file)} -> ${spec}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe("the retired mock listing code is gone", () => {
  it("has no mock listing service, card or gallery left", () => {
    const files = sourceFiles(ROOT).map(rel);
    expect(files).not.toContain("lib/services/listings.ts");
    expect(files).not.toContain("components/shared/listing-card.tsx");
    expect(files).not.toContain("components/shared/listing-gallery.tsx");
    expect(files).not.toContain("lib/services/auctions.ts");
  });
});

describe("the retired mock order code is gone (Stories 8.7 and 8.8)", () => {
  const files = sourceFiles(ROOT).map(rel);

  it("has no mock order service, seed rows, store slices or legacy order types", () => {
    expect(files).not.toContain("lib/services/orders.ts");
    const store = readFileSync(join(ROOT, "lib/store.ts"), "utf8");
    expect(store).not.toMatch(/\b(orders|paymentProofs|seedOrders|seedPaymentProofs)\b/);
    const seed = readFileSync(join(ROOT, "lib/mock-data.ts"), "utf8");
    expect(seed).not.toMatch(/\b(seedOrders|seedPaymentProofs)\b/);
    const types = readFileSync(join(ROOT, "lib/types.ts"), "utf8");
    expect(types).not.toMatch(/\b(interface Order|interface PaymentProof|type OrderStatus|type PaymentProofStatus)\b/);
  });

  it("leaves no reference to them anywhere in src", () => {
    const offenders = sourceFiles(ROOT).filter((file) =>
      /services\/orders|db\.orders|db\.paymentProofs|seedOrders|seedPaymentProofs/.test(readFileSync(file, "utf8")),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it("has no mock review form on the order page (D12)", () => {
    const engagement = readFileSync(join(ROOT, "lib/services/engagement.ts"), "utf8");
    expect(engagement).not.toMatch(/\bsubmitReview\b/);
    const view = readFileSync(join(ROOT, "components/shared/order-detail-view.tsx"), "utf8");
    expect(view).not.toMatch(/services\/engagement|Rate this transaction/);
  });

  it("keeps the mock review pages (Module 8)", () => {
    expect(files).toContain("app/admin/reviews/page.tsx");
    expect(files).toContain("app/buyer/reviews/page.tsx");
  });
});
