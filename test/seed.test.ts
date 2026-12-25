import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers.js';

let server: TestServer;

beforeAll(async () => {
  server = await startTestServer();
});

afterAll(async () => {
  await server.close();
});

describe('seed data', () => {
  it('starts with 10 posts ordered newest first', async () => {
    const res = await fetch(`${server.baseUrl}/api/posts`);
    expect(res.status).toBe(200);
    const posts = (await res.json()) as {
      id: string;
      title: string;
      body: string;
      createdAt: string;
    }[];

    expect(posts).toHaveLength(10);
    for (const post of posts) {
      expect(post.id).toEqual(expect.any(String));
      expect(post.title.trim()).not.toBe('');
      expect(post.body.trim()).not.toBe('');
      expect(Number.isNaN(Date.parse(post.createdAt))).toBe(false);
    }

    const timestamps = posts.map((post) => Date.parse(post.createdAt));
    expect(timestamps).toEqual([...timestamps].sort((a, b) => b - a));
  });
});
