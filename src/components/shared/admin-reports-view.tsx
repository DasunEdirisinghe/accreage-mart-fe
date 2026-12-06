"use client";

import * as React from "react";
import { BrainCircuit, Users, Wallet, Package } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";

import { useDB } from "@/hooks/use-db";
import { orderStatusLabel } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import { ORDER_STATUSES, type OrderStats } from "@/types/orders.type";
import { StatCard } from "@/components/shared/stat-card";
import { ForecastChart } from "@/components/shared/forecast-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export function AdminReportsView({
  totalUsers,
  activeUsers,
  orderStats,
}: {
  totalUsers: number;
  activeUsers: number;
  /** Platform order figures (get_order_stats); null when they couldn't be loaded. */
  orderStats: OrderStats | null;
}) {
  const db = useDB();
  const [commodity, setCommodity] = React.useState(db.forecasts[0].categoryId);
  const forecast = db.forecasts.find((f) => f.categoryId === commodity) ?? db.forecasts[0];

  // Orders by status, from the real order figures (the forecast below is still demo data).
  const ordersByStatus = orderStats
    ? ORDER_STATUSES.map((status) => ({ name: orderStatusLabel(status), orders: orderStats.counts[status] ?? 0 }))
    : [];

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="GMV"
          value={orderStats ? formatLKR(orderStats.paid_value) : "–"}
          icon={Wallet}
          sub={orderStats ? `Payment approved · ${formatLKR(orderStats.completed_sales)} completed` : "Couldn't load order figures"}
        />
        <StatCard
          label="Orders"
          value={orderStats ? String(orderStats.total_orders) : "–"}
          icon={Package}
          sub={orderStats ? `${orderStats.completed_orders} completed · ${orderStats.active_orders} in progress` : "Couldn't load order figures"}
        />
        <StatCard label="Users" value={String(totalUsers)} icon={Users} sub={`${activeUsers} active`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Orders by status</CardTitle>
            <CardDescription>Every order on the platform, as it stands now</CardDescription>
          </CardHeader>
          <CardContent>
            {orderStats ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={ordersByStatus} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(140 12% 90%)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={60} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip formatter={(v: number) => [v, "Orders"]} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                  <Bar dataKey="orders" fill="hsl(146 55% 30%)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">Couldn&apos;t load the order figures.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-col gap-3 pb-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <BrainCircuit className="h-4 w-4 text-primary" /> Market forecast
              </CardTitle>
              <CardDescription>Prophet · MAPE {forecast.mape}% · {forecast.unit}</CardDescription>
            </div>
            <Select value={commodity} onValueChange={setCommodity}>
              <SelectTrigger className="w-48">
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
            <ForecastChart forecast={forecast} height={280} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
