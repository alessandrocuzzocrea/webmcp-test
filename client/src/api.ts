export interface Post {
  id: string;
  title: string;
  body: string;
}

export interface PostInput {
  title: string;
  body: string;
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type ChatTurn =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ChatTool {
  type: 'function';
  function: { name: string; description?: string; parameters?: Record<string, unknown> };
}

export interface ChatResponse {
  message: { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] };
  finishReason: string | null;
}

export const POSTS_CHANGED_EVENT = 'blog:posts-changed';

function notifyPostsChanged(): void {
  window.dispatchEvent(new Event(POSTS_CHANGED_EVENT));
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `Request failed with status ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const jsonHeaders = { 'Content-Type': 'application/json' };

export function listPosts(signal?: AbortSignal): Promise<Post[]> {
  return request<Post[]>('/api/posts', { signal });
}

export function getPost(id: string, signal?: AbortSignal): Promise<Post> {
  return request<Post>(`/api/posts/${encodeURIComponent(id)}`, { signal });
}

export async function createPost(input: PostInput, signal?: AbortSignal): Promise<Post> {
  const post = await request<Post>('/api/posts', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(input),
    signal,
  });
  notifyPostsChanged();
  return post;
}

export async function updatePost(id: string, input: PostInput, signal?: AbortSignal): Promise<Post> {
  const post = await request<Post>(`/api/posts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: jsonHeaders,
    body: JSON.stringify(input),
    signal,
  });
  notifyPostsChanged();
  return post;
}

export async function deletePost(id: string, signal?: AbortSignal): Promise<void> {
  await request<void>(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
  notifyPostsChanged();
}

export function sendChat(turns: ChatTurn[], tools: ChatTool[], signal?: AbortSignal): Promise<ChatResponse> {
  return request<ChatResponse>('/api/chat', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ messages: turns, ...(tools.length ? { tools } : {}) }),
    signal,
  });
}
