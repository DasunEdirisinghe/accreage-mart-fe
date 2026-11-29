"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REASON_MAX } from "@/lib/payment-slip";

export interface ReasonField {
  label: string;
  required?: boolean;
  placeholder?: string;
}

/**
 * The one confirmation an irreversible order action asks (D15): states the consequence, takes an
 * optional or required reason, shows a pending state and keeps the dialog open with the error
 * if the backend refuses. `onConfirm` resolves to an error message, or null on success.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  reason,
  extraValid = true,
  onSubmitAttempt,
  children,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The consequence, e.g. "This cancels ORD-00051 and notifies Nimal." */
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  reason?: ReasonField;
  /** Extra fields (children) are complete. */
  extraValid?: boolean;
  /** Called on every confirm click, so extra fields can show their own errors. */
  onSubmitAttempt?: () => void;
  children?: React.ReactNode;
  onConfirm: (reason: string) => Promise<string | null>;
}) {
  const [text, setText] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();

  React.useEffect(() => {
    if (open) {
      setText("");
      setTouched(false);
      setError(null);
    }
  }, [open]);

  const trimmed = text.trim();
  const reasonError =
    reason?.required && !trimmed
      ? "Please give a reason."
      : trimmed.length > REASON_MAX
        ? `Please keep it under ${REASON_MAX} characters.`
        : null;

  const submit = async () => {
    setTouched(true);
    onSubmitAttempt?.();
    if (reasonError || !extraValid || busy) return;
    setBusy(true);
    setError(null);
    const result = await onConfirm(trimmed);
    setBusy(false);
    if (result) setError(result);
    else onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {children}

        {reason && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-reason`}>
              {reason.label}
              {!reason.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
            </Label>
            <Textarea
              id={`${id}-reason`}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onBlur={() => setTouched(true)}
              placeholder={reason.placeholder}
              aria-invalid={touched && Boolean(reasonError)}
              aria-describedby={touched && reasonError ? `${id}-reason-error` : undefined}
              rows={3}
            />
            {touched && reasonError && (
              <p id={`${id}-reason-error`} role="alert" className="text-sm text-destructive">
                {reasonError}
              </p>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            className="h-11 sm:h-9"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Go back
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            className="h-11 sm:h-9"
            onClick={submit}
            disabled={busy}
            aria-busy={busy}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
