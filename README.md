# DYOR Tickers

[![Elgato Marketplace](assets/buttons/marketplace.svg)](https://marketplace.elgato.com/)
[![Plugin version 0.3.0](assets/buttons/version.svg)](com.skizd.deckedstream.sdPlugin/manifest.json)
[![MIT license](assets/buttons/license.svg)](LICENSE)
[![Stream Deck 6.9+](assets/buttons/stream-deck.svg)](https://www.elgato.com/stream-deck)
[![Buy me a coffee](assets/buttons/coffee.svg)](https://www.buymeacoffee.com/gecoveau)

A Stream Deck plugin that shows **live stock and crypto prices** on your keys.
Search for a stock or coin and pick it — the tile draws the price and the
day/24h change (green up, red down), an optional mini sparkline and logo, and
refreshes on an interval.

**No API keys required.** Prices come from free, public endpoints:

- **Stocks / ETFs / indices** → [Yahoo Finance](https://finance.yahoo.com) (keyless chart endpoint)
- **Crypto** → [CoinGecko](https://www.coingecko.com/en/api) public API

## The "Ticker Price" action

The property inspector (the settings panel in the Stream Deck app) has:

| Field | Notes |
|-------|-------|
| **Type** | Stock or Crypto toggle |
| **Ticker** | Search by name or symbol and pick a match. Typing an exact symbol (`AAPL`, `BTC`) or CoinGecko id (`bitcoin`) also works. |
| **Display as** | Optional label shown instead of the resolved symbol (e.g. `GOLD`). |
| **Currency** | Display currency for crypto (USD, EUR, GBP, JPY, AUD, CAD). Stocks quote in their native currency. |
| **Refresh** | 15–300s. Kept ≥15s to protect the free public endpoints. |
| **Show logo** | Show the asset's logo next to the ticker. |
| **Show mini chart** | Last 24 hours for crypto, latest session for stocks, with a dashed line where the % change is measured from. |
| **Alert above 🎆** | Plays fireworks when the price crosses up through this level (≤ once/hour). |
| **Alert below 🔥** | Burns the tile to ash when the price crosses down through this level (≤ once/hour). |

**Preview** next to each alert plays its animation on the key right away, without
affecting the real alert.

Press a key any time to force an immediate refresh. Quotes are briefly cached so
multiple tiles of the same asset — and rapid refreshes — share one network call.

If a price can't be updated, the tile turns grey and shows how old it is.

## How it's built

- **TypeScript**, bundled with **Rollup** into a single self-contained
  `bin/plugin.js` so the plugin ships without `node_modules`. Built on Elgato's
  official [`@elgato/streamdeck`](https://www.npmjs.com/package/@elgato/streamdeck) SDK.
- **Keyless data.** Stock quotes come from Yahoo Finance's public v8 chart
  endpoint (price + prior close in one call, no crumb/cookie); crypto from
  CoinGecko's public API. No keys, no accounts, no per-user rate-limit setup.
- **Tiles are rendered SVG.** Each key is drawn as a 144×144 SVG — price,
  colored change, optional sparkline with a dashed reference baseline, and the
  asset logo — then handed to Stream Deck as a base64 data URI.
- **Few network calls.** Tiles refresh on shared clock ticks, so all crypto tiles
  in one currency batch into a single CoinGecko request. After a `429`, every
  CoinGecko call pauses until the limit clears and tiles keep their last price.
- **Reaction animations.** Crossing a high/low alert level plays a short
  fireworks 🎆 or burning 🔥 sequence, throttled to once per hour per direction.

### Build from source

```bash
npm install
npm run build   # bundle src -> com.skizd.deckedstream.sdPlugin/bin/plugin.js
npm test        # unit tests
npm run watch   # rebuild + hot-restart the plugin in Stream Deck on change
```

## Project layout

```
src/
  plugin.ts                entry point, registers the action
  actions/ticker-price.ts  the tile: polling, key press, settings, alerts
  providers.ts             quote cache + search, over the two sources below
  yahoo.ts, coingecko.ts   keyless fetchers (CoinGecko requests are batched)
  http.ts                  JSON fetch with timeout + error types
  alerts.ts                price-level crossing rules
  reactions.ts             fireworks + burning tile alert animations
  fireworks.ts             falling-pixel fireworks simulation
  fire.ts                  pixel flames for the burning tile
  pixels.ts, png.ts        shared pixel grid, glow and image encoding
  render.ts                SVG tile renderer (price, change, sparkline, alerts)
  logos.ts                 fetches + caches asset logos as data URIs
  types.ts                 settings + quote types
com.skizd.deckedstream.sdPlugin/
  manifest.json            plugin + action definition
  ui/                      property inspector (settings panel) + ticker search
  imgs/                     plugin + action icons (the rocket-O logo)
  bin/plugin.js            bundled output (git-ignored)
scripts/gen-icons.mjs      generates the icon PNGs from assets/logo.png
scripts/gen-listing.mjs    generates the Marketplace images in marketplace/
test/                      unit tests
```

## License

[MIT](LICENSE) © Gecoveau

---

If this saved you a browser tab, you can [buy me a coffee ☕](https://www.buymeacoffee.com/gecoveau).
