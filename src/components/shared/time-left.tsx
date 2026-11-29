"use client";

import * as React from "react";

import { siteTimeMs } from "@/lib/listing-time";
import { formatCountdown } from "@/lib/utils";

const HOUR_MS = 3_600_000;
const SLOW_TICK_MS = 30_000;
const FAST_TICK_MS = 1_000;

/**
 * A live countdown to `endTime` (a backend datetime, read as Sri Lanka time). Renders only after
 * mount to avoid a hydration mismatch.
 *
 * Hours/minutes refresh every 30 s; in the last hour it shows minutes + seconds and ticks every
 * second; at zero it shows `expiredLabel` and calls `onExpire` once (D14).
 */
export function TimeLeft({
  endTime,
  prefix,
  suffix,
  expiredLabel = "Ended",
  onExpire,
  className,
}: {
  endTime: string;
  prefix?: string;
  suffix?: string;
  expiredLabel?: string;
  onExpire?: () => void;
  className?: string;
}) {
  const end = React.useMemo(() => siteTimeMs(endTime), [endTime]);
  const [left, setLeft] = React.useState<number | null>(null);
  const onExpireRef = React.useRef(onExpire);
  onExpireRef.current = onExpire;

  React.useEffect(() => {
    if (Number.isNaN(end)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const remaining = end - Date.now();
      setLeft(remaining);
      if (!(remaining > 0)) {
        onExpireRef.current?.();
        return;
      }
      const delay =
        remaining <= HOUR_MS
          ? FAST_TICK_MS
          : // switch to the per-second display right as the last hour starts
            Math.max(FAST_TICK_MS, Math.min(SLOW_TICK_MS, remaining - HOUR_MS));
      timer = setTimeout(tick, delay);
    };
    tick();
    return () => clearTimeout(timer);
  }, [end]);

  if (left === null) return <span className={className}>…</span>;

  const label = formatCountdown(left);
  if (label === null) return <span className={className}>{expiredLabel}</span>;

  return (
    <span className={className}>
      {prefix}
      {label}
      {suffix}
    </span>
  );
}
