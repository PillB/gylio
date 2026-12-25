import { beforeEach, describe, expect, it } from 'vitest';
import { calibrationSamples } from '../timetracking/trackedTime';
import { MAX_RECORDS, SUGGESTION_LOG_KEY, readSuggestionLog, recordSuggestion, scoreSuggestions, typedEstimateById, type SuggestionInfo } from './suggestionLog';

const info = (over: Partial<SuggestionInfo> = {}): SuggestionInfo => ({ typedMin: 30, suggestedMin: 40, ratio: 1.25, basis: 'default-buffer', accepted: true, ...over });

beforeEach(() => localStorage.clear());

describe('suggestion log storage', () => {
  it('round-trips a record and keeps one record per task', () => {
    recordSuggestion(7, info());
    recordSuggestion(7, info({ accepted: false }));
    const log = readSuggestionLog();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ taskId: 7, typedMin: 30, accepted: false });
  });

  it('keeps only the newest records', () => {
    for (let id = 1; id <= MAX_RECORDS + 5; id += 1) recordSuggestion(id, info());
    const log = readSuggestionLog();
    expect(log).toHaveLength(MAX_RECORDS);
    expect(log[0].taskId).toBe(6);
  });

  it('skips damaged records and survives damaged storage', () => {
    localStorage.setItem(SUGGESTION_LOG_KEY, JSON.stringify([{ taskId: 1 }, { ...info(), taskId: 2, at: 'x' }, null, 'junk']));
    expect(readSuggestionLog().map((r) => r.taskId)).toEqual([2]);
    localStorage.setItem(SUGGESTION_LOG_KEY, '{not json');
    expect(readSuggestionLog()).toEqual([]);
  });

  it('reports false instead of throwing when storage is full', () => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    try {
      expect(recordSuggestion(1, info())).toBe(false);
    } finally {
      Storage.prototype.setItem = real;
    }
  });
});

describe('scoreSuggestions against known outcomes', () => {
  const rec = (taskId: number, over: Partial<SuggestionInfo>) => ({ ...info(over), taskId, at: '2026-12-25T00:00:00Z' });
  it('computes shares and errors by hand-checkable numbers', () => {
    // typed 30 / suggested 40. Actuals: 35 (over typed, within suggested), 50 (over both), 25 (within both).
    const log = [rec(1, {}), rec(2, {}), rec(3, { accepted: false })];
    const score = scoreSuggestions(log, new Map([[1, 35], [2, 50], [3, 25]]));
    expect(score).toEqual({
      n: 3,
      acceptedShare: 2 / 3,
      withinSuggested: 2 / 3,
      withinTyped: 1 / 3,
      maeSuggestedMin: (5 + 10 + 15) / 3,
      maeTypedMin: (5 + 20 + 5) / 3,
    });
  });
  it('leaves out tasks with no actual time instead of counting them as misses, and gives null for none', () => {
    expect(scoreSuggestions([rec(1, {})], new Map())).toBeNull();
    expect(scoreSuggestions([rec(1, {}), rec(2, {})], new Map([[2, 20]]))?.n).toBe(1);
  });
});

describe('typed estimates feed the calibration, not the buffered number', () => {
  const done = (id: number, estimateMin: number) => ({ id, status: 'completed', estimateMin, timeLog: [{ type: 'focus', actualSeconds: 60 * 60 }] });
  it('measures a taken suggestion against what was typed', () => {
    // typed 30, took 40 (stored estimate 40), took 60 minutes. Ratio is 2.0 against the typed 30, 1.5 against the stored 40.
    const tasks = [done(1, 40)];
    expect(calibrationSamples(tasks)[0].estimateMin).toBe(40);
    const typed = typedEstimateById([{ ...info(), taskId: 1, at: 'x' }]);
    expect(calibrationSamples(tasks, typed)[0]).toEqual({ estimateMin: 30, actualMin: 60 });
  });
  it('ignores records where the suggestion was shown but not taken', () => {
    expect(typedEstimateById([{ ...info({ accepted: false }), taskId: 1, at: 'x' }]).size).toBe(0);
  });
  it('stops overriding once the person edits the estimate afterwards (review finding)', () => {
    const typed = typedEstimateById([{ ...info(), taskId: 1, at: 'x' }]);
    // took 40 (typed 30), later corrected the task to 90 and worked 60: that is 60 against their own 90, not against 30.
    expect(calibrationSamples([done(1, 90)], typed)[0]).toEqual({ estimateMin: 90, actualMin: 60 });
  });
});

import { isPersonalKey } from '../../core/account/deviceOwner';
describe('the log belongs to the person, not the device', () => {
  it('is set aside with the rest of their data when another account signs in', () => {
    expect(isPersonalKey(SUGGESTION_LOG_KEY)).toBe(true);
  });
});

import { collectSnapshot, isDeviceOnly } from '../account/accountSync';
describe('the log never leaves the device', () => {
  it('is left out of the account snapshot that syncs to the server and of the data download', () => {
    expect(isDeviceOnly(SUGGESTION_LOG_KEY)).toBe(true);
    recordSuggestion(1, info());
    localStorage.setItem('some-other-key', 'x');
    const snapshot = collectSnapshot(localStorage);
    expect(Object.keys(snapshot)).not.toContain(SUGGESTION_LOG_KEY);
    expect(Object.keys(snapshot)).toContain('some-other-key');
  });
});
<<<<<<< HEAD

import { actualMinutesByTask } from './suggestionLog';
describe('actualMinutesByTask', () => {
  it('counts only finished tasks with worked time', () => {
    const minutesOf = (log: ReadonlyArray<{ actualSeconds: number }> | null | undefined) => Math.round((log ?? []).reduce((s, e) => s + e.actualSeconds, 0) / 60);
    const map = actualMinutesByTask(
      [
        { id: 1, status: 'completed', timeLog: [{ type: 'focus', actualSeconds: 1800 }] },
        { id: 2, status: 'pending', timeLog: [{ type: 'focus', actualSeconds: 1800 }] },
        { id: 3, status: 'completed', timeLog: [] },
      ],
      minutesOf,
    );
    expect([...map.entries()]).toEqual([[1, 30]]);
  });
});
=======
>>>>>>> origin/main
