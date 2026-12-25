import { Router, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';

export interface Post {
  id: string;
  title: string;
  body: string;
}

interface PostInput {
  title: string;
  body: string;
}

const posts: Post[] = [];

function parsePostInput(value: unknown): PostInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { title, body } = value as Record<string, unknown>;
  if (typeof title !== 'string' || typeof body !== 'string') return null;
  const trimmedTitle = title.trim();
  if (!trimmedTitle) return null;
  return { title: trimmedTitle, body };
}

export const postsRouter = Router();

postsRouter.get('/', (_req: Request, res: Response) => {
  res.json(posts);
});

postsRouter.post('/', (req: Request, res: Response) => {
  const input = parsePostInput(req.body);
  if (!input) {
    res.status(400).json({ error: 'Title and body are required text fields' });
    return;
  }
  const post: Post = { id: randomUUID(), ...input };
  posts.unshift(post);
  res.status(201).json(post);
});

postsRouter.get('/:id', (req: Request, res: Response) => {
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  res.json(post);
});

postsRouter.put('/:id', (req: Request, res: Response) => {
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const input = parsePostInput(req.body);
  if (!input) {
    res.status(400).json({ error: 'Title and body are required text fields' });
    return;
  }
  post.title = input.title;
  post.body = input.body;
  res.json(post);
});

postsRouter.delete('/:id', (req: Request, res: Response) => {
  const index = posts.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  posts.splice(index, 1);
  res.status(204).end();
});
