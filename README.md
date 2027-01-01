# Pub House — AI Website FAQ Chatbot

A lightweight AI-powered chatbot widget for the Pub House business website. It acts as a virtual business assistant, answering visitors' questions about the pub, menu, pricing, timings, reservations, events and policies.

## Tech Stack

- **Frontend:** React.js + Vite, CSS, Lucide React
- **Backend:** Node.js + Express.js
- **AI:** Google Gemini API (`@google/genai`)
- **Knowledge source:** `knowledge/BUSINESS_KNOWLEDGE.md` (read dynamically by the backend)

## Project Structure

```
website-chatbot/
├── client/         # React + Vite frontend
├── server/         # Express.js backend
├── knowledge/      # Business knowledge Markdown file
├── .env.example
└── README.md
```

## Setup

1. Clone / open the project.

2. Install backend dependencies:
   ```bash
   cd server
   npm install
   ```

3. Install frontend dependencies:
   ```bash
   cd client
   npm install
   ```

4. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Then open `.env` and set `GEMINI_API_KEY` (and optionally `PORT`, `ALLOWED_ORIGIN`).

## Running

Backend:
```bash
cd server
npm start
```
The API runs on `http://localhost:5000` (health check: `GET /api/health`).

Frontend:
```bash
cd client
npm run dev
```
The frontend runs on `http://localhost:5173` and proxies `/api` to the backend.

## API

`POST /api/chat`

Request body:
```json
{ "message": "What products do you offer?", "history": [] }
```

Response:
```json
{ "success": true, "reply": "We offer..." }
```

## Knowledge Base

Business information lives in `knowledge/BUSINESS_KNOWLEDGE.md`. Update this file to change the chatbot's knowledge — no code changes needed. The backend reads it at startup.

## Notes

- The Gemini API key is never exposed to the frontend.
- Rate limiting is applied globally (30 requests/minute/IP).
- The chatbot is instructed to use only the knowledge base as its source of truth and to avoid hallucinating business details.
