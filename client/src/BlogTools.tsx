import { useWebMCP } from 'use-webmcp-tool';
import { useNavigate } from 'react-router';
import {
  createComment,
  createPost,
  deleteComment,
  deletePost,
  getPost,
  listComments,
  listPosts,
  updatePost,
  type Comment,
  type Post,
} from './api';
import { loadSettings, saveSettings, type Settings, type Theme } from './settings';

type ToolError = { error: string };
type ListPostsResult = { posts: Post[] } | ToolError;
type PostResult = { post: Post } | ToolError;
type DeletePostResult = { deleted: string } | ToolError;
type CommentsResult = { comments: Comment[] } | ToolError;
type CommentResult = { comment: Comment } | ToolError;
type DeleteCommentResult = { deleted: string } | ToolError;
type SettingsResult = { settings: Settings } | ToolError;

interface UpdateSettingsInput {
  title?: string;
  theme?: Theme;
}

interface IdInput {
  id: string;
}

interface CreatePostInput {
  title: string;
  body: string;
}

interface UpdatePostInput {
  id: string;
  title?: string;
  body?: string;
}

interface CommentPostInput {
  postId: string;
}

interface CreateCommentInput {
  postId: string;
  body: string;
}

interface DeleteCommentInput {
  postId: string;
  commentId: string;
}

const postSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Pass to the other post tools.' },
    title: { type: 'string', description: 'Headline of the post.' },
    body: { type: 'string', description: 'Text content of the post.' },
    createdAt: { type: 'string', description: 'ISO 8601 timestamp when the post was created.' },
  },
  required: ['id', 'title', 'body', 'createdAt'],
};

const commentSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Pass to the other comment tools.' },
    body: { type: 'string', description: 'Text content of the comment.' },
  },
  required: ['id', 'body'],
};

const errorOutputSchema = {
  type: 'object',
  properties: {
    error: { type: 'string', description: 'What went wrong and how to fix the input.' },
  },
  required: ['error'],
};

const postsOutputSchema = {
  anyOf: [
    {
      type: 'object',
      properties: { posts: { type: 'array', items: postSchema } },
      required: ['posts'],
    },
    errorOutputSchema,
  ],
};

const postOutputSchema = {
  anyOf: [
    {
      type: 'object',
      properties: { post: postSchema },
      required: ['post'],
    },
    errorOutputSchema,
  ],
};

const commentsOutputSchema = {
  anyOf: [
    {
      type: 'object',
      properties: { comments: { type: 'array', items: commentSchema } },
      required: ['comments'],
    },
    errorOutputSchema,
  ],
};

const commentOutputSchema = {
  anyOf: [
    {
      type: 'object',
      properties: { comment: commentSchema },
      required: ['comment'],
    },
    errorOutputSchema,
  ],
};

const settingsSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Blog title shown in the header and browser tab.' },
    theme: { type: 'string', enum: ['system', 'light', 'dark'], description: 'Selected color theme.' },
  },
  required: ['title', 'theme'],
};

const settingsOutputSchema = {
  anyOf: [
    {
      type: 'object',
      properties: { settings: settingsSchema },
      required: ['settings'],
    },
    errorOutputSchema,
  ],
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function BlogTools() {
  const navigate = useNavigate();

  useWebMCP<Record<string, never>, ListPostsResult>({
    name: 'list_posts',
    description:
      'Lists every blog post, newest first. Use when the user wants an overview of the blog or needs a post ID for another tool.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: postsOutputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute(_input, { signal }) {
      try {
        return { posts: await listPosts(signal) };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<IdInput, PostResult>({
    name: 'get_post',
    description: 'Reads one blog post in full. Use when the user refers to a specific post by ID.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Identifier of the post to read.' },
      },
      required: ['id'],
    },
    outputSchema: postOutputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute({ id }, { signal }) {
      if (typeof id !== 'string' || !id) {
        return { error: 'Pass the ID of the post to read; list_posts returns valid IDs.' };
      }
      try {
        return { post: await getPost(id, signal) };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<IdInput, PostResult>({
    name: 'open_post',
    description:
      'Opens a blog post in the page so the user can read it. Use when the user asks to open, view, or go to a post; list_posts returns valid IDs.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Identifier of the post to open.' },
      },
      required: ['id'],
    },
    outputSchema: postOutputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute({ id }, { signal }) {
      if (typeof id !== 'string' || !id) {
        return { error: 'Pass the ID of the post to open; list_posts returns valid IDs.' };
      }
      try {
        const post = await getPost(id, signal);
        navigate(`/post/${encodeURIComponent(post.id)}`);
        return { post };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<CreatePostInput, PostResult>({
    name: 'create_post',
    description: 'Publishes a new blog post. Use when the user asks to write or publish a post.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Headline for the new post.' },
        body: { type: 'string', description: 'Text content for the new post.' },
      },
      required: ['title', 'body'],
    },
    outputSchema: postOutputSchema,
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    async execute({ title, body }, { signal }) {
      if (typeof title !== 'string' || typeof body !== 'string') {
        return { error: 'Pass the title and body as text.' };
      }
      if (!title.trim()) {
        return { error: 'The title must not be blank.' };
      }
      try {
        return { post: await createPost({ title: title.trim(), body }, signal) };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<UpdatePostInput, PostResult>({
    name: 'update_post',
    description:
      'Changes the title, the body, or both of an existing blog post. Use when the user asks to revise or correct a post.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Identifier of the post to change.' },
        title: { type: 'string', description: 'New headline; omit to keep the current one.' },
        body: { type: 'string', description: 'New text content; omit to keep the current one.' },
      },
      required: ['id'],
    },
    outputSchema: postOutputSchema,
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    async execute({ id, title, body }, { signal }) {
      if (typeof id !== 'string' || !id) {
        return { error: 'Pass the ID of the post to change; list_posts returns valid IDs.' };
      }
      if (title !== undefined && typeof title !== 'string') {
        return { error: 'The title must be text.' };
      }
      if (body !== undefined && typeof body !== 'string') {
        return { error: 'The body must be text.' };
      }
      if (title === undefined && body === undefined) {
        return { error: 'Pass a new title, a new body, or both.' };
      }
      if (title !== undefined && !title.trim()) {
        return { error: 'The title must not be blank.' };
      }
      try {
        const current = await getPost(id, signal);
        const updated = await updatePost(
          id,
          { title: title !== undefined ? title.trim() : current.title, body: body ?? current.body },
          signal,
        );
        return { post: updated };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<IdInput, DeletePostResult>({
    name: 'delete_post',
    description: 'Permanently deletes a blog post. Use only when the user explicitly asks to remove a post.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Identifier of the post to delete.' },
      },
      required: ['id'],
    },
    annotations: { readOnlyHint: false, consequentialHint: true },
    async execute({ id }, { signal }) {
      if (typeof id !== 'string' || !id) {
        return { error: 'Pass the ID of the post to delete; list_posts returns valid IDs.' };
      }
      try {
        await deletePost(id, signal);
        return { deleted: id };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<CommentPostInput, CommentsResult>({
    name: 'list_comments',
    description:
      'Lists the comments on one blog post, oldest first. Use when the user asks what comments a post has or needs a comment ID for another tool.',
    inputSchema: {
      type: 'object',
      properties: {
        postId: { type: 'string', description: 'Identifier of the post whose comments to read.' },
      },
      required: ['postId'],
    },
    outputSchema: commentsOutputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute({ postId }, { signal }) {
      if (typeof postId !== 'string' || !postId) {
        return { error: 'Pass the ID of the post; list_posts returns valid IDs.' };
      }
      try {
        return { comments: await listComments(postId, signal) };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<CreateCommentInput, CommentResult>({
    name: 'create_comment',
    description: 'Adds a comment to an existing blog post. Use when the user asks to comment on a post.',
    inputSchema: {
      type: 'object',
      properties: {
        postId: { type: 'string', description: 'Identifier of the post to comment on.' },
        body: { type: 'string', description: 'Text content of the comment.' },
      },
      required: ['postId', 'body'],
    },
    outputSchema: commentOutputSchema,
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    async execute({ postId, body }, { signal }) {
      if (typeof postId !== 'string' || !postId) {
        return { error: 'Pass the ID of the post; list_posts returns valid IDs.' };
      }
      if (typeof body !== 'string') {
        return { error: 'Pass the comment body as text.' };
      }
      if (!body.trim()) {
        return { error: 'The comment body must not be blank.' };
      }
      try {
        return { comment: await createComment(postId, body.trim(), signal) };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<DeleteCommentInput, DeleteCommentResult>({
    name: 'delete_comment',
    description:
      'Permanently deletes a comment from a blog post. Use only when the user explicitly asks to remove a comment.',
    inputSchema: {
      type: 'object',
      properties: {
        postId: { type: 'string', description: 'Identifier of the post the comment belongs to.' },
        commentId: { type: 'string', description: 'Identifier of the comment to delete.' },
      },
      required: ['postId', 'commentId'],
    },
    annotations: { readOnlyHint: false, consequentialHint: true },
    async execute({ postId, commentId }, { signal }) {
      if (typeof postId !== 'string' || !postId) {
        return { error: 'Pass the ID of the post; list_posts returns valid IDs.' };
      }
      if (typeof commentId !== 'string' || !commentId) {
        return { error: 'Pass the ID of the comment to delete; list_comments returns valid IDs.' };
      }
      try {
        await deleteComment(postId, commentId, signal);
        return { deleted: commentId };
      } catch (error) {
        if (signal.aborted) throw error;
        return { error: errorMessage(error) };
      }
    },
  });

  useWebMCP<Record<string, never>, SettingsResult>({
    name: 'get_settings',
    description:
      "Reads the blog's current title and color theme. Use before changing settings or when the user asks how the blog is configured.",
    inputSchema: { type: 'object', properties: {} },
    outputSchema: settingsOutputSchema,
    annotations: { readOnlyHint: true },
    execute() {
      return { settings: loadSettings() };
    },
  });

  useWebMCP<UpdateSettingsInput, SettingsResult>({
    name: 'update_settings',
    description:
      "Changes the blog's title, color theme, or both. Use when the user asks to rename the blog or switch between light and dark mode.",
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'New blog title; omit to keep the current one.' },
        theme: {
          type: 'string',
          enum: ['system', 'light', 'dark'],
          description: 'New color theme; omit to keep the current one.',
        },
      },
    },
    outputSchema: settingsOutputSchema,
    annotations: { readOnlyHint: false },
    execute({ title, theme }) {
      if (title !== undefined && typeof title !== 'string') {
        return { error: 'The title must be text.' };
      }
      if (theme !== undefined && theme !== 'system' && theme !== 'light' && theme !== 'dark') {
        return { error: 'Pass one of the supported themes.' };
      }
      if (title === undefined && theme === undefined) {
        return { error: 'Pass a new title, a new theme, or both.' };
      }
      if (title !== undefined && !title.trim()) {
        return { error: 'The title must not be blank.' };
      }
      const current = loadSettings();
      const next: Settings = {
        title: title !== undefined ? title.trim() : current.title,
        theme: theme ?? current.theme,
      };
      saveSettings(next);
      return { settings: next };
    },
  });

  return null;
}
