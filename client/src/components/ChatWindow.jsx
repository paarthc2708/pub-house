export default function ChatWindow({ messages, isTyping, messagesEndRef }) {
  return (
    <div className="chat-messages" role="log" aria-live="polite">
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`chat-message ${msg.role}`}
          aria-label={msg.role === "user" ? "You" : "Pub House Assistant"}
        >
          {msg.role === "ai" && (
            <span className="message-avatar" aria-hidden="true">P</span>
          )}
          <div className="message-content">
            {msg.error ? (
              <div className="chat-error">{msg.text}</div>
            ) : (
              <div className="message-text">
                {msg.text.split("\n").map((line, i) => (
                  <p key={i}>{line || <br />}</p>
                ))}
                {msg.isStreaming && <span className="streaming-cursor">▋</span>}
              </div>
            )}
          </div>
        </div>
      ))}

      {isTyping && (
        <div className="chat-message ai" aria-label="Assistant is typing">
          <span className="message-avatar" aria-hidden="true">P</span>
          <div className="message-content">
            <div className="typing-indicator" aria-label="Assistant is typing">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
}
