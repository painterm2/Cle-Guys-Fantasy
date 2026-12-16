import { NextRequest, NextResponse } from "next/server";
import { getLeagueConfig } from "@/lib/espn";

export const dynamic = "force-dynamic";

async function getWeek(week: number) {
  if (!Number.isInteger(week) || week < 1 || week > 18) {
    return NextResponse.json({ error: "Specify week=1 through 18" }, { status: 400 });
  }
  const { leagueId, season, espnS2, swid } = getLeagueConfig();
  const params = new URLSearchParams({ scoringPeriodId: String(week) });
  for (const view of ["mMatchup", "mMatchupScore", "mTeam", "mSettings"]) params.append("view", view);
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?${params}`;
  const cookie = espnS2 && swid ? `espn_s2=${espnS2}; SWID=${swid.startsWith("{") ? swid : "{" + swid + "}"}` : undefined;
  try {
    const res = await fetch(url, { headers: { accept: "application/json", ...(cookie ? { cookie } : {}) }, cache: "no-store" });
    if (!res.ok) return NextResponse.json({ error: `ESPN returned ${res.status}` }, { status: 502 });
    const json = await res.json();
    const names = new Map<number, string>((json.teams ?? []).map((t: any) => [t.id, t.name || [t.location, t.nickname].filter(Boolean).join(" ")]));
    const teams = [];
    for (const matchup of json.schedule ?? []) {
      if (matchup.matchupPeriodId !== week) continue;
      for (const side of [matchup.home, matchup.away]) {
        if (!side?.teamId) continue;
        const entries = side.rosterForCurrentScoringPeriod?.entries;
        if (!Array.isArray(entries)) continue;
        const players = entries.map((e: any) => {
          const p = e.playerPoolEntry?.player ?? {};
          const stats = Array.isArray(p.stats) ? p.stats : [];
          const actual = stats.find((s: any) => s.scoringPeriodId === week && s.statSourceId === 0 && s.statSplitTypeId === 1);
          const projected = stats.find((s: any) => s.scoringPeriodId === week && s.statSourceId === 1 && s.statSplitTypeId === 1);
          return { playerId: e.playerId ?? p.id, name: p.fullName ?? null, positionId: p.defaultPositionId ?? null, slotId: e.lineupSlotId, eligibleSlots: p.eligibleSlots ?? [], points: actual?.appliedTotal ?? null, projectedPoints: projected?.appliedTotal ?? null };
        });
        teams.push({ teamId: side.teamId, name: names.get(side.teamId) ?? null, score: side.totalPoints ?? null, players });
      }
    }
    if (!teams.length) return NextResponse.json({ error: "No historical boxscore rosters returned by ESPN", week }, { status: 502 });
    return NextResponse.json({ status: "live", season, week, lineupSlotCounts: json.settings?.rosterSettings?.lineupSlotCounts ?? null, teams }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to retrieve ESPN boxscores" }, { status: 502 });
  }
}

export async function GET(request: NextRequest) {
  const requested = request.nextUrl.searchParams.get("week");
  if (requested !== "all") return getWeek(Number(requested));
  // Cleveland Guys regular season: weeks 1–14. Limit concurrent ESPN requests.
  const weeks = [];
  for (let start = 1; start <= 14; start += 4) {
    const batch = Array.from({ length: Math.min(4, 15 - start) }, (_, i) => start + i);
    const results = await Promise.all(batch.map(async (week) => {
      try {
        const response = await getWeek(week);
        return { ...(await response.json()), week };
      } catch {
        return { week, error: "Unable to retrieve week" };
      }
    }));
    weeks.push(...results);
  }
  const failedWeeks = weeks.filter(w => w.status !== "live").map(w => w.week);
  return NextResponse.json({
    status: failedWeeks.length === 0 ? "live" : failedWeeks.length === 14 ? "error" : "partial",
    season: getLeagueConfig().season,
    failedWeeks,
    weeks,
  }, { headers: { "Cache-Control": "no-store" } });
}
