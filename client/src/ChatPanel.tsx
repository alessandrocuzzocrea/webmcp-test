import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { sendChat } from './api';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export default function ChatPanel() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, sending, error]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setError(null);
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', text };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setDraft('');
    setSending(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { reply } = await sendChat(
        nextMessages.map((m) => ({ role: m.role, content: m.text })),
        controller.signal,
      );
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', text: reply }]);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSending(false);
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <aside className="chat" aria-label="AI assistant chat">
      <header className="chat-header">
        <h2>AI Assistant</h2>
        {sending && <span className="chat-status">Thinking…</span>}
      </header>

      <div className="chat-messages" ref={listRef}>
        {messages.length === 0 && !sending ? (
          <p className="chat-empty">No messages yet.</p>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={`chat-message ${message.role}`}>
              {message.text}
            </div>
          ))
        )}
        {sending && <div className="chat-message assistant chat-thinking">Thinking…</div>}
      </div>

      {error && (
        <p role="alert" className="chat-error">
          {error}
        </p>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <textarea
          aria-label="Chat message"
          placeholder="Message the assistant…"
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" disabled={sending}>
          Send
        </button>
      </form>
    </aside>
  );
}
