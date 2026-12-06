"use client";

import * as React from "react";
import { Ban, CheckCircle2, Gavel, MessageSquareWarning, ShieldAlert, XCircle } from "lucide-react";

import {
  approveFlaggedPayment,
  cancelOrder,
  getOrder,
  getStockImpact,
  resolveStaffCancellationRequest,
  reviewPaymentProof,
} from "@/app/actions/orders";
import { ConfirmActionDialog } from "@/components/pages/orders/confirm-action-dialog";
import { OffersPanel } from "@/components/pages/orders/offers-panel";
import { OrderTimeline } from "@/components/pages/orders/order-timeline";
import { PaymentProofPanel, ProofReview } from "@/components/pages/orders/payment-proof-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buyerLabel, sellerLabel } from "@/lib/payment-queue";
import { orderDate, orderQuantity, orderStatusLabel, orderStatusTone, orderUnitPrice } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import type {
  OrderActionResult,
  OrderDetail,
  OrderSummary,
  PaymentProof,
  PaymentQueueTab,
  StockImpact,
} from "@/types/orders.type";

/** What the panel lets staff do: a queue's decisions, or nothing (the all-orders list). */
export type EvidenceMode = PaymentQueueTab | "readonly";

type Dialog = "approve_flagged" | "cancel_flagged" | "cancel_request" | "refuse_request" | null;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Everything staff need to decide on one order without leaving the queue (D15): who, what, how
 * much, the seller's or system's reason, the slip under review with paid vs expected, every
 * earlier slip, the offer history and the timeline — then the queue's decision buttons, each
 * confirmed once with a required reason. `onActed` gets the order as it is after the decision.
 */
export function OrderEvidencePanel({
  summary,
  proof,
  mode,
  onActed,
}: {
  /** The queue row's order — shown at once while the full order loads. */
  summary: OrderSummary;
  /** The slip waiting for review ("slips" mode). */
  proof: PaymentProof | null;
  mode: EvidenceMode;
  onActed: (order: OrderDetail, message: string) => void;
}) {
  const [detail, setDetail] = React.useState<OrderDetail | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [stockImpact, setStockImpact] = React.useState<StockImpact | null>(null);
  const [dialog, setDialog] = React.useState<Dialog>(null);
  const name = summary.name;

  React.useEffect(() => {
    let live = true;
    setDetail(null);
    setLoadFailed(false);
    setStockImpact(null);
    getOrder(name).then((order) => {
      if (!live) return;
      if (order) setDetail(order);
      else setLoadFailed(true);
    });
    if (mode === "slips" || mode === "flagged") {
      getStockImpact(name).then((impact) => {
        if (live && impact) setStockImpact(impact);
      });
    }
    return () => {
      live = false;
    };
  }, [name, mode]);

  const order: OrderSummary = detail ?? summary;
  const buyer = buyerLabel(order);
  const seller = sellerLabel(order);

  /** Runs a decision; the dialog shows the refusal, or closes and hands the result up. */
  const decide = async (action: () => Promise<OrderActionResult>, message: string | ((o: OrderDetail) => string)) => {
    const result = await action();
    if (!result.ok) return result.error;
    onActed(result.order, typeof message === "function" ? message(result.order) : message);
    return null;
  };

  const paidMessage = (o: OrderDetail) => {
    const update = o.stock_update;
    if (update && update.shortfall > 0) {
      return `${o.name} is paid. The listing was ${orderQuantity(update.shortfall, update.unit)} short — its stock is now 0.`;
    }
    return `${o.name} is paid — buyer and seller have been told.`;
  };

  const history = (detail?.payment_proofs ?? []).filter((p) => p.name !== proof?.name || mode !== "slips");

  return (
    <div className="space-y-5">
      {/* who, what, how much */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
          {order.source === "Auction" && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Gavel className="h-3 w-3" aria-hidden="true" /> Auction win
            </span>
          )}
          <span className="text-xs text-muted-foreground">Placed {orderDate(order.creation)}</span>
        </div>
        <p className="font-medium">{order.listing.title ?? "Listing no longer available"}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Buyer</dt>
          <dd className="break-words">
            {buyer}
            {order.buyer.email && order.buyer.email !== buyer ? (
              <span className="block text-xs text-muted-foreground">{order.buyer.email}</span>
            ) : null}
          </dd>
          <dt className="text-muted-foreground">Seller</dt>
          <dd className="break-words">{seller}</dd>
          <dt className="text-muted-foreground">Quantity</dt>
          <dd>
            {orderQuantity(order.quantity, order.unit)} × {formatLKR(orderUnitPrice(order))}
          </dd>
          <dt className="text-muted-foreground">Total</dt>
          <dd className="font-semibold">{formatLKR(order.total_price)}</dd>
        </dl>
      </div>

      {/* why it is here */}
      {order.staff_cancel_requested && order.staff_cancel_request_reason && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <span className="font-medium">The seller asks staff to cancel:</span> {order.staff_cancel_request_reason}
          </p>
        </div>
      )}
      {order.needs_staff_review && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <span className="font-medium">Flagged for staff:</span> the buyer&apos;s slip was rejected and no new slip
            arrived within 72 hours. Approve the payment if the money did arrive, or cancel the order.
          </p>
        </div>
      )}
      {order.cancel_requested && order.cancel_request_reason && (
        <p className="text-sm text-muted-foreground">
          The buyer asked the seller to cancel: {order.cancel_request_reason}
        </p>
      )}
      {order.status === "cancelled" && order.cancel_reason && (
        <p className="flex items-start gap-1.5 text-sm">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>Cancelled: {order.cancel_reason}</span>
        </p>
      )}
      {order.staff_payment_approval_reason && (
        <p className="flex items-start gap-1.5 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>Payment approved by staff: {order.staff_payment_approval_reason}</span>
        </p>
      )}

      {/* the decision */}
      {mode === "slips" && proof && (
        <Section title="Slip waiting for review">
          <ProofReview
            proof={proof}
            orderName={order.name}
            buyerName={buyer}
            stockImpact={stockImpact}
            reviewer="staff"
            onApprove={() => decide(() => reviewPaymentProof(proof.name, "approve"), paidMessage)}
            onReject={(category, reason) =>
              decide(
                () => reviewPaymentProof(proof.name, "reject", { category, reason }),
                `Slip rejected — ${buyer} has 72 hours to send a new one.`,
              )
            }
          />
        </Section>
      )}

      {mode === "flagged" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="h-11 w-full sm:h-9 sm:w-auto" onClick={() => setDialog("approve_flagged")}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve payment
          </Button>
          <Button
            variant="outline"
            className="h-11 w-full text-destructive hover:text-destructive sm:h-9 sm:w-auto"
            onClick={() => setDialog("cancel_flagged")}
          >
            <XCircle className="h-4 w-4" aria-hidden="true" /> Cancel order
          </Button>
        </div>
      )}

      {mode === "cancel_requests" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="destructive"
            className="h-11 w-full sm:h-9 sm:w-auto"
            onClick={() => setDialog("cancel_request")}
          >
            <XCircle className="h-4 w-4" aria-hidden="true" /> Cancel order
          </Button>
          <Button variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" onClick={() => setDialog("refuse_request")}>
            Keep the order
          </Button>
        </div>
      )}

      {/* the evidence */}
      {loadFailed ? (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          We couldn&apos;t load this order&apos;s slips and offers. Close the panel and open it again.
        </p>
      ) : !detail ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Loading slips and offers…
        </p>
      ) : (
        <>
          <Section title={mode === "slips" ? "Earlier slips" : "Payment slips"}>
            {history.length > 0 ? (
              <PaymentProofPanel proofs={history} perspective="staff" />
            ) : (
              <p className="text-sm text-muted-foreground">
                {mode === "slips" ? "This is the first slip on this order." : "No payment slip sent yet."}
              </p>
            )}
          </Section>
          {detail.offers.length > 0 && (
            <Section title="Price offers">
              <OffersPanel order={detail} perspective="staff" />
            </Section>
          )}
          <Section title="Timeline">
            <OrderTimeline order={detail} />
          </Section>
        </>
      )}

      <ConfirmActionDialog
        open={dialog === "approve_flagged"}
        onOpenChange={(open) => setDialog(open ? "approve_flagged" : null)}
        title="Approve this payment?"
        description={`This marks ${order.name} as paid, takes its quantity off the seller's listing stock and tells ${buyer} and ${seller} your reason. It can't be undone.`}
        confirmLabel="Approve payment"
        reason={{ label: "Reason (shown to buyer and seller)", required: true, placeholder: "e.g. The seller confirmed the transfer arrived" }}
        onConfirm={(reason) => decide(() => approveFlaggedPayment(order.name, reason), paidMessage)}
      />
      <ConfirmActionDialog
        open={dialog === "cancel_flagged"}
        onOpenChange={(open) => setDialog(open ? "cancel_flagged" : null)}
        title="Cancel this order?"
        description={`This cancels ${order.name} and tells ${buyer} and ${seller} your reason. It can't be undone.`}
        confirmLabel="Cancel order"
        destructive
        reason={{ label: "Reason (shown to buyer and seller)", required: true, placeholder: "e.g. No payment arrived after the slip was rejected" }}
        onConfirm={(reason) =>
          decide(() => cancelOrder(order.name, reason, { reasonRequired: true }), `${order.name} cancelled.`)
        }
      />
      <ConfirmActionDialog
        open={dialog === "cancel_request"}
        onOpenChange={(open) => setDialog(open ? "cancel_request" : null)}
        title="Cancel this order?"
        description={`This cancels ${order.name} as ${seller} asked and tells ${buyer} and ${seller} your reason. It can't be undone.`}
        confirmLabel="Cancel order"
        destructive
        reason={{ label: "Reason (shown to buyer and seller)", required: true }}
        onConfirm={(reason) =>
          decide(() => resolveStaffCancellationRequest(order.name, "cancel", reason), `${order.name} cancelled.`)
        }
      />
      <ConfirmActionDialog
        open={dialog === "refuse_request"}
        onOpenChange={(open) => setDialog(open ? "refuse_request" : null)}
        title="Keep this order open?"
        description={`This refuses ${seller}'s request. ${order.name} stays open and the seller gets your reason.`}
        confirmLabel="Keep the order"
        reason={{ label: "Reason (shown to the seller)", required: true }}
        onConfirm={(reason) =>
          decide(
            () => resolveStaffCancellationRequest(order.name, "refuse", reason),
            `Request refused — ${order.name} stays open.`,
          )
        }
      />
    </div>
  );
}
