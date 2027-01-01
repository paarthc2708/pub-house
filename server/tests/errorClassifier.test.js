const test = require("node:test");
const assert = require("node:assert/strict");

const { classifyError, friendlyMessageFor } = require("../services/errorClassifier");

test("classifyError maps 429 quota-exhausted to QUOTA_EXHAUSTED non-retryable", () => {
  const err = classifyError("gemini", { status: 429, message: "You exceeded your current quota" });
  assert.equal(err.code, "QUOTA_EXHAUSTED");
  assert.equal(err.retryable, false);
  assert.equal(err.quotaExhausted, true);
  assert.equal(err.provider, "gemini");
  assert.equal(err.status, 429);
});

test("classifyError maps temporary 429 to RATE_LIMITED retryable", () => {
  const err = classifyError("groq", { status: 429, message: "Rate limit exceeded, retry in 2s" });
  assert.equal(err.code, "RATE_LIMITED");
  assert.equal(err.retryable, true);
  assert.equal(err.quotaExhausted, false);
});

test("classifyError maps 503 to SERVICE_UNAVAILABLE retryable", () => {
  const err = classifyError("openrouter", { status: 503, message: "Service unavailable" });
  assert.equal(err.code, "SERVICE_UNAVAILABLE");
  assert.equal(err.retryable, true);
});

test("classifyError maps 401 to UNAUTHORIZED non-retryable", () => {
  const err = classifyError("gemini", { status: 401, message: "Invalid API key" });
  assert.equal(err.code, "UNAUTHORIZED");
  assert.equal(err.retryable, false);
});

test("classifyError maps 404 to MODEL_NOT_FOUND non-retryable", () => {
  const err = classifyError("groq", { status: 404, message: "Model not found" });
  assert.equal(err.code, "MODEL_NOT_FOUND");
  assert.equal(err.retryable, false);
});

test("classifyError maps 400 to BAD_REQUEST non-retryable", () => {
  const err = classifyError("gemini", { status: 400, message: "Bad request" });
  assert.equal(err.code, "BAD_REQUEST");
  assert.equal(err.retryable, false);
});

test("classifyError captures Retry-After header", () => {
  const err = classifyError("gemini", { status: 429, message: "rate limit", retryAfter: 5 });
  assert.equal(err.retryAfter, 5);
});

test("friendlyMessageFor returns friendly text for known codes", () => {
  assert.match(friendlyMessageFor("QUOTA_EXHAUSTED"), /quota/i);
  assert.match(friendlyMessageFor("SERVICE_UNAVAILABLE"), /temporarily/i);
});

test("friendlyMessageFor falls back for unknown code", () => {
  const msg = friendlyMessageFor("SOME_UNKNOWN_CODE");
  assert.equal(typeof msg, "string");
  assert.ok(msg.length > 0);
});
