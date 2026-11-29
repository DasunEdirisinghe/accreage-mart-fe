"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Package } from "lucide-react";

import { OrderRow } from "@/components/pages/orders/order-row";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { useDeadlineRefresh } from "@/hooks/use-deadline-refresh";
import { deadlineKey, ORDER_FILTERS } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import type { OrderFilter, OrderListResponse, OrderPerspective } from "@/types/orders.type";

const EMPTY: Record<OrderPerspective, Record<OrderFilter, { title: string; description: string }>> = {
  buyer: {
    all: { title: "No orders yet", description: "Browse the marketplace to place your first wholesale order." },
    action_needed: { title: "Nothing waiting on you", description: "When an order needs you — a price offer, a payment slip, a delivery to confirm — it shows here." },
    in_progress: { title: "No orders in progress", description: "Orders you place stay here until they are completed or cancelled." },
    completed: { title: "No completed orders yet", description: "Orders move here once you confirm you received the goods." },
    cancelled: { title: "No cancelled orders", description: "Cancelled orders and the reason they ended appear here." },
  },
  seller: {
    all: { title: "No orders yet", description: "Orders from buyers on your listings appear here." },
    action_needed: { title: "Nothing waiting on you", description: "Orders to confirm, offers to answer, slips to check and goods to deliver show here." },
    in_progress: { title: "No orders in progress", description: "Open orders stay here until they are completed or cancelled." },
    completed: { title: "No completed orders yet", description: "Orders move here once the buyer confirms delivery." },
    cancelled: { title: "No cancelled orders", description: "Cancelled orders and the reason they ended appear here." },
  },
};

function hrefFor(basePath: string, filter: OrderFilter, page = 1): string {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/**
 * The buyer's or seller's order list: filter tabs, one card per order with its countdown, and
 * plain Older/Newer paging. Data comes from the server page; once a countdown reaches zero the
 * page silently re-fetches every 30 s until the order moves on (D14).
 */
export function OrderList({
  perspective,
  data,
  filter,
  basePath,
}: {
  perspective: OrderPerspective;
  data: OrderListResponse | null;
  filter: OrderFilter;
  basePath: string;
}) {
  const router = useRouter();
  const items = React.useMemo(() => data?.items ?? [], [data]);
  const keys = React.useMemo(() => items.map(deadlineKey), [items]);
  const markExpired = useDeadlineRefresh(keys, () => router.refresh());

  const empty = EMPTY[perspective][filter];
  const page = data?.page ?? 1;

  return (
    <div className="space-y-4">
      <nav aria-label="Filter orders" className="flex flex-wrap gap-2">
        {ORDER_FILTERS.map((option) => {
          const active = option.value === filter;
          return (
            <Link
              key={option.value}
              href={hrefFor(basePath, option.value)}
              aria-current={active ? "page" : undefined}
              scroll={false}
              className={cn(
                "inline-flex h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              {option.label}
            </Link>
          );
        })}
      </nav>

      {data === null ? (
        <EmptyState
          icon={Package}
          title="We couldn't load your orders"
          description="Check your connection and try again."
        >
          <Button onClick={() => router.refresh()}>Try again</Button>
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon={Package} title={empty.title} description={empty.description}>
          {perspective === "buyer" && (filter === "all" || filter === "in_progress") ? (
            <Button asChild>
              <Link href="/marketplace">Browse marketplace</Link>
            </Button>
          ) : filter !== "all" ? (
            <Button variant="outline" asChild>
              <Link href={basePath}>See all orders</Link>
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {filter === "action_needed"
              ? `${data.total} ${data.total === 1 ? "order needs" : "orders need"} you`
              : `${data.total} ${data.total === 1 ? "order" : "orders"}`}
          </p>
          <ul className="space-y-3">
            {items.map((order) => (
              <li key={order.name}>
                <OrderRow
                  order={order}
                  perspective={perspective}
                  onExpire={() => markExpired(deadlineKey(order))}
                />
              </li>
            ))}
          </ul>
          {(page > 1 || data.has_more) && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3">
              {page > 1 ? (
                <Button variant="outline" className="h-11 sm:h-9" asChild>
                  <Link href={hrefFor(basePath, filter, page - 1)}>
                    <ChevronLeft className="h-4 w-4" /> Newer
                  </Link>
                </Button>
              ) : (
                <span />
              )}
              <span className="text-sm text-muted-foreground">Page {page}</span>
              {data.has_more ? (
                <Button variant="outline" className="h-11 sm:h-9" asChild>
                  <Link href={hrefFor(basePath, filter, page + 1)}>
                    Older <ChevronRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
