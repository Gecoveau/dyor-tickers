const test = require("node:test");
const assert = require("node:assert/strict");
const { checkAlerts, parseLevel } = require("../.test-build/alerts.js");
const { formatAge, formatPrice } = require("../.test-build/render.js");
const { pngDataUri } = require("../.test-build/png.js");
const { getQuote } = require("../.test-build/providers.js");

/** Answer fetches from a handler and record the URLs requested. */
function mockFetch(t, handler) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    return new Response(JSON.stringify(handler(url)));
  });
  return calls;
}

test("alerts fire on crossing, once per hour, per direction", () => {
  let state;
  const step = (price, now) => {
    const result = checkAlerts(state, "x", price, 150, 100, now);
    state = result.state;
    return result.fire;
  };
  const hour = 3_600_000;
  assert.equal(step(160, 0), null, "already above when first seen");
  assert.equal(step(140, 1), null);
  assert.equal(step(150, 2), "high");
  assert.equal(step(170, 2 * hour), null, "still above");
  assert.equal(step(140, 2 * hour + 1), null);
  assert.equal(step(155, 2 * hour + 2), "high");
  assert.equal(step(140, 2 * hour + 3), null);
  assert.equal(step(155, 2 * hour + 4), null, "bouncing within the hour");
  assert.equal(step(99, 2 * hour + 5), "low");
});

test("alert levels accept common ways of typing a price", () => {
  const cases = { 250: 250, "$104,000": 104000, "1,234.5": 1234.5, "0,05": 0.05, "12,5": 12.5 };
  for (const [typed, expected] of Object.entries(cases)) {
    assert.equal(parseLevel(typed), expected, typed);
  }
  for (const typed of [undefined, "", "abc", "0"]) {
    assert.equal(parseLevel(typed), null, String(typed));
  }
});

test("prices keep useful precision", () => {
  assert.equal(formatPrice(104237.4, "usd"), "$104,237");
  assert.equal(formatPrice(38.36, "gbp"), "£38.36");
  assert.equal(formatPrice(3540, "jpy"), "¥3,540");
  assert.equal(formatPrice(0.000003851, "usd"), "$0.000003851");
  assert.equal(formatAge(12 * 60_000), "12m");
  assert.equal(formatAge(50 * 3_600_000), "2d");
});

test("London shares quoted in pence are shown in pounds", async (t) => {
  mockFetch(t, () => ({
    chart: {
      result: [
        {
          meta: { symbol: "SHEL.L", currency: "GBp", regularMarketPrice: 3836, previousClose: 3800 },
          indicators: { quote: [{ close: [3800, null, 3836] }] }
        }
      ]
    }
  }));
  const quote = await getQuote({ type: "stock", ticker: "shel.l", currency: "usd" });
  assert.equal(quote.currency, "gbp");
  assert.equal(quote.price.toFixed(2), "38.36");
  assert.deepEqual(quote.history.map(Math.round), [38, 38]);
});

test("coins requested together share one call", async (t) => {
  const calls = mockFetch(t, (url) =>
    url.searchParams
      .get("ids")
      .split(",")
      .map((id) => ({ id, symbol: id.slice(0, 3), current_price: 1, sparkline_in_7d: { price: [1, 1] } }))
  );
  const coin = (ticker) => getQuote({ type: "crypto", ticker, currency: "usd" });
  await Promise.all([coin("bitcoin"), coin("ethereum"), coin("solana"), coin("bitcoin")]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get("ids"), "bitcoin,ethereum,solana");
});

test("generated PNGs have valid checksums", () => {
  const png = Buffer.from(pngDataUri(2, 1, new Uint8Array(8).fill(200)).split(",")[1], "base64");
  // The IEND chunk is empty, so its bytes are the same in every valid PNG.
  assert.equal(png.subarray(-12).toString("hex"), "0000000049454e44ae426082");
  assert.equal(png.readUInt32BE(29), require("node:zlib").crc32(png.subarray(12, 29)));
});
