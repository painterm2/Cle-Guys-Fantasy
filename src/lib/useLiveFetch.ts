"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Polling fetch for anything that changes while you're watching it (live
 * scores). On top of the interval it refetches whenever the tab comes back to
 * the foreground — phones freeze timers in background tabs, which is the usual
 * reason a score looks stuck. `cache: "no-store"` keeps the browser from
 * answering out of its own HTTP cache.
 */
export function useLiveFetch<T>(
  url: string,
  { intervalMs = 30_000 }: { intervalMs?: number } = {},
): {
  data: T | null;
  loaded: boolean;
  refreshing: boolean;
  /** Epoch ms of the last successful load, or null before the first one. */
  updatedAt: number | null;
  refresh: () => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const alive = useRef(true);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return; // don't stack requests on a slow network
    inFlight.current = true;
    setRefreshing(true);
    try {
      const r = await fetch(url, { cache: "no-store" });
      const json = (await r.json()) as T;
      if (!alive.current) return;
      setData(json);
      setUpdatedAt(Date.now());
    } catch {
      /* keep whatever we last had; callers show their own error state */
    } finally {
      inFlight.current = false;
      if (alive.current) {
        setRefreshing(false);
        setLoaded(true);
      }
    }
  }, [url]);

  useEffect(() => {
    alive.current = true;
    load();

    const timer = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) load();
    }, intervalMs);

    const onWake = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);

    return () => {
      alive.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [load, intervalMs]);

  return { data, loaded, refreshing, updatedAt, refresh: load };
}

/** "just now" / "12s ago" / "3m ago" — second-level, for a live timestamp. */
export function agoShort(ts: number | null): string {
  if (ts == null) return "";
  const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const min = Math.floor(secs / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

/** Re-renders every second so an `agoShort` label keeps counting up. */
export function useTicker(everyMs = 1000): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
}
