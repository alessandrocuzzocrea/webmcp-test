import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { runAgentTurn } from './agent';
import type { ChatTurn } from './api';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export default function ChatPanel() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<ChatTurn[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const sending = status !== null;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, status, error]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setError(null);
    setDraft('');
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text }]);
    const startingHistory: ChatTurn[] = [...historyRef.current, { role: 'user', content: text }];
    setStatus('Thinking…');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await runAgentTurn(startingHistory, {
        signal: controller.signal,
        onStatus: setStatus,
      });
      historyRef.current = [...startingHistory, ...result.turns];
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', text: result.reply }]);
    } catch (e) {
      historyRef.current = startingHistory;
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStatus(null);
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
        {status && <span className="chat-status">{status}</span>}
      </header>

      <div className="chat-messages" ref={listRef}>
        {messages.length === 0 && !status ? (
          <p className="chat-empty">No messages yet.</p>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={`chat-message ${message.role}`}>
              {message.text}
            </div>
          ))
        )}
        {status && <div className="chat-message assistant chat-thinking">{status}</div>}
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
