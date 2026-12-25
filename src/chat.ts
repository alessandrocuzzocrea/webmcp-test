import { Router, type Request, type Response } from 'express';

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface ChatTool {
  type: 'function';
  function: { name: string; description?: string; parameters?: Record<string, unknown> };
}

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-flash';
const UPSTREAM_TIMEOUT_MS = 120_000;

function parseToolCalls(value: unknown): ToolCall[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const calls: ToolCall[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const { id, type, function: fn } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !id || type !== 'function') return null;
    if (typeof fn !== 'object' || fn === null) return null;
    const { name, arguments: args } = fn as Record<string, unknown>;
    if (typeof name !== 'string' || !name || typeof args !== 'string') return null;
    calls.push({ id, type: 'function', function: { name, arguments: args } });
  }
  return calls;
}

function parseMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const messages: ChatMessage[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const raw = item as Record<string, unknown>;
    if (raw.role === 'system' || raw.role === 'user') {
      if (typeof raw.content !== 'string') return null;
      messages.push({ role: raw.role, content: raw.content });
    } else if (raw.role === 'assistant') {
      if (raw.content !== undefined && raw.content !== null && typeof raw.content !== 'string') return null;
      const toolCalls = parseToolCalls(raw.tool_calls);
      if (toolCalls === null) return null;
      const content = typeof raw.content === 'string' ? raw.content : null;
      if (content === null && toolCalls.length === 0) return null;
      messages.push({ role: 'assistant', content, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) });
    } else if (raw.role === 'tool') {
      if (typeof raw.tool_call_id !== 'string' || !raw.tool_call_id || typeof raw.content !== 'string') return null;
      messages.push({ role: 'tool', tool_call_id: raw.tool_call_id, content: raw.content });
    } else {
      return null;
    }
  }
  return messages;
}

function parseTools(value: unknown): ChatTool[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const tools: ChatTool[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null;
    const { type, function: fn } = item as Record<string, unknown>;
    if (type !== 'function' || typeof fn !== 'object' || fn === null) return null;
    const { name, description, parameters } = fn as Record<string, unknown>;
    if (typeof name !== 'string' || !name) return null;
    if (description !== undefined && typeof description !== 'string') return null;
    if (parameters !== undefined && (typeof parameters !== 'object' || parameters === null || Array.isArray(parameters))) {
      return null;
    }
    tools.push({
      type: 'function',
      function: {
        name,
        ...(description !== undefined ? { description } : {}),
        ...(parameters !== undefined ? { parameters: parameters as Record<string, unknown> } : {}),
      },
    });
  }
  return tools;
}

export const chatRouter = Router();

chatRouter.post('/', async (req: Request, res: Response) => {
  const messages = parseMessages(req.body?.messages);
  if (!messages) {
    res.status(400).json({
      error:
        'messages must be a non-empty array of chat messages: system/user with text content, assistant with content and/or tool_calls, or tool with tool_call_id and content',
    });
    return;
  }

  const tools = parseTools(req.body?.tools);
  if (tools === null) {
    res.status(400).json({
      error: 'tools must be an array of { type: "function", function: { name, description?, parameters? } }',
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
      body: JSON.stringify({ model, messages, ...(tools.length ? { tools } : {}) }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const data = (await upstream.json().catch(() => null)) as {
      choices?: {
        message?: { content?: unknown; tool_calls?: unknown };
        finish_reason?: unknown;
      }[];
      error?: { message?: string };
    } | null;

    if (!upstream.ok) {
      res.status(502).json({
        error: data?.error?.message ?? `DeepSeek request failed with status ${upstream.status}`,
      });
      return;
    }

    const choice = data?.choices?.[0];
    const rawMessage = choice?.message;
    if (typeof rawMessage !== 'object' || rawMessage === null) {
      res.status(502).json({ error: 'DeepSeek returned an unexpected response' });
      return;
    }
    if (rawMessage.content !== undefined && rawMessage.content !== null && typeof rawMessage.content !== 'string') {
      res.status(502).json({ error: 'DeepSeek returned an unexpected response' });
      return;
    }
    const toolCalls = parseToolCalls(rawMessage.tool_calls);
    if (toolCalls === null) {
      res.status(502).json({ error: 'DeepSeek returned an unexpected response' });
      return;
    }
    const content = typeof rawMessage.content === 'string' ? rawMessage.content : null;
    if (content === null && toolCalls.length === 0) {
      res.status(502).json({ error: 'DeepSeek returned an unexpected response' });
      return;
    }

    res.json({
      message: {
        role: 'assistant',
        content,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      },
      finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
    });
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
