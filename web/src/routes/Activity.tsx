import { Link } from 'react-router-dom';

export default function Activity() {
  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Activity</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>Every row is a real devnet transaction</h1>
        <p className="jb-sub" style={{ marginTop: 6 }}>
          Nothing appears here until it is on chain.
        </p>
      </section>
      <Link className="jb-btn jb-btn--ghost" to="/app">Back to overview</Link>
    </div>
  );
}
