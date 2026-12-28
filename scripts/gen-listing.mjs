// Renders the Marketplace listing images (1920x960) into marketplace/, using the
// plugin's own tile renderer and live prices. Run with `npm run listing`.
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { getQuote } = require("../.test-build/providers.js");
const { fetchLogoDataUri } = require("../.test-build/logos.js");
const { drawQuote, renderQuote } = require("../.test-build/render.js");
const { renderReaction } = require("../.test-build/reactions.js");

const W = 1920;
const H = 960;
const TEAL = "#2BB8BE";
const OUT = "marketplace";

const png = (svg, width) =>
  new Resvg(svg, width ? { fitTo: { mode: "width", value: width } } : {}).render().asPng();
const dataUri = (buf) => `data:image/png;base64,${buf.toString("base64")}`;
const file = (path) => dataUri(readFileSync(path));

// ── Tiles ───────────────────────────────────────────────────────────

/** resvg can't nest SVG images, so tiles are rasterized first. */
const raster = (uri) =>
  dataUri(png(Buffer.from(uri.split(",")[1], "base64").toString("utf8"), 900));

async function tile(type, ticker, opts = {}) {
  const quote = await getQuote({ type, ticker, currency: "usd" });
  const logo = quote.logoUrl ? await fetchLogoDataUri(quote.logoUrl) : null;
  return raster(renderQuote(quote.symbol, quote, { logo, ...opts }));
}

// ── Drawing helpers ─────────────────────────────────────────────────

let clipId = 0;
function key(x, y, size, image) {
  const id = `key${clipId++}`;
  const r = size * 0.13;
  const pad = size * 0.03;
  return `<rect x="${x - pad}" y="${y - pad}" width="${size + pad * 2}" height="${size + pad * 2}" rx="${r + pad}" fill="#050506" stroke="#3a3b41" stroke-width="2"/>
  <clipPath id="${id}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}"/></clipPath>
  <image href="${image}" x="${x}" y="${y}" width="${size}" height="${size}" clip-path="url(#${id})"/>`;
}

function text(x, y, size, content, { fill = "#fff", weight = 700, anchor = "start" } = {}) {
  return `<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${content}</text>`;
}
const muted = (x, y, size, content, anchor) =>
  text(x, y, size, content, { fill: "#b4b6bd", weight: 400, anchor });

function save(name, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><radialGradient id="bg" cx="50%" cy="35%" r="85%"><stop offset="0" stop-color="#1b1d21"/><stop offset="1" stop-color="#08090a"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  ${body}
</svg>`;
  writeFileSync(`${OUT}/${name}.png`, png(svg));
  console.log(`wrote ${OUT}/${name}.png`);
}

// ── Images ──────────────────────────────────────────────────────────

mkdirSync(OUT, { recursive: true });
const chart = { sparkline: true };
const [nvda, btc, eth, aapl, sol, spy, tsla, doge, msft, amzn, googl, xrp, nflx, ada, meta] = await Promise.all([
  tile("stock", "NVDA", chart),
  tile("crypto", "bitcoin", chart),
  tile("crypto", "ethereum", chart),
  tile("stock", "AAPL", chart),
  tile("crypto", "solana", chart),
  tile("stock", "SPY"),
  tile("stock", "TSLA", chart),
  tile("crypto", "dogecoin"),
  tile("stock", "MSFT"),
  tile("stock", "AMZN", chart),
  tile("stock", "GOOGL", chart),
  tile("crypto", "ripple", chart),
  tile("stock", "NFLX"),
  tile("crypto", "cardano", chart),
  tile("stock", "META", chart)
]);

// Thumbnail: big enough to read as a small product card.
save(
  "thumbnail",
  `<image href="${file("assets/wordmark.png")}" x="480" y="92" width="487" height="180"/>
  ${text(1000, 257, 122, "Tickers")}
  ${[nvda, btc, eth].map((t, i) => key(270 + i * 480, 400, 420, t)).join("")}`
);

const deck = [nvda, aapl, tsla, spy, msft, btc, eth, sol, doge, amzn, googl, xrp, nflx, ada, meta];
save(
  "gallery-1-deck",
  `${text(130, 330, 76, "Your markets,")}${text(130, 420, 76, "on your desk")}
  ${muted(130, 500, 34, "Live stock and crypto prices.")}
  ${muted(130, 548, 34, "No accounts or API keys.")}
  <rect x="730" y="110" width="1080" height="740" rx="56" fill="#141518" stroke="#303238" stroke-width="3"/>
  ${deck
    .map((image, i) => key(778 + (i % 5) * 201, 172 + Math.floor(i / 5) * 219, 180, image))
    .join("")}`
);

// The panel image is a real capture of the property inspector.
save(
  "gallery-2-search",
  `${text(130, 200, 76, "Find anything by name")}
  ${muted(130, 262, 34, "Search stocks, ETFs, indices and coins, then pick a match.")}
  <clipPath id="panel"><rect x="130" y="310" width="742" height="596" rx="24"/></clipPath>
  <g clip-path="url(#panel)"><rect x="130" y="310" width="742" height="596" fill="#2d2d2d"/>
  <image href="${file("assets/panel.png")}" x="130" y="310" width="840" height="798"/></g>
  <rect x="130" y="310" width="742" height="596" rx="24" fill="none" stroke="#4a4c53" stroke-width="2"/>
  <path d="M975 608h130m-34-34 34 34-34 34" fill="none" stroke="${TEAL}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
  ${key(1220, 340, 536, nvda)}`
);

/** Label with a leader line ending just beside the thing it describes. */
function callout(side, y, targetX, targetY, title, detail) {
  const left = side === "left";
  const x = left ? 560 : 1360;
  const start = left ? x + 20 : x - 20;
  const bend = left ? start + 50 : start - 50;
  const anchor = left ? "end" : "start";
  return `<path d="M${start} ${y}H${bend}L${targetX} ${targetY}" fill="none" stroke="${TEAL}" stroke-width="3"/>
  <circle cx="${targetX}" cy="${targetY}" r="7" fill="${TEAL}"/>
  ${text(x, y, 34, title, { anchor })}${muted(x, y + 38, 26, detail, anchor)}`;
}
const S = 560;
const X = (W - S) / 2;
const Y = 260;
const px = (v) => X + (v / 144) * S;
const py = (v) => Y + (v / 144) * S;
// The chart moves with the day's prices, so point at where it was drawn.
const nvdaQuote = await getQuote({ type: "stock", ticker: "NVDA", currency: "usd" });
const nvdaSvg = drawQuote("NVDA", nvdaQuote, chart);
const baselineY = Number(/<line [^>]*y1="([\d.]+)"/.exec(nvdaSvg)[1]);
const chartY = Number(/<polyline points="[\d.]+,([\d.]+)/.exec(nvdaSvg)[1]);
save(
  "gallery-3-tile",
  `${text(W / 2, 140, 76, "Everything on one key", { anchor: "middle" })}
  ${key(X, Y, S, nvda)}
  ${callout("left", 330, px(20), py(22), "Ticker", "or your own label")}
  ${callout("left", 500, px(16), py(58), "Live price", "refreshes on its own")}
  ${callout("left", 740, px(9), py(chartY), "Mini chart", "last 24h or session")}
  ${callout("right", 330, px(125), py(22), "Logo", "stocks and coins")}
  ${callout("right", 500, px(116), py(88), "Change", "green up, red down")}
  ${callout("right", 740, px(135), py(baselineY), "Baseline", "where the % starts")}`
);

const cards = [
  [raster(renderReaction("fireworks", 14, { label: "NVDA", level: "$150" })), "Crosses above", "Fireworks"],
  [raster(renderReaction("burn", 18, { label: "NVDA", level: "$120" }, nvdaSvg)), "Crosses below", "Burns to ash"],
  [await tile("stock", "NVDA", { sparkline: true, staleFor: 12 * 60_000 }), "Can&#8217;t update", "Shows how old the price is"]
];
save(
  "gallery-4-alerts",
  `${text(W / 2, 170, 76, "Nothing slips past you", { anchor: "middle" })}
  ${muted(W / 2, 232, 34, "Price alerts above and below, and a clear sign when a price is out of date.", "middle")}
  ${cards
    .map(([image, title, detail], i) => {
      const x = 270 + i * 490;
      return `${key(x, 320, 400, image)}${text(x + 200, 800, 38, title, { anchor: "middle" })}${muted(x + 200, 846, 28, detail, "middle")}`;
    })
    .join("")}`
);
