"use client";

import * as React from "react";

const REFRESH_MS = 30_000;

/**
 * D14: once a countdown on screen reaches zero, silently re-fetch every 30 s until the scheduler
 * (every 5 min) has moved the order on. `keys` are the deadline keys currently on screen
 * (`deadlineKey()`); a key that leaves the list (its status/deadline changed) stops counting as
 * expired. Returns the callback each countdown calls when it hits zero.
 */
export function useDeadlineRefresh(
  keys: readonly string[],
  refresh: () => void,
  intervalMs: number = REFRESH_MS,
): (key: string) => void {
  const [expired, setExpired] = React.useState<ReadonlySet<string>>(() => new Set());
  const signature = keys.join("\n");

  React.useEffect(() => {
    const live = new Set(signature ? signature.split("\n") : []);
    setExpired((prev) => {
      const next = new Set([...prev].filter((key) => live.has(key)));
      return next.size === prev.size ? prev : next;
    });
  }, [signature]);

  const markExpired = React.useCallback((key: string) => {
    setExpired((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }, []);

  const refreshRef = React.useRef(refresh);
  refreshRef.current = refresh;
  const waiting = expired.size > 0;

  React.useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => refreshRef.current(), intervalMs);
    return () => clearInterval(timer);
  }, [waiting, intervalMs]);

  return markExpired;
}
