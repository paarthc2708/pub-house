"use strict";

/**
 * Centralized error classification for AI provider errors.
 *
 * Maps raw provider errors (HTTP status codes, messages, network errors)
 * to a consistent structure used by the fallback manager.
 *
 * Output structure:
 * {
 *   provider: string,
 *   status: number,
 *   code: string,              // SERVICE_UNAVAILABLE | QUOTA_EXHAUSTED | RATE_LIMITED | ...
 *   retryable: boolean,
 *   quotaExhausted: boolean,
 *   message: string,           // Friendly, safe message for frontend
 *   retryAfter: number|null    // Seconds to wait before retry (from Retry-After header)
 * }
 */

const FRIENDLY_MESSAGES = {
  SERVICE_UNAVAILABLE: "The AI service is temporarily busy. Please try again.",
  QUOTA_EXHAUSTED: "The AI service quota has been reached. Trying another provider.",
  RATE_LIMITED: "The AI service is rate-limited. Trying another provider.",
  UNAUTHORIZED: "AI provider credentials are invalid. Please contact support.",
  MODEL_NOT_FOUND: "The requested AI model is unavailable. Trying another provider.",
  BAD_REQUEST: "The request could not be processed. Please try again.",
  NETWORK_ERROR: "A network error occurred. Trying another provider.",
  UNKNOWN: "An unexpected error occurred. Please try again later.",
};

function classifyError(provider, err) {
  const status =
    err.status ||
    err.statusCode ||
    (err.cause && err.cause.status) ||
    (err.response && err.response.status) ||
    500;

  const rawMessage = err.message || err.error || String(err);
  const retryAfter =
    err.retryAfter ||
    (err.headers && err.headers["retry-after"]) ||
    (err.response && err.response.headers && err.response.headers["retry-after"]) ||
    null;

  let code;
  let retryable;
  let quotaExhausted = false;

  if (status === 429) {
    const lowerMsg = String(rawMessage).toLowerCase();
    if (
      lowerMsg.includes("quota") ||
      lowerMsg.includes("exhausted") ||
      lowerMsg.includes("resource has been exhausted") ||
      lowerMsg.includes("billing")
    ) {
      code = "QUOTA_EXHAUSTED";
      retryable = false;
      quotaExhausted = true;
    } else {
      code = "RATE_LIMITED";
      retryable = true;
      quotaExhausted = false;
    }
  } else if (status === 503 || status === 500 || status === 502 || status === 504) {
    code = "SERVICE_UNAVAILABLE";
    retryable = true;
    quotaExhausted = false;
  } else if (status === 401 || status === 403) {
    code = "UNAUTHORIZED";
    retryable = false;
    quotaExhausted = false;
  } else if (status === 404) {
    code = "MODEL_NOT_FOUND";
    retryable = false;
    quotaExhausted = false;
  } else if (status === 400) {
    code = "BAD_REQUEST";
    retryable = false;
    quotaExhausted = false;
  } else {
    // Network errors (ECONNRESET, ETIMEDOUT, fetch failed, etc.) and unknown
    code = "NETWORK_ERROR";
    retryable = true;
    quotaExhausted = false;
  }

  const friendlyMessage =
    FRIENDLY_MESSAGES[code] || FRIENDLY_MESSAGES.UNKNOWN;

  return {
    provider,
    status,
    code,
    retryable,
    quotaExhausted,
    message: friendlyMessage,
    retryAfter: retryAfter ? parseInt(String(retryAfter), 10) || null : null,
    _rawMessage: rawMessage, // internal only, never sent to frontend
  };
}

function friendlyMessageFor(code) {
  return FRIENDLY_MESSAGES[code] || FRIENDLY_MESSAGES.UNKNOWN;
}

module.exports = { classifyError, friendlyMessageFor };