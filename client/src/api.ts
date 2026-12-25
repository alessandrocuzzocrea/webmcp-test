export interface Post {
  id: string;
  title: string;
  body: string;
}

export interface PostInput {
  title: string;
  body: string;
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

export function listPosts(): Promise<Post[]> {
  return request<Post[]>('/api/posts');
}

export function getPost(id: string): Promise<Post> {
  return request<Post>(`/api/posts/${encodeURIComponent(id)}`);
}

export function createPost(input: PostInput): Promise<Post> {
  return request<Post>('/api/posts', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(input) });
}

export function updatePost(id: string, input: PostInput): Promise<Post> {
  return request<Post>(`/api/posts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
}

export function deletePost(id: string): Promise<void> {
  return request<void>(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
