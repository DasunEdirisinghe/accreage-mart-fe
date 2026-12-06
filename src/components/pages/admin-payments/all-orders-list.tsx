"use client";

import * as React from "react";
import { PackageSearch, RefreshCw, Search } from "lucide-react";

import { getAllOrders } from "@/app/actions/orders";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buyerLabel, matchesOrderSearch, sellerLabel } from "@/lib/payment-queue";
import { orderDate, orderStatusLabel, orderStatusTone } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import { ORDER_STATUSES, type AllOrdersResult, type OrderStatus, type OrderSummary } from "@/types/orders.type";

type StatusChoice = OrderStatus | "all";

/**
 * Every order on the platform, read-only (Story 8.8). The status filter re-loads from the
 * backend; the search filters the loaded rows as you type. A row opens the read-only side panel.
 * A table on wide screens, cards on phones. Reloads silently (old rows stay until new ones land).
 */
export function AllOrdersList({
  initial,
  reloadKey,
  active,
  onOpen,
}: {
  initial: AllOrdersResult | null;
  /** Bumped after a queue decision, so the list catches up next time it is shown. */
  reloadKey: number;
  /** The tab is showing. */
  active: boolean;
  onOpen: (order: OrderSummary) => void;
}) {
  const [data, setData] = React.useState<AllOrdersResult | null>(initial);
  const [status, setStatus] = React.useState<StatusChoice>("all");
  const [query, setQuery] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const loadedFor = React.useRef<string>(`all|0`);
  const searchId = React.useId();

  const load = React.useCallback(async (choice: StatusChoice) => {
    setLoading(true);
    const fresh = await getAllOrders(choice);
    setLoading(false);
    if (fresh) {
      setData(fresh);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, []);

  // Re-load when the filter changes, or when the tab is shown after a queue decision.
  React.useEffect(() => {
    if (!active) return;
    const key = `${status}|${reloadKey}`;
    if (loadedFor.current === key) return;
    loadedFor.current = key;
    void load(status);
  }, [active, status, reloadKey, load]);

  const rows = (data?.items ?? []).filter((order) => matchesOrderSearch(order, query));

  if (!data && !loading) {
    return (
      <EmptyState icon={PackageSearch} title="We couldn't load the orders" description="The connection may have dropped.">
        <Button variant="outline" onClick={() => void load(status)}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor={`${searchId}-search`}>Search orders</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id={`${searchId}-search`}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Order number, product, buyer or seller"
              className="h-11 pl-9 sm:h-9"
            />
          </div>
        </div>
        <div className="space-y-1.5 sm:w-56">
          <Label htmlFor={`${searchId}-status`}>Status</Label>
          <select
            id={`${searchId}-status`}
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusChoice)}
            className="flex h-11 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:h-9"
          >
            <option value="all">All statuses</option>
            {ORDER_STATUSES.map((value) => (
              <option key={value} value={value}>
                {orderStatusLabel(value)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {loading
          ? "Updating…"
          : failed
            ? "Couldn't refresh — showing the last loaded orders."
            : `${rows.length} of ${data?.total ?? 0} order${data?.total === 1 ? "" : "s"}${
                data && !data.complete ? ` (search covers the newest ${data.items.length})` : ""
              }`}
      </p>

      {rows.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title={query ? "No orders match your search" : "No orders yet"}
          description={query ? "Try another order number, product or name." : "Orders appear here as buyers place them."}
        >
          {query ? (
            <Button variant="outline" onClick={() => setQuery("")}>
              Clear search
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <>
          {/* phones: cards */}
          <ul className="space-y-2 md:hidden">
            {rows.map((order) => (
              <li key={order.name}>
                <button
                  type="button"
                  onClick={() => onOpen(order)}
                  className="block min-h-11 w-full rounded-lg border bg-card p-4 text-left hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{order.listing.title ?? "Listing no longer available"}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="font-mono">{order.name}</span> · {orderDate(order.creation)}
                      </p>
                    </div>
                    <Badge variant={orderStatusTone(order.status)} className="shrink-0">
                      {orderStatusLabel(order.status)}
                    </Badge>
                  </div>
                  <p className="mt-2 truncate text-sm text-muted-foreground">
                    {buyerLabel(order)} → {sellerLabel(order)}
                  </p>
                  <p className="text-sm font-semibold">{formatLKR(order.total_price)}</p>
                </button>
              </li>
            ))}
          </ul>

          {/* wider screens: table */}
          <div className="hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Buyer → seller</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Placed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((order) => (
                  <TableRow key={order.name} className="cursor-pointer" onClick={() => onOpen(order)}>
                    <TableCell>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(order);
                        }}
                        className="rounded font-mono text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {order.name}
                      </button>
                    </TableCell>
                    <TableCell className="max-w-52">
                      <span className="block truncate">{order.listing.title ?? "—"}</span>
                    </TableCell>
                    <TableCell className="max-w-64">
                      <span className="block truncate text-sm">
                        {buyerLabel(order)} → {sellerLabel(order)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-medium">{formatLKR(order.total_price)}</TableCell>
                    <TableCell>
                      <Badge variant={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{orderDate(order.creation)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
