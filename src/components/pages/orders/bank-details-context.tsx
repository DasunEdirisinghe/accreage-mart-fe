"use client";

import * as React from "react";

import { getMyBankDetails } from "@/app/actions/orders";
import type { MyBankDetails } from "@/types/orders.type";

interface BankDetailsContextValue {
  /** `undefined` while loading, `null` if unknown (load failed). */
  details: MyBankDetails | null | undefined;
  setDetails: (details: MyBankDetails) => void;
}

const BankDetailsContext = React.createContext<BankDetailsContextValue | null>(null);

/**
 * The signed-in seller's bank details, shared by every /seller page so the missing-details banner and the
 * Payment details card agree: saving the card hides the banner at once.
 */
export function BankDetailsProvider({ children }: { children: React.ReactNode }) {
  const [details, setDetailsState] = React.useState<MyBankDetails | null | undefined>(undefined);

  React.useEffect(() => {
    let cancelled = false;
    getMyBankDetails().then((result) => {
      if (!cancelled) setDetailsState((prev) => (prev === undefined ? result : prev));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setDetails = React.useCallback((next: MyBankDetails) => setDetailsState(next), []);
  const value = React.useMemo(() => ({ details, setDetails }), [details, setDetails]);

  return <BankDetailsContext.Provider value={value}>{children}</BankDetailsContext.Provider>;
}

/** Null outside a BankDetailsProvider. */
export function useBankDetails(): BankDetailsContextValue | null {
  return React.useContext(BankDetailsContext);
}
