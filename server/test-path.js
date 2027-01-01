const path = require("path");
const fs = require("fs");

const paths = [
  path.join(process.cwd(), "knowledge", "BUSINESS_KNOWLEDGE.md"),
  path.join(process.cwd(), "..", "knowledge", "BUSINESS_KNOWLEDGE.md"),
  path.join(__dirname, "..", "knowledge", "BUSINESS_KNOWLEDGE.md"),
  path.join(__dirname, "..", "..", "knowledge", "BUSINESS_KNOWLEDGE.md"),
];

console.log("CWD:", process.cwd());
console.log("__dirname:", __dirname);

paths.forEach(p => {
  console.log(`Checking: ${p} -> ${fs.existsSync(p) ? "EXISTS" : "MISSING"}`);
});
