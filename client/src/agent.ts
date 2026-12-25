import { sendChat, type ChatTool, type ChatTurn, type ToolCall } from './api';

const MAX_TOOL_ROUNDS = 6;

interface ToolSession {
  tools: ChatTool[];
  registered: Map<string, WebMCP.Tool>;
}

export interface AgentRunOptions {
  signal: AbortSignal;
  onStatus: (status: string) => void;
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

async function runToolCall(
  registry: WebMCP.ModelContext,
  tool: WebMCP.Tool,
  call: ToolCall,
  signal: AbortSignal,
): Promise<string> {
  let args: unknown;
  try {
    args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
  } catch (error) {
    return JSON.stringify({ error: `Invalid JSON arguments for ${tool.name}: ${errorText(error)}` });
  }
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    return JSON.stringify({ error: `Arguments for ${tool.name} must be a JSON object.` });
  }
  try {
    try {
      return await registry.executeTool(tool, args as Record<string, unknown>, { signal });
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
        options.onStatus(`Using ${call.function.name}…`);
        const tool = session.registered.get(call.function.name);
        const result =
          registry && tool
            ? await runToolCall(registry, tool, call, options.signal)
            : JSON.stringify({ error: `Tool "${call.function.name}" is not available on this page.` });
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
