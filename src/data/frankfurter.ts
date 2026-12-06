import type { Bar, Interval } from '../types';
import { aggregateBars } from '../transforms';
import { getJson } from './http';
import { idleStart, type LoadedSeries } from './types';

interface HistoryResponse {
  rates?: Record<string, Record<string, number>>;
}

/** Daily reference rates. Close only — callers must not draw these as candles. */
export async function loadFrankfurter(ticker: string, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  if (!/^[A-Z]{6}$/.test(ticker)) throw new Error('Frankfurter only covers currency pairs.');
  const base = ticker.slice(0, 3);
  const quote = ticker.slice(3);
  const start = new Date();
  start.setUTCFullYear(start.getUTCFullYear() - 3);
  const from = start.toISOString().slice(0, 10);
  const body = await getJson<HistoryResponse>(
    `https://api.frankfurter.app/${from}..?from=${encodeURIComponent(base)}&to=${encodeURIComponent(quote)}`,
    signal,
  );
  const daily: Bar[] = [];
  for (const [date, row] of Object.entries(body.rates ?? {})) {
    const close = row[quote];
    if (!Number.isFinite(close) || close <= 0) continue;
    const time = Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000);
    daily.push({ time, open: close, high: close, low: close, close, volume: null });
  }
  daily.sort((a, b) => a.time - b.time);
  if (daily.length < 2) throw new Error('Frankfurter returned no rates for this pair.');
  const bars = interval === '1D' ? daily : aggregateBars(daily, interval);
  return {
    bars,
    meta: {
      sourceName: 'Frankfurter',
      label: 'End of day',
      detail:
        'Reference rate via Frankfurter (central-bank fixes, one number per day). This is not OHLC and not a live market, so candlesticks stay off — a flat candle would look like a traded range.',
      volumeKind: 'none',
      ohlc: false,
    },
    start: idleStart,
  };
}
