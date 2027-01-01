"use strict";

const { generateReplyStream } = require("../services/geminiService");

/**
 * POST /api/chat
 * Body: { message: string, history: Array }
 * Streams the response as Server-Sent Events (SSE).
 */
async function chatController(req, res) {
  try {
    const { message, history = [] } = req.body;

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

    let firstChunk = true;

    try {
      for await (const chunk of generateReplyStream(message.trim(), history)) {
        // Send the text chunk as an SSE event. Prefix every line of the chunk
        // with "data: " so multi-line chunks arrive as a single event.
        for (const line of String(chunk).split("\n")) {
          res.write(`data: ${line}\n`);
        }
        res.write("\n");
        firstChunk = false;
      }

      // Send completion event
      res.write(`event: done\ndata: {}\n\n`);
    } catch (err) {
      console.error("[Chat Streaming Error]", err);
      // Send error event if we haven't finished
      if (res.writableEnded) return;
      res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
    } finally {
      // End the stream
      res.end();
    }
  } catch (err) {
    console.error("[Chat Controller Error]", err);
    // If we haven't started streaming, send JSON error
    if (res.headersSent) {
      res.end();
    } else {
      res.status(500).json({
        success: false,
        error: "Sorry, something went wrong. Please try again later.",
      });
    }
  }
}

module.exports = { chatController };
