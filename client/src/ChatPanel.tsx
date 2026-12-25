import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { runAgentTurn, type ChoicePrompt, type CommentDecision, type CommentPreview } from './agent';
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
  const [pendingComment, setPendingComment] = useState<CommentPreview | null>(null);
  const [pendingChoice, setPendingChoice] = useState<ChoicePrompt | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<ChatTurn[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const confirmResolveRef = useRef<((decision: CommentDecision) => void) | null>(null);
  const choiceResolveRef = useRef<((selected: string) => void) | null>(null);
  const sending = status !== null;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, status, error, pendingComment, pendingChoice]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      confirmResolveRef.current = null;
      choiceResolveRef.current = null;
    },
    [],
  );

  function promptForComment(preview: CommentPreview): Promise<CommentDecision> {
    return new Promise((resolve) => {
      confirmResolveRef.current = (decision) => {
        confirmResolveRef.current = null;
        setPendingComment(null);
        resolve(decision);
      };
      setPendingComment(preview);
    });
  }

  function resolveComment(action: 'post' | 'cancel') {
    confirmResolveRef.current?.({ action });
  }

  function promptForChoice(prompt: ChoicePrompt): Promise<string> {
    return new Promise((resolve) => {
      choiceResolveRef.current = (selected) => {
        choiceResolveRef.current = null;
        setPendingChoice(null);
        resolve(selected);
      };
      setPendingChoice(prompt);
    });
  }

  function resolveChoice(selected: string) {
    if (!choiceResolveRef.current) return;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text: selected }]);
    choiceResolveRef.current(selected);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    const revisingComment = pendingComment !== null;
    if (!text || (sending && !revisingComment)) return;
    setError(null);
    setDraft('');
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text }]);
    if (revisingComment) {
      confirmResolveRef.current?.({ action: 'revise', message: text });
      return;
    }
    const startingHistory: ChatTurn[] = [...historyRef.current, { role: 'user', content: text }];
    setStatus('Thinking…');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await runAgentTurn(startingHistory, {
        signal: controller.signal,
        onStatus: setStatus,
        confirmComment: promptForComment,
        chooseOption: promptForChoice,
      });
      historyRef.current = [...startingHistory, ...result.turns];
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', text: result.reply }]);
    } catch (e) {
      historyRef.current = startingHistory;
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      confirmResolveRef.current = null;
      setPendingComment(null);
      choiceResolveRef.current = null;
      setPendingChoice(null);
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
        {pendingComment && (
          <div className="chat-confirm" role="group" aria-label="Confirm comment">
            <p className="chat-confirm-heading">Post this comment?</p>
            <p className="chat-confirm-meta">On post: {pendingComment.postTitle}</p>
            <p className="chat-confirm-body">{pendingComment.body}</p>
            <div className="actions">
              <button type="button" onClick={() => resolveComment('post')}>
                Post comment
              </button>
              <button type="button" onClick={() => resolveComment('cancel')}>
                Cancel
              </button>
            </div>
          </div>
        )}
        {pendingChoice && (
          <div className="chat-confirm chat-choices" role="group" aria-label="Choose an option">
            <p className="chat-confirm-heading">{pendingChoice.question}</p>
            <div className="chat-choice-list">
              {pendingChoice.options.map((option, index) => (
                <button key={`${index}-${option}`} type="button" onClick={() => resolveChoice(option)}>
                  {option}
                </button>
              ))}
            </div>
          </div>
        )}
        {status && !pendingComment && !pendingChoice && (
          <div className="chat-message assistant chat-thinking">{status}</div>
        )}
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
        <button type="submit" disabled={sending && pendingComment === null}>
          Send
        </button>
      </form>
    </aside>
  );
}
