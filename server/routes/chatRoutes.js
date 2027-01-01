"use strict";

const express = require("express");
const { chatController } = require("../controllers/chatController");

const router = express.Router();

// Health check for the chat route.
router.get("/", (req, res) => {
  res.json({ success: true, message: "Chat API is running" });
});

router.post("/", chatController);

module.exports = router;
