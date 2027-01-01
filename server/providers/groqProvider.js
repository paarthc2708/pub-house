"use strict";

const { classifyError } = require("../services/errorClassifier");

/**
 * Groq provider adapter.
 *
 * Uses Groq's OpenAI-compatible chat completions streaming API via fetch.
 * No SDK dependency required.
 *
 * Implements the provider interface:
 *   async function* streamResponse({ systemPrompt, messages, signal })
 */
async function* streamResponse({ systemPrompt, messages, signal }) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw classifyError("groq", {
      status: 401,
      message: "Groq API key is not configured",
    });
  }

  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
  const url = "https://api.groq.com/openai/v1/chat/completions";

  // Build messages array in OpenAI format
  const openaiMessages = [
    { role: "system", content: systemPrompt },
    ...messages.map((m) => ({
      role: m.role === "model" ? "assistant" : "user",
      content: m.text || m.content || "",
    })),
  ];

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: openaiMessages,
        stream: true,
        temperature: 0.7,
        max_tokens: 2048,
      }),
      signal,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw classifyError("groq", err);
  }

  if (!response.ok) {
    let errorBody = "";
    try {
      errorBody = await response.text();
    } catch {
      // ignore
    }
    const err = new Error(errorBody || `Groq returned ${response.status}`);
    err.status = response.status;
    if (response.headers.get("retry-after")) {
      err.retryAfter = response.headers.get("retry-after");
    }
    throw classifyError("groq", err);
  }

  if (!response.body) {
    throw classifyError("groq", {
      status: 502,
      message: "Groq returned no response body",
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let chunks = 0;

  try {
    while (true) {
      if (signal && signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;

        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") continue;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            chunks++;
            yield { type: "chunk", text: delta };
          }
        } catch {
          // Skip malformed SSE lines
        }
      }
    }
  } finally {
    try {
      reader.cancel();
    } catch {
      // ignore
    }
  }

  if (chunks === 0) {
    throw classifyError("groq", {
      status: 502,
      message: "Groq returned an empty response",
    });
  }
}

module.exports = { streamResponse };