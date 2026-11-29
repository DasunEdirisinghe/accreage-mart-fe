"use client";

import * as React from "react";
import Link from "next/link";
import { Package, Tags, Wallet, Star, ArrowRight, Plus, BrainCircuit } from "lucide-react";

import { getMyListings } from "@/app/actions/listings";
import { useDB } from "@/hooks/use-db";
import { useCurrentUser } from "@/components/providers/current-user-provider";
import { useOrderDashboard } from "@/hooks/use-order-dashboard";
import { RecentOrdersCard } from "@/components/pages/orders/recent-orders-card";
import { statusLabel, statusTone, stockLabel } from "@/lib/listing-status";
import { formatLKR, formatDate } from "@/lib/utils";
import type { MyListingsResponse } from "@/types/listing.type";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { ForecastChart } from "@/components/shared/forecast-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";

export default function SellerDashboard() {
  const db = useDB();
  const { user, sellerProfile } = useCurrentUser();

  // Listings and orders are real (Frappe-backed); the forecast and trust score are still demo data.
  const [mine, setMine] = React.useState<MyListingsResponse | null>(null);
  const orders = useOrderDashboard("seller");
  const o = orders.data;
  React.useEffect(() => {
    let cancelled = false;
    getMyListings({ page_size: 5 }).then((result) => {
      if (!cancelled) setMine(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!sellerProfile) return null;

  const totalListings = mine ? Object.values(mine.counts).reduce((sum, count) => sum + count, 0) : 0;
  const forecast = db.forecasts[0];

  return (
    <>
      <PageHeader
        title={`Welcome, ${user?.name.split(" ")[0]}`}
        description={`${sellerProfile.businessName} · trust score ${sellerProfile.trustScore.toFixed(1)}/5.0`}
      >
        <Button asChild>
          <Link href="/seller/listings/new">
            <Plus className="h-4 w-4" /> New listing
          </Link>
        </Button>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active listings" value={mine ? String(mine.counts.live) : "–"} icon={Tags} sub={mine ? `${totalListings} total` : "Loading…"} />
        <StatCard
          label="Orders to action"
          value={o ? String(o.actionNeeded) : "–"}
          icon={Package}
          sub={o ? `${o.active} open orders` : "Loading…"}
        />
        <StatCard label="Revenue" value={o ? formatLKR(o.value) : "–"} icon={Wallet} sub="Orders with payment approved" />
        <StatCard label="Trust score" value={sellerProfile.trustScore.toFixed(1)} icon={Star} sub={`${sellerProfile.totalSales} completed sales`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        {/* forecast */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <BrainCircuit className="h-4 w-4 text-primary" />
              Price forecast, {forecast.commodity}
            </CardTitle>
            <CardDescription>
              Facebook Prophet · 30-day forecast with 90% interval · MAPE {forecast.mape}% ·{" "}
              {forecast.unit}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ForecastChart forecast={forecast} />
            <p className="mt-2 text-xs text-muted-foreground">
              Solid line: actual market price. Dashed: model forecast. Use{" "}
              <Link href="/seller/reports" className="text-primary hover:underline">
                Reports &amp; AI
              </Link>{" "}
              for all commodities.
            </p>
          </CardContent>
        </Card>

        <RecentOrdersCard perspective="seller" title="Incoming orders" data={orders.data} reload={orders.reload} />
      </div>

      {/* listings snapshot */}
      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">Listing status</CardTitle>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/seller/listings">
              Manage listings <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Listing</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(mine?.items ?? []).map((l) => (
                <TableRow key={l.name}>
                  <TableCell className="max-w-64">
                    <span className="block truncate font-medium">{l.title}</span>
                  </TableCell>
                  <TableCell>{l.selling_type}</TableCell>
                  <TableCell>
                    {l.quantity_available.toLocaleString()} {l.unit}
                    {stockLabel(l.stock_state) && (
                      <Badge variant={l.stock_state === "out_of_stock" ? "destructive" : "warning"} className="ml-2">
                        {stockLabel(l.stock_state)}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusTone(l.status)}>{statusLabel(l.status)}</Badge>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">{formatDate(l.created)}</TableCell>
                </TableRow>
              ))}
              {mine && mine.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    No listings yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
