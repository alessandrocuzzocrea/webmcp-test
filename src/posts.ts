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

const SEED_POSTS: Post[] = [
  {
    id: 'seed-1',
    title: 'Welcome to the blog',
    body: 'This is where I share notes on building small tools, learning in public, and the occasional detour into whatever caught my attention that week.',
    createdAt: '2026-12-10T09:00:00.000Z',
  },
  {
    id: 'seed-2',
    title: 'Notes on writing small software',
    body: 'Small tools are easier to understand, test, and throw away. Keep dependencies few, interfaces obvious, and behavior boring.',
    createdAt: '2026-12-09T09:00:00.000Z',
  },
  {
    id: 'seed-3',
    title: 'Why plain text wins',
    body: 'Plain text travels well. It diffs cleanly, survives tool changes, and opens on any machine twenty years from now.',
    createdAt: '2026-12-08T09:00:00.000Z',
  },
  {
    id: 'seed-4',
    title: 'A weekend with local models',
    body: 'I ran a handful of small language models locally to see what they are good at. Summaries and rewrites impressed me; precise arithmetic did not.',
    createdAt: '2026-12-07T09:00:00.000Z',
  },
  {
    id: 'seed-5',
    title: 'Reading code is a skill',
    body: 'Most of our time is spent reading code, yet we rarely practice it deliberately. Start with entry points, follow data, and write down questions.',
    createdAt: '2026-12-06T09:00:00.000Z',
  },
  {
    id: 'seed-6',
    title: 'The case for boring databases',
    body: 'A relational database with a clear schema handles more problems than we like to admit. Reach for exotic stores only when the problem clearly demands it.',
    createdAt: '2026-12-05T09:00:00.000Z',
  },
  {
    id: 'seed-7',
    title: 'Gardening and debugging',
    body: 'Both reward patience and careful observation. Change one thing, wait, and look at what actually happened instead of what you expected.',
    createdAt: '2026-12-04T09:00:00.000Z',
  },
  {
    id: 'seed-8',
    title: 'Keeping a work log',
    body: 'A short daily log of what I tried and what I learned has saved me more hours than any productivity system.',
    createdAt: '2026-12-03T09:00:00.000Z',
  },
  {
    id: 'seed-9',
    title: 'Small tests, fast feedback',
    body: 'Tests are worth it when they run in seconds and describe behavior worth protecting. Slow suites turn feedback into a chore.',
    createdAt: '2026-12-02T09:00:00.000Z',
  },
  {
    id: 'seed-10',
    title: 'On finishing things',
    body: 'The last ten percent of a project is mostly decisions about what to leave out. Ship the version that does one thing well.',
    createdAt: '2026-12-01T09:00:00.000Z',
  },
];

const posts: Post[] = SEED_POSTS.map((post) => ({ ...post }));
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
