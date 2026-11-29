"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Package } from "lucide-react";

import { OrderRow } from "@/components/pages/orders/order-row";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDeadlineRefresh } from "@/hooks/use-deadline-refresh";
import { deadlineKey } from "@/lib/order-status";
import type { OrderDashboard, OrderPerspective } from "@/types/orders.type";

/** The dashboard's latest-orders card, each row with its countdown (D14). */
export function RecentOrdersCard({
  perspective,
  data,
  reload,
  title,
}: {
  perspective: OrderPerspective;
  /** `undefined` while loading, `null` on failure. */
  data: OrderDashboard | null | undefined;
  reload: () => void;
  title: string;
}) {
  const items = React.useMemo(() => data?.recent ?? [], [data]);
  const keys = React.useMemo(() => items.map(deadlineKey), [items]);
  const markExpired = useDeadlineRefresh(keys, reload);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/${perspective}/orders`}>
            All orders <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {data === undefined ? (
          <>
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </>
        ) : data === null ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            <p>We couldn&apos;t load your orders.</p>
            <Button variant="link" onClick={reload}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted-foreground">
            <Package className="h-6 w-6" aria-hidden="true" />
            {perspective === "buyer" ? (
              <>
                <p>No orders yet.</p>
                <Button variant="link" asChild>
                  <Link href="/marketplace">Browse the marketplace</Link>
                </Button>
              </>
            ) : (
              <p>No orders yet. Orders from buyers on your listings appear here.</p>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((order) => (
              <li key={order.name}>
                <OrderRow
                  order={order}
                  perspective={perspective}
                  compact
                  onExpire={() => markExpired(deadlineKey(order))}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
