// Money-format tests (F-11) — adversarial N-2, the double-dollar typo.
//
// Root cause: a literal "$" written as JSX TEXT directly before an
// interpolation, e.g. `+$${value}`, renders TWO dollar signs — JSX treats
// the "$" before "{" as literal text, and the interpolated value carries
// its own "$". Round-2 evidence: `+$$1.707` in route-ticket.png.
// The fix is to format through fmtSignedUsd / fmtUsd inside a JSX
// expression, never a literal "$" before an interpolation.
//
// Two guards:
//  (a) unit tests — the two formatters never emit "$$" / "−$$";
//  (b) source scan — no shipped .ts/.tsx line contains a literal "$$"
//      outside a template literal (inside backticks, `+$${x}` is correct:
//      the first "$" is literal text and "${x}" interpolates the number,
//      rendering a single "$" — e.g. LadderSvg / Receipt / characters /
//      App.tsx all use that correct form).
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fmtUsd } from './live';
import { fmtSignedUsd } from './components/steal';

describe('fmtUsd / fmtSignedUsd — one dollar sign, always', () => {
  it('fmtUsd formats with a single leading $', () => {
    expect(fmtUsd(2.86)).toBe('$2.86');
    expect(fmtUsd(1.707, 3)).toBe('$1.707');
    expect(fmtUsd(0)).toBe('$0.00');
    expect(fmtUsd(100)).toBe('$100.00');
  });

  it('fmtSignedUsd prefixes + / − and keeps a single $', () => {
    expect(fmtSignedUsd(1.707574)).toBe('+$1.708');
    expect(fmtSignedUsd(1.707574, 3)).toBe('+$1.708');
    expect(fmtSignedUsd(-1.5)).toBe('−$1.500');
    expect(fmtSignedUsd(0)).toBe('+$0.000');
    expect(fmtSignedUsd(2.86, 2)).toBe('+$2.86');
  });

  it('no formatter output ever contains "$$" or "−$$"', () => {
    const samples = [0, 0.001, 1.707574, 2.86, 12, 100, 1000.5, -0.5, -12.34];
    for (const n of samples) {
      for (const d of [2, 3, 4]) {
        expect(fmtUsd(n, d)).not.toContain('$$');
        expect(fmtSignedUsd(n, d)).not.toContain('$$');
        expect(fmtSignedUsd(n, d)).not.toContain('−$$');
      }
    }
  });
});

describe('source scan — no literal "$$" outside template literals', () => {
  const SRC = new URL('./', import.meta.url).pathname;

  function walk(dir: string): string[] {
    const out: string[] = [];
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) {
        if (e !== 'node_modules') out.push(...walk(p));
      } else if (/\.tsx?$/.test(e) && !/\.test\.tsx?$/.test(e)) {
        out.push(p);
      }
    }
    return out;
  }

  /**
   * Strip template-literal spans from one line, tracking multi-line
   * template literals across lines via backtick parity. A "$$" that
   * survives stripping is a literal double-dollar in code or JSX text —
   * the N-2 bug. Escaped backticks (\`) do not toggle the state.
   */
  function stripTemplates(lines: string[]): string[] {
    let inTemplate = false;
    return lines.map((line) => {
      let out = '';
      let i = 0;
      while (i < line.length) {
        const ch = line[i];
        if (ch === '\\' && i + 1 < line.length) {
          if (!inTemplate) out += line.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (ch === '`') {
          inTemplate = !inTemplate;
          i += 1;
          continue;
        }
        if (!inTemplate) out += ch;
        i += 1;
      }
      return out;
    });
  }

  it('no shipped source line renders a double dollar', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const content = readFileSync(file, 'utf8');
      const visible = stripTemplates(content.split('\n'));
      visible.forEach((line, idx) => {
        if (line.includes('$$')) {
          offenders.push(`${file.replace(SRC, 'src/')}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders, 'literal "$$" outside a template literal (N-2)').toEqual([]);
  });
});
