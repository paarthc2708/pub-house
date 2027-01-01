const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

/**
 * Sends a message to the chatbot backend.
 * @param {string} message - The user's message.
 * @param {Array<{role: string, text: string}>} history - Conversation history.
 * @returns {Promise<string>} The assistant's reply.
 */
export async function sendMessage(message, history) {
  const response = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data || !data.success) {
    throw new Error(data?.error || "Failed to reach the chatbot. Please try again.");
  }

  return data.reply;
}
