/** The export body reads the next page only when the download asks for more bytes, so a slow reader never piles pages up in memory. */
import { describe, expect, it, vi } from 'vitest';
import { exportBody } from '../src/exportStream';

const pages = (count: number, size: number) => Array.from({ length: count }, (_, p) => Array.from({ length: size }, (_, i) => p * size + i));

const build = (all: number[][], overrides: Partial<Parameters<typeof exportBody<number>>[0]> = {}) => {
  const next = vi.fn(async (last: number) => all.find((page) => page[0] === last + 1) ?? []);
  const onEnd = vi.fn();
  const body = exportBody<number>({ head: '{"records":[', first: all[0] ?? [], pageSize: 3, next, encode: String, tail: () => '],"reports":[]}', onEnd, ...overrides });
  return { body, next, onEnd };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const text = new TextDecoder();

describe('export body', () => {
  it('reads one more page per read, and none ahead of the reader', async () => {
    const { body, next, onEnd } = build(pages(4, 3));
    const reader = body.getReader();
    await settle();
    expect(next).not.toHaveBeenCalled(); // nothing asked for yet, nothing read
    let out = text.decode((await reader.read()).value);
    await settle();
    expect(next).toHaveBeenCalledTimes(0); // the first page was already in hand
    out += text.decode((await reader.read()).value);
    await settle();
    expect(next).toHaveBeenCalledTimes(1);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      out += text.decode(value);
    }
    // Four full pages, then one empty read that ends the list.
    expect(next).toHaveBeenCalledTimes(4);
    expect(JSON.parse(out)).toEqual({ records: [...Array(12).keys()], reports: [] });
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no records', []],
    ['a short first page', [[0, 1]]],
    ['a short last page', [[0, 1, 2], [3]]],
  ])('is valid JSON with %s', async (_name, all) => {
    const { body } = build(all);
    expect(await new Response(body).json()).toEqual({ records: all.flat(), reports: [] });
  });

  it('ends as invalid JSON, never a short valid file, when a later page fails, and still meters once', async () => {
    const { body, onEnd } = build(pages(2, 3), { next: async () => Promise.reject(new Error('D1 down')) });
    await expect(new Response(body).text()).rejects.toThrow('D1 down');
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('meters once when the download is abandoned, and reads nothing more', async () => {
    const { body, next, onEnd } = build(pages(4, 3));
    const reader = body.getReader();
    await reader.read();
    await reader.cancel();
    await settle();
    expect(next).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
