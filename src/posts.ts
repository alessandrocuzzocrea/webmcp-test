import { Router, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';

export interface Post {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

export interface Comment {
  id: string;
  body: string;
}

interface PostInput {
  title: string;
  body: string;
}

interface CommentInput {
  body: string;
}

const posts: Post[] = [];
const commentsByPost = new Map<string, Comment[]>();

function parsePostInput(value: unknown): PostInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { title, body } = value as Record<string, unknown>;
  if (typeof title !== 'string' || typeof body !== 'string') return null;
  const trimmedTitle = title.trim();
  if (!trimmedTitle) return null;
  return { title: trimmedTitle, body };
}

function parseCommentInput(value: unknown): CommentInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { body } = value as Record<string, unknown>;
  if (typeof body !== 'string') return null;
  const trimmedBody = body.trim();
  if (!trimmedBody) return null;
  return { body: trimmedBody };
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
  const post: Post = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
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

postsRouter.get('/:id/comments', (req: Request, res: Response) => {
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  res.json(commentsByPost.get(post.id) ?? []);
});

postsRouter.post('/:id/comments', (req: Request, res: Response) => {
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const input = parseCommentInput(req.body);
  if (!input) {
    res.status(400).json({ error: 'Comment body is required text' });
    return;
  }
  const comment: Comment = { id: randomUUID(), ...input };
  const comments = commentsByPost.get(post.id) ?? [];
  comments.push(comment);
  commentsByPost.set(post.id, comments);
  res.status(201).json(comment);
});

postsRouter.delete('/:id/comments/:commentId', (req: Request, res: Response) => {
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const comments = commentsByPost.get(post.id) ?? [];
  const index = comments.findIndex((c) => c.id === req.params.commentId);
  if (index === -1) {
    res.status(404).json({ error: 'Comment not found' });
    return;
  }
  comments.splice(index, 1);
  if (comments.length === 0) {
    commentsByPost.delete(post.id);
  }
  res.status(204).end();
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
  const [removed] = posts.splice(index, 1);
  commentsByPost.delete(removed.id);
  res.status(204).end();
});
