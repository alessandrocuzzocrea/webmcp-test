import { BrowserRouter, Link, Route, Routes } from 'react-router';
import BlogTools from './BlogTools';
import ChatPanel from './ChatPanel';
import HomePage from './pages/HomePage';
import PostPage from './pages/PostPage';
import EditPage from './pages/EditPage';
import NewPostPage from './pages/NewPostPage';

export default function App() {
  return (
    <BrowserRouter>
      <BlogTools />
      <div className="layout">
        <main className="page">
          <h1>
            <Link to="/" className="brand">
              Blog
            </Link>
          </h1>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/post/new" element={<NewPostPage />} />
            <Route path="/post/:id" element={<PostPage />} />
            <Route path="/post/:id/edit" element={<EditPage />} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Routes>
        </main>
        <ChatPanel />
      </div>
    </BrowserRouter>
  );
}
