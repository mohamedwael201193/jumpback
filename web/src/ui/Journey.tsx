export interface Step {
  label: string;
  hint: string;
  state: 'done' | 'now' | 'todo';
}

/**
 * The journey stepper. Done / now / remaining, derived from live state by the
 * caller (wallet connected, quote readable, ticket on chain, receipt held).
 */
export default function Journey({ steps }: { steps: Step[] }) {
  return (
    <ol className="jb-stepper" aria-label="Your journey">
      {steps.map((s, i) => (
        <li key={s.label} className={`jb-step is-${s.state}`}>
          {i < steps.length - 1 && <span className="jb-step__line" aria-hidden="true" />}
          <span className="jb-step__dot" aria-hidden="true">
            {s.state === 'done' ? (
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.5 6.2 5 8.6l4.6-5" />
              </svg>
            ) : (
              i + 1
            )}
          </span>
          <div className="jb-step__label">{i + 1}. {s.label}</div>
          <div className="jb-step__hint">{s.hint}</div>
        </li>
      ))}
    </ol>
  );
}
