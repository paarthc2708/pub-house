const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export class StreamError extends Error {
  constructor(message) {
    super(message);
    this.name = "StreamError";
  }
}

/**
 * Parse one raw SSE block into { event, data }.
 * Handles multi-line data fields by joining them with "\n".
 */
function parseEventBlock(block) {
  let event = "message";
  const dataLines = [];

  for (const rawLine of block.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (!line || line.startsWith(":")) continue;

    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");

    if (field === "data") dataLines.push(value);
    else if (field === "event") event = value || "message";
  }

  return { event, data: dataLines.join("\n") };
}

function parseJsonData(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Streams a chat response using the structured SSE protocol:
 *
 *   event: start    data: { type: "start", provider, model }
 *   event: provider data: { type: "provider", provider }   (fallback)
 *   event: chunk    data: { type: "chunk", text }
 *   event: done     data: { type: "done", provider }
 *   event: error    data: { type: "error", message }
 *
 * onChunk receives the raw text of each chunk.
 * onStart / onProvider / onDone receive the event payloads.
 * Resolves with the provider that produced the answer (or null).
 */
export async function streamMessage(
  message,
  history,
  onChunk,
  { signal, onStart, onProvider, onDone } = {}
) {
  let eventCount = 0;
  let chunkCount = 0;
  let provider = null;
  let sawDone = false;

  let response;
  try {
    response = await fetch(`${API_BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history }),
      signal,
    });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    throw new StreamError(
      "Could not reach the chatbot. Please check your connection and try again."
    );
  }

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new StreamError(data?.error || "Failed to reach the chatbot.");
  }

  if (!response.body) {
    throw new StreamError("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const block of parts) {
        if (!block.trim()) continue;
        eventCount++;

        const parsed = parseEventBlock(block);

        if (parsed.event === "error") {
          const payload = parseJsonData(parsed.data);
          const message =
            payload?.message || parsed.data || "The AI service could not complete this response.";
          throw new StreamError(message);
        }

        if (parsed.event === "start") {
          const payload = parseJsonData(parsed.data) || {};
          provider = payload.provider || provider;
          if (onStart) onStart(payload);
          continue;
        }

        if (parsed.event === "provider") {
          const payload = parseJsonData(parsed.data) || {};
          provider = payload.provider || provider;
          if (onProvider) onProvider(payload);
          continue;
        }

        if (parsed.event === "chunk") {
          const payload = parseJsonData(parsed.data);
          const text = payload && typeof payload.text === "string" ? payload.text : parsed.data;
          if (text) {
            chunkCount++;
            if (onChunk) onChunk(text);
          }
          continue;
        }

        if (parsed.event === "done") {
          const payload = parseJsonData(parsed.data) || {};
          provider = payload.provider || provider;
          sawDone = true;
          if (onDone) onDone(payload);
          break;
        }

        // Unknown event: ignore it (forward-compatible).
      }

      if (sawDone) break;
    }
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    if (err instanceof StreamError) throw err;
    throw new StreamError("The connection to the chatbot was interrupted. Please try again.");
  } finally {
    reader.cancel().catch(() => {});
  }

  if (!sawDone) {
    throw new StreamError("The chatbot stream ended unexpectedly. Please try again.");
  }

  return provider;
}