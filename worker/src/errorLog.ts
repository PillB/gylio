/**
 * One JSON line for an error the Worker did not expect. With the per-request invocation log off (it cost the daily log
 * allowance on every request), this line is all Workers Logs keeps about a failed request, so it carries what is needed
 * to find the cause and nothing about the person: the route pattern (`/api/:entity/:id`, never the ids in the path),
 * the method, the error's class and the first 200 characters of its message, and Cloudflare's request id (cf-ray) to
 * match it with the request in the dashboard. No body, header value, query or user id.
 */
const MAX_MESSAGE = 200;

export type ErrorContext = { method: string; route: string; ray: string | undefined };

export const errorLogLine = (error: unknown, context: ErrorContext): string => {
  const isError = error instanceof Error;
  return JSON.stringify({
    event: 'unhandled_error',
    method: context.method,
    route: context.route,
    error: isError ? error.name : typeof error,
    message: isError ? error.message.slice(0, MAX_MESSAGE) : '',
    ray: context.ray ?? null,
  });
};
