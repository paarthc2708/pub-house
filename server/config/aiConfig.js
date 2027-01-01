"use strict";

// Centralized AI configuration.
// Provider order, models, retry limits, cooldowns, and timeouts
// are all driven by environment variables with sensible defaults.

const providerOrder = (process.env.AI_PROVIDER_ORDER || "gemini,groq,openrouter")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const providers = [
  {
    name: "gemini",
    enabled: !!process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  },
  {
    name: "groq",
    enabled: !!process.env.GROQ_API_KEY,
    model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
  },
  {
    name: "openrouter",
    enabled: !!process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
  },
];

// Only include providers that are both enabled and in the configured order
const orderedProviders = providerOrder
  .map((name) => providers.find((p) => p.name === name))
  .filter((p) => p && p.enabled);

module.exports = {
  providerOrder,
  providers,
  orderedProviders,
  retry: {
    maxRetries: parseInt(process.env.AI_MAX_RETRIES || "2", 10),
    baseDelayMs: parseInt(process.env.AI_BASE_DELAY_MS || "500", 10),
    maxDelayMs: parseInt(process.env.AI_MAX_DELAY_MS || "4000", 10),
  },
  cooldown: {
    durationMs: parseInt(process.env.AI_COOLDOWN_MS || "60000", 10),
  },
  timeout: {
    requestMs: parseInt(process.env.AI_REQUEST_TIMEOUT_MS || "30000", 10),
  },
};