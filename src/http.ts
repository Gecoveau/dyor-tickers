const TIMEOUT = 8000;

/** The provider answered, but has nothing matching what the user typed. */
export class NotFoundError extends Error {}

/** GET JSON with a hard timeout so a stalled request surfaces as an error. */
export async function getJson<T>(url: URL): Promise<T> {
  const res = await fetch(url, {
    // A browser-like UA avoids Yahoo's default-agent blocking.
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(TIMEOUT)
  });
  if (!res.ok) {
    throw new HttpError(res.status, Number(res.headers.get("retry-after")) || undefined);
  }
  return (await res.json()) as T;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    /** Seconds the server asked us to wait, if it said. */
    readonly retryAfter?: number
  ) {
    super(`HTTP ${status}`);
  }
}
