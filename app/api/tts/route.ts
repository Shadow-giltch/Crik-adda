import { NextResponse } from "next/server";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const text = searchParams.get("text") || "Welcome to Crik Adda, your ultimate IPL commentary companion.";

    if (!text.trim()) {
      return NextResponse.json({ error: "Text parameter is empty" }, { status: 400 });
    }

    // Split text into chunks of <= 180 characters to satisfy Google Translate's limits
    const chunks = splitTextIntoChunks(text, 180);
    const audioBuffers: Buffer[] = [];

    // Fetch each chunk in sequence to respect rate limits and build the final audio
    for (const chunk of chunks) {
      if (!chunk.trim()) continue;
      
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=en&client=tw-ob&q=${encodeURIComponent(
        chunk.trim()
      )}`;

      try {
        const res = await fetch(ttsUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        });

        if (!res.ok) {
          throw new Error(`TTS fetch failed with code ${res.status}`);
        }

        const arrayBuffer = await res.arrayBuffer();
        audioBuffers.push(Buffer.from(arrayBuffer));
      } catch (err) {
        console.error("Error fetching TTS chunk:", err);
        // Continue with other chunks if one fails, or break if essential
      }
    }

    if (audioBuffers.length === 0) {
      return NextResponse.json({ error: "Failed to generate TTS audio" }, { status: 500 });
    }

    // Combine all buffers into a single buffer
    const finalAudioBuffer = Buffer.concat(audioBuffers);

    // Return the audio stream
    return new NextResponse(finalAudioBuffer, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": finalAudioBuffer.length.toString(),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error: any) {
    console.error("TTS endpoint error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}

// Splits a string into sub-chunks at boundaries like spaces, punctuation, to keep speech natural
function splitTextIntoChunks(text: string, maxLen: number): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let currentChunk = "";

  for (const word of words) {
    if ((currentChunk + " " + word).trim().length > maxLen) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
      }
      currentChunk = word;
    } else {
      currentChunk = currentChunk ? currentChunk + " " + word : word;
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}
