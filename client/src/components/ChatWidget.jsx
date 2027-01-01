import { useState, useRef, useEffect, useCallback } from "react";
import { MessageCircle, X, Send, Trash2 } from "lucide-react";
import ChatWindow from "./ChatWindow";
import ChatInput from "./ChatInput";
import { streamMessage } from "../services/chatApi";

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "ai",
  text: "Hey there! Welcome to Pub House! How can I help you today?",
};

export default function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [isTyping, setIsTyping] = useState(false);
  const [activeProvider, setActiveProvider] = useState(null);
  const abortControllerRef = useRef(null);

  const messagesEndRef = useRef(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  useEffect(() => {
    if (isOpen) scrollToBottom();
  }, [messages, isTyping, isOpen, scrollToBottom]);

  const handleSend = async (text) => {
    const trimmed = text.trim();
    if (!trimmed || isTyping) return;

    // 1. Add user message
    const userMsg = { id: Date.now(), role: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setIsTyping(true);

    // 2. Prepare history
    const history = messages.map((m) => ({ role: m.role, text: m.text }));

    // 3. Create placeholder for AI streaming response
    const aiMsgId = Date.now() + 1;
    const aiMsgPlaceholder = {
      id: aiMsgId,
      role: "ai",
      text: "",
      isStreaming: true
    };

    setMessages((prev) => [...prev, aiMsgPlaceholder]);

    // 4. Start streaming
    abortControllerRef.current = new AbortController();
    let fullText = "";

    try {
      await streamMessage(
        trimmed,
        history,
        (chunk) => {
          fullText += chunk;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === aiMsgId ? { ...msg, text: fullText } : msg
            )
          );
        },
        {
          signal: abortControllerRef.current.signal,
          onStart: (payload) => setActiveProvider(payload.provider || null),
          onProvider: (payload) => setActiveProvider(payload.provider || null),
          onDone: () => setIsTyping(false),
        }
      );
    } catch (err) {
      if (err.name === "AbortError") return;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === aiMsgId
            ? { ...msg, text: fullText + "\n\n(Error: " + err.message + ")", error: true }
            : msg
        )
      );
    } finally {
      setIsTyping(false);
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === aiMsgId ? { ...msg, isStreaming: false } : msg
        )
      );
      abortControllerRef.current = null;
    }
  };

  const clearConversation = () => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
    setMessages([WELCOME_MESSAGE]);
    setIsTyping(false);
  };

  return (
    <div className="chat-widget">
      {isOpen && (
        <div className="chat-window" role="dialog" aria-label="Chat with Pub House assistant">
          <header className="chat-header">
            <div className="chat-header-info">
              <span className="chat-avatar" aria-hidden="true">P</span>
              <div>
                <h2>Pub House Assistant</h2>
                <span className="chat-status">
                  <span className="status-dot" aria-hidden="true" />
                  Online
                </span>
              </div>
            </div>
            <div className="chat-header-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={clearConversation}
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setIsOpen(false)}
                title="Minimize chat"
                aria-label="Minimize chat"
              >
                <X size={20} />
              </button>
            </div>
          </header>

          <ChatWindow
            messages={messages}
            isTyping={isTyping && !messages.some(m => m.isStreaming)}
            messagesEndRef={messagesEndRef}
          />

          <ChatInput onSend={handleSend} disabled={isTyping} />
        </div>
      )}

      <button
        type="button"
        className="chat-toggle"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? "Close chat" : "Open chat"}
        aria-expanded={isOpen}
      >
        {isOpen ? <X size={24} /> : <MessageCircle size={24} />}
      </button>
    </div>
  );
}
