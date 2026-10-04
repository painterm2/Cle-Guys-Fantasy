"use client";

import { useEffect, useMemo, useState } from "react";
import { colors, fonts } from "@/lib/theme";
import { PageTitle, SectionLabel } from "@/components/ui";
import { OwnerPicker, useActor } from "@/components/OwnerPicker";
import { useCommish } from "@/components/CommishProvider";
import { Freshness } from "@/components/Freshness";
import { managerFor } from "@/lib/leagueData";
import { useSharedStore, logFeed, timeAgo } from "@/lib/sharedStore";
import { useLiveFetch } from "@/lib/useLiveFetch";
import type { Schedule, Matchup } from "@/lib/espn";

// One leg of the week's group parlay.
interface Leg {
  who: string;
  pick: string;
  at: string;
}
// Store shape: { "3": { legs: [...] } } keyed by week number.
type ParlayData = Record<string, { legs: Leg[] }>;

interface WeekScore {
  team: string;
  score: number;
}

type WeekState = "upcoming" | "in_progress" | "final" | "no_data";

interface WeekResult {
  week: number;
  state: WeekState;
  /** Every team's score for the week, lowest first. */
  scores: WeekScore[];
  /** The low scorer(s) — more than one only on an exact tie. */
  lowest: WeekScore[];
}

/** Scores for one week, lowest first, plus how far along the week is. */
function weekResult(schedule: Schedule | null, week: number): WeekResult | null {
  if (!schedule || week < 1) return null;
  const ms: Matchup[] = schedule.matchups.filter((m) => m.matchupPeriodId === week);
  if (ms.length === 0) return null;

  const scores: WeekScore[] = [];
  let allFinal = true;
  let anyStarted = false;
  for (const m of ms) {
    if (m.status !== "final") allFinal = false;
    if (m.status !== "upcoming") anyStarted = true;
    scores.push({ team: m.home.name, score: m.home.score });
    if (m.away) scores.push({ team: m.away.name, score: m.away.score });
  }

  if (!anyStarted) return { week, state: "upcoming", scores: [], lowest: [] };

  const sorted = [...scores].sort((a, b) => a.score - b.score);
  // A "final" week where nobody scored means ESPN hasn't posted it, not a 0-0 week.
  if (sorted.every((sc) => sc.score === 0)) return { week, state: "no_data", scores: [], lowest: [] };

  const min = sorted[0].score;
  return {
    week,
    state: allFinal ? "final" : "in_progress",
    scores: sorted,
    lowest: sorted.filter((sc) => sc.score === min),
  };
}

/** "Tito ." -> "Tito . (Sean Wallenhorst)" when we know the manager. */
function withManager(team: string): string {
  const real = managerFor(team);
  return real ? `${team} — ${real}` : team;
}

export default function ParlayPage() {
  const { commish } = useCommish();
  const { data: parlay, loaded: storeLoaded, shared, error, mutate } = useSharedStore<ParlayData>("parlay", {});
  const { data: res, loaded: espnLoaded, refreshing, updatedAt, refresh } = useLiveFetch<{
    status: string;
    data: Schedule;
  }>("/api/matchups", { intervalMs: 30_000 });
  const [week, setWeek] = useState<number | null>(null);
  const { owner, setOwner, actor, identified } = useActor();
  const [pick, setPick] = useState("");

  const schedule: Schedule | null =
    res?.status === "live" && (res.data?.matchups?.length ?? 0) > 0 ? res.data : null;

  // Land on the current week once, then respect whatever week they pick.
  useEffect(() => {
    if (schedule && week == null) setWeek(schedule.currentWeek || 1);
  }, [schedule, week]);

  const weeks = schedule?.weeks ?? [];
  const wk = week ?? schedule?.currentWeek ?? 1;
  const legs = parlay[String(wk)]?.legs ?? [];

  // Who pays for the Week `wk` parlay: the team that scored lowest the week
  // BEFORE — you can't bet on games that have already been played, so the
  // money always comes from the previous week's loser.
  const lossWeek = wk - 1;
  const payerWeek = useMemo(() => weekResult(schedule, lossWeek), [schedule, lossWeek]);
  // The week in progress decides who buys NEXT week's parlay.
  const liveWeek = useMemo(() => weekResult(schedule, wk), [schedule, wk]);

  const addLeg = () => {
    if (!pick.trim() || !identified) return;
    const leg: Leg = { who: actor, pick: pick.trim(), at: new Date().toISOString() };
    setPick("");
    mutate((cur) => ({ ...cur, [String(wk)]: { legs: [...(cur[String(wk)]?.legs ?? []), leg] } }));
    logFeed(actor, `added a leg to the Week ${wk} parlay: “${leg.pick}”`);
  };

  const removeLeg = (idx: number) => {
    if (!confirm("Delete this leg for everyone?")) return;
    mutate((cur) => ({ ...cur, [String(wk)]: { legs: (cur[String(wk)]?.legs ?? []).filter((_, i) => i !== idx) } }));
  };

  return (
    <>
      <PageTitle sub="Lowest score one week buys the NEXT week's group parlay ($5–$10). Everyone else drops a leg here — no more digging through the group chat.">
        WEEKLY PARLAY
      </PageTitle>

      {/* Week picker */}
      {weeks.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 20 }}>
          {weeks.map((w) => (
            <button
              key={w}
              onClick={() => setWeek(w)}
              style={{
                background: w === wk ? colors.orange : colors.white,
                color: w === wk ? "#fff" : colors.brown80,
                border: `1px solid ${w === wk ? colors.orange : colors.cardBorder}`,
                fontFamily: fonts.condensed,
                fontWeight: 700,
                fontSize: 13,
                padding: "6px 12px",
                borderRadius: 4,
                cursor: "pointer",
              }}
            >
              WK {w}
            </button>
          ))}
        </div>
      )}

      {/* Who's buying the Week `wk` parlay — decided by Week `lossWeek` scores */}
      <div style={{ background: colors.brown, borderRadius: 6, padding: "24px 28px", marginBottom: 16, display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        <div style={{ fontSize: 40 }}>💸</div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 2, color: colors.orange, fontWeight: 700, marginBottom: 6 }}>
            {lossWeek >= 1 ? `LOST WEEK ${lossWeek} — BUYS THE WEEK ${wk} PARLAY` : `WEEK ${wk} PARLAY`}
          </div>

          {!espnLoaded ? (
            <div style={{ fontFamily: fonts.display, fontSize: 22, color: colors.cream }}>Checking ESPN scores…</div>
          ) : lossWeek < 1 ? (
            <div style={{ fontFamily: fonts.display, fontSize: 21, color: colors.cream }}>
              Nobody owes for Week 1 — Week 1&apos;s low scorer buys the Week 2 parlay.
            </div>
          ) : payerWeek && payerWeek.lowest.length > 0 ? (
            <>
              <div style={{ fontFamily: fonts.display, fontSize: 24, color: colors.cream }}>
                {payerWeek.lowest.map((lo) => withManager(lo.team)).join("  ·  ")}
              </div>
              <div style={{ fontSize: 14, color: colors.creamMuted, marginTop: 4 }}>
                {payerWeek.lowest[0].score.toFixed(1)} points — lowest in Week {lossWeek}
                {payerWeek.lowest.length > 1 ? " (tied — split it)" : ""}
                {payerWeek.state === "final"
                  ? `. Buys this week's parlay; winnings split among everyone else.`
                  : `, but Week ${lossWeek} isn't final yet — this can still change.`}
              </div>
            </>
          ) : (
            <div style={{ fontFamily: fonts.display, fontSize: 21, color: colors.cream }}>
              {payerWeek?.state === "upcoming"
                ? `Week ${lossWeek} hasn't been played yet.`
                : `No Week ${lossWeek} scores from ESPN yet.`}
            </div>
          )}

          {/* The week in progress sets up next week's payer — different thing. */}
          {liveWeek?.state === "in_progress" && liveWeek.lowest.length > 0 && (
            <div style={{ fontSize: 13, color: colors.creamMuted, marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(245,239,228,0.18)" }}>
              <strong style={{ fontFamily: fonts.condensed, letterSpacing: 1, color: colors.cream }}>IN PROGRESS:</strong>{" "}
              {withManager(liveWeek.lowest[0].team)} is lowest in Week {wk} so far ({liveWeek.lowest[0].score.toFixed(1)}) — on the hook for the Week{" "}
              {wk + 1} parlay if it holds.
            </div>
          )}

          {schedule && (
            <div style={{ marginTop: 10 }}>
              <Freshness updatedAt={updatedAt} refreshing={refreshing} onRefresh={refresh} light />
            </div>
          )}
        </div>
      </div>

      {/* Full week ranking, so there's no argument about who was lowest */}
      {payerWeek && payerWeek.scores.length > 0 && (
        <details style={{ background: colors.white, border: `1px solid ${colors.cardBorder}`, borderRadius: 6, padding: "14px 20px", marginBottom: 24 }}>
          <summary style={{ fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, fontWeight: 700, color: colors.brown90, cursor: "pointer" }}>
            WEEK {lossWeek} FINAL SCORES — LOW TO HIGH
          </summary>
          <div style={{ marginTop: 12 }}>
            {payerWeek.scores.map((sc, i) => {
              const isLow = payerWeek.lowest.some((lo) => lo.team === sc.team);
              return (
                <div
                  key={`${sc.team}-${i}`}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 10,
                    padding: "7px 0",
                    borderTop: i === 0 ? "none" : "1px solid rgba(49,29,0,0.07)",
                  }}
                >
                  <span style={{ fontFamily: fonts.condensed, fontSize: 13, color: colors.brown60, width: 20, flex: "none" }}>{i + 1}</span>
                  <span style={{ flex: 1, fontSize: 14.5, fontWeight: isLow ? 700 : 500, color: isLow ? colors.orange : colors.brown }}>
                    {withManager(sc.team)}
                    {isLow ? "  💸" : ""}
                  </span>
                  <span style={{ fontFamily: fonts.display, fontSize: 16, color: isLow ? colors.orange : colors.brown55, flex: "none" }}>
                    {sc.score.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </details>
      )}

      {/* Legs board */}
      <SectionLabel>WEEK {wk} PARLAY LEGS</SectionLabel>

      <OwnerPicker owner={owner} onChange={setOwner} note="Saved on this device — your legs get credited to your team." />

      {!shared && storeLoaded && (
        <Banner tone="warn">Shared saving isn't connected yet — for now, legs only save on this device.</Banner>
      )}
      {error && <div style={{ color: colors.orange, fontSize: 13.5, marginBottom: 12, fontFamily: fonts.condensed }}>{error}</div>}

      <div style={{ background: colors.white, border: `1px solid ${colors.cardBorder}`, borderRadius: 6, padding: "20px 26px", marginBottom: 20 }}>
        {storeLoaded && legs.length === 0 && (
          <div style={{ fontSize: 14, color: colors.brown60, padding: "4px 0 10px" }}>
            No legs yet for Week {wk} — drop yours below.
          </div>
        )}
        {legs.map((leg, i) => (
          <div key={i} style={{ display: "flex", gap: 12, padding: "11px 0", borderTop: "1px solid rgba(49,29,0,0.07)", alignItems: "baseline" }}>
            <div style={{ fontFamily: fonts.condensed, fontWeight: 700, fontSize: 13.5, color: colors.orange, flex: "none", width: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {leg.who}
            </div>
            <div style={{ flex: 1, fontSize: 14.5 }}>{leg.pick}</div>
            <div style={{ fontFamily: fonts.condensed, fontSize: 11.5, color: colors.brown60, flex: "none" }}>{timeAgo(leg.at)}</div>
            {commish && (
              <button onClick={() => removeLeg(i)} title="Delete (commish)" style={{ background: "none", border: "none", color: colors.orange, cursor: "pointer", fontSize: 14, lineHeight: 1, flex: "none" }}>
                ×
              </button>
            )}
          </div>
        ))}

        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          <input
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLeg()}
            disabled={!identified}
            placeholder={identified ? "Your leg — e.g. “Chiefs -3.5” or “Chase anytime TD”" : "Pick your team above to add a leg"}
            style={{ fontSize: 14, padding: "9px 12px", borderRadius: 4, border: `1px solid ${colors.cardBorder}`, outline: "none", fontFamily: fonts.body, flex: 1, minWidth: 200 }}
          />
          <button
            onClick={addLeg}
            disabled={!identified}
            title={identified ? undefined : "Pick your team first"}
            style={{ background: identified ? colors.orange : "#e6ddcb", color: identified ? "#fff" : colors.brown60, border: "none", fontFamily: fonts.condensed, fontWeight: 600, fontSize: 13.5, padding: "9px 18px", borderRadius: 4, cursor: identified ? "pointer" : "default" }}
          >
            ADD LEG
          </button>
        </div>
      </div>

      <div style={{ fontSize: 13, color: colors.brown70, fontFamily: fonts.condensed, letterSpacing: 0.3 }}>
        House rule 2.2 — one leg each. Any winnings split between everyone except the week&apos;s lowest scorer.
      </div>
    </>
  );
}

function Banner({ tone, children }: { tone: "warn" | "muted"; children: React.ReactNode }) {
  const styles: Record<string, React.CSSProperties> = {
    warn: { background: "#fff8f0", color: colors.brown, border: "1px solid rgba(251,79,20,0.3)" },
    muted: { background: colors.white, color: colors.brown80, border: `1px solid ${colors.cardBorder}` },
  };
  return (
    <div style={{ ...styles[tone], borderRadius: 6, padding: "10px 16px", fontSize: 13.5, marginBottom: 16, fontFamily: fonts.condensed, letterSpacing: 0.3 }}>
      {children}
    </div>
  );
}
