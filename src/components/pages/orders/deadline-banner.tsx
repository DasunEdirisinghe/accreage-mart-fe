"use client";

import { AlertCircle, Clock, Hourglass } from "lucide-react";

import { TIMES_UP_LABEL } from "@/components/pages/orders/deadline-note";
import { TimeLeft } from "@/components/shared/time-left";
import { deadlineCopy } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import type { OrderPerspective, OrderSummary } from "@/types/orders.type";

/**
 * The order page's prominent "who must act, by when" banner (D14): the same words as the list
 * rows' DeadlineNote, larger, with the countdown on its own line. The viewer's own turn is marked
 * with an icon and "Your turn", never by colour alone. At zero it says "Time's up — updating…"
 * and calls `onExpire` once; the page hides the action buttons and re-fetches.
 */
export function DeadlineBanner({
  order,
  perspective,
  timesUp = false,
  onExpire,
}: {
  order: OrderSummary;
  perspective: OrderPerspective;
  /** The countdown already hit zero and the new status hasn't landed yet. */
  timesUp?: boolean;
  onExpire?: () => void;
}) {
  const copy = deadlineCopy(order, perspective);
  if (!copy) return null;
  const Icon = copy.yourTurn ? AlertCircle : copy.deadline ? Clock : Hourglass;

  return (
    <section
      aria-label="Deadline"
      className={cn(
        "flex items-start gap-3 rounded-lg border p-4",
        copy.yourTurn ? "border-amber-300 bg-amber-50 text-amber-900" : "bg-secondary/50",
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        {copy.yourTurn && <p className="text-xs font-semibold uppercase tracking-wide">Your turn</p>}
        <p className="font-medium">{copy.text}</p>
        {copy.deadline ? (
          <p className="text-sm" aria-live="polite">
            {timesUp ? (
              TIMES_UP_LABEL
            ) : (
              <TimeLeft
                endTime={copy.deadline}
                suffix={copy.expiry ? `, ${copy.expiry}.` : "."}
                expiredLabel={TIMES_UP_LABEL}
                onExpire={onExpire}
                className="tabular-nums"
              />
            )}
          </p>
        ) : null}
      </div>
    </section>
  );
}
