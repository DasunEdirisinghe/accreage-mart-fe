"use client";

import * as React from "react";
import Link from "next/link";
import { BrainCircuit, TrendingUp, Wallet, Package, Star } from "lucide-react";

import { useDB } from "@/hooks/use-db";
import { useCurrentUser } from "@/components/providers/current-user-provider";
import { orderDate, orderQuantity, orderStatusLabel, orderStatusTone } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/stat-card";
import { ForecastChart } from "@/components/shared/forecast-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { OrderStats, OrderSummary } from "@/types/orders.type";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";

/**
 * Seller reports: sales figures and the latest orders are real (get_order_stats / the seller's
 * order list, D12); the forecast and trust score are still demo data.
 */
export function SellerReportsView({
  stats,
  recentOrders,
}: {
  /** The seller's order figures; null when they couldn't be loaded. */
  stats: OrderStats | null;
  /** The newest orders on the seller's listings; null when they couldn't be loaded. */
  recentOrders: OrderSummary[] | null;
}) {
  const db = useDB();
  const { sellerProfile } = useCurrentUser();
  const [commodity, setCommodity] = React.useState(db.forecasts[0].categoryId);
  if (!sellerProfile) return null;

  const forecast = db.forecasts.find((f) => f.categoryId === commodity) ?? db.forecasts[0];
  const avgOrder = stats && stats.paid_orders ? stats.paid_value / stats.paid_orders : 0;

  // simple demand signal from the forecast tail
  const future = forecast.points.filter((p) => p.actual === undefined);
  const first = future[0]?.yhat ?? 0;
  const last = future[future.length - 1]?.yhat ?? 0;
  const trendPct = first ? ((last - first) / first) * 100 : 0;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Revenue"
          value={stats ? formatLKR(stats.paid_value) : "–"}
          icon={Wallet}
          sub={stats ? `${stats.paid_orders} orders with payment approved` : "Couldn't load your order figures"}
        />
        <StatCard
          label="Avg. order value"
          value={stats ? formatLKR(Math.round(avgOrder)) : "–"}
          icon={Package}
          sub={stats ? `${stats.completed_orders} completed · ${stats.active_orders} in progress` : undefined}
        />
        <StatCard
          label="30-day price trend"
          value={`${trendPct >= 0 ? "+" : ""}${trendPct.toFixed(1)}%`}
          icon={TrendingUp}
          sub={forecast.commodity}
        />
        <StatCard label="Trust score" value={sellerProfile.trustScore.toFixed(1)} icon={Star} sub="Updated from verified reviews" />
      </div>

      <Card className="mt-6">
        <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <BrainCircuit className="h-4 w-4 text-primary" /> Demand & price forecast
            </CardTitle>
            <CardDescription>
              Facebook Prophet · trained on daily wholesale prices with diesel-price regressor ·
              MAPE {forecast.mape}%
            </CardDescription>
          </div>
          <Select value={commodity} onValueChange={setCommodity}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {db.forecasts.map((f) => (
                <SelectItem key={f.categoryId} value={f.categoryId}>
                  {f.commodity}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          <ForecastChart forecast={forecast} height={320} />
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-md bg-secondary p-3">
              <p className="text-xs text-muted-foreground">Model</p>
              <p className="font-semibold">{forecast.modelVersion}</p>
            </div>
            <div className="rounded-md bg-secondary p-3">
              <p className="text-xs text-muted-foreground">Holdout accuracy (MAPE)</p>
              <p className="font-semibold">{forecast.mape}%</p>
            </div>
            <div className="rounded-md bg-secondary p-3">
              <p className="text-xs text-muted-foreground">30-day outlook</p>
              <p className="font-semibold">
                {trendPct >= 1 ? "Prices rising, consider holding stock" : trendPct <= -1 ? "Prices easing, sell sooner" : "Stable market"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Latest orders</CardTitle>
          <CardDescription>The newest orders on your listings.</CardDescription>
        </CardHeader>
        <CardContent>
          {recentOrders === null ? (
            <p className="text-sm text-muted-foreground">Couldn&apos;t load your orders. Refresh the page to try again.</p>
          ) : recentOrders.length === 0 ? (
            <EmptyState icon={Package} title="No orders yet" description="Orders on your listings appear here." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Placed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentOrders.map((o) => (
                  <TableRow key={o.name}>
                    <TableCell className="font-mono text-xs">
                      <Link href={`/seller/orders/${encodeURIComponent(o.name)}`} className="text-primary hover:underline">
                        {o.name}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-52">
                      <span className="block truncate">{o.listing.title ?? "—"}</span>
                    </TableCell>
                    <TableCell>{orderQuantity(o.quantity, o.unit)}</TableCell>
                    <TableCell className="font-medium">{formatLKR(o.total_price)}</TableCell>
                    <TableCell>
                      <Badge variant={orderStatusTone(o.status)}>{orderStatusLabel(o.status)}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{orderDate(o.creation)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
