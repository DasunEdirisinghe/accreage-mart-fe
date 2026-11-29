/**
 * Order & payment-proof service, mock implementation (SRS 2.5) — being retired (Epic 08).
 * Placing orders, the order lists, dashboard widgets (Story 8.6) and the order detail page
 * (Story 8.7) are real (src/app/actions/orders.ts). What is left here only feeds the mock
 * /admin/payments page, which Story 8.8 replaces and then deletes this file.
 */

import { mutate, nextId } from "@/lib/store";

/** Seller/staff reviews the proof (REQ 2.5-6). Approval finalises stock + invoice. */
export function reviewPaymentProof(proofId: string, decision: "approved" | "rejected"): void {
  mutate((db) => {
    const proof = db.paymentProofs.find((p) => p.id === proofId);
    if (!proof) return;
    proof.status = decision;
    proof.reviewedAt = new Date().toISOString();
    const order = db.orders.find((o) => o.id === proof.orderId);
    if (!order) return;
    if (decision === "approved") {
      order.status = "paid";
      order.invoiceNo = order.invoiceNo ?? `INV-2026-${String(Math.floor(Math.random() * 9000) + 1000)}`;
      const listing = db.listings.find((l) => l.id === order.listingId);
      if (listing) {
        listing.quantityAvailable = Math.max(0, listing.quantityAvailable - order.quantity);
      }
    } else {
      order.status = "confirmed"; // buyer must re-upload
    }
    const buyer = db.buyerProfiles.find((b) => b.id === order.buyerId);
    if (buyer) {
      db.notifications.unshift({
        id: nextId("n"),
        userId: buyer.userId,
        type: "payment",
        message:
          decision === "approved"
            ? `Payment for order ${order.id} approved. Invoice ${order.invoiceNo} generated.`
            : `Payment proof for order ${order.id} was rejected. Please re-upload.`,
        channel: "in_app",
        read: false,
        sentAt: new Date().toISOString(),
      });
    }
  });
}
