"use strict";

const { generateReplyStream } = require("../services/geminiService");

/**
 * POST /api/chat
 * Body: { message: string, history: Array }
 * Responds with Server-Sent Events (SSE) using structured event protocol:
 *
 *   event: start
 *   data: {"type":"start","provider":"gemini","model":"..."}
 *
 *   event: chunk
 *   data: {"type":"chunk","text":"..."}
 *
 *   event: provider
 *   data: {"type":"provider","provider":"groq"}
 *
 *   event: done
 *   data: {"type":"done","provider":"gemini"}
 *
 *   event: error
 *   data: {"type":"error","message":"..."}
 */
async function chatController(req, res) {
  let headersSent = false;
  let streamClosed = false;
  let chunksSent = 0;
  let totalChars = 0;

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

    res.status(200).set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });

    if (res.flushHeaders) res.flushHeaders();
    headersSent = true;

    const writeEvent = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      for await (const event of generateReplyStream(message.trim(), history)) {
        if (streamClosed) break;

        switch (event.type) {
          case "start":
            writeEvent("start", {
              type: "start",
              provider: event.provider,
              model: event.model,
            });
            break;

          case "provider":
            writeEvent("provider", {
              type: "provider",
              provider: event.provider,
            });
            break;

          case "chunk":
            chunksSent++;
            totalChars += event.text.length;
            writeEvent("chunk", {
              type: "chunk",
              text: event.text,
            });
            break;

          case "done":
            writeEvent("done", {
              type: "done",
              provider: event.provider,
            });
            console.log(
              `[Chat Streaming] Completed. provider=${event.provider} chunks=${chunksSent} chars=${totalChars}`
            );
            break;

          default:
            break;
        }
      }
    } catch (err) {
      if (streamClosed || res.writableEnded) {
        console.log(
          `[Chat Streaming] Client disconnected. chunks=${chunksSent} chars=${totalChars}`
        );
        return;
      }

      const friendlyMessage =
        err.message && !err.provider
          ? "Sorry, something went wrong while generating the response. Please try again."
          : err.message || "Sorry, something went wrong while generating the response. Please try again.";

      console.error("[Chat Streaming Error]", {
        provider: err.provider,
        code: err.code,
        status: err.status,
        message: err._rawMessage || err.message,
      });

      writeEvent("error", {
        type: "error",
        message: friendlyMessage,
      });

      console.log(
        `[Chat Streaming] Ended with error. chunks=${chunksSent} chars=${totalChars}`
      );
    } finally {
      if (!res.writableEnded) res.end();
    }
  } catch (err) {
    console.error("[Chat Controller Error]", err);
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