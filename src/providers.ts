import { fetchCryptoQuote, searchCoins } from "./coingecko";
import type { AssetType, Quote, SearchResult } from "./types";
import { fetchStockQuote, searchStocks } from "./yahoo";

export type QuoteRequest = { type: AssetType; ticker: string; currency: string };
export type StoredQuote = { at: number; quote: Quote };

// Shorter than the fastest refresh, so it only absorbs bursts (key presses,
// page flips, several tiles of one asset) and never delays a scheduled update.
const FRESH_FOR = 12_000;
const MAX_RESULTS = 8;

const quotes = new Map<string, StoredQuote>();
const inFlight = new Map<string, Promise<Quote>>();

export function quoteKey({ type, ticker, currency }: QuoteRequest): string {
  return type === "stock" ? `stock:${ticker.toUpperCase()}` : `crypto:${ticker.toLowerCase()}:${currency}`;
}

/** The last successful quote for this exact asset, however old. */
export function lastQuote(req: QuoteRequest): StoredQuote | undefined {
  return quotes.get(quoteKey(req));
}

export function getQuote(req: QuoteRequest): Promise<Quote> {
  const key = quoteKey(req);
  const last = quotes.get(key);
  if (last && Date.now() - last.at < FRESH_FOR) {
    return Promise.resolve(last.quote);
  }

  let pending = inFlight.get(key);
  if (!pending) {
    pending = (
      req.type === "stock" ? fetchStockQuote(req.ticker) : fetchCryptoQuote(req.ticker, req.currency)
    )
      .then((quote) => {
        quotes.set(key, { at: Date.now(), quote });
        return quote;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

const searches = new Map<string, SearchResult[]>();

export async function searchAssets(type: AssetType, query: string): Promise<SearchResult[]> {
  const key = `${type}:${query.toLowerCase()}`;
  let results = searches.get(key);
  if (!results) {
    results = (await (type === "stock" ? searchStocks(query) : searchCoins(query))).slice(0, MAX_RESULTS);
    searches.set(key, results);
  }
  return results;
}
