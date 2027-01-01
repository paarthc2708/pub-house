const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export class StreamError extends Error {
  constructor(message) {
    super(message);
    this.name = "StreamError";
  }
}

const SSE_DONE = "done";

/**
 * Parse one raw SSE block (without the trailing blank line) into { event, data }.
 * Per the SSE spec, multiple "data:" lines are joined with "\n".
 */
function parseEventBlock(block) {
  let event = "message";
  const dataLines = [];

  for (const rawLine of block.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (!line || line.startsWith(":")) continue; // comment / blank

    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");

    if (field === "data") dataLines.push(value);
    else if (field === "event") event = value || "message";
    // "id" and "retry" are ignored; the client does not need to replay.
  }

  return { event, data: dataLines.join("\n") };
}

/**
 * Streams a message from the chatbot backend using SSE.
 *
 * @param {string} message - The user's message.
 * @param {Array<{role: string, text: string}>} history - Conversation history.
 * @param {(chunk: string) => void} onChunk - Callback for each text chunk.
 * @param {{ signal?: AbortSignal }} [options] - Optional abort signal.
 * @returns {Promise<void>}
 * @throws {StreamError} If the server reports an error or the stream fails.
 */
export async function streamMessage(message, history, onChunk, { signal } = {}) {
  const response = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
    signal,
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new StreamError(
      data?.error || "Failed to reach the chatbot. Please try again."
    );
  }

  if (!response.body) {
    throw new StreamError("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let completed = false;

  const fail = (message) => {
    throw new StreamError(message);
  };

  try {
    while (true) {
      if (signal && signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Parse complete SSE events (separated by \n\n). Keep the trailing
      // partial event in the buffer so it is handled in the next read.
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const block of parts) {
        if (!block.trim()) continue;

        let parsed;
        try {
          parsed = parseEventBlock(block);
        } catch {
          continue; // malformed block: ignore rather than kill the stream
        }

        if (parsed.event === SSE_DONE) {
          completed = true;
          break;
        }

        if (parsed.event === "error") {
          let message = "The AI service could not complete this response. Please try again.";
          if (parsed.data) {
            try {
              const payload = JSON.parse(parsed.data);
              if (payload && typeof payload.error === "string" && payload.error) {
                message = payload.error;
              }
            } catch {
              // Not JSON: fall back to the raw text, truncated.
              message = parsed.data.slice(0, 200);
            }
          }
          fail(message);
        }

        if (parsed.data) onChunk(parsed.data);
      }

      if (completed) break;
    }
  } finally {
    try {
      reader.cancel();
    } catch {
      // Ignore: the stream is finished or already errored.
    }
  }

  if (!completed) {
    // Stream closed without a done event: still success if we have chunks,
    // but treat an abrupt end with no data as an error.
    if (buffer.trim()) {
      // Final incomplete event: best effort parse.
      try {
        const parsed = parseEventBlock(buffer);
        if (parsed.event === "error") fail(parsed.data || "Stream error");
        else if (parsed.data) onChunk(parsed.data);
      } catch {
        // Ignore trailing garbage.
      }
    }
  }
}