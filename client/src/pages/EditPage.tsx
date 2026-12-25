import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { getPost, updatePost } from '../api';

interface Draft {
  title: string;
  body: string;
}

export default function EditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setDraft(null);
    setError(null);
    getPost(id)
      .then((post) => setDraft({ title: post.title, body: post.body }))
      .catch((e: Error) => setError(e.message));
  }, [id]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!id || !draft) return;
    setError(null);
    try {
      await updatePost(id, draft);
      navigate(`/post/${id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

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

  if (!draft) return <p className="empty">Loading…</p>;

  return (
    <form onSubmit={handleSave} className="post-form">
      <input
        aria-label="Title"
        value={draft.title}
        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
      />
      <textarea
        aria-label="Body"
        rows={8}
        value={draft.body}
        onChange={(e) => setDraft({ ...draft, body: e.target.value })}
      />
      <div className="actions">
        <button type="submit">Save</button>
        <Link to={`/post/${id}`} className="button-link">
          Cancel
        </Link>
      </div>
    </form>
  );
}
