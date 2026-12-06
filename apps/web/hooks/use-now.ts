"use client";

import { useEffect, useState } from "react";

/**
 * Current timestamp, refreshed on an interval.
 *
 * Reading `Date.now()` directly during render is impure (react-hooks/purity):
 * the same props could render two different strings. Keeping the clock in
 * state makes renders pure while still updating the relative labels a few
 * times a minute.
 */
export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
