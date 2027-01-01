// Server entry point for the Pub House chatbot backend.
// Loads environment variables, configures CORS and rate limiting,
// and mounts the /api/chat route.
const path = require("path");
// Load .env from the project root (one level up from server/) so the backend
// picks up the GEMINI_API_KEY. Fall back to server/.env if present.
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const chatRoutes = require("./routes/chatRoutes");

const app = express();
const PORT = process.env.PORT || 5001;

// Trust the Vercel/Reverse Proxy single hop so express-rate-limit
// sees the real client IP from X-Forwarded-For.
app.set("trust proxy", 1);

// Parse JSON bodies with a size limit.
app.use(express.json({ limit: "100kb" }));

// CORS: allow the frontend origin. Defaults to allowing all origins
// during development; set ALLOWED_ORIGIN in .env to restrict.
app.use(
  cors({
    origin: process.env.ALLOWED_ORIGIN || "*",
    methods: ["POST", "GET"],
    allowedHeaders: ["Content-Type"],
  })
);

// Global rate limiter: 30 requests per minute per IP to protect the Gemini API.
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    message: { success: false, error: "Too many requests. Please try again later." },
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// Health check.
app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "Server is running" });
});

// Chat routes.
app.use("/api/chat", chatRoutes);

// 404 handler.
app.use((req, res) => {
  res.status(404).json({ success: false, error: "Route not found" });
});

// Error handler.
app.use((err, req, res, next) => {
  console.error(err);
  res
    .status(500)
    .json({ success: false, error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;