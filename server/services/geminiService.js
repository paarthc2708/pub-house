"use strict";

const { streamWithFallback } = require("../services/aiProviderManager");
const { buildSystemPrompt, getKnowledgeBase } = require("../services/promptBuilder");

/**
 * Public entry point used by chatController.
 * Streams a response using the multi-provider fallback chain.
 */
async function* generateReplyStream(userMessage, history = [], signal) {
  const knowledgeBase = getKnowledgeBase();
  if (!knowledgeBase) {
    throw new Error("Business knowledge base could not be loaded. Please try again later.");
  }

  const systemPrompt = buildSystemPrompt(knowledgeBase);

  const messages = [
    ...history.map((m) => ({
      role: m.role === "model" ? "model" : "user",
      text: m.text || m.parts?.map?.((p) => p.text).join("") || "",
    })),
    { role: "user", text: userMessage },
  ];

  const diagnostics = {};

  try {
    for await (const event of streamWithFallback({
      systemPrompt,
      messages,
      signal,
      diagnostics,
    })) {
      yield event;
    }
  } catch (err) {
    // Re-throw classified errors so the controller can handle them
    if (err.provider) throw err;
    throw err;
  }
}

module.exports = { generateReplyStream };