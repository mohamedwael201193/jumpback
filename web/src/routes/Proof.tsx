import { Link } from 'react-router-dom';

export default function Proof() {
  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Proof</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>What is proven, and where to check it</h1>
      </section>
      <Link className="jb-btn jb-btn--ghost" to="/app">Back to overview</Link>
    </div>
  );
}
