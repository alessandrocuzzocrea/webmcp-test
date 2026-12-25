import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { createPost, deletePost, listPosts, type Post } from '../api';

export default function HomePage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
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

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deletePost(id);
      setPosts((prev) => prev.filter((p) => p.id !== id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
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
        {posts.map((post) => (
          <li key={post.id} className="post">
            <h2>
              <Link to={`/post/${post.id}`} className="post-link">
                {post.title}
              </Link>
            </h2>
            <p className="body">{post.body}</p>
            <div className="actions">
              <Link to={`/post/${post.id}/edit`} className="button-link">
                Edit
              </Link>
              <button type="button" onClick={() => handleDelete(post.id)}>
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
