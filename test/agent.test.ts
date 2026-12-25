import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { runAgentTurn } from '../client/src/agent.js';
import type { ChatTurn } from '../client/src/api.js';

function fakeTool(name: string) {
  return {
    name,
    description: `${name} description`,
    inputSchema: { type: 'object', properties: { title: { type: 'string' } } },
  } as unknown as WebMCP.Tool;
}

function chatResponse(message: Record<string, unknown>, finishReason = 'stop') {
  return new Response(JSON.stringify({ message: { role: 'assistant', ...message }, finishReason }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function requestBody(fetchMock: Mock, index = 0) {
  const init = fetchMock.mock.calls[index][1] as RequestInit;
  return JSON.parse(init.body as string) as { messages: ChatTurn[]; tools?: unknown[] };
}

function toolTurnContent(messages: ChatTurn[], index: number): string {
  const turn = messages[index];
  if (turn?.role !== 'tool') throw new Error(`Expected a tool turn at index ${index}`);
  return turn.content;
}

function stubDocument(registry?: unknown) {
  vi.stubGlobal('document', registry === undefined ? {} : { modelContext: registry });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('runAgentTurn', () => {
  it('answers directly and sends only the choice tool when WebMCP is unavailable', async () => {
    stubDocument();
    const fetchMock = vi.fn().mockResolvedValueOnce(chatResponse({ content: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    const statuses: string[] = [];

    const result = await runAgentTurn([{ role: 'user', content: 'Hi' }], {
      signal: new AbortController().signal,
      onStatus: (status) => statuses.push(status),
    });

    expect(result).toEqual({ reply: 'ok', turns: [{ role: 'assistant', content: 'ok' }] });
    expect(requestBody(fetchMock).messages).toEqual([{ role: 'user', content: 'Hi' }]);
    expect(requestBody(fetchMock).tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'ask_choices',
          description: expect.any(String),
          parameters: expect.objectContaining({ required: ['question', 'options'] }),
        },
      },
    ]);
    expect(statuses).toEqual(['Thinking…']);
  });

  it('sends discovered tools, executes tool calls, and continues until a text reply', async () => {
    const tool = fakeTool('create_post');
    const executeTool = vi.fn().mockResolvedValue('{"post":{"id":"1"}}');
    const getTools = vi.fn().mockResolvedValue([tool]);
    stubDocument({ getTools, executeTool });

    const toolCalls = [
      { id: 'call_1', type: 'function', function: { name: 'create_post', arguments: '{"title":"T"}' } },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Done' }));
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    const statuses: string[] = [];
    const result = await runAgentTurn([{ role: 'user', content: 'Make a post' }], {
      signal: controller.signal,
      onStatus: (status) => statuses.push(status),
    });

    expect(getTools).toHaveBeenCalledTimes(1);
    expect(executeTool).toHaveBeenCalledWith(tool, { title: 'T' }, { signal: controller.signal });
    expect(requestBody(fetchMock, 0).tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'create_post',
          description: 'create_post description',
          parameters: { type: 'object', properties: { title: { type: 'string' } } },
        },
      },
      {
        type: 'function',
        function: {
          name: 'ask_choices',
          description: expect.any(String),
          parameters: expect.objectContaining({ required: ['question', 'options'] }),
        },
      },
    ]);
    expect(requestBody(fetchMock, 1).messages).toEqual([
      { role: 'user', content: 'Make a post' },
      { role: 'assistant', content: null, tool_calls: toolCalls },
      { role: 'tool', tool_call_id: 'call_1', content: '{"post":{"id":"1"}}' },
    ]);
    expect(result).toEqual({
      reply: 'Done',
      turns: [
        { role: 'assistant', content: null, tool_calls: toolCalls },
        { role: 'tool', tool_call_id: 'call_1', content: '{"post":{"id":"1"}}' },
        { role: 'assistant', content: 'Done' },
      ],
    });
    expect(statuses).toEqual(['Thinking…', 'Using create_post…', 'Thinking…']);
  });

  it('previews a comment and posts it only after the user confirms', async () => {
    const tool = fakeTool('create_comment');
    const executeTool = vi.fn().mockResolvedValue('{"comment":{"id":"c1","body":"Nice"}}');
    stubDocument({ getTools: vi.fn().mockResolvedValue([tool]), executeTool });

    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'create_comment', arguments: '{"postId":"p1","body":"  Nice  "}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(jsonResponse({ id: 'p1', title: 'Post title', body: 'Body' }))
      .mockResolvedValueOnce(chatResponse({ content: 'Posted' }));
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    const confirmComment = vi.fn().mockResolvedValue({ action: 'post' });
    const statuses: string[] = [];
    const result = await runAgentTurn([{ role: 'user', content: 'Comment on p1' }], {
      signal: controller.signal,
      onStatus: (status) => statuses.push(status),
      confirmComment,
    });

    expect(confirmComment).toHaveBeenCalledWith({ postId: 'p1', postTitle: 'Post title', body: 'Nice' });
    expect(executeTool).toHaveBeenCalledWith(
      tool,
      { postId: 'p1', body: 'Nice' },
      { signal: controller.signal },
    );
    expect(statuses).toEqual(['Thinking…', 'Waiting for confirmation…', 'Using create_comment…', 'Thinking…']);
    expect(toolTurnContent(requestBody(fetchMock, 2).messages, 2)).toBe(
      '{"comment":{"id":"c1","body":"Nice"}}',
    );
    expect(result.reply).toBe('Posted');
  });

  it('does not post a comment when the user declines', async () => {
    const tool = fakeTool('create_comment');
    const executeTool = vi.fn();
    stubDocument({ getTools: vi.fn().mockResolvedValue([tool]), executeTool });

    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'create_comment', arguments: '{"postId":"p1","body":"Nice"}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(jsonResponse({ id: 'p1', title: 'Post title', body: 'Body' }))
      .mockResolvedValueOnce(chatResponse({ content: 'Okay, cancelled' }));
    vi.stubGlobal('fetch', fetchMock);

    const confirmComment = vi.fn().mockResolvedValue({ action: 'cancel' });
    const result = await runAgentTurn([{ role: 'user', content: 'Comment on p1' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
      confirmComment,
    });

    expect(confirmComment).toHaveBeenCalledTimes(1);
    expect(executeTool).not.toHaveBeenCalled();
    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 2).messages, 2)).error).toMatch(/declined/);
    expect(result.reply).toBe('Okay, cancelled');
  });

  it('re-prompts for review after the user sends revision feedback', async () => {
    const tool = fakeTool('create_comment');
    const executeTool = vi.fn().mockResolvedValue('{"comment":{"id":"c1","body":"Shorter"}}');
    stubDocument({ getTools: vi.fn().mockResolvedValue([tool]), executeTool });

    const longCall = {
      id: 'call_1',
      type: 'function',
      function: { name: 'create_comment', arguments: '{"postId":"p1","body":"A very long comment"}' },
    };
    const shortCall = {
      id: 'call_2',
      type: 'function',
      function: { name: 'create_comment', arguments: '{"postId":"p1","body":"Shorter"}' },
    };
    const post = { id: 'p1', title: 'Post title', body: 'Body' };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: [longCall] }, 'tool_calls'))
      .mockResolvedValueOnce(jsonResponse(post))
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: [shortCall] }, 'tool_calls'))
      .mockResolvedValueOnce(jsonResponse(post))
      .mockResolvedValueOnce(chatResponse({ content: 'Posted shorter' }));
    vi.stubGlobal('fetch', fetchMock);

    const confirmComment = vi
      .fn()
      .mockResolvedValueOnce({ action: 'revise', message: 'make it shorter' })
      .mockResolvedValueOnce({ action: 'post' });
    const result = await runAgentTurn([{ role: 'user', content: 'Write a comment' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
      confirmComment,
    });

    expect(confirmComment.mock.calls).toEqual([
      [{ postId: 'p1', postTitle: 'Post title', body: 'A very long comment' }],
      [{ postId: 'p1', postTitle: 'Post title', body: 'Shorter' }],
    ]);
    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 2).messages, 2)).error).toMatch(
      /make it shorter/,
    );
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(executeTool).toHaveBeenCalledWith(tool, { postId: 'p1', body: 'Shorter' }, expect.anything());
    expect(toolTurnContent(requestBody(fetchMock, 4).messages, 4)).toBe(
      '{"comment":{"id":"c1","body":"Shorter"}}',
    );
    expect(result.reply).toBe('Posted shorter');
  });

  it('does not post a comment without a confirmation handler', async () => {
    const tool = fakeTool('create_comment');
    const executeTool = vi.fn();
    stubDocument({ getTools: vi.fn().mockResolvedValue([tool]), executeTool });

    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'create_comment', arguments: '{"postId":"p1","body":"Nice"}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Cannot confirm' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await runAgentTurn([{ role: 'user', content: 'Comment on p1' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
    });

    expect(executeTool).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 1).messages, 2)).error).toMatch(
      /requires user confirmation/,
    );
    expect(result.reply).toBe('Cannot confirm');
  });

  it('skips confirmation when comment arguments are invalid', async () => {
    const tool = fakeTool('create_comment');
    const executeTool = vi.fn().mockResolvedValue('{"error":"The comment body must not be blank."}');
    stubDocument({ getTools: vi.fn().mockResolvedValue([tool]), executeTool });

    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'create_comment', arguments: '{"postId":"p1","body":"   "}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Retried' }));
    vi.stubGlobal('fetch', fetchMock);

    const confirmComment = vi.fn();
    await runAgentTurn([{ role: 'user', content: 'Comment on p1' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
      confirmComment,
    });

    expect(confirmComment).not.toHaveBeenCalled();
    expect(executeTool).toHaveBeenCalledWith(tool, { postId: 'p1', body: '   ' }, expect.anything());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports a missing post without asking for confirmation', async () => {
    const tool = fakeTool('create_comment');
    const executeTool = vi.fn();
    stubDocument({ getTools: vi.fn().mockResolvedValue([tool]), executeTool });

    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'create_comment', arguments: '{"postId":"missing","body":"Nice"}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(jsonResponse({ error: 'Post not found' }, 404))
      .mockResolvedValueOnce(chatResponse({ content: 'Post missing' }));
    vi.stubGlobal('fetch', fetchMock);

    const confirmComment = vi.fn();
    const result = await runAgentTurn([{ role: 'user', content: 'Comment on missing' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
      confirmComment,
    });

    expect(confirmComment).not.toHaveBeenCalled();
    expect(executeTool).not.toHaveBeenCalled();
    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 2).messages, 2))).toEqual({
      error: 'Post not found',
    });
    expect(result.reply).toBe('Post missing');
  });

  it('asks the user to pick between options and returns the selected option to the model', async () => {
    stubDocument();
    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: {
          name: 'ask_choices',
          arguments: '{"question":" Which post? ","options":[" First ","Second"]}',
        },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'You picked Second.' }));
    vi.stubGlobal('fetch', fetchMock);

    const chooseOption = vi.fn().mockResolvedValue('Second');
    const statuses: string[] = [];
    const result = await runAgentTurn([{ role: 'user', content: 'Help me choose' }], {
      signal: new AbortController().signal,
      onStatus: (status) => statuses.push(status),
      chooseOption,
    });

    expect(chooseOption).toHaveBeenCalledWith({ question: 'Which post?', options: ['First', 'Second'] });
    expect(statuses).toEqual(['Thinking…', 'Waiting for choice…', 'Thinking…']);
    expect(toolTurnContent(requestBody(fetchMock, 1).messages, 2)).toBe('{"selected":"Second"}');
    expect(result.reply).toBe('You picked Second.');
  });

  it('rejects invalid choice requests without prompting', async () => {
    stubDocument();
    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'ask_choices', arguments: '{"question":"  ","options":["A","B"]}' },
      },
      {
        id: 'call_2',
        type: 'function',
        function: { name: 'ask_choices', arguments: '{"question":"Pick","options":["A","  "]}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Retried' }));
    vi.stubGlobal('fetch', fetchMock);

    const chooseOption = vi.fn();
    await runAgentTurn([{ role: 'user', content: 'Help me choose' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
      chooseOption,
    });

    expect(chooseOption).not.toHaveBeenCalled();
    const messages = requestBody(fetchMock, 1).messages;
    expect(JSON.parse(toolTurnContent(messages, 2))).toEqual({ error: 'Pass the question as text.' });
    expect(JSON.parse(toolTurnContent(messages, 3))).toEqual({
      error: 'Pass at least two non-blank option labels as text.',
    });
  });

  it('reports when the chat cannot show choices', async () => {
    stubDocument();
    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'ask_choices', arguments: '{"question":"Pick","options":["A","B"]}' },
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Cannot' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await runAgentTurn([{ role: 'user', content: 'Help me choose' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
    });

    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 1).messages, 2)).error).toMatch(
      /requires the chat UI/,
    );
    expect(result.reply).toBe('Cannot');
  });

  it('tells the model when a requested tool is not available', async () => {
    const executeTool = vi.fn();
    stubDocument({ getTools: vi.fn().mockResolvedValue([fakeTool('create_post')]), executeTool });
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'nope', arguments: '{}' } }];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Sorry' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await runAgentTurn([{ role: 'user', content: 'Hi' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
    });

    expect(executeTool).not.toHaveBeenCalled();
    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 1).messages, 2))).toEqual({
      error: 'Tool "nope" is not available on this page.',
    });
    expect(result.reply).toBe('Sorry');
  });

  it('reports invalid JSON arguments without executing the tool', async () => {
    const executeTool = vi.fn();
    stubDocument({ getTools: vi.fn().mockResolvedValue([fakeTool('create_post')]), executeTool });
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'create_post', arguments: '{bad' } }];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Retried' }));
    vi.stubGlobal('fetch', fetchMock);

    await runAgentTurn([{ role: 'user', content: 'Hi' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
    });

    expect(executeTool).not.toHaveBeenCalled();
    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 1).messages, 2)).error).toMatch(
      /^Invalid JSON arguments for create_post/,
    );
  });

  it('reports tool execution failures to the model', async () => {
    const executeTool = vi.fn().mockRejectedValue(new Error('boom'));
    stubDocument({ getTools: vi.fn().mockResolvedValue([fakeTool('create_post')]), executeTool });
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'create_post', arguments: '{}' } }];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Handled' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await runAgentTurn([{ role: 'user', content: 'Hi' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
    });

    expect(JSON.parse(toolTurnContent(requestBody(fetchMock, 1).messages, 2))).toEqual({ error: 'boom' });
    expect(result.reply).toBe('Handled');
  });

  it('retries with stringified input when executeTool rejects object input', async () => {
    const executeTool = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to parse input: expected string'))
      .mockResolvedValueOnce('ok-result');
    stubDocument({ getTools: vi.fn().mockResolvedValue([fakeTool('create_post')]), executeTool });
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'create_post', arguments: '{"id":"1"}' } }];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls'))
      .mockResolvedValueOnce(chatResponse({ content: 'Done' }));
    vi.stubGlobal('fetch', fetchMock);

    await runAgentTurn([{ role: 'user', content: 'Hi' }], {
      signal: new AbortController().signal,
      onStatus: () => {},
    });

    expect(executeTool).toHaveBeenCalledTimes(2);
    expect(executeTool.mock.calls[0][1]).toEqual({ id: '1' });
    expect(executeTool.mock.calls[1][1]).toBe('{"id":"1"}');
    expect(toolTurnContent(requestBody(fetchMock, 1).messages, 2)).toBe('ok-result');
  });

  it('stops after the tool round limit', async () => {
    const executeTool = vi.fn().mockResolvedValue('ok');
    stubDocument({ getTools: vi.fn().mockResolvedValue([fakeTool('create_post')]), executeTool });
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'create_post', arguments: '{}' } }];
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(chatResponse({ content: null, tool_calls: toolCalls }, 'tool_calls')));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      runAgentTurn([{ role: 'user', content: 'Loop forever' }], {
        signal: new AbortController().signal,
        onStatus: () => {},
      }),
    ).rejects.toThrow('The assistant exceeded the tool step limit.');
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(executeTool).toHaveBeenCalledTimes(6);
  });

  it('propagates chat API errors to the caller', async () => {
    stubDocument();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Upstream down' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      runAgentTurn([{ role: 'user', content: 'Hi' }], {
        signal: new AbortController().signal,
        onStatus: () => {},
      }),
    ).rejects.toThrow('Upstream down');
  });
});
