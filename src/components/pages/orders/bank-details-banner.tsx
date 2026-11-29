"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Landmark } from "lucide-react";

import { useBankDetails } from "@/components/pages/orders/bank-details-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const BANK_DETAILS_MESSAGE =
  "Add your bank details so buyers can pay you. You can't list products until you do.";
export const BANK_DETAILS_HREF = "/seller/profile#payment-details";

/** D16: the "add bank details" note, as a banner or as the create-listing page's body. */
export function BankDetailsNotice({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 sm:flex-row sm:items-center",
        className,
      )}
    >
      <Landmark className="hidden h-5 w-5 shrink-0 sm:block" aria-hidden="true" />
      <p className="flex-1">{BANK_DETAILS_MESSAGE}</p>
      <Button size="sm" className="h-11 sm:h-9" asChild>
        <Link href={BANK_DETAILS_HREF}>Add bank details</Link>
      </Button>
    </div>
  );
}

/**
 * Shown on every /seller page until the seller's bank details are saved (D16). Hidden on the
 * create-listing page, which shows the same notice in place of the form, and while unknown.
 */
export function BankDetailsBanner() {
  const bank = useBankDetails();
  const pathname = usePathname();
  if (!bank?.details || bank.details.complete) return null;
  if (pathname === "/seller/listings/new") return null;
  return <BankDetailsNotice className="mb-6" />;
}
