export const MAX_BODY_BYTES = 64 * 1024;

/**
 * A request body as a JSON object, or null when it is not one or is over the limit.
 *
 * The limit is in bytes and is applied twice: to the size the request declares, before anything is
 * read, and to what actually arrives. It used to be applied to the decoded text's length, which
 * counts UTF-16 units: a body in an alphabet that takes three bytes a character passed at up to
 * three times the limit, and any body, however large, was read into memory before it was refused.
 */
/** The body's bytes, or null once more than `maxBytes` arrive. A chunked body declares no length, so it is counted as it streams and cancelled at the limit. */
const readCapped = async (req: Request, maxBytes: number): Promise<Uint8Array | null> => {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return all;
};

export const readJson = async (req: Request, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown> | null> => {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (!Number.isFinite(declared) || declared > maxBytes) return null;
  const bytes = await readCapped(req, maxBytes);
  if (!bytes) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};
