export type AssetType = "stock" | "crypto";

/** Per-action settings, stored by the property inspector. */
export type TickerSettings = {
  /** Symbol to look up, e.g. "AAPL", "bitcoin" or "BTC". */
  ticker?: string;
  /** Which market the ticker belongs to. */
  assetType?: AssetType;
  /** Optional label to show instead of the resolved symbol, e.g. "GOLD". */
  displayName?: string;
  /** Fiat currency for the displayed price. */
  currency?: string;
  /** Seconds between refreshes (stored as a string by the text field). */
  refresh?: number | string;
  /** Draw a mini chart (and shrink the text to fit). */
  sparkline?: boolean;
  /** Show the asset's logo next to the ticker. */
  showLogo?: boolean;
  /** Price that sets off fireworks when crossed upwards. */
  highLevel?: number | string;
  /** Price that sets the tile on fire when crossed downwards. */
  lowLevel?: number | string;
};

/** Normalized quote returned by both providers. */
export type Quote = {
  price: number;
  /** Percentage change over the reference window (day for stocks, 24h for crypto). */
  changePct: number | null;
  /** Short display symbol, e.g. "AAPL" or "BTC". */
  symbol: string;
  /** Currency the price is quoted in, lowercased (e.g. "usd"). */
  currency: string;
  /** Price points for the mini chart, oldest → newest. May be empty. */
  history: number[];
  /** URL of the asset's logo, if a source is available. */
  logoUrl?: string;
};

/** One suggestion in the property inspector ticker search. */
export type SearchResult = {
  /** Value saved as the ticker. */
  id: string;
  symbol: string;
  name: string;
  /** Exchange for stocks, market-cap rank for coins. */
  detail: string;
};
