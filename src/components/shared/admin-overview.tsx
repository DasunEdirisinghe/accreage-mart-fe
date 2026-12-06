"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  Tags,
  Receipt,
  ArrowRight,
  ClipboardCheck,
  Wallet,
  TriangleAlert,
  Package,
} from "lucide-react";

import { getReviewQueue } from "@/app/actions/listing-review";
import { useDB } from "@/hooks/use-db";
import { formatLKR } from "@/lib/utils";
import type { OrderStats, PaymentQueue } from "@/types/orders.type";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function AdminOverview({
  registeredUsers,
  sellerCount,
  buyerCount,
  orderStats,
  paymentCounts,
}: {
  registeredUsers: number;
  sellerCount: number;
  buyerCount: number;
  /** Platform order figures (get_order_stats); null when they couldn't be loaded. */
  orderStats: OrderStats | null;
  /** The staff payments queue counts (list_pending_proofs); null when unknown. */
  paymentCounts: PaymentQueue["counts"] | null;
}) {
  const db = useDB();

  // Listings, orders and the payments queue are real; inquiries and reviews are still demo data.
  const [listingCounts, setListingCounts] = React.useState<{ pending: number; published: number } | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    getReviewQueue({ status: "Pending Approval", page: 1 }).then((queue) => {
      if (!cancelled) {
        setListingCounts({ pending: queue.counts["Pending Approval"], published: queue.counts.Approved });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const pendingListings = listingCounts?.pending ?? 0;

  const paymentsWaiting = paymentCounts
    ? paymentCounts.awaiting_review + paymentCounts.needs_staff_review + paymentCounts.staff_cancel_requests
    : null;
  const openInquiries = db.inquiries.filter((i) => i.status !== "resolved");
  const flaggedReviews = db.reviews.filter((r) => r.flagged);

  const queues = [
    { href: "/admin/approvals", icon: ClipboardCheck, label: "Listings awaiting approval (direct and auction)", count: pendingListings, variant: "warning" as const },
    { href: "/admin/payments", icon: Receipt, label: "Payments waiting on staff (slips, flagged orders, cancel requests)", count: paymentsWaiting, variant: "warning" as const },
    { href: "/admin/inquiries", icon: TriangleAlert, label: "Open inquiries", count: openInquiries.length, variant: "info" as const },
    { href: "/admin/reviews", icon: TriangleAlert, label: "Flagged reviews", count: flaggedReviews.length, variant: "destructive" as const },
  ];

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Registered users"
          value={String(registeredUsers)}
          icon={Users}
          sub={`${sellerCount} sellers · ${buyerCount} buyers`}
        />
        <StatCard label="Active listings" value={listingCounts ? String(listingCounts.published) : "–"} icon={Tags} sub={listingCounts ? `${listingCounts.pending} pending review` : "Loading…"} />
        <StatCard
          label="Orders"
          value={orderStats ? String(orderStats.total_orders) : "–"}
          icon={Package}
          sub={orderStats ? `${orderStats.active_orders} in progress · ${orderStats.completed_orders} completed` : "Couldn't load order figures"}
        />
        <StatCard
          label="Platform GMV"
          value={orderStats ? formatLKR(orderStats.paid_value) : "–"}
          icon={Wallet}
          sub={orderStats ? `${orderStats.paid_orders} orders with payment approved` : "Couldn't load order figures"}
        />
      </div>

      <Card className="mt-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Action queues</CardTitle>
          <CardDescription>Items waiting on staff review, ordered by urgency.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {queues.map((q) => (
            <Link
              key={q.href + q.label}
              href={q.href}
              className="flex items-center justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-secondary/50"
            >
              <span className="flex items-center gap-3 text-sm font-medium">
                <q.icon className="h-4 w-4 text-primary" /> {q.label}
              </span>
              <span className="flex items-center gap-2">
                <Badge variant={q.count === null || q.count === 0 ? "muted" : q.variant}>{q.count ?? "–"}</Badge>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </span>
            </Link>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
