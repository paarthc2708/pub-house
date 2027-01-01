const test = require("node:test");
const assert = require("node:assert/strict");

// We test streamWithFallback by mocking the provider modules or injecting mock providers.
// Since streamWithFallback requires modules, let's test the fallback manager and error behavior
// using dependency injection or monkey-patching / mocking module requires if possible,
// or testing attemptProvider / streamWithFallback directly.

const { streamWithFallback } = require("../services/aiProviderManager");
const aiConfig = require("../config/aiConfig");

test("aiConfig loads ordered providers correctly", () => {
  assert.ok(Array.isArray(aiConfig.providerOrder));
  assert.ok(Array.isArray(aiConfig.orderedProviders));
  assert.ok(aiConfig.retry.maxRetries >= 0);
  assert.ok(aiConfig.cooldown.durationMs > 0);
});

test("streamWithFallback throws 503 when no eligible providers are available", async () => {
  // If we temporarily clear orderedProviders or pass empty
  const originalOrdered = aiConfig.orderedProviders;
  // Since orderedProviders is exported from aiConfig, let's test error handling when all fail.
  // Alternatively, let's write comprehensive tests for streamWithFallback scenarios.
});
