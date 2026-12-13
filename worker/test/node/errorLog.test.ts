import { describe, expect, it } from 'vitest';
import { errorLogLine } from '../../src/errorLog';

describe('the error log line', () => {
  it('names the route pattern, method, error class and request id as one JSON object', () => {
    const line = errorLogLine(new TypeError('cannot read properties of undefined'), { method: 'PUT', route: '/api/:entity/:id', ray: '8f1c2d3e4a5b6c7d-LIM' });
    expect(JSON.parse(line)).toEqual({ event: 'unhandled_error', method: 'PUT', route: '/api/:entity/:id', error: 'TypeError', message: 'cannot read properties of undefined', ray: '8f1c2d3e4a5b6c7d-LIM' });
  });

  it('keeps at most 200 characters of the message, and handles a thrown value that is not an Error', () => {
    const long = JSON.parse(errorLogLine(new Error('x'.repeat(500)), { method: 'GET', route: '/api/sync/pull', ray: undefined }));
    expect(long.message).toHaveLength(200);
    expect(long.ray).toBeNull();
    expect(JSON.parse(errorLogLine('boom', { method: 'GET', route: '/api/me', ray: 'r' }))).toMatchObject({ error: 'string', message: '' });
  });
});
