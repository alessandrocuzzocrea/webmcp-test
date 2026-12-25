import { Router, type Request, type Response } from 'express';

type ChatRole = 'system' | 'user' | 'assistant';

interface ChatMessage {
  role: ChatRole;
  content: string;
}

const CHAT_ROLES: readonly ChatRole[] = ['system', 'user', 'assistant'];
const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-flash';
const UPSTREAM_TIMEOUT_MS = 120_000;

function parseMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const messages: ChatMessage[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const { role, content } = item as Record<string, unknown>;
    if (!CHAT_ROLES.includes(role as ChatRole) || typeof content !== 'string') return null;
    messages.push({ role: role as ChatRole, content });
  }
  return messages;
}

export const chatRouter = Router();

chatRouter.post('/', async (req: Request, res: Response) => {
  const messages = parseMessages(req.body?.messages);
  if (!messages) {
    res.status(400).json({
      error:
        'messages must be a non-empty array of { role, content } with role "system", "user", or "assistant"',
    });
    return;
  }

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'DEEPSEEK_API_KEY is not set' });
    return;
  }

  const model = process.env.DEEPSEEK_MODEL || DEFAULT_MODEL;
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const data = (await upstream.json().catch(() => null)) as {
      choices?: { message?: { content?: string | null } }[];
      error?: { message?: string };
    } | null;

    if (!upstream.ok) {
      res.status(502).json({
        error: data?.error?.message ?? `DeepSeek request failed with status ${upstream.status}`,
      });
      return;
    }

    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string') {
      res.status(502).json({ error: 'DeepSeek returned an unexpected response' });
      return;
    }

    res.json({ reply });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      res.status(504).json({ error: 'DeepSeek request timed out' });
      return;
    }
    res.status(502).json({
      error: error instanceof Error ? `DeepSeek request failed: ${error.message}` : 'DeepSeek request failed',
    });
  }
});
