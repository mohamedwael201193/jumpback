// Drift test (F-11) — IDENTITY_BRIEF.md §5.4 hero-direction lock.
//
// The brief is the authority; tokens.css must match it. A token change
// requires a brief amendment first — if this test fails, the tokens drifted,
// fix the tokens, never the test.
//
// The brief itself lives OUTSIDE this repo
// (~/workspace/jumpback-build/design/IDENTITY_BRIEF.md), so the brief
// cross-check runs only when the file is present (locally); on CI it is
// skipped and the locked values below — copied verbatim from brief §5.4 —
// are the assertion source.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKENS = readFileSync(
  new URL('./tokens.css', import.meta.url),
  'utf8',
);
const BRIEF = new URL(
  '../../../../../jumpback-build/design/IDENTITY_BRIEF.md',
  import.meta.url,
);
const briefPath = fileURLToPath(BRIEF);
const briefPresent = existsSync(briefPath);

/** Extract a `--token: value;` declaration from tokens.css. */
function token(name: string): string {
  const m = TOKENS.match(new RegExp(`--${name}:\\s*([^;]+);`));
  expect(m, `token --${name} must exist in tokens.css`).not.toBeNull();
  return m![1].trim();
}

describe('drift — display faces (§5.4 two-face system)', () => {
  it('H1 is Oswald condensed, H2s + leadline are Fraunces', () => {
    expect(token('jb-display-cond')).toContain('Oswald');
    expect(token('jb-display')).toContain('Fraunces');
    expect(token('jb-display-cond')).not.toContain('Fraunces');
    expect(token('jb-display')).not.toContain('Oswald');
  });

  it('hero H1 size is the locked clamp', () => {
    expect(token('jb-text-display')).toBe('clamp(3.25rem, 11vw, 8rem)');
  });
});

describe('drift — accent tokens (§5.4: amber is graphic-only, never a button)', () => {
  it('amber accent tokens match the lock', () => {
    expect(token('jb-accent')).toBe('#c2410c');
    expect(token('jb-accent-ink')).toBe('#9a3412');
    expect(token('jb-accent-fill')).toBe('#9a3412');
    expect(token('jb-accent-deep')).toBe('#7c2d12');
    expect(token('jb-accent-soft')).toBe('#fdeee3');
  });

  it('primary buttons are ink-black pills, not amber', () => {
    const m = TOKENS.match(/\.jb-btn--primary\s*\{[^}]*\}/);
    expect(m, '.jb-btn--primary rule must exist').not.toBeNull();
    expect(m![0]).toContain('background: var(--jb-ink)');
    expect(m![0]).not.toContain('var(--jb-accent');
  });
});

describe('drift — mascot colours + icy ground (§5.4 hero colour lock)', () => {
  it('mascot flat colours match the lock', () => {
    expect(token('jb-purple')).toBe('#7c3aed');
    expect(token('jb-purple-deep')).toBe('#5b21b6');
    expect(token('jb-blue')).toBe('#2563eb');
    expect(token('jb-blue-deep')).toBe('#1d4ed8');
    expect(token('jb-blue-light')).toBe('#60a5fa');
    expect(token('jb-green')).toBe('#22c55e');
    expect(token('jb-green-text')).toBe('#166534');
  });

  it('icy hero ground matches the lock', () => {
    expect(token('jb-ice')).toBe('#dceeff');
    expect(token('jb-ice-deep')).toBe('#bfe0ff');
  });

  it('status colours match the lock', () => {
    expect(token('jb-ok')).toBe('#157a3a');
    expect(token('jb-warn')).toBe('#9a5b00');
    expect(token('jb-bad')).toBe('#b42318');
  });
});

describe.skipIf(!briefPresent)(
  'drift — brief cross-check (runs only where the brief file exists)',
  () => {
    it('brief §5.4 still states the same lock these tests encode', () => {
      // Read inside the test, not at collection time: on CI the brief file
      // does not exist and the suite is skipped, so a top-of-describe read
      // throws ENOENT during vitest collection even when skipped.
      const brief = readFileSync(briefPath, 'utf8');
      expect(brief).toContain('Two-face type system');
      expect(brief).toContain('clamp(3.25rem, 11vw, 8rem)');
      expect(brief).toContain('#7c3aed');
      expect(brief).toContain('#2563eb');
      expect(brief).toContain('#22c55e');
      expect(brief).toContain('#166534');
      expect(brief).toContain('#dceeff');
      expect(brief).toContain('#bfe0ff');
      expect(brief).toContain('#c2410c');
      expect(brief).toContain('ink-black');
      expect(brief).toContain('drift.test.ts');
    });
  },
);
