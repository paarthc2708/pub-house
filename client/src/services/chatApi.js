const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

/**
 * Streams a message from the chatbot backend using SSE.
 * @param {string} message - The user's message.
 * @param {Array<{role: string, text: string}>} history - Conversation history.
 * @param {(chunk: string) => void} onChunk - Callback for each text chunk.
 * @returns {Promise<void>}
 */
export async function streamMessage(message, history, onChunk) {
  const response = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Failed to reach the chatbot. Please try again.");
  }

  if (!response.body) {
    throw new Error("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Parse complete SSE events (separated by \n\n)
      const events = buffer.split("\n\n");
      buffer = events.pop() || ""; // Keep incomplete event in buffer

      for (const event of events) {
        if (event.startsWith("event: error")) {
          // Find the data line
          const dataLine = event.split("\n").find(line => line.startsWith("data: "));
          if (dataLine) {
            const data = JSON.parse(dataLine.slice(6));
            throw new Error(data.error || "Stream error");
          }
        }

        const dataLines = event
          .split("\n")
          .filter((line) => line.startsWith("data: "))
          .map((line) => line.slice(6));

        if (dataLines.length > 0) {
          const data = dataLines.join("\n");
          if (data) {
            onChunk(data);
          }
        }
      }
    }
  } finally {
    reader.cancel();
  }
}