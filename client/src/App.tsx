import { useEffect, useState } from 'react';

export default function App() {
  const [message, setMessage] = useState('Loading…');

  useEffect(() => {
    fetch('/api/hello')
      .then((res) => res.json() as Promise<{ message: string }>)
      .then((data) => setMessage(data.message));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
      <h1>{message}</h1>
    </main>
  );
}
