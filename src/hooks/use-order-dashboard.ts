"use client";

import * as React from "react";

import { getOrderDashboard } from "@/app/actions/orders";
import type { OrderDashboard, OrderPerspective } from "@/types/orders.type";

/**
 * The dashboard's order figures and latest orders. `undefined` while the first load runs, `null`
 * if it failed. `reload()` refreshes silently: the old data stays on screen until the new arrives.
 */
export function useOrderDashboard(perspective: OrderPerspective) {
  const [data, setData] = React.useState<OrderDashboard | null | undefined>(undefined);
  const alive = React.useRef(true);

  const reload = React.useCallback(async () => {
    const next = await getOrderDashboard(perspective);
    if (!alive.current) return;
    // A failed background refresh keeps what is already on screen.
    setData((prev) => (next === null && prev ? prev : next));
  }, [perspective]);

  React.useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  return { data, reload };
}
