"use strict";

const { orderedProviders } = require("../config/aiConfig");
const { generateRequestId } = require("../utils/requestId");
const { classifyError } = require("../services/errorClassifier");

const geminiProvider = require("../providers/geminiProvider");
const groqProvider = require("../providers/groqProvider");
const openrouterProvider = require("../providers/openrouterProvider");

const PROVIDERS = {
  gemini: geminiProvider,
  groq: groqProvider,
  openrouter: openrouterProvider,
};

// In-memory cooldown store: Map<providerName, cooldownUntilTimestamp>
const cooldowns = new Map();

// Simple concurrency limiter for Gemini
let activeGeminiRequests = 0;
const MAX_CONCURRENT_GEMINI = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isInCooldown(providerName) {
  const until = cooldowns.get(providerName);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldowns.delete(providerName);
    return false;
  }
  return true;
}

function setCooldown(providerName, durationMs) {
  cooldowns.set(providerName, Date.now() + durationMs);
}

/**
 * Attempts to stream a response from a single provider with retries.
 *
 * Returns an async generator that yields chunks.
 * Throws a classified error if all retries are exhausted.
 *
 * @param {string} providerName
 * @param {string} systemPrompt
 * @param {Array} messages
 * @param {AbortSignal} signal
 * @param {Object} retryConfig
 * @returns {AsyncGenerator<{type: 'chunk', text: string}>}
 */
async function* attemptProvider(providerName, systemPrompt, messages, signal, retryConfig) {
  const provider = PROVIDERS[providerName];
  if (!provider) {
    throw new Error(`Unknown provider: ${providerName}`);
  }

  // Concurrency limit for Gemini
  if (providerName === "gemini") {
    if (activeGeminiRequests >= MAX_CONCURRENT_GEMINI) {
      throw classifyError("gemini", {
        status: 503,
        message: "Too many concurrent Gemini requests",
      });
    }
    activeGeminiRequests++;
  }

  try {
    let lastError = null;
    const maxRetries = retryConfig.maxRetries;
    let yieldedChunk = false;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal && signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      try {
        const stream = provider.streamResponse({
          systemPrompt,
          messages,
          signal,
        });

        // We need to consume the first chunk before yielding to ensure
        // the provider actually succeeded (not a pre-stream error).
        // However, the spec says "Before the first text chunk: Retry and fallback allowed.
        // After the first text chunk: Never restart."
        // So we yield the first chunk and then continue yielding the rest.
        // If an error occurs before the first chunk, we retry/fallback.
        // If an error occurs after the first chunk, we propagate it (no fallback).

        // Consume the async iterator manually
        const iterator = stream[Symbol.asyncIterator]();
        const first = await iterator.next();

        if (first.done) {
          // Empty stream — treat as failure
          throw classifyError(providerName, {
            status: 502,
            message: `${providerName} returned an empty response`,
          });
        }

        // First chunk succeeded — yield it
        yield first.value;
        yieldedChunk = true;

        // Yield remaining chunks; if an error occurs here, propagate it
        // (no retry, no fallback)
        while (true) {
          const next = await iterator.next();
          if (next.done) break;
          yield next.value;
        }

        // Success — clear cooldown if any
        cooldowns.delete(providerName);
        return; // exit generator
      } catch (err) {
        if (err.name === "AbortError") throw err;

        // If we already yielded a chunk, this is a mid-stream failure.
        // We cannot retry or fallback. Propagate immediately.
        if (yieldedChunk) throw lastError || classifyError(providerName, err);

        // Track the classified error for this attempt.
        lastError = err.provider ? err : classifyError(providerName, err);

        // If not retryable, break immediately
        if (!lastError.retryable) {
          break;
        }

        // If quota exhausted, set cooldown and break
        if (lastError.quotaExhausted) {
          setCooldown(providerName, retryConfig.cooldownMs || 60000);
          break;
        }

        // If we've exhausted retries, break
        if (attempt >= maxRetries) {
          break;
        }

        // Exponential backoff with jitter
        const delay = Math.min(
          retryConfig.baseDelayMs * Math.pow(2, attempt) + Math.random() * 200,
          retryConfig.maxDelayMs
        );

        // Respect Retry-After if provided
        let waitMs = delay;
        if (lastError.retryAfter) {
          const retryAfterMs = lastError.retryAfter * 1000;
          if (retryAfterMs > delay && retryAfterMs < retryConfig.maxDelayMs * 2) {
            waitMs = retryAfterMs;
          }
        }

        console.log(
          `[AI Manager] ${providerName} attempt ${attempt + 1} failed (${lastError.code}). Retrying in ${Math.round(waitMs)}ms...`
        );

        await sleep(waitMs);
      }
    }

    // All retries exhausted — throw the last error
    if (lastError) {
      if (lastError.quotaExhausted) {
        setCooldown(providerName, retryConfig.cooldownMs || 60000);
      }
      throw lastError;
    }

    throw classifyError(providerName, {
      status: 500,
      message: "Unknown provider failure",
    });
  } finally {
    if (providerName === "gemini") {
      activeGeminiRequests = Math.max(0, activeGeminiRequests - 1);
    }
  }
}

/**
 * Main entry point: streams a response using the fallback chain.
 *
 * Yields chunks from the first successful provider.
 * If a provider fails before yielding any chunk, moves to the next.
 * If a provider fails after yielding chunks, propagates the error (no fallback).
 *
 * Yields diagnostic events:
 *   { type: "start", provider: "gemini", model: "..." }
 *   { type: "provider", provider: "groq" }  (when fallback occurs)
 *   { type: "chunk", text: "..." }
 *   { type: "done", provider: "gemini" }
 *
 * @param {Object} opts
 * @param {string} opts.systemPrompt
 * @param {Array<{role: string, text: string}>} opts.messages
 * @param {AbortSignal} [opts.signal]
 * @param {Object} [opts.diagnostics] - Mutable object for diagnostics capture
 * @returns {AsyncGenerator}
 */
async function* streamWithFallback({ systemPrompt, messages, signal, diagnostics }) {
  const requestId = generateRequestId();
  const startTime = Date.now();
  let firstChunkTime = null;
  let totalChunks = 0;
  let totalChars = 0;
  let providerUsed = null;
  let fallbackReason = null;

  const { retry, cooldown } = require("../config/aiConfig");

  const cooldownMs = cooldown.durationMs;
  const retryConfig = {
    maxRetries: retry.maxRetries,
    baseDelayMs: retry.baseDelayMs,
    maxDelayMs: retry.maxDelayMs,
    cooldownMs,
  };

  const eligibleProviders = orderedProviders.filter(
    (p) => !isInCooldown(p.name)
  );

  if (eligibleProviders.length === 0) {
    throw classifyError("manager", {
      status: 503,
      message: "All AI providers are temporarily unavailable. Please try again later.",
    });
  }

  let lastError = null;

  for (let i = 0; i < eligibleProviders.length; i++) {
    const providerConfig = eligibleProviders[i];
    const providerName = providerConfig.name;
    const model = providerConfig.model;

    if (i > 0) {
      // Fallback: emit provider event
      yield { type: "provider", provider: providerName };
      console.log(
        `[AI Manager] Falling back to ${providerName} (reason: ${fallbackReason})`
      );
    } else {
      yield { type: "start", provider: providerName, model };
    }

    let chunksYielded = false;

    try {
      const gen = attemptProvider(
        providerName,
        systemPrompt,
        messages,
        signal,
        retryConfig
      );

      for await (const chunk of gen) {
        if (!firstChunkTime) {
          firstChunkTime = Date.now();
        }
        if (!chunksYielded) {
          chunksYielded = true;
          providerUsed = providerName;
        }
        totalChunks++;
        totalChars += chunk.text.length;
        yield chunk;
      }

      // Success
      const duration = Date.now() - startTime;
      console.log(
        `[AI Manager] Request ${requestId} completed via ${providerName}. ` +
          `chunks=${totalChunks} chars=${totalChars} ` +
          `ttfc=${firstChunkTime ? firstChunkTime - startTime : 0}ms ` +
          `total=${duration}ms`
      );

      if (diagnostics) {
        diagnostics.requestId = requestId;
        diagnostics.provider = providerName;
        diagnostics.model = model;
        diagnostics.totalChunks = totalChunks;
        diagnostics.totalChars = totalChars;
        diagnostics.timeToFirstChunk = firstChunkTime ? firstChunkTime - startTime : 0;
        diagnostics.totalDuration = duration;
        diagnostics.completionStatus = "success";
      }

      yield { type: "done", provider: providerName };
      return;
    } catch (err) {
      if (err.name === "AbortError") throw err;

      const classified = err.provider ? err : classifyError(providerName, err);
      lastError = classified;

      console.error(
        `[AI Manager] Request ${requestId} provider ${providerName} failed: ` +
          `${classified.code} (${classified.status})`
      );

      // If chunks were already yielded, this is a mid-stream failure.
      // Do NOT fallback. Propagate the error.
      if (chunksYielded) {
        console.error(
          `[AI Manager] Mid-stream failure on ${providerName}. No fallback.`
        );

        if (diagnostics) {
          diagnostics.requestId = requestId;
          diagnostics.provider = providerName;
          diagnostics.model = model;
          diagnostics.totalChunks = totalChunks;
          diagnostics.totalChars = totalChars;
          diagnostics.completionStatus = "mid_stream_failure";
          diagnostics.errorCode = classified.code;
        }

        throw classified;
      }

      // No chunks yielded — fallback is allowed
      fallbackReason = classified.code;
      if (classified.quotaExhausted) {
        setCooldown(providerName, cooldownMs);
      }

      // If this is the last provider, throw
      if (i === eligibleProviders.length - 1) {
        throw classified;
      }
    }
  }

  // Should not reach here, but just in case
  throw lastError || classifyError("manager", {
    status: 503,
    message: "All AI providers failed.",
  });
}

module.exports = { streamWithFallback, attemptProvider };