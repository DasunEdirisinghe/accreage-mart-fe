"use client";

import * as React from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  ImageIcon,
  Loader2,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";

import { uploadPaymentProof } from "@/app/actions/orders";
import { ConfirmActionDialog } from "@/components/pages/orders/confirm-action-dialog";
import { StockImpactNote } from "@/components/pages/orders/stock-impact-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { orderDate } from "@/lib/order-status";
import {
  amountDiffers,
  isSlipPath,
  SLIP_ACCEPT,
  slipDetailErrors,
  slipFileError,
  slipKind,
  slipUrl,
  siteToday,
  type SlipDetails,
  type SlipErrors,
} from "@/lib/payment-slip";
import { cn, formatLKR } from "@/lib/utils";
import {
  REJECT_CATEGORIES,
  type OrderDetail,
  type OrderPerspective,
  type PaymentProof,
  type PaymentSlipField,
  type RejectCategory,
  type SellerBankDetails,
  type StockImpact,
} from "@/types/orders.type";

// -- where to pay (D10) -----------------------------------------------------------------------------

/** The seller's bank account and the amount due, for the buyer once the price is locked. */
export function PayToBox({ details, amountDue }: { details: SellerBankDetails; amountDue: number }) {
  const rows: [string, string | null][] = [
    ["Bank", details.bank_name],
    ["Branch", details.bank_branch],
    ["Account name", details.account_name],
    ["Account number", details.account_number],
  ];
  return (
    <div className="rounded-md border bg-background p-3 text-sm">
      <p className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">Amount to pay</span>
        <span className="text-lg font-bold text-primary">{formatLKR(amountDue)}</span>
      </p>
      <dl className="space-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={cn("text-right font-medium", label === "Account number" && "font-mono")}>{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        Pay the seller directly by bank transfer, then upload the slip below.
      </p>
    </div>
  );
}

// -- upload form ------------------------------------------------------------------------------------

const FIELD_ORDER: PaymentSlipField[] = ["file", "amount_paid", "paid_on", "paid_from_bank", "transfer_reference", "note"];

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * The buyer's slip upload (D10): a photo from the phone camera or a JPG/PNG/PDF file, previewed
 * before sending, plus amount / date / bank / transfer reference / note. Validates as you type,
 * focuses the first error on submit, and flags (never blocks) an amount that differs from what is due.
 */
export function PaymentSlipForm({
  order,
  disabled = false,
  onUploaded,
}: {
  order: Pick<OrderDetail, "name" | "total_price" | "creation">;
  disabled?: boolean;
  onUploaded: (order: OrderDetail) => void;
}) {
  const id = React.useId();
  const fieldId = (field: PaymentSlipField) => `${id}-${field}`;
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [values, setValues] = React.useState<SlipDetails>(() => ({
    amount_paid: "",
    paid_on: siteToday(),
    paid_from_bank: "",
    transfer_reference: "",
    note: "",
  }));
  const [touched, setTouched] = React.useState<Partial<Record<PaymentSlipField, boolean>>>({});
  const [serverErrors, setServerErrors] = React.useState<SlipErrors>({});
  const [message, setMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const cameraRef = React.useRef<HTMLInputElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!file || !file.type.startsWith("image/") || typeof URL.createObjectURL !== "function") {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const errors: SlipErrors = { ...slipDetailErrors(values, order.creation) };
  const fileError = slipFileError(file);
  if (fileError) errors.file = fileError;
  const shown = (field: PaymentSlipField) => (touched[field] ? errors[field] ?? serverErrors[field] : serverErrors[field]);

  const set = (field: keyof SlipDetails) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = event.target.value;
    setValues((prev) => ({ ...prev, [field]: value }));
    setServerErrors((prev) => ({ ...prev, [field]: undefined }));
  };
  const touch = (field: PaymentSlipField) => () => setTouched((prev) => ({ ...prev, [field]: true }));

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    event.target.value = ""; // picking the same file again still fires change
    if (!chosen) return;
    setFile(chosen);
    setTouched((prev) => ({ ...prev, file: true }));
    setServerErrors((prev) => ({ ...prev, file: undefined }));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTouched(Object.fromEntries(FIELD_ORDER.map((field) => [field, true])));
    const first = FIELD_ORDER.find((field) => errors[field]);
    if (first) {
      const target = document.getElementById(first === "file" ? `${fieldId("file")}-choose` : fieldId(first));
      target?.focus();
      if (target && typeof target.scrollIntoView === "function") target.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const data = new FormData();
    data.set("order", order.name);
    data.set("placed_on", order.creation);
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    data.set("file", file as File);

    setBusy(true);
    setMessage(null);
    const result = await uploadPaymentProof({}, data);
    setBusy(false);
    if (result.ok && result.order) {
      onUploaded(result.order);
      return;
    }
    if (result.errors) {
      setServerErrors(Object.fromEntries(Object.entries(result.errors).map(([key, list]) => [key, list?.[0]])));
    }
    setMessage(result.message ?? null);
  };

  const fieldError = (field: PaymentSlipField) => {
    const error = shown(field);
    return error ? (
      <p id={`${fieldId(field)}-error`} role="alert" className="text-sm text-destructive">
        {error}
      </p>
    ) : null;
  };
  const describedBy = (field: PaymentSlipField, hint = false) =>
    [shown(field) ? `${fieldId(field)}-error` : null, hint ? `${fieldId(field)}-hint` : null].filter(Boolean).join(" ") ||
    undefined;

  const mismatch = amountDiffers(values.amount_paid, order.total_price);

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Upload your payment slip">
      {/* slip file */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Payment slip</legend>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
        <input ref={fileRef} type="file" accept={SLIP_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} data-testid="slip-file-input" />
        {file ? (
          <div className="flex items-center gap-3 rounded-md border p-2">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Preview of your payment slip" className="h-20 w-20 shrink-0 rounded object-cover" />
            ) : (
              <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded bg-secondary">
                <FileText className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{file.name || "Payment slip"}</p>
              <p className="text-xs text-muted-foreground">{sizeLabel(file.size)}</p>
            </div>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={() => setFile(null)} disabled={busy} aria-label="Remove this slip">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="h-11 w-full sm:h-9 sm:w-auto" onClick={() => cameraRef.current?.click()} disabled={busy || disabled}>
            <Camera className="h-4 w-4" aria-hidden="true" /> {file ? "Retake photo" : "Take a photo"}
          </Button>
          <Button
            id={`${fieldId("file")}-choose`}
            type="button"
            variant="outline"
            className="h-11 w-full sm:h-9 sm:w-auto"
            onClick={() => fileRef.current?.click()}
            disabled={busy || disabled}
            aria-describedby={describedBy("file", true)}
          >
            <ImageIcon className="h-4 w-4" aria-hidden="true" /> {file ? "Choose another file" : "Choose a file"}
          </Button>
        </div>
        <p id={`${fieldId("file")}-hint`} className="text-xs text-muted-foreground">
          JPG, PNG or PDF, up to 5 MB.
        </p>
        {fieldError("file")}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={fieldId("amount_paid")}>Amount paid (Rs)</Label>
          <Input
            id={fieldId("amount_paid")}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={values.amount_paid}
            onChange={set("amount_paid")}
            onBlur={touch("amount_paid")}
            aria-invalid={Boolean(shown("amount_paid"))}
            aria-describedby={describedBy("amount_paid", true)}
            className="h-11 sm:h-9"
          />
          {mismatch ? (
            <p id={`${fieldId("amount_paid")}-hint`} className="flex items-start gap-1.5 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Different from the amount due ({formatLKR(order.total_price)}). You can still send it — the seller will see the difference.
            </p>
          ) : (
            <p id={`${fieldId("amount_paid")}-hint`} className="text-xs text-muted-foreground">
              Amount due: {formatLKR(order.total_price)}
            </p>
          )}
          {fieldError("amount_paid")}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("paid_on")}>Date paid</Label>
          <Input
            id={fieldId("paid_on")}
            type="date"
            value={values.paid_on}
            min={order.creation.slice(0, 10)}
            max={siteToday()}
            onChange={set("paid_on")}
            onBlur={touch("paid_on")}
            aria-invalid={Boolean(shown("paid_on"))}
            aria-describedby={describedBy("paid_on")}
            className="h-11 sm:h-9"
          />
          {fieldError("paid_on")}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("paid_from_bank")}>Bank you paid from</Label>
          <Input
            id={fieldId("paid_from_bank")}
            value={values.paid_from_bank}
            onChange={set("paid_from_bank")}
            onBlur={touch("paid_from_bank")}
            autoComplete="off"
            placeholder="e.g. Bank of Ceylon"
            aria-invalid={Boolean(shown("paid_from_bank"))}
            aria-describedby={describedBy("paid_from_bank")}
            className="h-11 sm:h-9"
          />
          {fieldError("paid_from_bank")}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("transfer_reference")}>Transfer reference</Label>
          <Input
            id={fieldId("transfer_reference")}
            value={values.transfer_reference}
            onChange={set("transfer_reference")}
            onBlur={touch("transfer_reference")}
            autoComplete="off"
            placeholder="The reference on your bank slip"
            aria-invalid={Boolean(shown("transfer_reference"))}
            aria-describedby={describedBy("transfer_reference")}
            className="h-11 sm:h-9"
          />
          {fieldError("transfer_reference")}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={fieldId("note")}>
          Note for the seller <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id={fieldId("note")}
          value={values.note}
          onChange={set("note")}
          onBlur={touch("note")}
          rows={2}
          aria-invalid={Boolean(shown("note"))}
          aria-describedby={describedBy("note")}
        />
        {fieldError("note")}
      </div>

      {message && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {message}
        </p>
      )}

      <Button type="submit" className="h-11 w-full sm:h-9 sm:w-auto" disabled={busy || disabled} aria-busy={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
        {busy ? "Sending…" : "Send payment slip"}
      </Button>
    </form>
  );
}

// -- slip history -----------------------------------------------------------------------------------

const PROOF_TONE: Record<PaymentProof["status"], "warning" | "success" | "destructive"> = {
  Submitted: "warning",
  Approved: "success",
  Rejected: "destructive",
};
const PROOF_LABEL: Record<PaymentProof["status"], string> = {
  Submitted: "Waiting for review",
  Approved: "Approved",
  Rejected: "Rejected",
};

function SlipPreview({ proof }: { proof: PaymentProof }) {
  if (!isSlipPath(proof.file)) {
    return (
      <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded bg-secondary text-center text-xs text-muted-foreground">
        No file
      </span>
    );
  }
  const url = slipUrl(proof.file);
  if (slipKind(proof.file) === "pdf") {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded border bg-secondary text-xs font-medium hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FileText className="h-6 w-6" aria-hidden="true" /> Open PDF
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Open the payment slip in full size">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Payment slip" loading="lazy" className="h-20 w-20 rounded border object-cover" />
    </a>
  );
}

/** Paid vs expected, with a mismatch shown by text and icon (D10). */
export function PaidVsExpected({ proof }: { proof: PaymentProof }) {
  return (
    <div className="text-sm">
      <p>
        Paid <span className="font-semibold">{formatLKR(proof.amount_paid)}</span>
        <span className="text-muted-foreground"> · expected {formatLKR(proof.expected_amount)}</span>
      </p>
      {proof.amount_matches ? (
        <p className="flex items-center gap-1 text-xs text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Amount matches
        </p>
      ) : (
        <p className="flex items-center gap-1 text-xs font-medium text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Amount differs by{" "}
          {formatLKR(Math.abs(proof.amount_paid - proof.expected_amount))}
        </p>
      )}
    </div>
  );
}

/** Who reads the slip: a party, or staff (who see "the seller" / "staff", never "you"). */
type SlipViewer = OrderPerspective | "staff";

function SlipEntry({ proof, perspective }: { proof: PaymentProof; perspective: SlipViewer }) {
  const reviewer = proof.reviewer_role === "staff" ? "staff" : perspective === "seller" ? "you" : "the seller";
  return (
    <li className="space-y-2 rounded-md border p-3">
      <div className="flex items-start gap-3">
        <SlipPreview proof={proof} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Sent {orderDate(proof.submitted_on)}</span>
            <Badge variant={PROOF_TONE[proof.status]}>{PROOF_LABEL[proof.status]}</Badge>
          </div>
          <PaidVsExpected proof={proof} />
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        <dt className="text-muted-foreground">Paid on</dt>
        <dd>{orderDate(proof.paid_on)}</dd>
        <dt className="text-muted-foreground">From bank</dt>
        <dd className="break-words">{proof.paid_from_bank}</dd>
        <dt className="text-muted-foreground">Reference</dt>
        <dd className="break-all font-mono">{proof.transfer_reference}</dd>
        {proof.note ? (
          <>
            <dt className="text-muted-foreground">Note</dt>
            <dd className="break-words">{proof.note}</dd>
          </>
        ) : null}
      </dl>
      {proof.status === "Rejected" && (
        <div className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-sm">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p>
            Rejected by {reviewer}
            {proof.reviewed_on ? ` on ${orderDate(proof.reviewed_on)}` : ""}: <span className="font-medium">{proof.reject_category}</span>
            {proof.reject_reason ? ` — ${proof.reject_reason}` : ""}
          </p>
        </div>
      )}
      {proof.status === "Approved" && (
        <p className="flex items-center gap-1.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approved by {reviewer}
          {proof.reviewed_on ? ` on ${orderDate(proof.reviewed_on)}` : ""}
        </p>
      )}
    </li>
  );
}

/** Every slip on the order, newest first, kept as non-editable history (D13). */
export function PaymentProofPanel({
  proofs,
  perspective,
}: {
  proofs: PaymentProof[];
  perspective: SlipViewer;
}) {
  if (proofs.length === 0) return <p className="text-sm text-muted-foreground">No payment slip sent yet.</p>;
  return (
    <ul className="space-y-3">
      {proofs.map((proof) => (
        <SlipEntry key={proof.name} proof={proof} perspective={perspective} />
      ))}
    </ul>
  );
}

// -- seller review ----------------------------------------------------------------------------------

/**
 * The seller's check of the waiting slip: the evidence (slip, paid vs expected, details), then
 * approve or reject. Both confirm once in a dialog; reject needs a category and a written reason.
 */
export function ProofReview({
  proof,
  orderName,
  buyerName,
  stockImpact,
  disabled = false,
  reviewer = "seller",
  onApprove,
  onReject,
}: {
  proof: PaymentProof;
  orderName: string;
  buyerName: string;
  stockImpact: StockImpact | null;
  disabled?: boolean;
  /** Staff review as a fallback (D6): the copy speaks of the seller's stock, not "your". */
  reviewer?: "seller" | "staff";
  onApprove: () => Promise<string | null>;
  onReject: (category: RejectCategory, reason: string) => Promise<string | null>;
}) {
  const [dialog, setDialog] = React.useState<"approve" | "reject" | null>(null);
  const [category, setCategory] = React.useState<RejectCategory | "">("");
  const [categoryTouched, setCategoryTouched] = React.useState(false);
  const id = React.useId();

  React.useEffect(() => {
    if (dialog === "reject") {
      setCategory("");
      setCategoryTouched(false);
    }
  }, [dialog]);

  return (
    <div className="space-y-3">
      <ul>
        <SlipEntry proof={proof} perspective={reviewer} />
      </ul>
      <p className="text-sm text-muted-foreground">
        {reviewer === "staff"
          ? "Only the seller can see their bank account. Approve only when you're sure the money arrived."
          : "Check your bank account for this transfer before you approve."}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="h-11 w-full sm:h-9 sm:w-auto" onClick={() => setDialog("approve")} disabled={disabled}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve payment
        </Button>
        <Button variant="outline" className="h-11 w-full text-destructive hover:text-destructive sm:h-9 sm:w-auto" onClick={() => setDialog("reject")} disabled={disabled}>
          <XCircle className="h-4 w-4" aria-hidden="true" /> Reject slip
        </Button>
      </div>

      <ConfirmActionDialog
        open={dialog === "approve"}
        onOpenChange={(open) => setDialog(open ? "approve" : null)}
        title="Approve this payment?"
        description={
          reviewer === "staff"
            ? `This marks ${orderName} as paid, takes its quantity off the seller's listing stock and tells ${buyerName} and the seller. It can't be undone.`
            : `This marks ${orderName} as paid, takes its quantity off your listing's stock and tells ${buyerName}. It can't be undone.`
        }
        confirmLabel="Approve payment"
        onConfirm={() => onApprove()}
      >
        {stockImpact ? <StockImpactNote impact={stockImpact} /> : null}
      </ConfirmActionDialog>

      <ConfirmActionDialog
        open={dialog === "reject"}
        onOpenChange={(open) => setDialog(open ? "reject" : null)}
        title="Reject this payment slip?"
        description={`${buyerName} gets a fresh 72 hours to send a new slip. The slip and your reason are kept on the order.`}
        confirmLabel="Reject slip"
        destructive
        reason={{ label: "Reason for the buyer", required: true, placeholder: "e.g. The reference doesn't match any transfer" }}
        extraValid={category !== ""}
        onSubmitAttempt={() => setCategoryTouched(true)}
        onConfirm={(reason) => (category ? onReject(category, reason) : Promise.resolve("Choose why the slip is rejected."))}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Why are you rejecting it?</legend>
          {REJECT_CATEGORIES.map((option) => (
            <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-[:checked]:border-primary">
              <input
                type="radio"
                name={`${id}-category`}
                value={option}
                checked={category === option}
                onChange={() => setCategory(option)}
                className="h-4 w-4"
              />
              {option}
            </label>
          ))}
          {categoryTouched && !category && (
            <p role="alert" className="text-sm text-destructive">
              Choose why the slip is rejected.
            </p>
          )}
        </fieldset>
      </ConfirmActionDialog>
    </div>
  );
}
