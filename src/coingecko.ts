import { getJson, HttpError, NotFoundError } from "./http";
import type { Quote, SearchResult } from "./types";

const API = "https://api.coingecko.com/api/v3";
const BATCH_WINDOW = 200; // ms to collect coins before sending one request
const MAX_IDS = 250; // CoinGecko's page-size limit
const FX_TTL = 60 * 60_000;
const MISSING_TTL = 10 * 60_000;

type MarketRow = {
  id: string;
  symbol?: string;
  current_price?: number | null;
  price_change_percentage_24h?: number | null;
  image?: string;
  sparkline_in_7d?: { price?: number[] };
};

// The public tier is shared per IP, so one 429 pauses every CoinGecko call.
let pausedUntil = 0;

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  if (Date.now() < pausedUntil) {
    throw new HttpError(429);
  }
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  try {
    return await getJson<T>(url);
  } catch (err) {
    if (err instanceof HttpError && err.status === 429) {
      const seconds = Math.min(300, Math.max(15, err.retryAfter ?? 60));
      pausedUntil = Date.now() + seconds * 1000;
    }
    throw err;
  }
}

// ── Batching ────────────────────────────────────────────────────────

type Waiter = { resolve(row: MarketRow | undefined): void; reject(err: unknown): void };
const queues = new Map<string, Map<string, Waiter[]>>();

/** Queue a coin; every coin queued in the same window shares one request. */
function requestCoin(coin: string, vs: string): Promise<MarketRow | undefined> {
  return new Promise((resolve, reject) => {
    let queue = queues.get(vs);
    if (!queue) {
      queue = new Map();
      queues.set(vs, queue);
      setTimeout(() => void flush(vs), BATCH_WINDOW);
    }
    queue.set(coin, [...(queue.get(coin) ?? []), { resolve, reject }]);
  });
}

async function flush(vs: string): Promise<void> {
  const entries = [...(queues.get(vs) ?? [])];
  queues.delete(vs);

  for (let i = 0; i < entries.length; i += MAX_IDS) {
    const chunk = entries.slice(i, i + MAX_IDS);
    try {
      const rows = await get<MarketRow[]>("/coins/markets", {
        vs_currency: vs,
        ids: chunk.map(([coin]) => coin).join(","),
        per_page: String(MAX_IDS),
        sparkline: "true"
      });
      const byId = new Map(rows.map((r) => [r.id, r]));
      chunk.forEach(([coin, waiters]) => waiters.forEach((w) => w.resolve(byId.get(coin))));
    } catch (err) {
      chunk.forEach(([, waiters]) => waiters.forEach((w) => w.reject(err)));
    }
  }
}

// ── Quotes ──────────────────────────────────────────────────────────

/** Tickers typed as symbols ("BTC"), resolved to CoinGecko ids. */
const aliases = new Map<string, string>();
const missing = new Map<string, number>();

/** Look up a coin by CoinGecko id, falling back to its symbol or name. */
export async function fetchCryptoQuote(ticker: string, currency: string): Promise<Quote> {
  const typed = ticker.toLowerCase();
  if (Date.now() - (missing.get(typed) ?? 0) < MISSING_TTL) {
    throw new NotFoundError(ticker);
  }

  let row = await requestCoin(aliases.get(typed) ?? typed, currency);
  if (!row) {
    // Results come back ranked, so the first exact match is the well-known coin.
    const match = (await searchCoins(typed)).find(
      (c) => c.symbol.toLowerCase() === typed || c.name.toLowerCase() === typed
    );
    row = match && (await requestCoin(match.id, currency));
    if (!match || !row) {
      missing.set(typed, Date.now());
      throw new NotFoundError(ticker);
    }
    aliases.set(typed, match.id);
  }
  if (typeof row.current_price !== "number") {
    throw new NotFoundError(ticker);
  }

  return {
    price: row.current_price,
    changePct: row.price_change_percentage_24h ?? null,
    symbol: (row.symbol ?? ticker).toUpperCase(),
    currency,
    history: await last24h(row, row.current_price, currency),
    logoUrl: row.image
  };
}

/** The final day of the bundled hourly series, ending on the live price. */
async function last24h(row: MarketRow, price: number, vs: string): Promise<number[]> {
  const usd = (row.sparkline_in_7d?.price ?? []).slice(-24);
  if (usd.length < 2) {
    return [];
  }
  // The series is always in USD, whatever vs_currency was requested.
  const rate = vs === "usd" ? 1 : ((await usdRate(vs)) ?? price / usd[usd.length - 1]);
  return [...usd.map((p) => p * rate), price];
}

const rates = new Map<string, { at: number; rate: number }>();

async function usdRate(vs: string): Promise<number | undefined> {
  const hit = rates.get(vs);
  if (hit && Date.now() - hit.at < FX_TTL) {
    return hit.rate;
  }
  try {
    const { bitcoin } = await get<{ bitcoin: Record<string, number> }>("/simple/price", {
      ids: "bitcoin",
      vs_currencies: `usd,${vs}`
    });
    const rate = bitcoin[vs] / bitcoin.usd;
    if (Number.isFinite(rate)) {
      rates.set(vs, { at: Date.now(), rate });
      return rate;
    }
  } catch {
    // fall through to the last known rate
  }
  return hit?.rate;
}

export async function searchCoins(query: string): Promise<SearchResult[]> {
  const data = await get<{
    coins?: Array<{ id: string; symbol: string; name: string; market_cap_rank: number | null }>;
  }>("/search", { query });
  return (data.coins ?? []).map((c) => ({
    id: c.id,
    symbol: c.symbol.toUpperCase(),
    name: c.name,
    detail: c.market_cap_rank ? `#${c.market_cap_rank}` : ""
  }));
}
