/**
 * dataFile — download all Gylio data as one JSON file, and read one back.
 * The file format is versioned so a future change can still read old files.
 */
import type { Snapshot } from './accountSync';

export const FILE_FORMAT = 'gylio-data';
export const FILE_VERSION = 1;

export function buildDataFile(data: Snapshot, exportedAt: string): string {
  return JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, exportedAt, data }, null, 2);
}

/** Parses a data file; throws a readable Error for anything that isn't one. */
export function parseDataFile(text: string): { exportedAt: string; data: Snapshot } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('not_json');
  }
  const file = parsed as { format?: unknown; version?: unknown; exportedAt?: unknown; data?: unknown };
  if (file?.format !== FILE_FORMAT || file.version !== FILE_VERSION) throw new Error('not_gylio');
  const data = file.data as Record<string, unknown>;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not_gylio');
  if (!Object.values(data).every((v) => typeof v === 'string')) throw new Error('not_gylio');
  return { exportedAt: String(file.exportedAt ?? ''), data: data as Snapshot };
}

/** How many things the file holds (tasks, events, budgets and so on), so a person can tell files apart. */
export function countEntries(data: Snapshot): number {
  try {
    const tables = JSON.parse(String((data as Record<string, string>).gylio_sqlite ?? '{}')) as Record<string, { rows?: unknown[] }>;
    // Reward progress is one running total the app keeps, not something the person added.
    return Object.entries(tables).reduce((sum, [name, table]) => sum + (name === 'rewards_progress' ? 0 : table?.rows?.length ?? 0), 0);
  } catch {
    return 0;
  }
}
