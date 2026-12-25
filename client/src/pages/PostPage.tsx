import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  COMMENTS_CHANGED_EVENT,
  POSTS_CHANGED_EVENT,
  createComment,
  deleteComment,
  getPost,
  listComments,
  type Comment,
  type Post,
} from '../api';
import { formatDate } from '../formatDate';

export default function PostPage() {
  const { id } = useParams();
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    const load = () => {
      setPost(null);
      setError(null);
      getPost(id)
        .then(setPost)
        .catch((e: Error) => setError(e.message));
    };
    load();
    window.addEventListener(POSTS_CHANGED_EVENT, load);
    return () => window.removeEventListener(POSTS_CHANGED_EVENT, load);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setComments(null);
    setCommentError(null);
    const load = () => {
      listComments(id)
        .then(setComments)
        .catch((e: Error) => setCommentError(e.message));
    };
    load();
    window.addEventListener(COMMENTS_CHANGED_EVENT, load);
    return () => window.removeEventListener(COMMENTS_CHANGED_EVENT, load);
  }, [id]);

  async function handleAddComment(event: FormEvent) {
    event.preventDefault();
    if (!id) return;
    setCommentError(null);
    try {
      await createComment(id, commentBody);
      setCommentBody('');
    } catch (e) {
      setCommentError((e as Error).message);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!id) return;
    setCommentError(null);
    try {
      await deleteComment(id, commentId);
    } catch (e) {
      setCommentError((e as Error).message);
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

  if (!post) return <p className="empty">Loading…</p>;

  return (
    <article className="post">
      <h2>{post.title}</h2>
      <p className="post-meta">
        <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
      </p>
      <p className="body">{post.body}</p>
      <div className="actions">
        <Link to={`/post/${post.id}/edit`} className="button-link">
          Edit
        </Link>
        <Link to="/">← All posts</Link>
      </div>
      <section className="comments" aria-label="Comments">
        <h3>Comments</h3>
        {commentError && (
          <p role="alert" className="error">
            {commentError}
          </p>
        )}
        {comments === null ? (
          <p className="empty">Loading comments…</p>
        ) : comments.length === 0 ? (
          <p className="empty">No comments yet.</p>
        ) : (
          <ul className="comment-list">
            {comments.map((comment) => (
              <li key={comment.id} className="comment">
                <p className="body">{comment.body}</p>
                <button type="button" onClick={() => handleDeleteComment(comment.id)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={handleAddComment} className="comment-form">
          <textarea
            aria-label="Comment"
            placeholder="Write a comment"
            rows={3}
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
          />
          <button type="submit">Add comment</button>
        </form>
      </section>
    </article>
  );
}
