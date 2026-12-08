import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="jb-card" style={{ maxWidth: 420 }}>
        <div className="jb-eyebrow">404</div>
        <h1 className="jb-h2" style={{ margin: '6px 0 8px' }}>That page is not on the ladder</h1>
        <p className="jb-lead" style={{ marginBottom: 14 }}>The app lives at /app. Nothing was lost.</p>
        <Link className="jb-btn jb-btn--primary" to="/app">Open the app</Link>
      </div>
    </div>
  );
}
