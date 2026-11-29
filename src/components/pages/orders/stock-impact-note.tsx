import { AlertTriangle, Package } from "lucide-react";

import { orderQuantity } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import type { StockImpact } from "@/types/orders.type";

/**
 * What the listing's stock looks like once every price-agreed order on it is paid (D11).
 * Informational only — the seller is never blocked; a shortfall is shown with an icon and words.
 */
export function StockImpactNote({ impact, className }: { impact: StockImpact; className?: string }) {
  const unit = impact.unit;
  const short = impact.shortfall > 0;
  const rows: [string, string][] = [
    ["Stock now", orderQuantity(impact.stock_now, unit)],
    [
      "Held by other open orders",
      `${orderQuantity(impact.held_by_others, unit)}${
        impact.held_order_count
          ? ` (${impact.held_order_count} ${impact.held_order_count === 1 ? "order" : "orders"})`
          : ""
      }`,
    ],
  ];
  if (impact.this_order_pending) rows.push(["This order", orderQuantity(impact.this_order, unit)]);
  rows.push(["After all of these are paid", orderQuantity(impact.projected, unit)]);

  return (
    <div className={cn("rounded-md border p-3 text-sm", short && "border-amber-300 bg-amber-50", className)}>
      <p className="mb-2 flex items-center gap-1.5 font-medium">
        <Package className="h-4 w-4" aria-hidden="true" /> Stock impact
      </p>
      <dl className="space-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {short ? (
        <p className="mt-2 flex items-start gap-1.5 text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            You are {orderQuantity(impact.shortfall, unit)} short. Make sure you can supply it, or update your
            listing&apos;s stock. This never blocks the order.
          </span>
        </p>
      ) : null}
    </div>
  );
}
