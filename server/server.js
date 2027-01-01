"use strict";

const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

// Express-rate-limit v7 store computes the client IP from req.ip. Behind Vercel
// that is only accurate once the proxy hop is trusted (see server.js).
// Keep the same rules as before: 30 requests / minute / IP.
const chatRoutes = require("./routes/chatRoutes");

// Express-rate-limit v7 store computes the client IP from req.ip. Behind Vercel
// that is only accurate once the proxy hop is trusted (see server.js).
// Keep the same rules as before: 30 requests / minute / IP.
const chatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { success: false, error: "Too many requests. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

const app = express();
const PORT = process.env.PORT || 5000;

// Vercel runs behind a single proxy hop, so trust one forwarded hop for
// correct client IP resolution by express-rate-limit. Must be set before
// the rate-limit middleware. Do NOT set `true` (it would trust any header).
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
app.use(chatRateLimit);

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
  res.status(500).json({ success: false, error: "Internal server error" });
});

// app.listen(PORT, () => {
//   console.log(`Server running on port ${PORT}`);
// });

module.exports = app;