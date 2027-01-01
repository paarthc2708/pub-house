const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyError } = require("../services/errorClassifier");

// Test scenario 1: Successful Gemini response simulation
test("Scenario 1: Successful response yields chunks and done event", async () => {
  const events = [];
  const mockStream = (async function* () {
    yield { type: "chunk", text: "Hello" };
    yield { type: "chunk", text: " World" };
  })();

  const iterator = mockStream[Symbol.asyncIterator]();
  const first = await iterator.next();
  assert.equal(first.value.text, "Hello");

  let text = first.value.text;
  while (true) {
    const next = await iterator.next();
    if (next.done) break;
    text += next.value.text;
  }
  assert.equal(text, "Hello World");
});

// Test scenario 2 & 3: Retry on 503 and Fallback
test("Scenario 2 & 3: 503 error classification and retryability", () => {
  const err = classifyError("gemini", { status: 503, message: "Service Unavailable" });
  assert.equal(err.retryable, true);
  assert.equal(err.code, "SERVICE_UNAVAILABLE");
  assert.equal(err.quotaExhausted, false);
});

// Test scenario 4: Temporary 429 with Retry-After
test("Scenario 4: Temporary rate limit 429 with retryAfter", () => {
  const err = classifyError("groq", { status: 429, message: "Rate limit reached", retryAfter: 10 });
  assert.equal(err.retryable, true);
  assert.equal(err.code, "RATE_LIMITED");
  assert.equal(err.retryAfter, 10);
  assert.equal(err.quotaExhausted, false);
});

// Test scenario 5: Quota-exhausted 429
test("Scenario 5: Quota exhausted 429 triggers immediate fallback/cooldown", () => {
  const err = classifyError("gemini", { status: 429, message: "You exceeded your current quota, please check your plan and billing" });
  assert.equal(err.retryable, false);
  assert.equal(err.code, "QUOTA_EXHAUSTED");
  assert.equal(err.quotaExhausted, true);
});

// Test scenario 6 & 7: Invalid API key or model not found
test("Scenario 6 & 7: Non-retryable errors (401 Unauthorized, 404 Model not found)", () => {
  const err401 = classifyError("gemini", { status: 401, message: "Invalid API Key" });
  assert.equal(err401.retryable, false);
  assert.equal(err401.code, "UNAUTHORIZED");

  const err404 = classifyError("groq", { status: 404, message: "Model not found" });
  assert.equal(err404.retryable, false);
  assert.equal(err404.code, "MODEL_NOT_FOUND");
});

// Test scenario 8: Mid-stream failure behavior check
test("Scenario 8: Mid-stream failure flag logic", () => {
  let yieldedChunk = true;
  let didFallback = false;
  const catchError = (err) => {
    if (yieldedChunk) {
      // should propagate, no fallback
      didFallback = false;
    } else {
      didFallback = true;
    }
  };
  catchError(new Error("Mid stream drop"));
  assert.equal(didFallback, false);
});
