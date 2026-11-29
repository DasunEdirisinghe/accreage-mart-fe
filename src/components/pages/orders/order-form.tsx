"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { placeOrder } from "@/app/actions/orders";
import { useCurrentUser } from "@/components/providers/current-user-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { orderQuantity } from "@/lib/order-status";
import { formatLKR } from "@/lib/utils";
import type { PlaceOrderFormState } from "@/types/orders.type";

export interface OrderFormListing {
  name: string;
  unit: string;
  price_per_unit: number;
  min_order_qty: number | null;
  quantity_available: number;
}

type FieldErrors = { quantity?: string; offer_price?: string };

/** The same rules place_order applies (REQ-1, D1), so the buyer sees them while typing. */
export function validateOrder(
  listing: OrderFormListing,
  quantityText: string,
  makeOffer: boolean,
  offerText: string,
): FieldErrors {
  const errors: FieldErrors = {};
  const min = listing.min_order_qty ?? 0;
  const quantity = Number(quantityText);
  if (quantityText.trim() === "" || !Number.isFinite(quantity)) {
    errors.quantity = "Enter how much you want to order.";
  } else if (quantity <= 0) {
    errors.quantity = "Quantity must be greater than zero.";
  } else if (min && quantity < min) {
    errors.quantity = `The minimum order is ${orderQuantity(min, listing.unit)}.`;
  } else if (quantity > listing.quantity_available) {
    errors.quantity = `Only ${orderQuantity(listing.quantity_available, listing.unit)} is available.`;
  }

  if (makeOffer) {
    const offer = Number(offerText);
    if (offerText.trim() === "" || !Number.isFinite(offer)) {
      errors.offer_price = "Enter your offer price.";
    } else if (offer <= 0) {
      errors.offer_price = "Your offer price must be greater than zero.";
    } else if (offer >= listing.price_per_unit) {
      errors.offer_price = `Offer less than the listed ${formatLKR(listing.price_per_unit)}, or untick "Make an offer" to order at the listed price.`;
    }
  }
  return errors;
}

const initialState: PlaceOrderFormState = {};

/**
 * The buyer's order form on /marketplace/[id]: quantity (with min and available shown), listed
 * price or a lower offer, live total, inline validation that mirrors the backend, pending state
 * and no double submit. On success it toasts and opens the new order.
 */
export function OrderForm({ listing }: { listing: OrderFormListing }) {
  const router = useRouter();
  const [state, formAction, pending] = React.useActionState(placeOrder, initialState);
  const [quantity, setQuantity] = React.useState(String(listing.min_order_qty || ""));
  const [makeOffer, setMakeOffer] = React.useState(false);
  const [offer, setOffer] = React.useState("");
  const [touched, setTouched] = React.useState<{ quantity?: boolean; offer_price?: boolean }>({});
  const quantityRef = React.useRef<HTMLInputElement>(null);
  const offerRef = React.useRef<HTMLInputElement>(null);

  const errors = validateOrder(listing, quantity, makeOffer, offer);
  const shown: FieldErrors = {
    quantity: touched.quantity ? errors.quantity : undefined,
    offer_price: touched.offer_price ? errors.offer_price : undefined,
  };

  React.useEffect(() => {
    if (state.ok && state.orderName) {
      toast.success(
        state.status === "negotiating"
          ? `Order ${state.orderName} placed — your offer was sent to the seller.`
          : `Order ${state.orderName} placed — the seller has 48 hours to confirm.`,
      );
      router.push(`/buyer/orders/${encodeURIComponent(state.orderName)}`);
    } else if (state.message) {
      toast.error(state.message);
    }
  }, [state, router]);

  const quantityValue = Number(quantity);
  const unitPrice = makeOffer && Number(offer) > 0 ? Number(offer) : listing.price_per_unit;
  const total = Number.isFinite(quantityValue) && quantityValue > 0 ? quantityValue * unitPrice : 0;
  const serverErrors = state.errors ?? {};
  const busy = pending || Boolean(state.ok);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (busy) {
      event.preventDefault();
      return;
    }
    if (errors.quantity || errors.offer_price) {
      event.preventDefault();
      setTouched({ quantity: true, offer_price: true });
      const first = errors.quantity ? quantityRef.current : offerRef.current;
      first?.focus();
      if (first && typeof first.scrollIntoView === "function") {
        first.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }

  const quantityError = shown.quantity ?? serverErrors.quantity?.[0];
  const offerError = shown.offer_price ?? serverErrors.offer_price?.[0];

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate className="space-y-4">
      <input type="hidden" name="listing" value={listing.name} />
      <input type="hidden" name="make_offer" value={makeOffer ? "on" : ""} />

      <div className="space-y-2">
        <Label htmlFor="order-quantity">Quantity ({listing.unit})</Label>
        <Input
          ref={quantityRef}
          id="order-quantity"
          name="quantity"
          type="number"
          inputMode="decimal"
          min={listing.min_order_qty ?? undefined}
          max={listing.quantity_available}
          step="any"
          className="h-11"
          value={quantity}
          onChange={(e) => {
            setQuantity(e.target.value);
            setTouched((t) => ({ ...t, quantity: true }));
          }}
          aria-invalid={Boolean(quantityError)}
          aria-describedby="order-quantity-help order-quantity-error"
        />
        <p id="order-quantity-help" className="text-xs text-muted-foreground">
          Minimum {orderQuantity(listing.min_order_qty ?? 0, listing.unit)} · Available{" "}
          {orderQuantity(listing.quantity_available, listing.unit)}
        </p>
        {quantityError && (
          <p id="order-quantity-error" role="alert" className="text-sm text-destructive">
            {quantityError}
          </p>
        )}
      </div>

      <div className="space-y-3 rounded-md border p-3">
        <div className="flex items-start gap-3">
          <Checkbox
            id="order-make-offer"
            checked={makeOffer}
            onCheckedChange={(checked) => {
              setMakeOffer(checked === true);
              if (checked === true) setTimeout(() => offerRef.current?.focus(), 0);
            }}
            className="mt-0.5"
          />
          <div className="space-y-0.5">
            <Label htmlFor="order-make-offer" className="cursor-pointer">
              Make an offer
            </Label>
            <p className="text-xs text-muted-foreground">
              Suggest a lower price per {listing.unit}. The seller can accept, counter or decline.
            </p>
          </div>
        </div>
        {makeOffer && (
          <div className="space-y-2">
            <Label htmlFor="order-offer-price">Your price (Rs. per {listing.unit})</Label>
            <Input
              ref={offerRef}
              id="order-offer-price"
              name="offer_price"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="h-11"
              value={offer}
              onChange={(e) => {
                setOffer(e.target.value);
                setTouched((t) => ({ ...t, offer_price: true }));
              }}
              aria-invalid={Boolean(offerError)}
              aria-describedby="order-offer-error"
            />
            {offerError && (
              <p id="order-offer-error" role="alert" className="text-sm text-destructive">
                {offerError}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3 rounded-md bg-secondary px-3 py-2">
        <span className="text-sm text-muted-foreground">
          {makeOffer ? "Total at your price" : "Total"}
        </span>
        <span className="text-lg font-bold" aria-live="polite">
          {formatLKR(total)}
        </span>
      </div>

      <Button type="submit" size="lg" className="h-11 w-full" disabled={busy} aria-disabled={busy}>
        <ShoppingCart className="h-4 w-4" />
        {busy ? "Placing order…" : makeOffer ? "Send offer" : "Place order"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {makeOffer
          ? "Nothing is charged now. The seller has 48 hours to reply to your offer."
          : "Nothing is charged now. The seller has 48 hours to confirm; then you pay them directly."}
      </p>
    </form>
  );
}

/**
 * The order area of a Direct listing, by who is looking: buyers get the form, guests a sign-in
 * link, the listing's own seller and other accounts a plain note instead (no dead buttons).
 */
export function OrderPanel({
  listing,
  viewer,
  acceptingOrders,
  inStock,
}: {
  listing: OrderFormListing;
  viewer: "public" | "owner" | "staff" | "order_holder";
  acceptingOrders: boolean;
  inStock: boolean;
}) {
  const { account } = useCurrentUser();
  const role = account?.role ?? null;

  if (viewer === "owner") {
    return (
      <p className="rounded-md bg-secondary p-3 text-center text-sm">
        This is your listing — buyers order it from here.
      </p>
    );
  }
  if (!inStock) {
    return (
      <Button className="h-11 w-full" size="lg" disabled>
        Out of stock
      </Button>
    );
  }
  if (!acceptingOrders) {
    return (
      <p className="rounded-md bg-secondary p-3 text-center text-sm">
        This listing isn&apos;t taking new orders right now.
      </p>
    );
  }
  if (!account) {
    return (
      <Button className="h-11 w-full" size="lg" asChild>
        <Link href={`/login?next=${encodeURIComponent(`/marketplace/${listing.name}`)}`}>
          <LogIn className="h-4 w-4" /> Log in as a buyer to order
        </Link>
      </Button>
    );
  }
  if (role !== "buyer") {
    return (
      <p className="rounded-md bg-secondary p-3 text-center text-sm">
        Only buyer accounts can place orders.
      </p>
    );
  }
  return <OrderForm listing={listing} />;
}
