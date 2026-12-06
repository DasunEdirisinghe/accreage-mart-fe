"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, Download, Gavel, Package, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { getOrder, getStockImpact } from "@/app/actions/orders";
import { useBankDetails } from "@/components/pages/orders/bank-details-context";
import { CollapsiblePanel } from "@/components/pages/orders/collapsible-panel";
import { DeadlineBanner } from "@/components/pages/orders/deadline-banner";
import { NextStepBox, type RunOrderAction } from "@/components/pages/orders/next-step-box";
import { OffersPanel } from "@/components/pages/orders/offers-panel";
import { OrderTimeline } from "@/components/pages/orders/order-timeline";
import { PaymentProofPanel } from "@/components/pages/orders/payment-proof-panel";
import { StockImpactNote } from "@/components/pages/orders/stock-impact-note";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { mediaUrl } from "@/lib/media";
import { nextStep, showsStockImpact } from "@/lib/order-actions";
import {
  counterpartyName,
  deadlineKey,
  orderDate,
  orderQuantity,
  orderStatusLabel,
  orderStatusTone,
  orderUnitPrice,
} from "@/lib/order-status";
import { invoiceUrl } from "@/lib/payment-slip";
import { formatLKR } from "@/lib/utils";
import type { OrderDetail, OrderPerspective, StockImpact } from "@/types/orders.type";

/** Background refresh while the order is still moving (D14 at zero, and the other party's actions). */
export const ORDER_REFRESH_MS = 30_000;

const PRICE_LOCKED = new Set(["confirmed", "payment_review", "paid", "delivered", "completed"]);

/**
 * One order, for its buyer or its seller (SRS 2.5, Story 8.7). Leads with the deadline banner and
 * the viewer's next step; the summary, slips, offers and timeline follow (collapsible on phones).
 * The first load comes from the server page; afterwards the order re-fetches silently every 30 s
 * while it is active — it only replaces data, never remounts a form or shows a spinner (D15).
 */
export function OrderDetailView({
  orderName,
  initialOrder,
  perspective,
  backHref,
}: {
  orderName: string;
  initialOrder: OrderDetail | null;
  perspective: OrderPerspective;
  backHref: string;
}) {
  const [order, setOrder] = React.useState<OrderDetail | null>(initialOrder);
  const [stockImpact, setStockImpact] = React.useState<StockImpact | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  const [expiredKey, setExpiredKey] = React.useState<string | null>(null);
  const bank = useBankDetails();

  React.useEffect(() => setOrder(initialOrder), [initialOrder]);

  const wantsStock = perspective === "seller" && order !== null && showsStockImpact(order);
  const loadStock = React.useCallback(() => {
    getStockImpact(orderName).then((impact) => {
      if (impact) setStockImpact(impact);
    });
  }, [orderName]);

  const statusKey = order ? deadlineKey(order) : "";
  React.useEffect(() => {
    if (wantsStock) loadStock();
  }, [wantsStock, statusKey, loadStock]);

  // Bumped whenever a write starts, so a background fetch that began before (or during) a write
  // can't land afterwards and put the old order back on screen.
  const writeSeq = React.useRef(0);
  const writing = React.useRef(false);

  // Silent: keeps the current order on a failed fetch, never flips a loading flag.
  const refresh = React.useCallback(() => {
    if (writing.current) return;
    const seq = writeSeq.current;
    getOrder(orderName).then((fresh) => {
      if (fresh && seq === writeSeq.current && !writing.current) setOrder(fresh);
    });
  }, [orderName]);

  const active = order !== null && order.status !== "completed" && order.status !== "cancelled";
  React.useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") refresh();
    }, ORDER_REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, refresh]);

  const run: RunOrderAction = React.useCallback(
    async (action, success) => {
      writeSeq.current += 1;
      writing.current = true;
      setBusy(true);
      const result = await action().finally(() => {
        writing.current = false;
      });
      setBusy(false);
      if (!result.ok) return result.error;
      setOrder(result.order);
      if (result.order.stock_impact) setStockImpact(result.order.stock_impact);
      toast.success(typeof success === "function" ? success(result.order) : success);
      return null;
    },
    [],
  );

  if (!order) {
    return (
      <div className="space-y-4">
        <BackLink href={backHref} />
        <EmptyState
          icon={Package}
          title="We couldn't open this order"
          description="It may not exist, it may not be one of yours, or the connection dropped."
        >
          <Button
            variant="outline"
            disabled={retrying}
            onClick={() => {
              setRetrying(true);
              getOrder(orderName).then((fresh) => {
                setRetrying(false);
                if (fresh) setOrder(fresh);
                else toast.error("Still couldn't load this order.");
              });
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
          </Button>
          <Button asChild variant="link">
            <Link href={backHref}>Back to orders</Link>
          </Button>
        </EmptyState>
      </div>
    );
  }

  const timesUp = expiredKey === statusKey;
  const party = counterpartyName(order, perspective);
  const bankMissing = perspective === "seller" && bank?.details?.complete === false;
  const step = nextStep(order, perspective);
  const stockInBox = step.actions.includes("confirm") || step.actions.includes("respond_offer");
  const showStockPanel = wantsStock && stockImpact && !stockInBox;
  const showSlips = order.payment_proofs.length > 0 || (PRICE_LOCKED.has(order.status) && !step.actions.includes("upload_slip"));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <BackLink href={backHref} />
        <Badge variant={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
      </div>

      <div>
        <h1 className="text-2xl font-bold">
          Order <span className="font-mono">{order.name}</span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Placed {orderDate(order.creation)} · {perspective === "buyer" ? "Seller" : "Buyer"}: {party}
        </p>
      </div>

      <DeadlineBanner
        order={order}
        perspective={perspective}
        timesUp={timesUp}
        onExpire={() => setExpiredKey(statusKey)}
      />

      <NextStepBox
        order={order}
        perspective={perspective}
        timesUp={timesUp}
        busy={busy}
        bankMissing={bankMissing}
        stockImpact={stockImpact}
        run={run}
        onUploaded={(updated) => {
          writeSeq.current += 1; // drop any background fetch that started before the upload landed
          setOrder(updated);
          toast.success("Payment slip sent — the seller will check it.");
        }}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <OrderSummaryCard order={order} />

          {showSlips && (
            <CollapsiblePanel
              title="Payment slips"
              summary={order.payment_proofs.length ? `${order.payment_proofs.length}` : undefined}
            >
              <PaymentProofPanel proofs={order.payment_proofs} perspective={perspective} />
            </CollapsiblePanel>
          )}

          {order.offers.length > 0 && (
            <CollapsiblePanel title="Price offers" summary={`${order.offers.length}`}>
              <OffersPanel order={order} perspective={perspective} />
            </CollapsiblePanel>
          )}
        </div>

        <div className="space-y-6">
          <CollapsiblePanel title="Status timeline">
            <OrderTimeline order={order} />
          </CollapsiblePanel>
          {showStockPanel ? (
            <CollapsiblePanel title="Stock impact">
              <StockImpactNote impact={stockImpact} />
            </CollapsiblePanel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function BackLink({ href }: { href: string }) {
  return (
    <Button variant="ghost" size="sm" asChild className="-ml-2 h-11 sm:h-9">
      <Link href={href}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Orders
      </Link>
    </Button>
  );
}

function OrderSummaryCard({ order }: { order: OrderDetail }) {
  const title = order.listing.title ?? "Listing no longer available";
  const negotiating = order.status === "negotiating";
  const unitPrice = orderUnitPrice(order);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Order summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary">
            {order.listing.cover_image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(order.listing.cover_image)} alt="" className="h-full w-full object-cover" />
            ) : (
              <Package className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            {order.listing.title ? (
              <Link href={`/marketplace/${encodeURIComponent(order.listing.name)}`} className="font-semibold hover:underline">
                {title}
              </Link>
            ) : (
              <span className="font-semibold">{title}</span>
            )}
            <p className="text-muted-foreground">
              {orderQuantity(order.quantity, order.unit)} × {formatLKR(unitPrice)}/{order.unit}
              {negotiating ? " (latest offer)" : ""}
            </p>
            {order.source === "Auction" && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Gavel className="h-3 w-3" aria-hidden="true" /> Won at auction
              </p>
            )}
          </div>
        </div>

        <dl className="space-y-1 border-t pt-3">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Listed price</dt>
            <dd>{formatLKR(order.listed_unit_price)}/{order.unit}</dd>
          </div>
          {!!order.agreed_unit_price && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Agreed price</dt>
              <dd className="font-medium">{formatLKR(order.agreed_unit_price)}/{order.unit}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3 text-base">
            <dt className="font-medium">{negotiating ? "Total at the latest offer" : "Total"}</dt>
            <dd className="font-bold text-primary">{formatLKR(order.total_price)}</dd>
          </div>
        </dl>

        {order.status === "completed" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <span>
              Invoice {order.invoice_no ? <span className="font-mono font-medium">{order.invoice_no}</span> : null}
            </span>
            <a
              href={invoiceUrl(order.name)}
              download
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline sm:min-h-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Download PDF
            </a>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
