import { NextResponse } from "next/server";
import { getScoreboard, getLeagueConfig } from "@/lib/espn";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getScoreboard();
  const { leagueId, season } = getLeagueConfig();
  return NextResponse.json(
    { ...result, leagueId, season },
    // Live scores: never served from a CDN copy. The upstream ESPN call is
    // itself cached briefly, which is what keeps us off ESPN's back.
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
