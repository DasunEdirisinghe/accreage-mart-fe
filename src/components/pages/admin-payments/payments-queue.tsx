"use client";

import * as React from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  MessageSquareWarning,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";

import { getPaymentQueue } from "@/app/actions/orders";
import { AllOrdersList } from "@/components/pages/admin-payments/all-orders-list";
import { OrderEvidencePanel, type EvidenceMode } from "@/components/pages/admin-payments/order-evidence-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  buyerLabel,
  QUEUE_TABS,
  queueRows,
  rowAfter,
  sellerLabel,
  waitedFor,
  type QueueRow,
} from "@/lib/payment-queue";
import { orderDate } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import type { AllOrdersResult, OrderSummary, PaymentQueue, PaymentQueueTab } from "@/types/orders.type";

/** Silent background refresh of the queue counts and lists (D15). */
export const QUEUE_REFRESH_MS = 30_000;

type Tab = PaymentQueueTab | "all";

interface Selection {
  mode: EvidenceMode;
  /** The tab the row came from (the all-orders list opens read-only). */
  tab: Tab;
  row: QueueRow;
}

const EMPTY_COPY: Record<PaymentQueueTab, { title: string; description: string }> = {
  slips: {
    title: "No slips waiting",
    description: "Sellers review most slips themselves. Slips nobody has decided on yet show up here.",
  },
  flagged: {
    title: "No flagged orders",
    description: "Orders whose rejected slip wasn't replaced within 72 hours appear here for a staff decision.",
  },
  cancel_requests: {
    title: "No cancel requests",
    description: "When a seller asks staff to cancel an order after a rejected slip, it appears here.",
  },
};

/** Minutes-resolution clock, set after mount so server and client render the same first frame. */
function useNow(): number | null {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function QueueItem({
  row,
  tab,
  now,
  onOpen,
}: {
  row: QueueRow;
  tab: PaymentQueueTab;
  now: number | null;
  onOpen: () => void;
}) {
  const { order, proof } = row;
  const waited = now === null ? "" : waitedFor(row.waitingSince, now);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="block min-h-11 w-full rounded-lg border bg-card p-4 text-left transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{order.listing.title ?? "Listing no longer available"}</p>
            <p className="truncate text-xs text-muted-foreground">
              <span className="font-mono">{order.name}</span> · {buyerLabel(order)} → {sellerLabel(order)}
            </p>
          </div>
          <span className="shrink-0 text-right text-xs text-muted-foreground">
            {waited ? `Waiting ${waited}` : orderDate(row.waitingSince)}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          {tab === "slips" && proof ? (
            <>
              <span>
                Paid <span className="font-semibold">{formatLKR(proof.amount_paid)}</span>
                <span className="text-muted-foreground"> of {formatLKR(order.total_price)}</span>
              </span>
              {!proof.amount_matches && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Amount differs
                </span>
              )}
            </>
          ) : (
            <span className="font-semibold">{formatLKR(order.total_price)}</span>
          )}
        </div>
        {tab === "cancel_requests" && order.staff_cancel_request_reason && (
          <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-800">
            <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">{order.staff_cancel_request_reason}</span>
          </p>
        )}
        {tab === "flagged" && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-amber-800">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> Rejected slip not replaced in time
          </p>
        )}
      </button>
    </li>
  );
}

/**
 * The staff payments queue (Story 8.8): three queues with live counts, oldest first, plus the
 * read-only all-orders list. A row opens the evidence side panel; after a decision the next row
 * in the same queue opens on its own. Everything refreshes silently every 30 s.
 */
export function PaymentsQueue({
  initialQueue,
  initialOrders,
}: {
  initialQueue: PaymentQueue | null;
  initialOrders: AllOrdersResult | null;
}) {
  const [queue, setQueue] = React.useState<PaymentQueue | null>(initialQueue);
  const [tab, setTab] = React.useState<Tab>("slips");
  const [selected, setSelected] = React.useState<Selection | null>(null);
  const [retrying, setRetrying] = React.useState(false);
  const [ordersVersion, setOrdersVersion] = React.useState(0);
  const now = useNow();

  const refresh = React.useCallback(async () => {
    const fresh = await getPaymentQueue();
    if (fresh) setQueue(fresh);
    return fresh;
  }, []);

  React.useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") void refresh();
    }, QUEUE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!queue) {
    return (
      <EmptyState icon={Inbox} title="We couldn't load the payments queue" description="The connection may have dropped.">
        <Button
          variant="outline"
          disabled={retrying}
          onClick={async () => {
            setRetrying(true);
            const fresh = await refresh();
            setRetrying(false);
            if (!fresh) toast.error("Still couldn't load the queue.");
          }}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
        </Button>
      </EmptyState>
    );
  }

  const rowsOf = (from: PaymentQueue, which: Tab): QueueRow[] => (which === "all" ? [] : queueRows(from, which));
  const selectedRows = selected && selected.tab !== "all" ? rowsOf(queue, selected.tab) : [];
  const selectedIndex = selected ? selectedRows.findIndex((row) => row.key === selected.row.key) : -1;
  const leftQueue = selected !== null && selected.tab !== "all" && selectedIndex === -1;

  const open = (which: PaymentQueueTab, row: QueueRow) => setSelected({ mode: which, tab: which, row });
  const step = (by: number) => {
    if (!selected || selected.tab === "all") return;
    const next = selectedRows[selectedIndex + by];
    if (next) setSelected({ ...selected, row: next });
  };

  /** After a decision: toast, refresh, then open the next oldest row of the same queue. */
  const acted = async (message: string) => {
    toast.success(message);
    setOrdersVersion((v) => v + 1);
    if (!selected || selected.tab === "all") return;
    const { tab: from, row } = selected;
    const index = Math.max(0, rowsOf(queue, from).findIndex((r) => r.key === row.key));
    const fresh = await refresh();
    const next = rowAfter(rowsOf(fresh ?? queue, from), row.key, index);
    if (next) {
      setSelected({ mode: from, tab: from, row: next });
    } else {
      setSelected(null);
      toast.info("That queue is clear.");
    }
  };

  const openOrder = (order: OrderSummary) =>
    setSelected({ mode: "readonly", tab: "all", row: { key: order.name, order, proof: null, waitingSince: order.modified } });

  const countBadge = (count: number) => (
    <Badge variant={count > 0 ? "warning" : "muted"} className="ml-1.5 px-1.5 tabular-nums" aria-label={`${count} waiting`}>
      {count}
    </Badge>
  );

  return (
    <>
      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:inline-flex sm:w-auto">
          {QUEUE_TABS.map(({ value, label, countKey }) => (
            <TabsTrigger key={value} value={value} className="min-h-11 whitespace-normal sm:min-h-0">
              {label}
              {countBadge(queue.counts[countKey])}
            </TabsTrigger>
          ))}
          <TabsTrigger value="all" className="min-h-11 sm:min-h-0">
            All orders
          </TabsTrigger>
        </TabsList>

        {QUEUE_TABS.map(({ value, countKey }) => {
          const rows = queueRows(queue, value);
          const total = queue.counts[countKey];
          return (
            <TabsContent key={value} value={value} className="mt-4">
              {rows.length === 0 ? (
                <EmptyState icon={Inbox} title={EMPTY_COPY[value].title} description={EMPTY_COPY[value].description} />
              ) : (
                <>
                  <p className="mb-2 text-sm text-muted-foreground">
                    Oldest first. Open an item to see the evidence and decide.
                  </p>
                  <ul className="space-y-2">
                    {rows.map((row) => (
                      <QueueItem key={row.key} row={row} tab={value} now={now} onOpen={() => open(value, row)} />
                    ))}
                  </ul>
                  {total > rows.length && (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Showing the oldest {rows.length} of {total}. Newer ones appear as these are cleared.
                    </p>
                  )}
                </>
              )}
            </TabsContent>
          );
        })}

        <TabsContent value="all" className="mt-4">
          <AllOrdersList
            initial={initialOrders}
            reloadKey={ordersVersion}
            active={tab === "all"}
            onOpen={openOrder}
          />
        </TabsContent>
      </Tabs>

      <Sheet open={selected !== null} onOpenChange={(isOpen) => !isOpen && setSelected(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto p-4 sm:max-w-xl sm:p-6">
          {selected && (
            <>
              <SheetHeader className="pr-8 text-left">
                <SheetTitle>
                  Order <span className="font-mono">{selected.row.order.name}</span>
                </SheetTitle>
                <SheetDescription>
                  {selected.mode === "readonly"
                    ? "Read-only view."
                    : leftQueue
                      ? "This item has left the queue — someone may have decided on it already."
                      : `${QUEUE_TABS.find((t) => t.value === selected.tab)?.label} · ${selectedIndex + 1} of ${selectedRows.length}`}
                </SheetDescription>
              </SheetHeader>

              {selected.mode !== "readonly" && !leftQueue && selectedRows.length > 1 && (
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 flex-1 sm:h-9 sm:flex-none"
                    onClick={() => step(-1)}
                    disabled={selectedIndex <= 0}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 flex-1 sm:h-9 sm:flex-none"
                    onClick={() => step(1)}
                    disabled={selectedIndex >= selectedRows.length - 1}
                  >
                    Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}

              <div className="mt-4">
                <OrderEvidencePanel
                  key={`${selected.mode}:${selected.row.key}`}
                  summary={selected.row.order}
                  proof={selected.row.proof}
                  mode={leftQueue ? "readonly" : selected.mode}
                  onActed={(_order, message) => void acted(message)}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
