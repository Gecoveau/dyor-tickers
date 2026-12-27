import { getJson, HttpError, NotFoundError } from "./http";
import type { Quote, SearchResult } from "./types";

const API = "https://query1.finance.yahoo.com";

/** Exchanges that quote in hundredths, e.g. London prices shares in pence. */
const MINOR_UNITS: Record<string, string> = { GBp: "gbp", GBX: "gbp", ZAc: "zar", ILA: "ils" };

/**
 * Fetch a stock/ETF/index quote from Yahoo Finance — no API key required.
 * The v8 chart endpoint returns price + prior close in its `meta` block and,
 * unlike the v7 quote endpoint, doesn't require a crumb/cookie.
 */
export async function fetchStockQuote(ticker: string): Promise<Quote> {
  const sym = ticker.toUpperCase();
  const url = new URL(`${API}/v8/finance/chart/${encodeURIComponent(sym)}`);
  url.searchParams.set("interval", "5m");
  url.searchParams.set("range", "1d");

  let data: {
    chart?: {
      result?: Array<{
        meta?: {
          symbol?: string;
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
          currency?: string;
        };
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }> | null;
    };
  };
  try {
    data = await getJson(url);
  } catch (err) {
    throw err instanceof HttpError && err.status === 404 ? new NotFoundError(ticker) : err;
  }

  const result = data.chart?.result?.[0];
  const meta = result?.meta;
  if (typeof meta?.regularMarketPrice !== "number") {
    throw new NotFoundError(ticker);
  }

  const quoted = meta.currency ?? "USD";
  const scale = quoted in MINOR_UNITS ? 0.01 : 1;
  const prev = meta.previousClose ?? meta.chartPreviousClose;
  const closes = result?.indicators?.quote?.[0]?.close ?? [];

  return {
    price: meta.regularMarketPrice * scale,
    changePct: prev ? (meta.regularMarketPrice / prev - 1) * 100 : null,
    symbol: (meta.symbol ?? sym).toUpperCase(),
    currency: MINOR_UNITS[quoted] ?? quoted.toLowerCase(),
    history: closes.filter((n): n is number => typeof n === "number").map((n) => n * scale),
    // Best-effort keyless logo; the tile renders without one if unavailable.
    logoUrl: `https://financialmodelingprep.com/image-stock/${encodeURIComponent(sym)}.png`
  };
}

const SEARCHABLE = new Set(["EQUITY", "ETF", "INDEX", "MUTUALFUND", "FUTURE", "CURRENCY"]);

export async function searchStocks(query: string): Promise<SearchResult[]> {
  const url = new URL(`${API}/v1/finance/search`);
  url.searchParams.set("q", query);
  url.searchParams.set("quotesCount", "10");
  url.searchParams.set("newsCount", "0");
  const data = await getJson<{
    quotes?: Array<{
      symbol?: string;
      shortname?: string;
      longname?: string;
      quoteType?: string;
      exchDisp?: string;
    }>;
  }>(url);
  return (data.quotes ?? [])
    .filter((q) => q.symbol && SEARCHABLE.has(q.quoteType ?? ""))
    .map((q) => ({
      id: q.symbol as string,
      symbol: q.symbol as string,
      name: q.longname ?? q.shortname ?? "",
      detail: q.exchDisp ?? ""
    }));
}
