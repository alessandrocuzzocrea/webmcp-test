import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers.js';

let server: TestServer;

beforeAll(async () => {
  server = await startTestServer();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  const res = await fetch(`${server.baseUrl}/api/posts`);
  const posts = (await res.json()) as { id: string }[];
  for (const post of posts) {
    await fetch(`${server.baseUrl}/api/posts/${post.id}`, { method: 'DELETE' });
  }
});

function send(path: string, init?: RequestInit) {
  return fetch(`${server.baseUrl}${path}`, init);
}

function sendJson(path: string, method: string, body: unknown) {
  return send(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('posts API', () => {
  it('creates a post with a trimmed title and returns 201', async () => {
    const res = await sendJson('/api/posts', 'POST', { title: '  Hello  ', body: 'World' });
    expect(res.status).toBe(201);
    const post = (await res.json()) as { id: string; title: string; body: string };
    expect(post.id).toEqual(expect.any(String));
    expect(post.title).toBe('Hello');
    expect(post.body).toBe('World');
  });

  it('lists posts newest first', async () => {
    await sendJson('/api/posts', 'POST', { title: 'First', body: '1' });
    await sendJson('/api/posts', 'POST', { title: 'Second', body: '2' });

    const res = await send('/api/posts');
    expect(res.status).toBe(200);
    const posts = (await res.json()) as { title: string }[];
    expect(posts.map((p) => p.title)).toEqual(['Second', 'First']);
  });

  it('reads, updates, and deletes a post', async () => {
    const created = (await (
      await sendJson('/api/posts', 'POST', { title: 'Original', body: 'Body' })
    ).json()) as { id: string };

    const read = await send(`/api/posts/${created.id}`);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({ id: created.id, title: 'Original', body: 'Body' });

    const updated = await sendJson(`/api/posts/${created.id}`, 'PUT', { title: ' Edited ', body: 'New body' });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ id: created.id, title: 'Edited', body: 'New body' });

    const deleted = await send(`/api/posts/${created.id}`, { method: 'DELETE' });
    expect(deleted.status).toBe(204);

    const afterDelete = await send(`/api/posts/${created.id}`);
    expect(afterDelete.status).toBe(404);
  });

  it('rejects invalid create payloads without storing a post', async () => {
    const invalidPayloads: unknown[] = [
      undefined,
      'text',
      [],
      {},
      { title: '   ', body: 'x' },
      { title: 'x' },
      { title: 123, body: 'x' },
      { title: 'x', body: 123 },
    ];
    for (const payload of invalidPayloads) {
      const res = await sendJson('/api/posts', 'POST', payload);
      expect(res.status).toBe(400);
    }

    const list = await send('/api/posts');
    expect(await list.json()).toEqual([]);
  });

  it('rejects an invalid update and leaves the post unchanged', async () => {
    const created = (await (
      await sendJson('/api/posts', 'POST', { title: 'Original', body: 'Body' })
    ).json()) as { id: string };

    const res = await sendJson(`/api/posts/${created.id}`, 'PUT', { title: ' ', body: 'Changed' });
    expect(res.status).toBe(400);

    const read = await send(`/api/posts/${created.id}`);
    expect(await read.json()).toEqual({ id: created.id, title: 'Original', body: 'Body' });
  });

  it('returns 404 for unknown post ids', async () => {
    const get = await send('/api/posts/unknown');
    expect(get.status).toBe(404);

    const put = await sendJson('/api/posts/unknown', 'PUT', { title: 'x', body: 'y' });
    expect(put.status).toBe(404);

    const del = await send('/api/posts/unknown', { method: 'DELETE' });
    expect(del.status).toBe(404);
  });
});
