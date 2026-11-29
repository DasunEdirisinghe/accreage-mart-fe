/**
 * Reviews, inquiries, chat and notifications, mock implementation
 * (SRS 2.8, 2.9, 2.10). WIRING LATER: Frappe resources Review, Inquiry,
 * Chat Message + frappe.realtime for live chat.
 */

import { mutate, nextId } from "@/lib/store";
import type { DB } from "@/lib/store";
import type { InquiryStatus } from "@/lib/types";

/* ------------------------------- reviews ------------------------------- */

export function setReviewFlag(reviewId: string, flagged: boolean): void {
  mutate((db) => {
    const r = db.reviews.find((x) => x.id === reviewId);
    if (r) r.flagged = flagged;
  });
}

export function deleteReview(reviewId: string): void {
  mutate((db) => {
    db.reviews = db.reviews.filter((r) => r.id !== reviewId);
  });
}

/* ------------------------------ inquiries ------------------------------ */

export function submitInquiry(
  userId: string,
  subject: string,
  category: "Product" | "Order" | "Payment" | "Platform" | "Other",
  message: string
): void {
  mutate((db) => {
    db.inquiries.unshift({
      id: nextId("inq"),
      userId,
      subject,
      category,
      message,
      status: "open",
      createdAt: new Date().toISOString(),
    });
  });
}

export function updateInquiry(inquiryId: string, status: InquiryStatus, response?: string): void {
  mutate((db) => {
    const i = db.inquiries.find((x) => x.id === inquiryId);
    if (!i) return;
    i.status = status;
    if (response !== undefined) i.response = response;
  });
}

/* --------------------------------- chat -------------------------------- */

export function getOrCreateThread(db: DB, buyerId: string, sellerId: string, listingId?: string): string {
  const existing = db.chats.find((c) => c.buyerId === buyerId && c.sellerId === sellerId);
  if (existing) return existing.id;
  const id = nextId("ct");
  mutate((d) => {
    d.chats.push({ id, buyerId, sellerId, listingId, messages: [] });
  });
  return id;
}

export function sendMessage(threadId: string, senderId: string, text: string): void {
  mutate((db) => {
    const t = db.chats.find((c) => c.id === threadId);
    if (!t) return;
    t.messages.push({
      id: nextId("m"),
      senderId,
      text,
      sentAt: new Date().toISOString(),
    });
  });
}

/* ----------------------------- notifications ---------------------------- */
// WIRED: real notifications live in Frappe's Notification Log, reachable via
// src/app/actions/notifications.ts. See docs/epics/06-notification-management.
