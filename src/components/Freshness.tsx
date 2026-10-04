"use client";

import { colors, fonts } from "@/lib/theme";
import { agoShort, useTicker } from "@/lib/useLiveFetch";

/**
 * "Updated 12s ago · Refresh" — so it's obvious the scores are live, and
 * there's a way to force a pull instead of reloading the page.
 */
export function Freshness({
  updatedAt,
  refreshing,
  onRefresh,
  light = false,
}: {
  updatedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
  /** Use on a dark background. */
  light?: boolean;
}) {
  useTicker(); // keep the "12s ago" label counting

  const muted = light ? colors.creamMuted : colors.brown60;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: fonts.condensed, fontSize: 11.5, color: muted, letterSpacing: 0.4 }}>
      <span>{refreshing ? "Updating…" : updatedAt ? `Updated ${agoShort(updatedAt)}` : ""}</span>
      <button
        onClick={onRefresh}
        disabled={refreshing}
        title="Pull the latest scores from ESPN"
        style={{
          background: "none",
          border: `1px solid ${light ? "rgba(245,239,228,0.35)" : colors.cardBorder}`,
          color: light ? colors.cream : colors.brown80,
          fontFamily: fonts.condensed,
          fontSize: 11.5,
          letterSpacing: 0.6,
          fontWeight: 600,
          padding: "2px 9px",
          borderRadius: 20,
          cursor: refreshing ? "default" : "pointer",
          opacity: refreshing ? 0.5 : 1,
        }}
      >
        REFRESH
      </button>
    </span>
  );
}
