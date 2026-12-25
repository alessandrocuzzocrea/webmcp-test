import { useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import BlogTools from './BlogTools';
import ChatPanel from './ChatPanel';
import HomePage from './pages/HomePage';
import PostPage from './pages/PostPage';
import EditPage from './pages/EditPage';
import NewPostPage from './pages/NewPostPage';
import SettingsPage from './pages/SettingsPage';
import { applyTheme, DEFAULT_SETTINGS, useSettings } from './settings';

export default function App() {
  const [settings] = useSettings();
  const title = settings.title.trim() || DEFAULT_SETTINGS.title;

  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [settings.theme]);

  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <BrowserRouter>
      <BlogTools />
      <div className="layout">
        <main className="page">
          <header className="site-header">
            <h1>
              <Link to="/" className="brand">
                {title}
              </Link>
            </h1>
            <Link to="/settings" className="button-link">
              Settings
            </Link>
          </header>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/post/new" element={<NewPostPage />} />
            <Route path="/post/:id" element={<PostPage />} />
            <Route path="/post/:id/edit" element={<EditPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Routes>
        </main>
        <ChatPanel />
      </div>
    </BrowserRouter>
  );
}
