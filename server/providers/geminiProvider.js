"use strict";

const { GoogleGenAI } = require("@google/genai");
const { classifyError } = require("../services/errorClassifier");
const {
  retry: retryConfig,
} = require("../config/aiConfig");

/**
 * Google Gemini provider adapter.
 *
 * Implements the provider interface:
 *   async function* streamResponse({ systemPrompt, messages, signal })
 *
 * Yields:
 *   { type: "chunk", text: "..." }
 *
 * Throws classified errors with { provider, status, code, retryable, quotaExhausted, message }
 */

let ai = null;

const getClient = () => {
  if (!ai) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is not configured");
    }
    ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return ai;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(value) {
  if (!value) return null;
  const seconds = parseInt(String(value), 10);
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Stream a Gemini response.
 *
 * @param {Object} opts
 * @param {string} opts.systemPrompt
 * @param {Array<{role: string, text: string}>} opts.messages
 * @param {AbortSignal} [opts.signal]
 * @returns {AsyncGenerator<{type: 'chunk', text: string}>}
 */
async function* streamResponse({ systemPrompt, messages, signal }) {
  if (!process.env.GEMINI_API_KEY) {
    throw classifyError("gemini", {
      status: 401,
      message: "Gemini API key is not configured",
    });
  }

  try {
    const client = getClient();

    // Pre-check credentials/model availability with a lightweight request
    // before the user-visible stream begins.
    // NOTE: We rely on the first streamed chunk; if the API returns an error
    // before any chunk, the generator throws and the fallback manager handles it.
    const response = await client.models.generateContentStream({
      model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
      contents: messages,
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.7,
        maxOutputTokens: 2048,
      },
    });

    if (signal && signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    let chunks = 0;
    for await (const chunk of response) {
      if (signal && signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const text = chunk.text;
      if (text) {
        chunks++;
        yield { type: "chunk", text };
      }
    }

    if (chunks === 0) {
      throw classifyError("gemini", {
        status: 502,
        message: "Gemini returned an empty response",
      });
    }
  } catch (err) {
    // Don't re-wrap already-classified errors
    if (err.provider) throw err;
    if (err.name === "AbortError") throw err;

    // Map SDK-specific errors to a consistent structure.
    const classified = classifyError("gemini", err);
    throw classified;
  }
}

module.exports = { streamResponse };