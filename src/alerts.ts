const COOLDOWN = 60 * 60_000; // at most once per hour, per direction, per tile

export type AlertState = {
  /** Identifies the asset + levels; a change starts over. */
  watching: string;
  price: number;
  firedHigh: number;
  firedLow: number;
};

/**
 * Compare a new price with the previous one. Alerts fire only when the price
 * moves across a level, so sitting beyond it stays quiet.
 */
export function checkAlerts(
  prev: AlertState | undefined,
  watching: string,
  price: number,
  high: number | null,
  low: number | null,
  now: number
): { state: AlertState; fire: "high" | "low" | null } {
  if (!prev || prev.watching !== watching) {
    return { state: { watching, price, firedHigh: -Infinity, firedLow: -Infinity }, fire: null };
  }

  const state = { ...prev, price };
  if (high !== null && prev.price < high && price >= high && now - prev.firedHigh > COOLDOWN) {
    return { state: { ...state, firedHigh: now }, fire: "high" };
  }
  if (low !== null && prev.price > low && price <= low && now - prev.firedLow > COOLDOWN) {
    return { state: { ...state, firedLow: now }, fire: "low" };
  }
  return { state, fire: null };
}

/** Parse a typed price such as "250", "$104,000" or "0,05"; null if unusable. */
export function parseLevel(input: number | string | undefined): number | null {
  let text = String(input ?? "").replace(/[^\d.,]/g, "");
  // A lone comma not followed by exactly three digits is a decimal comma.
  text = /^(0,\d+|\d+,(\d{1,2}|\d{4,}))$/.test(text) ? text.replace(",", ".") : text.replace(/,/g, "");
  const value = Number(text);
  return text && Number.isFinite(value) && value > 0 ? value : null;
}
