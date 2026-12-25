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
    const post = (await res.json()) as {
      id: string;
      title: string;
      body: string;
      createdAt: string;
    };
    expect(post.id).toEqual(expect.any(String));
    expect(post.title).toBe('Hello');
    expect(post.body).toBe('World');
    expect(post.createdAt).toEqual(expect.any(String));
    expect(new Date(post.createdAt).toISOString()).toBe(post.createdAt);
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
    ).json()) as { id: string; createdAt: string };

    const read = await send(`/api/posts/${created.id}`);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({
      id: created.id,
      title: 'Original',
      body: 'Body',
      createdAt: created.createdAt,
    });

    const updated = await sendJson(`/api/posts/${created.id}`, 'PUT', { title: ' Edited ', body: 'New body' });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({
      id: created.id,
      title: 'Edited',
      body: 'New body',
      createdAt: created.createdAt,
    });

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
    ).json()) as { id: string; createdAt: string };

    const res = await sendJson(`/api/posts/${created.id}`, 'PUT', { title: ' ', body: 'Changed' });
    expect(res.status).toBe(400);

    const read = await send(`/api/posts/${created.id}`);
    expect(await read.json()).toEqual({
      id: created.id,
      title: 'Original',
      body: 'Body',
      createdAt: created.createdAt,
    });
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

describe('comments API', () => {
  async function createPost(title = 'Post'): Promise<string> {
    const res = await sendJson('/api/posts', 'POST', { title, body: 'Body' });
    const post = (await res.json()) as { id: string };
    return post.id;
  }

  it('creates comments with trimmed bodies and lists them oldest first', async () => {
    const postId = await createPost();
    const otherPostId = await createPost('Other');

    const first = await sendJson(`/api/posts/${postId}/comments`, 'POST', { body: '  First  ' });
    expect(first.status).toBe(201);
    const firstComment = (await first.json()) as { id: string; body: string };
    expect(firstComment.id).toEqual(expect.any(String));
    expect(firstComment.body).toBe('First');

    const second = await sendJson(`/api/posts/${postId}/comments`, 'POST', { body: 'Second' });
    expect(second.status).toBe(201);
    const secondComment = (await second.json()) as { id: string; body: string };

    const list = await send(`/api/posts/${postId}/comments`);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([firstComment, secondComment]);

    const otherList = await send(`/api/posts/${otherPostId}/comments`);
    expect(await otherList.json()).toEqual([]);

    const deleted = await send(`/api/posts/${postId}/comments/${firstComment.id}`, {
      method: 'DELETE',
    });
    expect(deleted.status).toBe(204);

    const afterDelete = await send(`/api/posts/${postId}/comments`);
    expect(await afterDelete.json()).toEqual([secondComment]);
  });

  it('rejects invalid comment payloads without storing a comment', async () => {
    const postId = await createPost();
    const invalidPayloads: unknown[] = [
      undefined,
      'text',
      [],
      {},
      { body: '   ' },
      { body: 123 },
    ];
    for (const payload of invalidPayloads) {
      const res = await sendJson(`/api/posts/${postId}/comments`, 'POST', payload);
      expect(res.status).toBe(400);
    }

    const list = await send(`/api/posts/${postId}/comments`);
    expect(await list.json()).toEqual([]);
  });

  it('returns 404 for unknown posts and comments, and removes comments with their post', async () => {
    const postId = await createPost();
    const comment = (await (
      await sendJson(`/api/posts/${postId}/comments`, 'POST', { body: 'Hi' })
    ).json()) as { id: string };

    const listUnknownPost = await send('/api/posts/unknown/comments');
    expect(listUnknownPost.status).toBe(404);

    const createOnUnknownPost = await sendJson('/api/posts/unknown/comments', 'POST', {
      body: 'Hi',
    });
    expect(createOnUnknownPost.status).toBe(404);

    const deleteUnknownComment = await send(`/api/posts/${postId}/comments/unknown`, {
      method: 'DELETE',
    });
    expect(deleteUnknownComment.status).toBe(404);

    const deleteOnUnknownPost = await send(`/api/posts/unknown/comments/${comment.id}`, {
      method: 'DELETE',
    });
    expect(deleteOnUnknownPost.status).toBe(404);

    const deletePost = await send(`/api/posts/${postId}`, { method: 'DELETE' });
    expect(deletePost.status).toBe(204);

    const listAfterPostDelete = await send(`/api/posts/${postId}/comments`);
    expect(listAfterPostDelete.status).toBe(404);
  });
});
