import { NextResponse } from "next/server";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const matchId = searchParams.get("matchid") || "102040";

    const apiKey = process.env.RAPIDAPI_KEY || "3a7d27775bmsh6cfd8bcfa183894p150562jsn83e8d271602a";
    const apiHost = process.env.RAPIDAPI_HOST || "free-cricbuzz-cricket-api.p.rapidapi.com";
    const url = `https://${apiHost}/cricket-match-info?matchid=${matchId}`;

    let matchData = null;
    let isMock = false;

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": apiHost,
          "Content-Type": "application/json",
        },
        // Cache for 10 seconds to keep live scores responsive but avoid hitting rate limits
        next: { revalidate: 10 },
      });

      if (response.ok) {
        matchData = await response.json();
        // If the API returns empty or an error structure in JSON, trigger fallback
        if (!matchData || matchData.error || (typeof matchData === "object" && Object.keys(matchData).length === 0)) {
          throw new Error("Invalid API response format");
        }
      } else {
        throw new Error(`API returned status ${response.status}`);
      }
    } catch (apiError) {
      console.warn("RapidAPI Fetch failed, using realistic mock IPL live data:", apiError instanceof Error ? apiError.message : apiError);
      isMock = true;
      matchData = getMockMatchData(matchId);
    }

    return NextResponse.json({
      success: true,
      isMock,
      matchId,
      data: matchData,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process match data" },
      { status: 500 }
    );
  }
}

// Generates highly realistic, live cricket match data for IPL predictions
function getMockMatchData(matchId: string) {
  // Let's create an exciting live IPL match: Royal Challengers Bengaluru vs Chennai Super Kings
  // Match is in the 2nd innings, 18.2 overs. RCB is chasing.
  return {
    matchInfo: {
      matchId: matchId,
      seriesName: "Indian Premier League 2026 (IPL)",
      matchDesc: "Match 68",
      venueInfo: {
        ground: "M. Chinnaswamy Stadium",
        city: "Bengaluru",
        timezone: "+05:30",
      },
      status: "Royal Challengers Bengaluru need 26 runs in 10 balls to win.",
      team1: {
        name: "Chennai Super Kings",
        shortName: "CSK",
        score: "208/5",
        overs: "20.0",
      },
      team2: {
        name: "Royal Challengers Bengaluru",
        shortName: "RCB",
        score: "183/4",
        overs: "18.2",
      },
      tossInfo: {
        tossWinner: "Royal Challengers Bengaluru",
        tossDecision: "Fielding",
      },
      players: {
        batsmen: [
          { name: "Virat Kohli", runs: 85, balls: 54, fours: 7, sixes: 4, strikeRate: 157.41, isStriker: true },
          { name: "Dinesh Karthik", runs: 14, balls: 6, fours: 1, sixes: 1, strikeRate: 233.33, isStriker: false }
        ],
        bowler: { name: "Matheesha Pathirana", overs: "3.2", runs: 38, wickets: 2, economy: 11.4 },
      },
      recentBalls: ["1", "wd", "6", "4", "W", "2", "1"],
      winProbability: {
        team1: 55, // CSK: 55%
        team2: 45, // RCB: 45%
      }
    }
  };
}
