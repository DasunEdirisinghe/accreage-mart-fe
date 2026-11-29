"use client";

import * as React from "react";
import Link from "next/link";
import { Package, Gavel, Star, Wallet, ArrowRight } from "lucide-react";

import { useDB } from "@/hooks/use-db";
import { useCurrentUser } from "@/components/providers/current-user-provider";
import { getBuyerBids } from "@/app/actions/auctions";
import { formatLKR } from "@/lib/utils";
import { useOrderDashboard } from "@/hooks/use-order-dashboard";
import { RecentOrdersCard } from "@/components/pages/orders/recent-orders-card";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { LatestListings } from "@/components/pages/marketplace/latest-listings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BuyerBidItem } from "@/types/auctions.type";

export default function BuyerDashboard() {
  const db = useDB();
  const { user, buyerProfile } = useCurrentUser();
  const [myBids, setMyBids] = React.useState<BuyerBidItem[]>([]);
  const orders = useOrderDashboard("buyer");
  const o = orders.data;

  React.useEffect(() => {
    getBuyerBids().then((data) => setMyBids(data?.items ?? []));
  }, []);

  if (!buyerProfile) return null;

  const liveBids = myBids.filter((b) => b.status === "live");
  const myReviews = db.reviews.filter((r) => r.buyerId === buyerProfile.id);

  return (
    <>
      <PageHeader
        title={`Welcome, ${user?.name.split(" ")[0]}`}
        description={`${buyerProfile.businessName} · ${buyerProfile.buyerType}`}
      >
        <Button asChild>
          <Link href="/marketplace">Browse marketplace</Link>
        </Button>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active orders"
          value={o ? String(o.active) : "–"}
          icon={Package}
          sub={o ? (o.actionNeeded > 0 ? `${o.actionNeeded} waiting on you` : `${o.total} total orders`) : "Loading…"}
        />
        <StatCard label="Live bids" value={String(liveBids.length)} icon={Gavel} sub={`${myBids.length} bids placed`} />
        <StatCard label="Total spend" value={o ? formatLKR(o.value) : "–"} icon={Wallet} sub="Orders with payment approved" />
        <StatCard label="Reviews given" value={String(myReviews.length)} icon={Star} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <RecentOrdersCard perspective="buyer" title="Recent orders" data={orders.data} reload={orders.reload} />

        <Card>
          <CardHeader className="flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">Your auction activity</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/auctions">
                Auctions <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {myBids.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                You haven&apos;t placed any bids yet.
              </p>
            )}
            {myBids.map((b) => (
              <Link
                key={b.name}
                href={`/auctions/${b.name}`}
                className="flex items-center justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-secondary/50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{b.listing.title}</p>
                  <p className="text-xs text-muted-foreground">
                    Your bid {b.my_highest_bid ? `${formatLKR(b.my_highest_bid.amount)}/${b.listing.unit}` : "-"}
                  </p>
                </div>
                {b.status === "live" ? (
                  <Badge variant={b.leading ? "success" : "warning"}>
                    {b.leading ? "Leading" : "Outbid"}
                  </Badge>
                ) : (
                  <Badge variant="muted">{b.status}</Badge>
                )}
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="mt-8">
        <h2 className="mb-4 text-lg font-bold">New on the marketplace</h2>
        <LatestListings limit={4} />
      </div>
    </>
  );
}
