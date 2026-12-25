import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { startTestServer, type TestServer } from './helpers.js';

const realFetch = globalThis.fetch;
let server: TestServer;
let fetchMock: Mock;

beforeAll(async () => {
  server = await startTestServer();
});

afterAll(async () => {
  await server.close();
});

beforeEach(() => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.DEEPSEEK_BASE_URL;
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.DEEPSEEK_BASE_URL;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function upstreamReply(extra: Record<string, unknown> = {}, finishReason = 'stop'): Response {
  return jsonResponse({
    choices: [{ message: { role: 'assistant', content: 'Hi', ...extra }, finish_reason: finishReason }],
  });
}

async function postChat(body: unknown) {
  const res = await realFetch(`${server.baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

function upstreamBody(callIndex = 0) {
  const init = fetchMock.mock.calls[callIndex][1] as RequestInit;
  return JSON.parse(init.body as string);
}

describe('chat API validation', () => {
  const invalidBodies: unknown[] = [
    {},
    { messages: [] },
    { messages: 'hi' },
    { messages: [{ role: 'user' }] },
    { messages: [{ role: 'bogus', content: 'x' }] },
    { messages: [{ role: 'user', content: 42 }] },
    { messages: [{ role: 'assistant' }] },
    { messages: [{ role: 'assistant', content: null }] },
    { messages: [{ role: 'tool', content: 'x' }] },
    { messages: [{ role: 'assistant', content: 'x', tool_calls: [{ id: 'a', type: 'function' }] }] },
  ];

  it.each(invalidBodies)('rejects invalid messages without calling DeepSeek: %j', async (body) => {
    const res = await postChat(body);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const invalidTools: unknown[] = [
    'nope',
    [{ type: 'other' }],
    [{ type: 'function' }],
    [{ type: 'function', function: { name: '' } }],
    [{ type: 'function', function: { name: 't', parameters: [] } }],
    [{ type: 'function', function: { name: 't', description: 5 } }],
  ];

  it.each(invalidTools)('rejects invalid tools without calling DeepSeek: %j', async (tools) => {
    const res = await postChat({ messages: [{ role: 'user', content: 'Hi' }], tools });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 500 when DEEPSEEK_API_KEY is missing', async () => {
    delete process.env.DEEPSEEK_API_KEY;
    const res = await postChat({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(res.status).toBe(500);
    expect(res.json).toEqual({ error: 'DEEPSEEK_API_KEY is not set' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('chat API upstream calls', () => {
  it('returns a plain assistant reply and omits tools when none are provided', async () => {
    fetchMock.mockResolvedValueOnce(upstreamReply());

    const res = await postChat({ messages: [{ role: 'user', content: 'Hi' }] });

    expect(res.status).toBe(200);
    expect(res.json).toEqual({ message: { role: 'assistant', content: 'Hi' }, finishReason: 'stop' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer test-key',
    });
    expect(upstreamBody()).toEqual({
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: 'Hi' }],
    });
  });

  it('uses DEEPSEEK_MODEL, trims the base URL, and forwards sanitized tools', async () => {
    process.env.DEEPSEEK_MODEL = 'deepseek-v4-pro';
    process.env.DEEPSEEK_BASE_URL = 'https://example.test///';
    fetchMock.mockResolvedValueOnce(upstreamReply());

    const tool = {
      type: 'function',
      function: {
        name: 'list_posts',
        description: 'Lists posts',
        parameters: { type: 'object', properties: {} },
        extra: 'dropped',
      },
      extra: 'dropped',
    };
    const res = await postChat({ messages: [{ role: 'user', content: 'Hi' }], tools: [tool] });

    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.test/chat/completions');
    expect(upstreamBody()).toEqual({
      model: 'deepseek-v4-pro',
      messages: [{ role: 'user', content: 'Hi' }],
      tools: [
        {
          type: 'function',
          function: {
            name: 'list_posts',
            description: 'Lists posts',
            parameters: { type: 'object', properties: {} },
          },
        },
      ],
    });
  });

  it('returns tool calls for the client to execute and forwards tool results on the next call', async () => {
    const toolCalls = [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'create_post', arguments: '{"title":"T","body":"B"}' },
      },
    ];
    fetchMock.mockResolvedValueOnce(upstreamReply({ content: null, tool_calls: toolCalls }, 'tool_calls'));
    fetchMock.mockResolvedValueOnce(upstreamReply({ content: 'Done' }));

    const first = await postChat({
      messages: [{ role: 'user', content: 'Make a post' }],
      tools: [{ type: 'function', function: { name: 'create_post' } }],
    });
    expect(first.status).toBe(200);
    expect(first.json).toEqual({
      message: { role: 'assistant', content: null, tool_calls: toolCalls },
      finishReason: 'tool_calls',
    });

    const history = [
      { role: 'user', content: 'Make a post' },
      { role: 'assistant', content: null, tool_calls: toolCalls },
      { role: 'tool', tool_call_id: 'call_1', content: '{"post":{"id":"1"}}' },
    ];
    const second = await postChat({ messages: history });
    expect(second.status).toBe(200);
    expect(second.json).toEqual({ message: { role: 'assistant', content: 'Done' }, finishReason: 'stop' });
    expect(upstreamBody(1).messages).toEqual(history);
  });

  it('maps upstream errors to 502 with the upstream message', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'Invalid API key' } }, 401));
    const res = await postChat({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(res.status).toBe(502);
    expect(res.json).toEqual({ error: 'Invalid API key' });

    fetchMock.mockResolvedValueOnce(new Response('bad gateway', { status: 500 }));
    const noJson = await postChat({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(noJson.status).toBe(502);
    expect(noJson.json).toEqual({ error: 'DeepSeek request failed with status 500' });
  });

  it('rejects malformed upstream success responses with 502', async () => {
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 200 }));
    expect((await postChat({ messages: [{ role: 'user', content: 'Hi' }] })).status).toBe(502);

    fetchMock.mockResolvedValueOnce(upstreamReply({ content: null }));
    expect((await postChat({ messages: [{ role: 'user', content: 'Hi' }] })).status).toBe(502);

    fetchMock.mockResolvedValueOnce(
      upstreamReply({ tool_calls: [{ id: 'a', type: 'function', function: { name: 'x', arguments: 1 } }] }),
    );
    expect((await postChat({ messages: [{ role: 'user', content: 'Hi' }] })).status).toBe(502);
  });

  it('returns 504 on timeout and 502 on network failure', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out', 'TimeoutError'));
    const timedOut = await postChat({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(timedOut.status).toBe(504);
    expect(timedOut.json).toEqual({ error: 'DeepSeek request timed out' });

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const offline = await postChat({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(offline.status).toBe(502);
    expect(offline.json).toEqual({ error: 'DeepSeek request failed: fetch failed' });
  });
});
