"use client";

import * as React from "react";
import { Check, Loader2, Repeat, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { orderDate, orderQuantity } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import type { OfferOutcome, OrderDetail, OrderOffer, OrderPerspective } from "@/types/orders.type";

/** After this many offers the last one can only be accepted or declined (backend MAX_OFFERS). */
export const MAX_OFFERS = 5;

const OUTCOME: Record<OfferOutcome, { label: string; tone: "info" | "success" | "muted" | "destructive" }> = {
  Open: { label: "Waiting for an answer", tone: "info" },
  Accepted: { label: "Accepted", tone: "success" },
  Countered: { label: "Countered", tone: "muted" },
  Declined: { label: "Declined", tone: "destructive" },
  Expired: { label: "Expired", tone: "muted" },
};

function who(offer: OrderOffer, perspective: OrderPerspective | "staff"): string {
  if (perspective === "staff") return offer.party;
  const mine = (offer.party === "Buyer") === (perspective === "buyer");
  return mine ? "You" : offer.party === "Buyer" ? "Buyer" : "Seller";
}

/** The open offer, if any. */
export function openOffer(order: Pick<OrderDetail, "offers">): OrderOffer | null {
  return [...order.offers].reverse().find((offer) => offer.outcome === "Open") ?? null;
}

/** Every price offer on the order, oldest first, with who made it and how it ended. */
export function OffersPanel({
  order,
  perspective,
}: {
  order: Pick<OrderDetail, "offers" | "unit" | "listed_unit_price">;
  /** "staff" names both parties ("Buyer offered…") instead of "You". */
  perspective: OrderPerspective | "staff";
}) {
  if (order.offers.length === 0) return null;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Listed price {formatLKR(order.listed_unit_price)}/{order.unit}
      </p>
      <ol className="space-y-2">
        {order.offers.map((offer, index) => {
          const outcome = OUTCOME[offer.outcome] ?? OUTCOME.Open;
          return (
            <li key={offer.name} className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {index + 1}. {who(offer, perspective)} offered {formatLKR(offer.unit_price)}/{order.unit}
                </p>
                <p className="text-xs text-muted-foreground">{orderDate(offer.offered_on)}</p>
              </div>
              <Badge variant={outcome.tone} className="shrink-0">
                {outcome.label}
              </Badge>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Answer the other party's open offer: accept it, counter with a different price (validated as
 * you type, with the new total), or decline (the page confirms that in a dialog — it cancels the
 * order). `blockedReason` disables accept / counter with the reason shown (e.g. the seller has no
 * bank details yet).
 */
export function OfferResponse({
  order,
  offer,
  disabled = false,
  blockedReason,
  onAccept,
  onCounter,
  onDecline,
}: {
  order: Pick<OrderDetail, "offers" | "unit" | "quantity">;
  offer: OrderOffer;
  disabled?: boolean;
  blockedReason?: React.ReactNode;
  onAccept: () => Promise<unknown>;
  /** Resolves to an error message, or null on success. */
  onCounter: (price: number) => Promise<string | null>;
  onDecline: () => void;
}) {
  const [countering, setCountering] = React.useState(false);
  const [price, setPrice] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState<"accept" | "counter" | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const id = React.useId();

  const capReached = order.offers.length >= MAX_OFFERS;
  const value = price.trim() === "" ? null : Number(price);
  const priceError =
    value === null
      ? "Enter your counter price."
      : !Number.isFinite(value) || value <= 0
        ? "Your counter price must be greater than zero."
        : Math.round(value * 100) === Math.round(offer.unit_price * 100)
          ? `Your counter must differ from the last offer (${formatLKR(offer.unit_price)}).`
          : null;
  const locked = disabled || Boolean(blockedReason) || busy !== null;
  // A typed price is checked as you type; the empty-field message waits until you leave or submit.
  const showError = Boolean(priceError) && (touched || value !== null);

  const accept = async () => {
    setBusy("accept");
    await onAccept();
    setBusy(null);
  };

  const counter = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (priceError || value === null) {
      inputRef.current?.focus();
      return;
    }
    setBusy("counter");
    const error = await onCounter(value);
    setBusy(null);
    if (!error) {
      setCountering(false);
      setPrice("");
      setTouched(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="text-sm">
        <p>
          Offer on the table: <span className="font-semibold">{formatLKR(offer.unit_price)}/{order.unit}</span>
        </p>
        <p className="text-muted-foreground">
          {formatLKR(offer.unit_price * order.quantity)} in total for {orderQuantity(order.quantity, order.unit)}
        </p>
      </div>
      {blockedReason ? <div className="text-sm">{blockedReason}</div> : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="h-11 w-full sm:h-9 sm:w-auto" onClick={accept} disabled={locked} aria-busy={busy === "accept"}>
          {busy === "accept" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
          Accept {formatLKR(offer.unit_price)}/{order.unit}
        </Button>
        {!capReached && !countering && (
          <Button
            variant="outline"
            className="h-11 w-full sm:h-9 sm:w-auto"
            onClick={() => {
              setCountering(true);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            disabled={locked}
          >
            <Repeat className="h-4 w-4" aria-hidden="true" /> Counter offer
          </Button>
        )}
        <Button
          variant="ghost"
          className="h-11 w-full text-destructive hover:text-destructive sm:h-9 sm:w-auto"
          onClick={onDecline}
          disabled={disabled || busy !== null}
        >
          <X className="h-4 w-4" aria-hidden="true" /> Decline
        </Button>
      </div>

      {capReached && (
        <p className="text-sm text-muted-foreground">
          {MAX_OFFERS} offers have been made, so this one can only be accepted or declined.
        </p>
      )}

      {countering && !capReached && (
        <form onSubmit={counter} noValidate className="space-y-2 rounded-md bg-secondary/50 p-3">
          <Label htmlFor={`${id}-price`}>Your price per {order.unit} (Rs)</Label>
          <Input
            ref={inputRef}
            id={`${id}-price`}
            inputMode="decimal"
            type="number"
            min="0"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={showError}
            aria-describedby={`${id}-price-help`}
            className="h-11 sm:h-9"
          />
          <p id={`${id}-price-help`} className={showError ? "text-sm text-destructive" : "text-sm text-muted-foreground"} role={showError ? "alert" : undefined}>
            {showError
              ? priceError
              : value && value > 0
                ? `New total: ${formatLKR(value * order.quantity)}`
                : "The other party can then accept, counter or decline."}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" className="h-11 w-full sm:h-9 sm:w-auto" disabled={locked} aria-busy={busy === "counter"}>
              {busy === "counter" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Send counter offer
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11 w-full sm:h-9 sm:w-auto"
              onClick={() => {
                setCountering(false);
                setTouched(false);
              }}
              disabled={busy !== null}
            >
              Never mind
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
