import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../../../../worker/src/schemas';
import { shortTitle, TASK_TITLE_MAX } from './titleLimits';

describe('task title limits', () => {
  it('matches the longest title the Worker accepts, so a title the form allows is never refused at sync', () => {
    expect(TASK_TITLE_MAX).toBe(SCHEMAS.tasks.title.maxLength);
  });

  it('leaves short titles alone and cuts long ones with an ellipsis within the limit', () => {
    expect(shortTitle('Call the dentist')).toBe('Call the dentist');
    const cut = shortTitle('A'.repeat(5000));
    expect(cut).toHaveLength(60);
    expect(cut.endsWith('…')).toBe(true);
  });

  it('does not leave a space before the ellipsis and copes with a missing title', () => {
    expect(shortTitle('abcd efghij', 6)).toBe('abcd…');
    expect(shortTitle(undefined)).toBe('');
  });
});
