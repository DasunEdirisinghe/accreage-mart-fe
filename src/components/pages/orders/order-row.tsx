"use client";

import Link from "next/link";
import { Gavel, MessageSquareWarning } from "lucide-react";

import { DeadlineNote } from "@/components/pages/orders/deadline-note";
import { Badge } from "@/components/ui/badge";
import {
  counterpartyName,
  orderDate,
  orderQuantity,
  orderStatusLabel,
  orderStatusTone,
  orderUnitPrice,
} from "@/lib/order-status";
import { cn, formatLKR } from "@/lib/utils";
import type { OrderPerspective, OrderSummary } from "@/types/orders.type";

/** One order as a tappable card: what, with whom, how much, status, and who must act by when. */
export function OrderRow({
  order,
  perspective,
  onExpire,
  compact = false,
}: {
  order: OrderSummary;
  perspective: OrderPerspective;
  onExpire?: () => void;
  /** Dashboard widget: drop the price breakdown. */
  compact?: boolean;
}) {
  const href = `/${perspective}/orders/${encodeURIComponent(order.name)}`;
  const title = order.listing.title ?? "Listing no longer available";
  const party = counterpartyName(order, perspective);

  return (
    <Link
      href={href}
      className="block rounded-lg border bg-card p-4 transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{title}</p>
          <p className="truncate text-xs text-muted-foreground">
            <span className="font-mono">{order.name}</span>
            {" · "}
            {perspective === "buyer" ? "from " : "to "}
            {party}
            {" · "}
            {orderDate(order.creation)}
          </p>
        </div>
        <Badge variant={orderStatusTone(order.status)} className="shrink-0">
          {orderStatusLabel(order.status)}
        </Badge>
      </div>

      <div className={cn("mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm", compact && "mt-1")}>
        {!compact && (
          <span className="text-muted-foreground">
            {orderQuantity(order.quantity, order.unit)} × {formatLKR(orderUnitPrice(order))}
            {order.status === "negotiating" && " (latest offer)"}
          </span>
        )}
        <span className="font-semibold">{formatLKR(order.total_price)}</span>
        {order.source === "Auction" && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Gavel className="h-3 w-3" aria-hidden="true" /> Auction win
          </span>
        )}
      </div>

      {order.status === "confirmed" && order.cancel_requested && (
        <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-amber-800">
          <MessageSquareWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
          {perspective === "seller" ? "The buyer asked to cancel — please respond" : "You asked to cancel this order"}
        </p>
      )}

      <DeadlineNote order={order} perspective={perspective} onExpire={onExpire} className="mt-2" />
    </Link>
  );
}
