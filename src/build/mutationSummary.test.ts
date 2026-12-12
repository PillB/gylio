import { describe, expect, it } from 'vitest';
import { summarize, toMarkdown } from '../../scripts/mutation-summary.mjs';

// The shape of Stryker's JSON report (mutation-testing-report-schema), cut down to the fields the summary reads.
const mutant = (status: string, line: number, mutatorName = 'EqualityOperator', replacement = 'a <= b') => ({ status, mutatorName, replacement, location: { start: { line, column: 1 } } });

const report = {
  files: {
    'src/b.ts': { mutants: [mutant('Killed', 1), mutant('Survived', 9, 'ArithmeticOperator', 'a - b'), mutant('CompileError', 3)] },
    'src/a.ts': { mutants: [mutant('Killed', 4), mutant('Timeout', 5), mutant('NoCoverage', 2), mutant('Ignored', 7)] },
  },
};

describe('mutation summary', () => {
  it('scores detected over detected plus undetected, leaving out mutants that never ran', () => {
    const { total, files } = summarize(report);
    // Detected: 1 + 2 = 3. Undetected: 1 survived + 1 not covered = 2. Compile errors and ignored ones count nowhere.
    expect(total).toEqual({ detected: 3, undetected: 2, score: 60 });
    expect(files.map((f) => [f.file, f.score])).toEqual([['src/a.ts', (100 * 2) / 3], ['src/b.ts', 50]]);
  });

  it('lists every undetected change by file and line, so the missing test can be written', () => {
    expect(summarize(report).survivors).toEqual([
      { file: 'src/a.ts', line: 2, mutator: 'EqualityOperator', replacement: 'a <= b', status: 'NoCoverage' },
      { file: 'src/b.ts', line: 9, mutator: 'ArithmeticOperator', replacement: 'a - b', status: 'Survived' },
    ]);
  });

  it('writes the score, the table and the survivors, and says so when there are none', () => {
    const text = toMarkdown(summarize(report));
    expect(text).toContain('Mutation score: **60.0%** (3 detected, 2 not detected)');
    expect(text).toContain('- src/b.ts:9 ArithmeticOperator (Survived): `a - b`');
    expect(toMarkdown(summarize({ files: { 'x.ts': { mutants: [mutant('Killed', 1)] } } }))).toContain('Every change was noticed by a test.');
  });
});
