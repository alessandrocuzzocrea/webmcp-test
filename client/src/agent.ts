import { getPost, sendChat, type ChatTool, type ChatTurn, type ToolCall } from './api';

const MAX_TOOL_ROUNDS = 6;

interface ToolSession {
  tools: ChatTool[];
  registered: Map<string, WebMCP.Tool>;
}

export interface CommentPreview {
  postId: string;
  postTitle: string;
  body: string;
}

export interface AgentRunOptions {
  signal: AbortSignal;
  onStatus: (status: string) => void;
  confirmComment?: (preview: CommentPreview) => Promise<boolean>;
}

export interface AgentRunResult {
  turns: ChatTurn[];
  reply: string;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function discoverTools(): Promise<ToolSession> {
  const registry = document.modelContext;
  if (!registry) return { tools: [], registered: new Map() };
  const registered = await registry.getTools();
  return {
    registered: new Map(registered.map((tool) => [tool.name, tool])),
    tools: registered.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: (tool.inputSchema ?? { type: 'object', properties: {} }) as Record<string, unknown>,
      },
    })),
  };
}

type ParsedToolArgs = { args: Record<string, unknown> } | { error: string };

function parseToolArgs(call: ToolCall): ParsedToolArgs {
  let args: unknown;
  try {
    args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
  } catch (error) {
    return {
      error: JSON.stringify({
        error: `Invalid JSON arguments for ${call.function.name}: ${errorText(error)}`,
      }),
    };
  }
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    return {
      error: JSON.stringify({ error: `Arguments for ${call.function.name} must be a JSON object.` }),
    };
  }
  return { args: args as Record<string, unknown> };
}

async function executeTool(
  registry: WebMCP.ModelContext,
  tool: WebMCP.Tool,
  args: Record<string, unknown>,
  signal: AbortSignal,
): Promise<string> {
  try {
    try {
      return await registry.executeTool(tool, args, { signal });
    } catch (error) {
      // Chrome < 155 only accepts stringified input.
      if (error instanceof Error && error.message.startsWith('Failed to parse input')) {
        return await registry.executeTool(tool, JSON.stringify(args) as unknown as object, { signal });
      }
      throw error;
    }
  } catch (error) {
    return JSON.stringify({ error: errorText(error) });
  }
}

async function runToolCall(
  registry: WebMCP.ModelContext,
  tool: WebMCP.Tool,
  call: ToolCall,
  signal: AbortSignal,
): Promise<string> {
  const parsed = parseToolArgs(call);
  if ('error' in parsed) return parsed.error;
  return executeTool(registry, tool, parsed.args, signal);
}

function waitForConfirmation(
  confirm: (preview: CommentPreview) => Promise<boolean>,
  preview: CommentPreview,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(confirm(preview)).then(
      (approved) => {
        signal.removeEventListener('abort', onAbort);
        resolve(approved);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

async function runCommentCreation(
  registry: WebMCP.ModelContext,
  tool: WebMCP.Tool,
  call: ToolCall,
  options: AgentRunOptions,
): Promise<string> {
  const parsed = parseToolArgs(call);
  if ('error' in parsed) return parsed.error;

  const { postId, body } = parsed.args;
  if (typeof postId !== 'string' || !postId || typeof body !== 'string' || !body.trim()) {
    options.onStatus('Using create_comment…');
    return executeTool(registry, tool, parsed.args, options.signal);
  }
  if (!options.confirmComment) {
    return JSON.stringify({
      error: 'Posting a comment requires user confirmation, which is not available in this chat.',
    });
  }

  let postTitle: string;
  try {
    postTitle = (await getPost(postId, options.signal)).title;
  } catch (error) {
    if (options.signal.aborted) throw error;
    return JSON.stringify({ error: errorText(error) });
  }

  const confirmedBody = body.trim();
  options.onStatus('Waiting for confirmation…');
  const approved = await waitForConfirmation(
    options.confirmComment,
    { postId, postTitle, body: confirmedBody },
    options.signal,
  );
  if (!approved) {
    return JSON.stringify({
      error:
        'The user declined to post this comment. It was not posted; do not retry unless the user explicitly asks.',
    });
  }

  options.onStatus('Using create_comment…');
  return executeTool(registry, tool, { ...parsed.args, postId, body: confirmedBody }, options.signal);
}

export async function runAgentTurn(history: ChatTurn[], options: AgentRunOptions): Promise<AgentRunResult> {
  const registry = document.modelContext;
  const session = await discoverTools();
  const conversation = [...history];
  const turns: ChatTurn[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    options.onStatus('Thinking…');
    const { message } = await sendChat(conversation, session.tools, options.signal);

    if (message.tool_calls && message.tool_calls.length > 0) {
      const assistantTurn: ChatTurn = {
        role: 'assistant',
        content: message.content ?? null,
        tool_calls: message.tool_calls,
      };
      conversation.push(assistantTurn);
      turns.push(assistantTurn);

      for (const call of message.tool_calls) {
        const tool = session.registered.get(call.function.name);
        let result: string;
        if (!registry || !tool) {
          options.onStatus(`Using ${call.function.name}…`);
          result = JSON.stringify({ error: `Tool "${call.function.name}" is not available on this page.` });
        } else if (call.function.name === 'create_comment') {
          result = await runCommentCreation(registry, tool, call, options);
        } else {
          options.onStatus(`Using ${call.function.name}…`);
          result = await runToolCall(registry, tool, call, options.signal);
        }
        const toolTurn: ChatTurn = { role: 'tool', tool_call_id: call.id, content: result };
        conversation.push(toolTurn);
        turns.push(toolTurn);
      }
      continue;
    }

    const reply = message.content ?? '';
    turns.push({ role: 'assistant', content: reply });
    return { turns, reply };
  }

  throw new Error('The assistant exceeded the tool step limit.');
}
