"use strict";

const { randomUUID } = require("crypto");

/**
 * Generates a request ID for diagnostics.
 * @returns {string} A unique request ID.
 */
function generateRequestId() {
  return randomUUID();
}

module.exports = { generateRequestId };