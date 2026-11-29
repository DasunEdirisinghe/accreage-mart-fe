"use client";

import * as React from "react";
import { CheckCircle2, Landmark } from "lucide-react";
import { toast } from "sonner";

import { updateMyBankDetails } from "@/app/actions/orders";
import { useBankDetails } from "@/components/pages/orders/bank-details-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { BankDetailsFormState, MyBankDetails, SellerBankDetails } from "@/types/orders.type";

type Field = keyof SellerBankDetails;
type Values = Record<Field, string>;

const FIELDS: { name: Field; label: string; hint?: string; autoComplete?: string; inputMode?: "numeric" }[] = [
  { name: "bank_name", label: "Bank", hint: "e.g. Bank of Ceylon" },
  { name: "bank_branch", label: "Branch", hint: "e.g. Dambulla" },
  { name: "account_name", label: "Account name", hint: "The name on the account", autoComplete: "name" },
  { name: "account_number", label: "Account number", hint: "5 to 20 digits", inputMode: "numeric" },
];

/** The same rules update_my_bank_details applies. */
export function validateBankDetails(values: Values): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  for (const field of ["bank_name", "bank_branch", "account_name"] as const) {
    const value = values[field].trim();
    const label = FIELDS.find((f) => f.name === field)!.label.toLowerCase();
    if (!value) errors[field] = `Enter the ${label === "bank" ? "bank name" : label}.`;
    else if (value.length > 140) errors[field] = `The ${label} is too long.`;
  }
  const digits = values.account_number.replace(/[\s-]/g, "");
  if (!digits) errors.account_number = "Enter the account number.";
  else if (!/^\d{5,20}$/.test(digits)) errors.account_number = "The account number should be 5 to 20 digits.";
  return errors;
}

const toValues = (details: MyBankDetails | null | undefined): Values => ({
  bank_name: details?.bank_name ?? "",
  bank_branch: details?.bank_branch ?? "",
  account_name: details?.account_name ?? "",
  account_number: details?.account_number ?? "",
});

const initialState: BankDetailsFormState = {};

function BankDetailsForm({
  initial,
  onSaved,
}: {
  initial: MyBankDetails | null;
  onSaved: (details: MyBankDetails) => void;
}) {
  const [state, formAction, pending] = React.useActionState(updateMyBankDetails, initialState);
  const [values, setValues] = React.useState<Values>(() => toValues(initial));
  const [touched, setTouched] = React.useState<Partial<Record<Field, boolean>>>({});
  const refs = React.useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const errors = validateBankDetails(values);
  const saved = initial?.complete ?? false;

  React.useEffect(() => {
    if (state.ok && state.details) {
      onSaved(state.details);
      toast.success("Payment details saved. Buyers will see them once an order is confirmed.");
    } else if (state.message) {
      toast.error(state.message);
    }
  }, [state, onSaved]);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    const first = FIELDS.find((f) => errors[f.name]);
    if (first) {
      event.preventDefault();
      setTouched({ bank_name: true, bank_branch: true, account_name: true, account_number: true });
      const el = refs.current[first.name];
      el?.focus();
      if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((field) => {
          const error = (touched[field.name] ? errors[field.name] : undefined) ?? state.errors?.[field.name]?.[0];
          const id = `bank-${field.name}`;
          return (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={id}>{field.label}</Label>
              <Input
                ref={(el) => {
                  refs.current[field.name] = el;
                }}
                id={id}
                name={field.name}
                className="h-11"
                value={values[field.name]}
                inputMode={field.inputMode}
                autoComplete={field.autoComplete ?? "off"}
                onChange={(e) => {
                  const value = e.target.value;
                  setValues((v) => ({ ...v, [field.name]: value }));
                  setTouched((t) => ({ ...t, [field.name]: true }));
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
              />
              <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                {field.hint}
              </p>
              {error && (
                <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <Button type="submit" className="h-11 w-full sm:h-9 sm:w-auto" disabled={pending}>
        {pending ? "Saving…" : saved ? "Save changes" : "Save payment details"}
      </Button>
    </form>
  );
}

/**
 * The seller's real "Payment details" card on /seller/profile (D10): where buyers pay them.
 * Saving it also starts the payment clock on any auction order that was waiting for it (D16).
 */
export function BankDetailsCard() {
  const bank = useBankDetails();
  const details = bank?.details;
  const setDetails = bank?.setDetails;
  const onSaved = React.useCallback((next: MyBankDetails) => setDetails?.(next), [setDetails]);

  return (
    <Card id="payment-details" className="mb-6 scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Landmark className="h-4 w-4 text-primary" aria-hidden="true" /> Payment details
        </CardTitle>
        <CardDescription>
          Buyers pay you directly by bank transfer. They see these details only after you confirm their
          order, never on public pages.
        </CardDescription>
        {details?.complete && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Saved — buyers can pay you.
          </p>
        )}
      </CardHeader>
      <CardContent>
        {details === undefined ? (
          <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : (
          <BankDetailsForm initial={details} onSaved={onSaved} />
        )}
      </CardContent>
    </Card>
  );
}
