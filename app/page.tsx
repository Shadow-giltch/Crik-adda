"use client";

import { useState, useEffect, useRef } from "react";

interface Batsman {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isStriker: boolean;
}

interface Bowler {
  name: string;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

interface MatchDetails {
  seriesName: string;
  matchDesc: string;
  venueInfo: {
    ground: string;
    city: string;
  };
  status: string;
  team1: {
    name: string;
    shortName: string;
    score: string;
    overs: string;
  };
  team2: {
    name: string;
    shortName: string;
    score: string;
    overs: string;
  };
  tossInfo?: {
    tossWinner: string;
    tossDecision: string;
  };
  players?: {
    batsmen: Batsman[];
    bowler: Bowler;
  };
  recentBalls?: string[];
}

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: Date;
}

export default function Home() {
  // Match states
  const [matchId, setMatchId] = useState<string>("102040");
  const [matchData, setMatchData] = useState<MatchDetails | null>(null);
  const [loadingMatch, setLoadingMatch] = useState<boolean>(true);
  const [isMockData, setIsMockData] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Chat/Commentary states
  const [commentatorPersona, setCommentatorPersona] = useState<string>("Harsha Bhogle");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [userInput, setUserInput] = useState<string>("");
  const [sendingChat, setSendingChat] = useState<boolean>(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  // Win Probability states
  const [probTeam1, setProbTeam1] = useState<number>(55); // Team 1 (e.g. CSK)
  const [probTeam2, setProbTeam2] = useState<number>(45); // Team 2 (e.g. RCB)

  // Audio state
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [audioLoading, setAudioLoading] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Load live score data
  const fetchLiveScore = async (id: string, initialLoad = false) => {
    if (initialLoad) setLoadingMatch(true);
    setApiError(null);
    try {
      const res = await fetch(`/api/match?matchid=${id}`);
      if (!res.ok) throw new Error("Failed to fetch match information.");
      const result = await res.json();
      
      if (result.success && result.data?.matchInfo) {
        const info = result.data.matchInfo;
        setMatchData(info);
        setIsMockData(result.isMock);
        
        // Update win probabilities based on data (if available)
        if (info.winProbability) {
          setProbTeam1(info.winProbability.team1);
          setProbTeam2(info.winProbability.team2);
        }
      } else {
        throw new Error(result.error || "Invalid match data structure received.");
      }
    } catch (err: any) {
      setApiError(err.message || "Something went wrong.");
      console.error("Match fetch error:", err);
    } finally {
      if (initialLoad) setLoadingMatch(false);
    }
  };

  // Poll score updates every 12 seconds
  useEffect(() => {
    fetchLiveScore(matchId, true);
    
    const interval = setInterval(() => {
      fetchLiveScore(matchId, false);
    }, 12000);

    return () => clearInterval(interval);
  }, [matchId]);

  // Load chat history from localStorage on mount (for persistent conversations offline)
  useEffect(() => {
    const cachedHistory = localStorage.getItem(`crikadda_chat_${matchId}`);
    const cachedConvId = localStorage.getItem(`crikadda_conv_${matchId}`);
    if (cachedHistory) {
      try {
        const parsed = JSON.parse(cachedHistory).map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp)
        }));
        setChatHistory(parsed);
      } catch (e) {
        console.error("Failed to parse cached chat history", e);
      }
    } else {
      // Setup initial welcome greeting
      setChatHistory([
        {
          role: "assistant",
          content: "Welcome to the CrikAdda Commentary Box! 🏏 I am in position. Select a commentator persona, check out the live scoreboard, and ask me anything about the ongoing match to get real-time predictions and commentaries!",
          timestamp: new Date(),
        },
      ]);
    }
    if (cachedConvId) {
      setConversationId(cachedConvId);
    } else {
      setConversationId(null);
    }
  }, [matchId]);

  // Cache history to localstorage
  const saveChatHistory = (history: ChatMessage[], convId: string | null) => {
    setChatHistory(history);
    localStorage.setItem(`crikadda_chat_${matchId}`, JSON.stringify(history));
    if (convId) {
      setConversationId(convId);
      localStorage.setItem(`crikadda_conv_${matchId}`, convId);
    }
  };

  // Scroll to bottom on chat changes
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory, sendingChat]);

  // Handle Play Audio Commentary
  const playCommentaryAudio = async (text: string) => {
    // If audio is already playing, stop it
    if (isPlayingAudio && audioRef.current) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
      return;
    }

    setAudioLoading(true);
    try {
      // Call TTS API
      const cleanText = text.replace(/<[^>]*>/g, ""); // Strip any leftover tags
      const ttsUrl = `/api/tts?text=${encodeURIComponent(cleanText)}`;
      
      if (audioRef.current) {
        audioRef.current.src = ttsUrl;
      } else {
        audioRef.current = new Audio(ttsUrl);
      }

      audioRef.current.onplay = () => {
        setIsPlayingAudio(true);
        setAudioLoading(false);
      };

      audioRef.current.onended = () => {
        setIsPlayingAudio(false);
      };

      audioRef.current.onerror = (e) => {
        console.error("Audio playback error:", e);
        setIsPlayingAudio(false);
        setAudioLoading(false);
        alert("Failed to load TTS audio stream. Standard browser playback error.");
      };

      await audioRef.current.play();
    } catch (err) {
      console.error("Failed to play TTS audio:", err);
      setIsPlayingAudio(false);
      setAudioLoading(false);
    }
  };

  // Send message to AI Commentator
  const handleSendChat = async (textToSend?: string) => {
    const text = (textToSend || userInput).trim();
    if (!text) return;

    if (!textToSend) setUserInput("");

    // Add user message to history
    const updatedHistory: ChatMessage[] = [
      ...chatHistory,
      { role: "user", content: text, timestamp: new Date() }
    ];
    setChatHistory(updatedHistory);
    setSendingChat(true);

    // Stop current audio if playing
    if (isPlayingAudio && audioRef.current) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          matchId: matchId,
          conversationId: conversationId?.startsWith("local-") ? null : conversationId,
          commentatorPersona: commentatorPersona
        })
      });

      if (!response.ok) throw new Error("Failed to get response from AI commentator");
      const result = await response.json();

      if (result.success) {
        const replyText = result.commentary;
        
        // Add assistant message
        const finalHistory: ChatMessage[] = [
          ...updatedHistory,
          { role: "assistant", content: replyText, timestamp: new Date() }
        ];
        saveChatHistory(finalHistory, result.conversationId);

        // Update live win probabilities if returned by LLM analysis
        if (result.probabilities) {
          setProbTeam1(result.probabilities.team1);
          setProbTeam2(result.probabilities.team2);
        }

        // Auto-play the commentator's voice response
        playCommentaryAudio(replyText);
      } else {
        throw new Error(result.error || "Unable to parse AI commentator's words.");
      }
    } catch (err: any) {
      console.error("Chat error:", err);
      const finalHistory: ChatMessage[] = [
        ...updatedHistory,
        { 
          role: "system", 
          content: `Error: ${err.message || "Failed to contact the commentary box. Check your internet connection or backend keys."}`, 
          timestamp: new Date() 
        }
      ];
      saveChatHistory(finalHistory, conversationId);
    } finally {
      setSendingChat(false);
    }
  };

  // Clear chat logs
  const clearChat = () => {
    localStorage.removeItem(`crikadda_chat_${matchId}`);
    localStorage.removeItem(`crikadda_conv_${matchId}`);
    setConversationId(null);
    setChatHistory([
      {
        role: "assistant",
        content: `Commentary reset. I am ready as ${commentatorPersona} to cover match ID ${matchId}! Ask me any questions about the innings.`,
        timestamp: new Date(),
      },
    ]);
    if (isPlayingAudio && audioRef.current) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    }
  };

  // Quick chips questions
  const quickQuestions = [
    "Who is likely to win this match and why?",
    "Analyze Virat Kohli's current strike rate and impact.",
    "RCB needs 26 in 10 balls. What is the tactical approach here?",
    "Explain the bowler's strategy for the next ball."
  ];

  return (
    <div className="min-h-screen relative pb-16">
      <div className="stadium-overlay" />

      {/* Header Container */}
      <header className="max-w-7xl mx-auto px-4 pt-6 pb-2 flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-cyan-500 flex items-center justify-center font-bold text-black text-xl shadow-lg glow-green">
            CA
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-400 bg-clip-text text-transparent text-glow-cyan">
              CrikAdda
            </h1>
            <p className="text-xs text-zinc-500 font-semibold tracking-wider uppercase">
              IPL Prediction & Commentary Platform
            </p>
          </div>
        </div>

        {/* Match Selector Inputs */}
        <div className="flex items-center gap-3 bg-zinc-900/60 border border-zinc-800 rounded-full px-4 py-1.5 backdrop-blur-md">
          <span className="text-xs text-zinc-400 font-medium">Match ID:</span>
          <input
            type="text"
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
            className="w-20 bg-zinc-950 border border-zinc-800 rounded px-2 py-0.5 text-xs text-emerald-400 font-bold focus:outline-none focus:border-emerald-500 text-center"
            placeholder="102040"
          />
          <button
            onClick={() => fetchLiveScore(matchId, true)}
            className="text-xs font-semibold bg-emerald-500 hover:bg-emerald-600 text-zinc-950 px-3 py-0.5 rounded-full transition-all active:scale-95"
          >
            Refresh
          </button>
          {isMockData && (
            <span className="text-[10px] bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30 px-2 py-0.5 rounded-full">
              Demo Data
            </span>
          )}
        </div>
      </header>

      {/* Main Grid Layout */}
      <main className="max-w-7xl mx-auto px-4 mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* LEFT COLUMN: Match Center (Scoreboard, Stats, Win Prob) */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          
          {/* Card 1: Scoreboard */}
          <div className="glass-panel rounded-3xl p-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 bg-red-600 text-zinc-950 text-[10px] font-bold tracking-widest px-3 py-1 rounded-bl-xl uppercase flex items-center gap-1.5">
              <span className="live-indicator" /> Live Match
            </div>

            {loadingMatch ? (
              <div className="h-64 flex flex-col justify-center items-center gap-3">
                <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
                <p className="text-sm text-zinc-400">Tuning into Cricbuzz scores...</p>
              </div>
            ) : apiError ? (
              <div className="h-64 flex flex-col justify-center items-center text-center p-4">
                <span className="text-3xl">⚠️</span>
                <p className="text-sm text-red-400 font-medium mt-2">Could not fetch score</p>
                <p className="text-xs text-zinc-500 max-w-sm mt-1">{apiError}</p>
                <button
                  onClick={() => fetchLiveScore(matchId, true)}
                  className="mt-4 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-1.5 rounded-full"
                >
                  Try Again
                </button>
              </div>
            ) : matchData ? (
              <div>
                <div className="text-xs font-bold text-zinc-500 tracking-wider uppercase flex justify-between items-center">
                  <span>{matchData.seriesName}</span>
                  <span className="text-zinc-400">{matchData.matchDesc}</span>
                </div>

                <div className="text-sm font-semibold text-zinc-400 mt-1 flex items-center gap-1">
                  <span>📍 {matchData.venueInfo?.ground}, {matchData.venueInfo?.city}</span>
                </div>

                {/* Team score boxes */}
                <div className="mt-8 flex flex-col gap-6">
                  {/* Team 1 Score card */}
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-cyan-600 flex items-center justify-center font-bold text-xs text-white">
                        {matchData.team1?.shortName || "T1"}
                      </div>
                      <span className="text-lg font-bold text-zinc-200">{matchData.team1?.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xl font-black text-white">{matchData.team1?.score}</span>
                      <span className="text-xs text-zinc-400 ml-1">({matchData.team1?.overs} ov)</span>
                    </div>
                  </div>

                  {/* Team 2 Score card */}
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center font-bold text-xs text-zinc-950">
                        {matchData.team2?.shortName || "T2"}
                      </div>
                      <span className="text-lg font-bold text-zinc-200">{matchData.team2?.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xl font-black text-emerald-400 text-glow-green">{matchData.team2?.score}</span>
                      <span className="text-xs text-zinc-400 ml-1">({matchData.team2?.overs} ov)</span>
                    </div>
                  </div>
                </div>

                {/* Match Status Banner */}
                <div className="mt-6 bg-zinc-950/60 border border-zinc-800 rounded-xl p-4 flex justify-between items-center gap-3">
                  <div className="text-sm text-amber-400 font-bold tracking-tight">
                    🔥 {matchData.status}
                  </div>
                  {matchData.recentBalls && (
                    <div className="hidden sm:flex gap-1.5 items-center">
                      <span className="text-[10px] text-zinc-500 font-bold uppercase mr-1">Over:</span>
                      {matchData.recentBalls.map((b, i) => (
                        <span
                          key={i}
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                            b === "W"
                              ? "bg-red-500/20 text-red-400 border-red-500/30"
                              : b === "6" || b === "4"
                              ? "bg-amber-400/20 text-amber-300 border-amber-400/30"
                              : "bg-zinc-800 text-zinc-300 border-zinc-700"
                          }`}
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Player details tables */}
                {matchData.players && (
                  <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Batsmen */}
                    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-3">
                      <span className="text-xs text-zinc-500 font-bold uppercase">Batting</span>
                      <div className="mt-2 flex flex-col gap-2.5">
                        {matchData.players.batsmen.map((b, i) => (
                          <div key={i} className="flex justify-between items-center text-xs">
                            <span className={`font-semibold ${b.isStriker ? "text-emerald-400 font-bold" : "text-zinc-400"}`}>
                              {b.name} {b.isStriker ? "🏏" : ""}
                            </span>
                            <span className="text-zinc-300 font-medium">
                              <strong className="text-white font-extrabold">{b.runs}</strong> ({b.balls})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bowler */}
                    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-3 flex flex-col justify-between">
                      <div>
                        <span className="text-xs text-zinc-500 font-bold uppercase">Bowling</span>
                        <div className="mt-2 flex justify-between items-center text-xs">
                          <span className="font-semibold text-zinc-400">{matchData.players.bowler.name}</span>
                          <span className="text-zinc-300 font-medium">
                            <strong className="text-white font-extrabold">{matchData.players.bowler.wickets}</strong> - {matchData.players.bowler.runs} <span className="text-[10px] text-zinc-500">({matchData.players.bowler.overs} ov)</span>
                          </span>
                        </div>
                      </div>
                      <div className="text-[10px] text-zinc-500 font-semibold tracking-wider mt-2 border-t border-zinc-900 pt-2 flex justify-between">
                        <span>ECO: {matchData.players.bowler.economy}</span>
                        {matchData.tossInfo && (
                          <span>Toss: {matchData.tossInfo.tossWinner} ({matchData.tossInfo.tossDecision})</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

              </div>
            ) : null}
          </div>

          {/* Card 2: Win Probability Gauge */}
          <div className="glass-panel rounded-3xl p-6">
            <h3 className="text-sm font-bold text-zinc-400 tracking-wider uppercase mb-5 flex justify-between items-center">
              📊 Win Probability Calculator
              <span className="text-xs text-zinc-500 font-medium normal-case">Driven by Cricbuzz data + AI analysis</span>
            </h3>

            {loadingMatch ? (
              <div className="h-20 bg-zinc-950/30 rounded-xl animate-pulse" />
            ) : (
              <div className="flex flex-col gap-4">
                {/* Visual gauge */}
                <div className="h-6 rounded-full overflow-hidden relative prob-meter-track flex">
                  {/* Left Team Bar */}
                  <div
                    style={{ width: `${probTeam1}%` }}
                    className="h-full bg-gradient-to-r from-cyan-600 to-cyan-500 transition-all duration-1000 ease-out flex items-center pl-3"
                  >
                    <span className="text-[10px] font-black text-white tracking-widest drop-shadow-md">
                      {matchData?.team1?.shortName || "CSK"}
                    </span>
                  </div>
                  {/* Right Team Bar */}
                  <div
                    style={{ width: `${probTeam2}%` }}
                    className="h-full bg-gradient-to-r from-emerald-500 to-emerald-600 transition-all duration-1000 ease-out flex items-center justify-end pr-3"
                  >
                    <span className="text-[10px] font-black text-zinc-950 tracking-widest drop-shadow-md">
                      {matchData?.team2?.shortName || "RCB"}
                    </span>
                  </div>
                  {/* Glowing Slider Indicator */}
                  <div
                    style={{ left: `${probTeam1}%` }}
                    className="prob-meter-divider"
                  />
                </div>

                {/* Percentage numbers */}
                <div className="flex justify-between items-center px-1">
                  <div className="text-left">
                    <span className="text-xs text-cyan-400 font-bold block">{matchData?.team1?.name || "Chennai Super Kings"}</span>
                    <span className="text-2xl font-black text-white tracking-tight">{probTeam1}%</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-emerald-400 font-bold block">{matchData?.team2?.name || "Royal Challengers Bengaluru"}</span>
                    <span className="text-2xl font-black text-emerald-400 text-glow-green tracking-tight">{probTeam2}%</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: AI Commentary Box & Chat */}
        <section className="lg:col-span-5 flex flex-col h-[700px] glass-panel rounded-3xl overflow-hidden relative">
          
          {/* Header of Commentary Panel */}
          <div className="p-4 bg-zinc-950/60 border-b border-zinc-900 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 animate-pulse glow-cyan" />
              <span className="text-xs font-bold text-zinc-300 uppercase tracking-widest">Commentary Booth</span>
            </div>
            <button
              onClick={clearChat}
              className="text-[10px] font-bold text-red-400 hover:text-red-300 border border-red-500/20 hover:border-red-500/40 bg-red-950/20 px-2.5 py-1 rounded-full transition-all"
            >
              Reset Chat
            </button>
          </div>

          {/* Commentator Persona Selection */}
          <div className="px-4 py-3 bg-zinc-950/30 border-b border-zinc-900 grid grid-cols-3 gap-2">
            {[
              { name: "Harsha Bhogle", color: "from-zinc-500 to-zinc-400", style: "Poetic & Metaphorical" },
              { name: "Ravi Shastri", color: "from-orange-500 to-amber-500", style: "Tracer Bullets & Fire" },
              { name: "Danny Morrison", color: "from-pink-500 to-rose-500", style: "Hyper Exuberant" }
            ].map((p) => (
              <button
                key={p.name}
                onClick={() => setCommentatorPersona(p.name)}
                className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center gap-1 active:scale-95 cursor-pointer ${
                  commentatorPersona === p.name
                    ? "bg-zinc-800/80 border-emerald-500/40 shadow-md scale-[1.02]"
                    : "bg-zinc-950/40 border-zinc-900 hover:bg-zinc-900/40 hover:border-zinc-800"
                }`}
              >
                <div className={`w-6 h-6 rounded-full bg-gradient-to-tr ${p.color} flex items-center justify-center text-[10px] font-black text-black uppercase`}>
                  {p.name.split(" ").map(w => w[0]).join("")}
                </div>
                <span className="text-[10px] font-bold text-zinc-300 block leading-tight">{p.name.split(" ")[0]}</span>
                <span className="text-[8px] text-zinc-500 block leading-none font-semibold truncate max-w-full">{p.style}</span>
              </button>
            ))}
          </div>

          {/* Chat Logs List */}
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 custom-scrollbar">
            {chatHistory.map((msg, i) => (
              <div
                key={i}
                className={`flex flex-col max-w-[85%] ${
                  msg.role === "user" ? "self-end items-end" : "self-start items-start"
                } animate-fade-in`}
              >
                {/* Bubble message */}
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm shadow-md transition-all leading-relaxed ${
                    msg.role === "user"
                      ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white rounded-br-none"
                      : msg.role === "system"
                      ? "bg-red-950/30 border border-red-500/20 text-red-300 rounded-bl-none text-xs"
                      : "bg-zinc-900/90 text-zinc-100 border border-zinc-800 rounded-bl-none"
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.content}</p>
                </div>

                {/* Bottom utilities (Audio trigger, speaker indicators) */}
                <div className="mt-1 flex items-center gap-2 px-1 text-[10px] text-zinc-500 font-semibold">
                  <span>
                    {msg.role === "user"
                      ? "You"
                      : msg.role === "system"
                      ? "System Alert"
                      : commentatorPersona}
                  </span>
                  <span>•</span>
                  <span>{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  
                  {/* TTS sound play trigger button */}
                  {msg.role === "assistant" && (
                    <>
                      <span>•</span>
                      <button
                        onClick={() => playCommentaryAudio(msg.content)}
                        className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-bold active:scale-95 bg-emerald-500/5 px-2 py-0.5 rounded-full border border-emerald-500/10"
                      >
                        {isPlayingAudio && audioRef.current && audioRef.current.src.includes(encodeURIComponent(msg.content.replace(/<[^>]*>/g, "").trim())) ? (
                          <>
                            <span className="equalizer">
                              <span className="equalizer-bar" />
                              <span className="equalizer-bar" />
                              <span className="equalizer-bar" />
                              <span className="equalizer-bar" />
                            </span>
                            Pause
                          </>
                        ) : (
                          <>🔊 Play Voice</>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}

            {/* Chat pending message loader */}
            {sendingChat && (
              <div className="self-start flex flex-col max-w-[85%] items-start">
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl rounded-bl-none px-4 py-3 text-sm">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider mr-1">
                      {commentatorPersona} is thinking...
                    </span>
                    <div className="typing-indicator flex items-center">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Audio buffering/loading status alert */}
            {audioLoading && (
              <div className="self-center bg-zinc-950/90 border border-zinc-800 rounded-full px-4 py-1 text-[10px] text-cyan-400 font-bold animate-pulse flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full border border-cyan-400 border-t-transparent animate-spin" />
                Synthesizing {commentatorPersona}'s Commentary Stream...
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Quick chips suggestions bar */}
          <div className="px-4 py-2 bg-zinc-950/20 border-t border-zinc-900 overflow-x-auto flex gap-2 no-scrollbar scroll-smooth">
            {quickQuestions.map((q, i) => (
              <button
                key={i}
                onClick={() => handleSendChat(q)}
                disabled={sendingChat}
                className="text-[10px] bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-300 font-bold border border-zinc-800 rounded-full px-3 py-1 whitespace-nowrap transition-all active:scale-95 cursor-pointer"
              >
                💡 {q}
              </button>
            ))}
          </div>

          {/* Bottom input area */}
          <div className="p-4 bg-zinc-950/60 border-t border-zinc-900">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                disabled={sendingChat}
                placeholder={`Ask ${commentatorPersona} for a prediction commentary...`}
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/20 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={sendingChat || !userInput.trim()}
                className="bg-gradient-to-tr from-emerald-500 to-cyan-500 hover:from-emerald-600 hover:to-cyan-600 disabled:opacity-30 disabled:pointer-events-none text-zinc-950 font-bold px-5 rounded-2xl text-sm transition-all active:scale-95 shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
              >
                Send
              </button>
            </form>
            <div className="text-[9px] text-zinc-600 text-center font-bold tracking-wider uppercase mt-2">
              Supabase Logged History Enabled • Gemini LLM Prediction Analysis
            </div>
          </div>

        </section>

      </main>
    </div>
  );
}
