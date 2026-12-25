import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { createPost } from '../api';

export default function NewPostPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const post = await createPost({ title, body });
      navigate(`/post/${post.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <form onSubmit={handleCreate} className="post-form">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <input
        aria-label="Title"
        placeholder="Post title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <textarea
        aria-label="Body"
        placeholder="Post body"
        rows={8}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="actions">
        <button type="submit">Create post</button>
        <Link to="/" className="button-link">
          Cancel
        </Link>
      </div>
    </form>
  );
}
