import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getPost, type Post } from '../api';

export default function PostPage() {
  const { id } = useParams();
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setPost(null);
    setError(null);
    getPost(id)
      .then(setPost)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <>
        <p role="alert" className="error">
          {error}
        </p>
        <Link to="/">← All posts</Link>
      </>
    );
  }

  if (!post) return <p className="empty">Loading…</p>;

  return (
    <article className="post">
      <h2>{post.title}</h2>
      <p className="body">{post.body}</p>
      <div className="actions">
        <Link to={`/post/${post.id}/edit`} className="button-link">
          Edit
        </Link>
        <Link to="/">← All posts</Link>
      </div>
    </article>
  );
}
