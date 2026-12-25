import express, { type Request, type Response } from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { postsRouter } from './posts.js';
import { chatRouter } from './chat.js';

export function createApp() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = path.resolve(__dirname, '..');
  const clientDist = path.join(projectRoot, 'dist', 'client');

  const app = express();

  app.use(express.json());

  app.get('/api/hello', (_req: Request, res: Response) => {
    res.json({ message: 'Hello World' });
  });

  app.use('/api/posts', postsRouter);
  app.use('/api/chat', chatRouter);

  app.use(express.static(clientDist));

  app.get('/{*splat}', (_req: Request, res: Response) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });

  return app;
}
