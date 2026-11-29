import { CheckCircle2, Circle, CircleDot, XCircle } from "lucide-react";

import { orderDate } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import type { OrderDetail } from "@/types/orders.type";

interface Step {
  key: string;
  label: string;
  date: string | null;
  done: boolean;
  note?: string | null;
}

/** The order's steps so far and still to come, from its own dates (pure, for tests). */
export function timelineSteps(order: OrderDetail): { steps: Step[]; cancelled: Step | null } {
  const firstSlip = order.payment_proofs.length
    ? order.payment_proofs[order.payment_proofs.length - 1].submitted_on
    : null;
  const auction = order.source === "Auction";

  const steps: Step[] = [
    { key: "placed", label: auction ? "Auction won" : "Order placed", date: order.creation, done: true },
  ];
  if (!auction && (order.offers.length > 0 || order.status === "negotiating")) {
    steps.push({
      key: "negotiating",
      label: `Price negotiated (${order.offers.length} ${order.offers.length === 1 ? "offer" : "offers"})`,
      date: null,
      done: Boolean(order.confirmed_on),
    });
  }
  steps.push(
    { key: "confirmed", label: "Price agreed — order confirmed", date: order.confirmed_on, done: Boolean(order.confirmed_on) },
    { key: "slip", label: "Payment slip sent", date: firstSlip, done: order.has_submitted_proof || Boolean(firstSlip) },
    {
      key: "paid",
      label: "Payment approved",
      date: order.paid_on,
      done: Boolean(order.paid_on),
      note: order.staff_payment_approval_reason ? `Approved by staff: ${order.staff_payment_approval_reason}` : null,
    },
    { key: "delivered", label: "Goods delivered", date: order.delivered_on, done: Boolean(order.delivered_on) },
    { key: "completed", label: "Receipt confirmed — completed", date: order.completed_on, done: Boolean(order.completed_on) },
  );

  if (order.status !== "cancelled") return { steps, cancelled: null };
  return {
    steps: steps.filter((step) => step.done),
    cancelled: { key: "cancelled", label: "Cancelled", date: order.modified, done: true, note: order.cancel_reason },
  };
}

/** Status timeline, including the negotiating and delivered steps and the cancel reason. */
export function OrderTimeline({ order }: { order: OrderDetail }) {
  const { steps, cancelled } = timelineSteps(order);
  const current = cancelled ? -1 : steps.findIndex((step) => !step.done);

  return (
    <ol className="space-y-3">
      {steps.map((step, index) => {
        const isCurrent = index === current;
        const Icon = step.done ? CheckCircle2 : isCurrent ? CircleDot : Circle;
        return (
          <li key={step.key} className="flex gap-3" aria-current={isCurrent ? "step" : undefined}>
            <Icon
              className={cn(
                "mt-0.5 h-5 w-5 shrink-0",
                step.done ? "text-primary" : isCurrent ? "text-amber-600" : "text-muted-foreground/50",
              )}
              aria-hidden="true"
            />
            <div className="min-w-0 text-sm">
              <p className={cn(step.done || isCurrent ? "font-medium" : "text-muted-foreground")}>
                {step.label}
                <span className="sr-only">{step.done ? " (done)" : isCurrent ? " (current step)" : " (to come)"}</span>
              </p>
              {step.done && step.date ? <p className="text-xs text-muted-foreground">{orderDate(step.date)}</p> : null}
              {isCurrent ? <p className="text-xs text-amber-800">In progress</p> : null}
              {step.note ? <p className="text-xs text-muted-foreground">{step.note}</p> : null}
            </div>
          </li>
        );
      })}
      {cancelled ? (
        <li className="flex gap-3">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p className="font-medium">{cancelled.label}</p>
            <p className="text-xs text-muted-foreground">{orderDate(cancelled.date)}</p>
            {cancelled.note ? <p className="mt-0.5 break-words">{cancelled.note}</p> : null}
          </div>
        </li>
      ) : null}
    </ol>
  );
}
