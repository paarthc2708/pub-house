"use strict";

/**
 * Mock providers for tests. Each mock implements the same async-generator
 * interface the real providers expose: it yields { type: "chunk", text }
 * events and throws classified errors.
 */

function makeStream(chunks, opts = {}) {
  return async function* () {
    if (opts.failBeforeFirst) {
      throw opts.failBeforeFirst;
    }
    for (const text of chunks) {
      yield { type: "chunk", text };
      if (opts.failAfterN === chunks.length - 1 && opts.failAfterChunk) {
        throw opts.failAfterChunk;
      }
    }
    if (opts.failAtEnd) {
      throw opts.failAtEnd;
    }
  };
}

module.exports = { makeStream };