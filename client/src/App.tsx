import { useEffect, useState, type FormEvent } from 'react';
import { createPost, deletePost, listPosts, updatePost, type Post } from './api';

interface Draft {
  id: string;
  title: string;
  body: string;
}

export default function App() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    listPosts()
      .then(setPosts)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoaded(true));
  }, []);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const post = await createPost({ title, body });
      setPosts((prev) => [post, ...prev]);
      setTitle('');
      setBody('');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setError(null);
    try {
      const updated = await updatePost(editing.id, { title: editing.title, body: editing.body });
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deletePost(id);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      setEditing((current) => (current?.id === id ? null : current));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="page">
      <h1>Blog</h1>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <form onSubmit={handleCreate} className="post-form">
        <input
          aria-label="Title"
          placeholder="Post title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          aria-label="Body"
          placeholder="Post body"
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <button type="submit">Create post</button>
      </form>

      {loaded && posts.length === 0 && <p className="empty">No posts yet.</p>}

      <ul className="posts">
        {posts.map((post) =>
          editing?.id === post.id ? (
            <li key={post.id} className="post">
              <form onSubmit={handleSave} className="post-form">
                <input
                  aria-label="Title"
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
                <textarea
                  aria-label="Body"
                  rows={4}
                  value={editing.body}
                  onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                />
                <div className="actions">
                  <button type="submit">Save</button>
                  <button type="button" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            </li>
          ) : (
            <li key={post.id} className="post">
              <h2>{post.title}</h2>
              <p className="body">{post.body}</p>
              <div className="actions">
                <button
                  type="button"
                  onClick={() => setEditing({ id: post.id, title: post.title, body: post.body })}
                >
                  Edit
                </button>
                <button type="button" onClick={() => handleDelete(post.id)}>
                  Delete
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
    </main>
  );
}
