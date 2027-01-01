"use strict";

const { generateReplyStream } = require("../services/geminiService");

// Small helpers: never leak internal error details to the browser.
const sendSse = (res, event, data) => {
  res.write(`event: ${event}\ndata: ${data}\n\n`);
};

/**
 * POST /api/chat
 * Body: { message: string, history: Array }
 * Streams the response as Server-Sent Events (SSE).
 *
 * The Gemini service retries transient failures (429/5xx/network) before the
 * first chunk is produced, so the client never sees a half-finished stream
 * followed by an error. If the failure happens mid-stream, an error event is
 * emitted once and the stream closes with `res.end()`.
 */
async function chatController(req, res) {
  const client = req;
  let headersSent = false;
  let streamClosed = false;

  // If the browser disconnects, stop pulling from the generator so we do not
  // keep calling Gemini or writing to a dead socket.
  res.on("close", () => {
    if (!res.writableEnded) streamClosed = true;
  });

  try {
    const { message, history = [] } = req.body || {};

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        error: "Message is required",
      });
    }

    // Set up SSE headers
    res.status(200).set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no", // Disable buffering in Nginx/proxies
    });

    // Flush headers immediately
    if (res.flushHeaders) {
      res.flushHeaders();
    }
    headersSent = true;

    try {
      for await (const chunk of generateReplyStream(message.trim(), history)) {
        if (streamClosed) break;

        // Send the text chunk as an SSE event. Prefix every line of the chunk
        // with "data: " so multi-line chunks arrive as a single event.
        for (const line of String(chunk).split("\n")) {
          res.write(`data: ${line}\n`);
        }
        res.write("\n");
      }

      if (!streamClosed) {
        // Send completion event
        sendSse(res, "done", "{}");
      }
    } catch (err) {
      if (streamClosed || res.writableEnded) return;

      console.error("[Chat Streaming Error]", err);
      // Send a single error event and close cleanly. Message is generic so
      // stack traces / SDK payloads are not exposed to the client.
      sendSse(
        res,
        "error",
        JSON.stringify({ error: "The AI service could not complete this response. Please try again." })
      );
    } finally {
      if (!streamClosed) res.end();
      else if (!res.writableEnded) res.end();
    }
  } catch (err) {
    console.error("[Chat Controller Error]", err);
    // If we haven't started streaming, send JSON error
    if (headersSent && !streamClosed) {
      res.end();
      return;
    }
    if (streamClosed) return;
    res.status(500).json({
      success: false,
      error: "Sorry, something went wrong. Please try again later.",
    });
  }
}

module.exports = { chatController };