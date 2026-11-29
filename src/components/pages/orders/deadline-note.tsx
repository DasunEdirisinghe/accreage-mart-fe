"use client";

import { AlertCircle, Clock } from "lucide-react";

import { TimeLeft } from "@/components/shared/time-left";
import { deadlineCopy } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import type { OrderPerspective, OrderSummary } from "@/types/orders.type";

export const TIMES_UP_LABEL = "Time's up — updating…";

/**
 * Who must act on the order and how long they have (D14), e.g. "You must confirm the order:
 * 31h 12m left, then this order is cancelled". The viewer's own turn is highlighted with an icon
 * and the words "You must", never by colour alone.
 */
export function DeadlineNote({
  order,
  perspective,
  onExpire,
  className,
}: {
  order: OrderSummary;
  perspective: OrderPerspective;
  onExpire?: () => void;
  className?: string;
}) {
  const copy = deadlineCopy(order, perspective);
  if (!copy) return null;
  const Icon = copy.yourTurn ? AlertCircle : Clock;

  return (
    <p
      className={cn(
        "flex items-start gap-1.5 text-sm",
        copy.yourTurn ? "font-medium text-amber-800" : "text-muted-foreground",
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {copy.text}
        {copy.deadline ? (
          <>
            {": "}
            <TimeLeft
              endTime={copy.deadline}
              suffix={copy.expiry ? `, ${copy.expiry}` : undefined}
              expiredLabel={TIMES_UP_LABEL}
              onExpire={onExpire}
              className="tabular-nums"
            />
          </>
        ) : null}
      </span>
    </p>
  );
}
