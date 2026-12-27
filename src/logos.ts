// Fetches asset logos and caches them as base64 data URIs. Best-effort:
// any failure resolves to null so the tile still renders without a logo.

const MAX_BYTES = 300_000;
const RETRY_AFTER = 10 * 60_000;
const RASTER = new Set(["image/png", "image/jpeg", "image/webp"]);

const logos = new Map<string, string>();
const failed = new Map<string, number>();

export async function fetchLogoDataUri(url: string): Promise<string | null> {
  const hit = logos.get(url);
  if (hit) {
    return hit;
  }
  if (Date.now() - (failed.get(url) ?? 0) < RETRY_AFTER) {
    return null;
  }

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(6000)
    });
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    // Stream Deck's SVG <image> reliably renders raster; skip SVG/other logos.
    if (res.ok && RASTER.has(type)) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 0 && buf.length <= MAX_BYTES) {
        const uri = `data:${type};base64,${buf.toString("base64")}`;
        logos.set(url, uri);
        return uri;
      }
    }
  } catch {
    // fall through
  }
  failed.set(url, Date.now());
  return null;
}
