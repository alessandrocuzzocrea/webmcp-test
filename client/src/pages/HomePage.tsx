import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { deletePost, listPosts, POSTS_CHANGED_EVENT, type Post } from '../api';
import { formatDate } from '../formatDate';

export default function HomePage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const refresh = () => {
      listPosts()
        .then(setPosts)
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoaded(true));
    };
    refresh();
    window.addEventListener(POSTS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(POSTS_CHANGED_EVENT, refresh);
  }, []);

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
      <div className="toolbar">
        <Link to="/post/new" className="button-link">
          New post
        </Link>
      </div>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {loaded && posts.length === 0 && <p className="empty">No posts yet.</p>}

      <ul className="posts">
        {posts.map((post) => (
          <li key={post.id} className="post">
            <h2>
              <Link to={`/post/${post.id}`} className="post-link">
                {post.title}
              </Link>
            </h2>
            <p className="post-meta">
              <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
            </p>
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
