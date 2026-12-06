"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Download, Hourglass, Loader2, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";

import {
  cancelOrder,
  confirmOrder,
  confirmReceived,
  declineOrder,
  markDelivered,
  requestCancellation,
  requestStaffCancellation,
  resolveCancellationRequest,
  respondToOffer,
  reviewPaymentProof,
} from "@/app/actions/orders";
import { ConfirmActionDialog, type ReasonField } from "@/components/pages/orders/confirm-action-dialog";
import { TIMES_UP_LABEL } from "@/components/pages/orders/deadline-note";
import { OfferResponse, openOffer } from "@/components/pages/orders/offers-panel";
import { PaymentSlipForm, PayToBox, ProofReview } from "@/components/pages/orders/payment-proof-panel";
import { StockImpactNote } from "@/components/pages/orders/stock-impact-note";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { nextStep, type OrderAction } from "@/lib/order-actions";
import { counterpartyName, orderQuantity } from "@/lib/order-status";
import { invoiceUrl } from "@/lib/payment-slip";
import { cn } from "@/lib/utils";
import type { OrderActionResult, OrderDetail, OrderPerspective, StockImpact } from "@/types/orders.type";

export const BANK_DETAILS_HREF = "/seller/profile#payment-details";

/** Runs an order write; resolves to an error message, or null after the page took the new order. */
export type RunOrderAction = (
  action: () => Promise<OrderActionResult>,
  success: string | ((order: OrderDetail) => string),
) => Promise<string | null>;

type DialogKind =
  | "cancel"
  | "decline"
  | "decline_offer"
  | "request_cancellation"
  | "accept_cancellation"
  | "refuse_cancellation"
  | "request_staff_cancellation"
  | "mark_delivered"
  | "confirm_received";

interface DialogConfig {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  reason?: ReasonField;
  submit: (reason: string) => Promise<string | null>;
}

function approvalToast(order: OrderDetail): string {
  const update = order.stock_update;
  if (!update) return "Payment approved.";
  if (update.shortfall > 0) {
    return `Payment approved. Your listing is now out of stock — you are ${orderQuantity(update.shortfall, update.unit)} short.`;
  }
  return `Payment approved. Stock left: ${orderQuantity(update.stock_after, update.unit)}.`;
}

/**
 * The single obvious next step for the viewer (D15), directly under the deadline banner: what
 * they must do now with the controls for it, or what they are waiting for. Shows exactly the
 * actions `nextStep()` allows; irreversible ones confirm once in a dialog naming the consequence.
 * At zero on the countdown (`timesUp`) the actions are hidden until the new status lands (D14).
 */
export function NextStepBox({
  order,
  perspective,
  timesUp,
  busy,
  bankMissing,
  stockImpact,
  run,
  onUploaded,
}: {
  order: OrderDetail;
  perspective: OrderPerspective;
  timesUp: boolean;
  busy: boolean;
  /** Seller only: their bank details are known to be missing. */
  bankMissing: boolean;
  stockImpact: StockImpact | null;
  run: RunOrderAction;
  onUploaded: (order: OrderDetail) => void;
}) {
  const step = nextStep(order, perspective);
  const [dialog, setDialog] = React.useState<DialogKind | null>(null);
  const [inlineBusy, setInlineBusy] = React.useState<OrderAction | null>(null);
  const party = counterpartyName(order, perspective);
  const name = order.name;
  const has = (action: OrderAction) => step.actions.includes(action);
  const locked = busy || inlineBusy !== null;

  const inline = async (key: OrderAction, action: () => Promise<OrderActionResult>, success: string | ((o: OrderDetail) => string)) => {
    setInlineBusy(key);
    const error = await run(action, success);
    setInlineBusy(null);
    if (error) toast.error(error);
  };

  const bankBlock = bankMissing ? (
    <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
      Add your bank details first, so the buyer knows where to pay.{" "}
      <Link href={BANK_DETAILS_HREF} className="font-medium underline underline-offset-2">
        Add bank details
      </Link>
    </p>
  ) : undefined;

  const dialogs: Record<DialogKind, DialogConfig> = {
    cancel: {
      title: "Cancel this order?",
      description: `This cancels ${name} and notifies ${party}. It can't be undone.`,
      confirmLabel: "Cancel order",
      destructive: true,
      reason: { label: perspective === "buyer" ? "Reason" : `Reason for ${party}`, required: perspective !== "buyer" },
      submit: (reason) =>
        run(() => cancelOrder(name, reason, { reasonRequired: perspective !== "buyer" }), "Order cancelled."),
    },
    decline: {
      title: "Decline this order?",
      description: `This cancels ${name} and tells ${party} you declined. It can't be undone.`,
      confirmLabel: "Decline order",
      destructive: true,
      reason: { label: `Reason for ${party}`, placeholder: "e.g. Not enough stock this week" },
      submit: (reason) => run(() => declineOrder(name, reason), "Order declined."),
    },
    decline_offer: {
      title: "Decline this offer?",
      description: `This ends the negotiation and cancels ${name}. ${party} is told. It can't be undone.`,
      confirmLabel: "Decline and cancel",
      destructive: true,
      reason: { label: `Reason for ${party}` },
      submit: (reason) => run(() => respondToOffer(name, "decline", { reason }), "Offer declined — the order is cancelled."),
    },
    request_cancellation: {
      title: "Ask the seller to cancel?",
      description: "The price is agreed, so the seller decides. The order stays as it is until they answer.",
      confirmLabel: "Send request",
      reason: { label: "Why do you want to cancel?", required: true },
      submit: (reason) => run(() => requestCancellation(name, reason), "Request sent to the seller."),
    },
    accept_cancellation: {
      title: "Cancel this order as the buyer asked?",
      description: `This cancels ${name} and tells ${party}. It can't be undone.`,
      confirmLabel: "Cancel order",
      destructive: true,
      submit: () => run(() => resolveCancellationRequest(name, "accept"), "Order cancelled at the buyer's request."),
    },
    refuse_cancellation: {
      title: "Keep this order?",
      description: `${party}'s request is turned down and the order goes on as agreed.`,
      confirmLabel: "Keep the order",
      reason: { label: `Tell ${party} why` },
      submit: (reason) => run(() => resolveCancellationRequest(name, "refuse", reason), "Request refused — the order goes on."),
    },
    request_staff_cancellation: {
      title: "Ask staff to cancel this order?",
      description: "A payment slip was sent for this order, so only staff can cancel it. Staff and the buyer are told.",
      confirmLabel: "Send to staff",
      reason: { label: "Why should it be cancelled?", required: true },
      submit: (reason) => run(() => requestStaffCancellation(name, reason), "Request sent to staff."),
    },
    mark_delivered: {
      title: "Mark this order delivered?",
      description: `Do this once ${party} has the goods. They then have 7 days to confirm, after which ${name} completes by itself. It can't be undone.`,
      confirmLabel: "Mark delivered",
      submit: () => run(() => markDelivered(name), "Marked delivered — the buyer has been told."),
    },
    confirm_received: {
      title: "Confirm you received the goods?",
      description: `This completes ${name} and makes your invoice. It can't be undone.`,
      confirmLabel: "Yes, I received them",
      submit: () => run(() => confirmReceived(name), "Order completed — your invoice is ready."),
    },
  };
  const active = dialog ? dialogs[dialog] : null;

  const offer = openOffer(order);
  const proof = order.payment_proofs.find((p) => p.status === "Submitted") ?? null;

  const primary = (() => {
    if (timesUp) return null;
    if (has("respond_offer") && offer) {
      return (
        <OfferResponse
          order={order}
          offer={offer}
          disabled={locked}
          blockedReason={perspective === "seller" ? bankBlock : undefined}
          onAccept={() => inline("respond_offer", () => respondToOffer(name, "accept"), "Offer accepted — the price is agreed.")}
          onCounter={async (price) => {
            const error = await run(() => respondToOffer(name, "counter", { price }), "Counter offer sent.");
            if (error) toast.error(error);
            return error;
          }}
          onDecline={() => setDialog("decline_offer")}
        />
      );
    }
    if (has("confirm")) {
      return (
        <div className="space-y-3">
          {bankBlock}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              className="h-11 w-full sm:h-9 sm:w-auto"
              disabled={locked || bankMissing}
              aria-busy={inlineBusy === "confirm"}
              onClick={() => inline("confirm", () => confirmOrder(name), "Order confirmed — the buyer has 72 hours to pay.")}
            >
              {inlineBusy === "confirm" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              Confirm order
            </Button>
            <Button variant="outline" className="h-11 w-full text-destructive hover:text-destructive sm:h-9 sm:w-auto" disabled={locked} onClick={() => setDialog("decline")}>
              Decline
            </Button>
          </div>
        </div>
      );
    }
    if (has("upload_slip")) {
      return (
        <div className="space-y-4">
          {order.seller_bank_details ? <PayToBox details={order.seller_bank_details} amountDue={order.total_price} /> : null}
          <PaymentSlipForm order={order} disabled={locked} onUploaded={onUploaded} />
        </div>
      );
    }
    if (has("review_slip") && proof) {
      return (
        <ProofReview
          proof={proof}
          orderName={name}
          buyerName={party}
          stockImpact={stockImpact}
          disabled={locked}
          onApprove={() => run(() => reviewPaymentProof(proof.name, "approve"), approvalToast)}
          onReject={(category, reason) =>
            run(() => reviewPaymentProof(proof.name, "reject", { category, reason }), "Slip rejected — the buyer has 72 hours to send a new one.")
          }
        />
      );
    }
    if (has("resolve_cancellation")) {
      return (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="destructive" className="h-11 w-full sm:h-9 sm:w-auto" disabled={locked} onClick={() => setDialog("accept_cancellation")}>
            Cancel the order
          </Button>
          <Button variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" disabled={locked} onClick={() => setDialog("refuse_cancellation")}>
            Keep the order
          </Button>
        </div>
      );
    }
    if (has("add_bank_details")) {
      return (
        <Button asChild className="h-11 w-full sm:h-9 sm:w-auto">
          <Link href={BANK_DETAILS_HREF}>
            Add bank details <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      );
    }
    if (has("mark_delivered")) {
      return (
        <Button className="h-11 w-full sm:h-9 sm:w-auto" disabled={locked} onClick={() => setDialog("mark_delivered")}>
          <Truck className="h-4 w-4" aria-hidden="true" /> Mark delivered
        </Button>
      );
    }
    if (has("confirm_received")) {
      return (
        <Button className="h-11 w-full sm:h-9 sm:w-auto" disabled={locked} onClick={() => setDialog("confirm_received")}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Confirm you received the goods
        </Button>
      );
    }
    if (has("download_invoice")) {
      return (
        <Button asChild variant="outline" className="h-11 w-full sm:h-9 sm:w-auto">
          <a href={invoiceUrl(name)} download>
            <Download className="h-4 w-4" aria-hidden="true" /> Download invoice{order.invoice_no ? ` ${order.invoice_no}` : ""} (PDF)
          </a>
        </Button>
      );
    }
    return null;
  })();

  const secondary: { key: DialogKind; label: string }[] = [];
  if (!timesUp) {
    if (has("request_cancellation")) secondary.push({ key: "request_cancellation", label: "Ask the seller to cancel" });
    if (has("request_staff_cancellation")) secondary.push({ key: "request_staff_cancellation", label: "Ask staff to cancel" });
    if (has("cancel")) secondary.push({ key: "cancel", label: "Cancel order" });
  }

  const finished = order.status === "completed" || order.status === "cancelled";
  const showStock =
    perspective === "seller" && stockImpact && !timesUp && (has("confirm") || has("respond_offer"));

  return (
    <Card className={cn(step.yourTurn && !timesUp && "border-primary/60 shadow-md")}>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {step.yourTurn ? "Your next step" : finished ? "Where it ended" : "What happens next"}
          </p>
          <h2 className="flex items-start gap-2 text-lg font-semibold">
            {order.status === "completed" ? (
              <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            ) : order.status === "cancelled" ? (
              <XCircle className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : (
              !step.yourTurn && <Hourglass className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            {step.headline}
          </h2>
          {step.detail ? <p className="break-words text-sm text-muted-foreground">{step.detail}</p> : null}
        </div>

        {timesUp && step.actions.length > 0 ? (
          <p className="text-sm font-medium" role="status">
            {TIMES_UP_LABEL}
          </p>
        ) : null}

        {showStock ? <StockImpactNote impact={stockImpact} /> : null}
        {primary}

        {secondary.length > 0 && (
          <div className={cn("flex flex-col gap-2 sm:flex-row", primary && "border-t pt-4")}>
            {secondary.map((item) => (
              <Button
                key={item.key}
                variant="ghost"
                className={cn("h-11 w-full sm:h-9 sm:w-auto", item.key === "cancel" && "text-destructive hover:text-destructive")}
                disabled={locked}
                onClick={() => setDialog(item.key)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        )}
      </CardContent>

      {active ? (
        <ConfirmActionDialog
          open={dialog !== null}
          onOpenChange={(open) => !open && setDialog(null)}
          title={active.title}
          description={active.description}
          confirmLabel={active.confirmLabel}
          destructive={active.destructive}
          reason={active.reason}
          onConfirm={active.submit}
        />
      ) : null}
    </Card>
  );
}
