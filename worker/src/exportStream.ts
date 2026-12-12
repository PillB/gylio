/**
 * The body of GET /api/me/export, sent one page of records per read.
 *
 * Why a page per read: a person may hold thousands of records of up to 64 KB each. If every page were queued at once,
 * a slow download would hold them all in the Worker's 128 MB of memory. With a high-water mark of 0, the next page is
 * read from D1 only when the reader asks for more bytes, so at most one page is in memory at a time.
 */
export type ExportParts<T> = {
  /** Text before the first record, such as `{"exportedAt":1,"records":[`. */
  head: string;
  /** The first page, already read, so a failure on it can still change the status code. */
  first: T[];
  pageSize: number;
  /** The page after this row, or an empty list. */
  next: (last: T) => Promise<T[]>;
  encode: (row: T) => string;
  /** Text after the last record, such as `],"reports":[]}`. */
  tail: () => string;
  /** Runs once when the body ends, fails or is cancelled (used to meter the reads). Must not throw. */
  onEnd: () => void;
};

export const exportBody = <T>(parts: ExportParts<T>): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  let started = false;
  let last: T | undefined;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    parts.onEnd();
  };
  // The next piece of text: the head and first page on the first read, then one more page per read.
  const nextText = async (): Promise<{ text: string; done: boolean }> => {
    const page = started ? await parts.next(last as T) : parts.first;
    const records = page.map(parts.encode).join(',');
    const text = started ? (records && last !== undefined ? `,${records}` : records) : parts.head + records;
    started = true;
    last = page.at(-1) ?? last;
    return { text, done: page.length < parts.pageSize };
  };

  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const { text, done } = await nextText();
          controller.enqueue(encoder.encode(done ? text + parts.tail() : text));
          if (done) {
            controller.close();
            end();
          }
        } catch (error) {
          // The body is already partly sent, so the status cannot change; a cut-off body is invalid JSON, never a short valid file.
          console.error('Export failed mid-stream', error instanceof Error ? error.message : 'unknown');
          controller.error(error);
          end();
        }
      },
      cancel: end,
    },
    new CountQueuingStrategy({ highWaterMark: 0 }),
  );
};
