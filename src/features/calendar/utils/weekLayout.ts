/**
 * Where each event goes in the week grid. An overnight event is cut at midnight into one block per day, events at
 * the same time sit side by side, and the hours shown stretch to fit. Before, a 22:00 to 02:00 event was a
 * sliver, a 05:00 one was drawn at 06:00, and one of two events at the same time hid the other.
 */
import { eventSpan, nextDay, startOfDay } from './eventSpan';

/** The hours shown when nothing is earlier or later. */
export const DEFAULT_HOUR_START = 6;
export const DEFAULT_HOUR_END = 22;
/** A block is never treated as shorter than this, so short events still count as overlapping when drawn. */
const MIN_HOURS = 0.5;

type Timed = { startDate: string; endDate?: string | null };

export type Block<T> = {
  event: T;
  /** Hours after local midnight, 0 to 24. */
  start: number;
  end: number;
  /** Which of `columns` side-by-side places this block takes. */
  column: number;
  columns: number;
};

export type WeekLayout<T> = { hourStart: number; hourEnd: number; days: Block<T>[][] };

const hourOf = (date: Date) => date.getHours() + date.getMinutes() / 60;

const blockOn = <T extends Timed>(event: T, day: Date): Block<T> | null => {
  const span = eventSpan(event);
  const from = startOfDay(day);
  const to = nextDay(day);
  if (!span || span.start >= to || span.end <= from) return null;
  const start = span.start < from ? 0 : hourOf(span.start);
  const end = span.end >= to ? 24 : hourOf(span.end);
  return { event, start: Math.min(start, 24 - MIN_HOURS), end: Math.max(end, Math.min(start, 24 - MIN_HOURS) + MIN_HOURS), column: 0, columns: 1 };
};

/** Gives blocks that overlap their own column; every block of one overlapping group gets the group's width. */
const sideBySide = <T>(blocks: Block<T>[]): Block<T>[] => {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Block<T>[] = [];
  let columnEnds: number[] = [];
  const close = () => group.forEach((block) => { block.columns = columnEnds.length; });
  for (const block of sorted) {
    if (group.length && block.start >= Math.max(...columnEnds)) {
      close();
      group = [];
      columnEnds = [];
    }
    const free = columnEnds.findIndex((end) => end <= block.start);
    block.column = free === -1 ? columnEnds.length : free;
    columnEnds[block.column] = block.end;
    group.push(block);
  }
  close();
  return sorted;
};

export const layoutWeek = <T extends Timed>(events: T[], days: Date[]): WeekLayout<T> => {
  const byDay = days.map((day) => sideBySide(events.flatMap((event) => blockOn(event, day) ?? [])));
  const all = byDay.flat();
  return {
    hourStart: Math.min(DEFAULT_HOUR_START, ...all.map((block) => Math.floor(block.start))),
    hourEnd: Math.max(DEFAULT_HOUR_END, ...all.map((block) => Math.ceil(block.end))),
    days: byDay,
  };
};
