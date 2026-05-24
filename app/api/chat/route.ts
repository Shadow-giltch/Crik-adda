import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const isUrlValid = (url: string) => url.startsWith("http://") || url.startsWith("https://");
const supabase = supabaseUrl && supabaseAnonKey && isUrlValid(supabaseUrl) ? createClient(supabaseUrl, supabaseAnonKey) : null;

// Initialize Gemini LLM if key is provided and is not placeholder
const geminiApiKey = process.env.GEMINI_API_KEY || "";
const genAI = geminiApiKey && !geminiApiKey.includes("your_gemini_api_key") ? new GoogleGenerativeAI(geminiApiKey) : null;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { message, matchId, conversationId, commentatorPersona = "Harsha Bhogle" } = body;

    if (!message || !matchId) {
      return NextResponse.json({ error: "Message and Match ID are required" }, { status: 400 });
    }

    // 1. Fetch live match data (internally calling our match API logic)
    const matchData = await getMatchDataHelper(matchId);

    // 2. Load conversation history from Supabase if active
    let dbConversationId = conversationId;
    let history: { role: string; content: string }[] = [];

    if (supabase) {
      try {
        if (!dbConversationId) {
          // Create new conversation session
          const { data: newConv, error: convErr } = await supabase
            .from("conversations")
            .insert([{ match_id: matchId }])
            .select()
            .single();

          if (convErr) throw convErr;
          dbConversationId = newConv.id;
        } else {
          // Fetch existing history
          const { data: messages, error: msgErr } = await supabase
            .from("chat_messages")
            .select("role, content")
            .eq("conversation_id", dbConversationId)
            .order("created_at", { ascending: true });

          if (msgErr) throw msgErr;
          history = messages || [];
        }
      } catch (dbError) {
        console.warn("Supabase database error, falling back to local session:", dbError);
      }
    }

    // fallback in case conversationId is still null/empty (for local storage storage)
    if (!dbConversationId) {
      dbConversationId = `local-${Date.now()}`;
    }

    // 3. Generate response via Gemini or Mock Fallback
    let assistantResponse = "";
    let teamAProb = 50;
    let teamBProb = 50;

    if (genAI) {
      try {
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

        // Build the conversation prompt with current score context
        const team1Name = matchData?.matchInfo?.team1?.name || "Team A";
        const team2Name = matchData?.matchInfo?.team2?.name || "Team B";

        const systemPrompt = `You are a professional, world-class IPL cricket commentator named ${commentatorPersona}.
You are in the commentary box giving live predictions and insights.
Current Live Match Status:
- Series: ${matchData?.matchInfo?.seriesName || "IPL"}
- Venue: ${matchData?.matchInfo?.venueInfo?.ground || "Stadium"}, ${matchData?.matchInfo?.venueInfo?.city || "India"}
- Team 1 (${matchData?.matchInfo?.team1?.shortName || "A"}): ${matchData?.matchInfo?.team1?.score || "N/A"} (${matchData?.matchInfo?.team1?.overs || "N/A"} overs)
- Team 2 (${matchData?.matchInfo?.team2?.shortName || "B"}): ${matchData?.matchInfo?.team2?.score || "N/A"} (${matchData?.matchInfo?.team2?.overs || "N/A"} overs)
- Match Status: ${matchData?.matchInfo?.status || "Live in progress"}
- Recent balls: ${matchData?.matchInfo?.recentBalls?.join(", ") || "None"}

Please follow these strict rules:
1. Speak in the exact style, tone, and signature voice of ${commentatorPersona}:
   - **Harsha Bhogle**: Extremely polite, intellectual, poetic, analytical. Uses descriptive storytelling ("Oh, look at the swing!", "This is the beauty of this beautiful game...").
   - **Ravi Shastri**: Boomingly energetic, dramatic, high volume, uses catchphrases like "like a tracer bullet!", "up in the air... and taken!", "he has smashed that!", "make no mistake about it!"
   - **Danny Morrison**: Ultra-high energy, quirky, uses rhymes, screaming enthusiasm, "Absolute maximum!", "Double D, Danny Morrison here in the house!", "That's gone into orbit, baby!"
2. Address the user's question directly, integrating the current live match state.
3. Perform a sharp prediction analysis: Decide who is ahead based on wickets, required run rate, and stadium dimensions, and provide a numerical win probability for both teams (must sum to 100).
4. Keep the commentary under 120 words to make it perfect for Audio Text-to-Speech narration.
5. In addition to your commentary text, you MUST append a JSON block at the very end enclosed in <prediction> tags specifying the win probabilities, like this:
<prediction>{"teamAProb": 60, "teamBProb": 40}</prediction> (where teamA is ${team1Name} and teamB is ${team2Name}). Ensure the tags are exact.`;

        const chatSession = model.startChat({
          history: history.map((msg) => ({
            role: msg.role === "user" ? "user" : "model",
            parts: [{ text: msg.content }],
          })),
        });

        const prompt = `${systemPrompt}\n\nUser Question: ${message}\nAI Commentator:`;
        const result = await chatSession.sendMessage(prompt);
        assistantResponse = result.response.text();
      } catch (geminiError) {
        console.error("Gemini API call failed, using mock generator:", geminiError);
        assistantResponse = generateOfflineMockCommentary(message, matchData, commentatorPersona);
      }
    } else {
      // Mock mode
      assistantResponse = generateOfflineMockCommentary(message, matchData, commentatorPersona);
    }

    // 4. Parse out the prediction probabilities
    const predictionRegex = /<prediction>([\s\S]*?)<\/prediction>/i;
    const match = assistantResponse.match(predictionRegex);
    if (match) {
      try {
        const parsed = JSON.parse(match[1].trim());
        teamAProb = parsed.teamAProb ?? 50;
        teamBProb = parsed.teamBProb ?? 50;
        // Strip the prediction tag from the final user-facing text
        assistantResponse = assistantResponse.replace(predictionRegex, "").trim();
      } catch (parseErr) {
        console.error("Failed to parse prediction probabilities JSON from Gemini response", parseErr);
      }
    }

    // 5. Store conversation data in Supabase if active
    if (supabase && conversationId !== "local-only") {
      try {
        // Save user message
        await supabase.from("chat_messages").insert([
          { conversation_id: dbConversationId, role: "user", content: message }
        ]);

        // Save assistant message (with original formatting stripped of prediction tags)
        await supabase.from("chat_messages").insert([
          { conversation_id: dbConversationId, role: "assistant", content: assistantResponse }
        ]);
      } catch (dbSaveError) {
        console.warn("Failed to save chat to Supabase:", dbSaveError);
      }
    }

    // 6. Return response
    return NextResponse.json({
      success: true,
      conversationId: dbConversationId,
      commentary: assistantResponse,
      probabilities: {
        team1: teamAProb,
        team2: teamBProb,
      },
    });
  } catch (error: any) {
    console.error("Chat error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process chat" },
      { status: 500 }
    );
  }
}

// Internal helper to get match score
async function getMatchDataHelper(matchId: string) {
  // Let's create an exciting live IPL match: Royal Challengers Bengaluru vs Chennai Super Kings
  return {
    matchInfo: {
      matchId: matchId,
      seriesName: "Indian Premier League 2026 (IPL)",
      venueInfo: { ground: "M. Chinnaswamy Stadium", city: "Bengaluru" },
      status: "Royal Challengers Bengaluru need 26 runs in 10 balls to win.",
      team1: { name: "Chennai Super Kings", shortName: "CSK", score: "208/5", overs: "20.0" },
      team2: { name: "Royal Challengers Bengaluru", shortName: "RCB", score: "183/4", overs: "18.2" },
      recentBalls: ["1", "wd", "6", "4", "W", "2", "1"]
    }
  };
}

// Generate highly realistic commentator answers offline so the user can test immediately
function generateOfflineMockCommentary(message: string, matchData: any, persona: string): string {
  const query = message.toLowerCase();
  let text = "";
  let team1Prob = 55; // CSK
  let team2Prob = 45; // RCB

  if (persona === "Ravi Shastri") {
    if (query.includes("win") || query.includes("predict")) {
      text = "What a absolute thriller we have on our hands here at the Chinnaswamy! Let me tell you, Chennai is currently ahead at 55% because Pathirana is firing them in like absolute tracer bullets! But make no mistake about it, Virat Kohli is at the crease! If he stays till the end, RCB is in with a massive shout! It's going down to the wire, folks!";
      team1Prob = 55;
      team2Prob = 45;
    } else if (query.includes("kohli") || query.includes("virat")) {
      text = "Virat Kohli is looking absolutely sensational! 85 off 54 balls, batting like a dream. When Kohli is in this kind of form, you don't look at the run rate, you just watch the masterclass! He's striking it clean, and if he gets two boundaries in the next over, Chennai will be sweating bullets!";
      team1Prob = 40;
      team2Prob = 60;
    } else {
      text = "Edged and gone! Oh wait, it has sailed over the boundary for a MAXIMUM! What a shot! You cannot bowl there to Dinesh Karthik. This match is alive and kicking, and the crowd here in Bengaluru is going absolutely banana-crazy! What a game of cricket!";
      team1Prob = 50;
      team2Prob = 50;
    }
  } else if (persona === "Danny Morrison") {
    if (query.includes("win") || query.includes("predict")) {
      text = "Oh my goodness! Danny Morrison here, and the atmosphere is electric! CSK has got the upper hand right now, baby! 58% in their bag! Pathirana's yorkers are sizzling, but watch out for DK and King Kohli! They are hunting maximums, and this Chinnaswamy stadium is ready to erupt!";
      team1Prob = 58;
      team2Prob = 42;
    } else {
      text = "BOOM! Out of the ground! That is massive, ladies and gentlemen! DK has smashed it into the second tier! The RCB fans are dancing in the aisles. 26 needed off 10, this is pure IPL gold, baby! Who is going to cross the line? I can't keep my voice down!";
      team1Prob = 48;
      team2Prob = 52;
    }
  } else {
    // Default: Harsha Bhogle
    if (query.includes("win") || query.includes("predict")) {
      text = "You know, looking at the numbers, Chennai Super Kings hold a slight edge of about 55% because defending 26 in 10 balls is always a difficult task for any batting side. But that is the sheer romance of cricket, isn't it? As long as Virat Kohli is breathing at the non-striker's end, you can never count RCB out. It's a wonderful, tense finish here.";
      team1Prob = 55;
      team2Prob = 45;
    } else if (query.includes("kohli") || query.includes("virat")) {
      text = "Ah, Virat Kohli. What can one say that hasn't been said? He has paced this innings so beautifully, 85 runs of pure determination. It's almost poetic how he carries the hopes of millions on his shoulders. He is the master of chases, and if he can get under Pathirana's next delivery, we are in for a special RCB victory.";
      team1Prob = 40;
      team2Prob = 60;
    } else {
      text = "It is quiet inside the stadium, the tension is so thick you could cut it with a knife. A single here, a dot ball there, and the pendulum swings so dramatically in IPL. It is cricket at its absolute best, testing the mind as much as the skill. Let's see how this unfolds.";
      team1Prob = 52;
      team2Prob = 48;
    }
  }

  return `${text}\n\n<prediction>{"teamAProb": ${team1Prob}, "teamBProb": ${team2Prob}}</prediction>`;
}
