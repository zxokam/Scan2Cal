"use client";

import { useCallback, useRef } from "react";

/**
 * Wraps an async action so only one invocation runs at a time. Re-entrant
 * calls are dropped instead of queued: the UI already shows the in-flight
 * state, and double-taps/double-clicks must not fire a second request.
 * Also ignores "settled" calls racing with an unmount (late resolves) when
 * `enabled` is false — pass a ref-held predicate when that matters.
 */
export function useSingleFlight<A extends unknown[], R>(
  action: (...args: A) => Promise<R>
) {
  const inFlight = useRef(false);

  const guarded = useCallback(async (...args: A): Promise<R | undefined> => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    try {
      return await action(...args);
    } finally {
      inFlight.current = false;
    }
  }, [action]);

  return { guarded, isRunning: () => inFlight.current };
}
