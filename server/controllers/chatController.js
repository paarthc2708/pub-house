"use strict";

const { generateReply } = require("../services/geminiService");

/**
 * POST /api/chat
 * Body: { message: string, history: Array }
 * Responds with { success: true, reply: string }
 */
async function chatController(req, res) {
  try {
    const { message, history = [] } = req.body;

    // Request validation.
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        error: "Message is required",
      });
    }

    const reply = await generateReply(message.trim(), history);

    return res.json({
      success: true,
      reply,
    });
  } catch (err) {
    console.error("Chat error:", err); // Log full error object
    console.error("Stack trace:", err.stack); // Log stack trace
    return res.status(500).json({
      success: false,
      error: "Sorry, something went wrong. Please try again later.",
      details: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
}

module.exports = { chatController };
