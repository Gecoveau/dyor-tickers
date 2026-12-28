import streamDeck, {
  action,
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type SendToPluginEvent,
  type WillAppearEvent,
  type WillDisappearEvent
} from "@elgato/streamdeck";

import { checkAlerts, parseLevel, type AlertState } from "../alerts";
import { NotFoundError } from "../http";
import { fetchLogoDataUri } from "../logos";
import { getQuote, lastQuote, quoteKey, searchAssets, type QuoteRequest } from "../providers";
import { FRAME_MS, FRAMES, renderReaction, type Crossing, type ReactionKind } from "../reactions";
import { drawQuote, formatPrice, renderMessage, renderQuote } from "../render";
import type { AssetType, Quote, TickerSettings } from "../types";

const MIN_REFRESH = 15; // seconds — protects free-tier rate limits.
const MAX_REFRESH = 300; // seconds
const MIN_STALE_AFTER = 2 * 60_000;
const SETTLE = 700; // ms to wait for the property inspector to stop changing

// Refreshes land on shared clock ticks so crypto tiles batch into one request.
// The random offset keeps different users from all calling at the same moment.
const CLOCK_OFFSET = Math.floor(Math.random() * MAX_REFRESH * 1000);

type Target = {
  id: string;
  setImage(img: string): Promise<void>;
  setTitle(title: string): Promise<void>;
  showAlert(): Promise<void>;
};

/** One visible tile. Replaced, never mutated, when it reappears or is edited. */
type Tile = {
  act: Target;
  settings: TickerSettings;
  /** Null until a ticker is set. */
  request: QuoteRequest | null;
  interval: number;
  timer?: NodeJS.Timeout;
  /** Set while an alert animation runs; resolves when it ends. */
  playing?: Promise<void>;
};

/** Messages from the property inspector. A search's `id` pairs it with its reply. */
type PanelMessage =
  | { event: "search"; id: number; type: AssetType; query: string }
  | { event: "preview"; direction: Direction; level: string };

type Direction = "high" | "low";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function toRequest(settings: TickerSettings): QuoteRequest | null {
  const ticker = settings.ticker?.trim();
  return ticker
    ? {
        ticker,
        type: settings.assetType ?? "stock",
        currency: (settings.currency || "usd").toLowerCase()
      }
    : null;
}

const labelFor = (tile: Tile, quote: Quote) =>
  tile.settings.displayName?.trim() || quote.symbol;

@action({ UUID: "com.skizd.deckedstream.ticker" })
export class TickerPrice extends SingletonAction<TickerSettings> {
  /** Visible tiles by action id. Async work checks it is still the current one. */
  private readonly tiles = new Map<string, Tile>();
  private readonly settling = new Map<string, NodeJS.Timeout>();
  /** Outlives page flips, so a level crossed off-screen still counts. */
  private readonly alerts = new Map<string, AlertState>();

  override async onWillAppear(ev: WillAppearEvent<TickerSettings>): Promise<void> {
    if (!ev.action.isKey()) {
      return;
    }
    // The tile draws its own text; clear any title left by an older version.
    void ev.action.setTitle("");
    await this.mount(ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<TickerSettings>): void {
    this.unmount(ev.action.id);
  }

  override onDidReceiveSettings(ev: DidReceiveSettingsEvent<TickerSettings>): void {
    const { action: act } = ev;
    if (!act.isKey()) {
      return;
    }
    clearTimeout(this.settling.get(act.id));
    this.settling.set(
      act.id,
      setTimeout(async () => {
        // Typing a level and previewing it straight away shouldn't cut it short.
        await this.tiles.get(act.id)?.playing;
        if (this.tiles.has(act.id)) {
          await this.mount(act, ev.payload.settings);
        }
      }, SETTLE)
    );
  }

  override async onKeyDown(ev: KeyDownEvent<TickerSettings>): Promise<void> {
    const tile = this.tiles.get(ev.action.id);
    if (tile && !(await this.refresh(tile))) {
      await ev.action.showAlert();
    }
  }

  override async onSendToPlugin(ev: SendToPluginEvent<PanelMessage, TickerSettings>): Promise<void> {
    if (ev.payload?.event === "search") {
      await this.search(ev.payload);
    } else if (ev.payload?.event === "preview") {
      await this.preview(ev.action.id, ev.payload);
    }
  }

  private async search(msg: PanelMessage & { event: "search" }): Promise<void> {
    const reply = { event: "searchResults", id: msg.id };
    try {
      const items = await searchAssets(msg.type === "crypto" ? "crypto" : "stock", msg.query);
      await streamDeck.ui.sendToPropertyInspector({ ...reply, items });
    } catch (err) {
      streamDeck.logger.warn(`Search failed: ${err}`);
      await streamDeck.ui.sendToPropertyInspector({ ...reply, items: [], failed: true });
    }
  }

  /** Play an alert on demand, leaving the real alert and its cooldown alone. */
  private async preview(id: string, msg: PanelMessage & { event: "preview" }): Promise<void> {
    const tile = this.tiles.get(id);
    const last = tile?.request && lastQuote(tile.request);
    if (!tile || !last) {
      await streamDeck.ui.sendToPropertyInspector({ event: "previewUnavailable" });
    } else if (!tile.playing) {
      await this.play(tile, msg.direction, parseLevel(msg.level) ?? last.quote.price);
    }
  }

  // ── Lifecycle ─────────────────────────────────────────────────────

  private async mount(act: Target, settings: TickerSettings): Promise<void> {
    this.unmount(act.id);
    const seconds = Math.min(MAX_REFRESH, Math.max(MIN_REFRESH, Number(settings.refresh) || 60));
    const tile: Tile = {
      act,
      settings,
      request: toRequest(settings),
      interval: seconds * 1000
    };
    this.tiles.set(act.id, tile);

    // Flipping back to a page shows the known price straight away.
    if (tile.request && lastQuote(tile.request)) {
      await this.paint(tile);
    }
    await this.tick(tile);
  }

  private unmount(id: string): void {
    clearTimeout(this.tiles.get(id)?.timer);
    clearTimeout(this.settling.get(id));
    this.tiles.delete(id);
    this.settling.delete(id);
  }

  private isCurrent(tile: Tile): boolean {
    return this.tiles.get(tile.act.id) === tile;
  }

  private async tick(tile: Tile): Promise<void> {
    await this.refresh(tile);
    if (this.isCurrent(tile)) {
      const wait = tile.interval - ((Date.now() + CLOCK_OFFSET) % tile.interval);
      tile.timer = setTimeout(() => void this.tick(tile), wait);
    }
  }

  // ── Drawing ───────────────────────────────────────────────────────

  /** Fetch and redraw. Never throws; resolves to whether the fetch succeeded. */
  private async refresh(tile: Tile): Promise<boolean> {
    if (!tile.request) {
      await tile.act.setImage(renderMessage("Set ticker", "Open settings →"));
      return true;
    }

    try {
      const quote = await getQuote(tile.request);
      await this.paint(tile);
      await this.alert(tile, quote.price);
      return true;
    } catch (err) {
      streamDeck.logger.warn(`${quoteKey(tile.request)} failed: ${err}`);
      if (lastQuote(tile.request)) {
        await this.paint(tile);
      } else if (this.isCurrent(tile)) {
        await tile.act.setImage(
          err instanceof NotFoundError
            ? renderMessage("Not found", tile.request.ticker)
            : renderMessage("No data yet", "Retrying soon")
        );
      }
      return false;
    }
  }

  /** Draw the last known quote, marked with its age once it is out of date. */
  private async paint(tile: Tile): Promise<void> {
    const last = tile.request && lastQuote(tile.request);
    if (!last) {
      return;
    }
    const { settings, act } = tile;
    const { quote } = last;
    const logo =
      settings.showLogo && quote.logoUrl ? await fetchLogoDataUri(quote.logoUrl) : null;
    if (!this.isCurrent(tile) || tile.playing) {
      return;
    }

    const age = Date.now() - last.at;
    const stale = age > Math.max(MIN_STALE_AFTER, tile.interval * 2);
    await act.setImage(
      renderQuote(labelFor(tile, quote), quote, {
        sparkline: settings.sparkline,
        logo,
        staleFor: stale ? age : undefined
      })
    );
  }

  private async alert(tile: Tile, price: number): Promise<void> {
    if (!this.isCurrent(tile) || !tile.request) {
      return;
    }
    const { act, settings } = tile;
    const high = parseLevel(settings.highLevel);
    const low = parseLevel(settings.lowLevel);
    const watching = [quoteKey(tile.request), high, low].join("|");
    const { state, fire } = checkAlerts(
      this.alerts.get(act.id),
      watching,
      price,
      high,
      low,
      Date.now()
    );
    this.alerts.set(act.id, state);

    if (fire && !tile.playing) {
      await this.play(tile, fire, (fire === "high" ? high : low) as number);
    }
  }

  /** Run the animation for crossing `price`, then bring the live tile back. */
  private async play(tile: Tile, direction: Direction, price: number): Promise<void> {
    const { quote } = lastQuote(tile.request!)!;
    const label = labelFor(tile, quote);
    const crossing = { label, level: formatPrice(price, quote.currency) };
    // No logo here: it would be re-sent with every frame.
    const drawing = drawQuote(label, quote, { sparkline: tile.settings.sparkline });

    tile.playing = this.animate(tile, direction === "high" ? "fireworks" : "burn", crossing, drawing);
    try {
      await tile.playing;
    } finally {
      tile.playing = undefined;
    }
    await this.paint(tile);
  }

  private async animate(
    tile: Tile,
    kind: ReactionKind,
    crossing: Crossing,
    drawing: string
  ): Promise<void> {
    for (let i = 0; i < FRAMES[kind] && this.isCurrent(tile); i++) {
      await tile.act.setImage(renderReaction(kind, i, crossing, drawing));
      await sleep(FRAME_MS);
    }
  }
}
