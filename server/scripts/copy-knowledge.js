const fs = require("fs");
const path = require("path");

// Copy the shared knowledge file into the server service directory so that
// Vercel's monorepo/server-root isolation includes it in the deployed function.
const source = path.join(__dirname, "..", "..", "knowledge", "BUSINESS_KNOWLEDGE.md");
const destDir = path.join(__dirname, "..", "knowledge");
const dest = path.join(destDir, "BUSINESS_KNOWLEDGE.md");

try {
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(source, dest);
  console.log(`Knowledge file copied to ${dest}`);
} catch (err) {
  console.error(`Failed to copy knowledge file: ${err.message}`);
  process.exit(1);
}
