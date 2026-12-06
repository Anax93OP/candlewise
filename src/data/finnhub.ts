import { freshnessFromBar, intervalSeconds } from '../intervals';
import type { Bar, Interval } from '../types';
import { aggregateBars } from '../transforms';
import { finite, getJson } from './http';
import { idleStart, type LoadedSeries } from './types';

const BASE = 'https://finnhub.io/api/v1';

const RESOLUTION: Partial<Record<Interval, string>> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '1D': 'D',
  '1W': 'W',
  '1M': 'M',
};

interface CandleResponse {
  s?: string;
  error?: string;
  c?: number[];
  h?: number[];
  l?: number[];
  o?: number[];
  v?: number[];
  t?: number[];
}

export async function loadFinnhub(ticker: string, interval: Interval, token: string, signal: AbortSignal): Promise<LoadedSeries> {
  const resolution = interval === '4h' ? '60' : RESOLUTION[interval];
  if (!resolution) throw new Error('Finnhub does not publish this timeframe.');
  const to = Math.floor(Date.now() / 1000);
  const step = interval === '4h' ? intervalSeconds('1h') : intervalSeconds(interval);
  const from = to - step * 400;
  const body = await getJson<CandleResponse>(
    `${BASE}/stock/candle?symbol=${encodeURIComponent(ticker)}&resolution=${resolution}&from=${from}&to=${to}&token=${encodeURIComponent(token)}`,
    signal,
  );
  if (body.error) throw new Error(body.error);
  if (body.s && body.s !== 'ok') throw new Error('Finnhub has no candle history for this symbol on the current plan.');
  let bars = zipCandles(body);
  if (interval === '4h') bars = aggregateBars(bars, '4h');
  if (bars.length < 2) throw new Error('Finnhub returned fewer than two candles.');
  return {
    bars,
    meta: {
      sourceName: 'Finnhub',
      label: freshnessFromBar(bars[bars.length - 1].time, interval),
      detail: 'Finnhub candles. The free plan usually refuses this endpoint; a rejection is shown instead of a chart.',
      volumeKind: bars.some((bar) => (bar.volume ?? 0) > 0) ? 'exchange' : 'none',
      ohlc: true,
    },
    start: idleStart,
  };
}

export async function finnhubQuote(ticker: string, token: string, signal: AbortSignal): Promise<string> {
  const body = await getJson<Record<string, unknown>>(
    `${BASE}/quote?symbol=${encodeURIComponent(ticker)}&token=${encodeURIComponent(token)}`,
    signal,
  );
  if (typeof body.error === 'string') throw new Error(body.error);
  const price = finite(body.c);
  if (price == null || price <= 0) throw new Error('Finnhub did not return a price.');
  return `Finnhub quote for ${ticker}: ${price}. Candle history is a separate, usually paid, endpoint.`;
}

function zipCandles(body: CandleResponse): Bar[] {
  const length = body.t?.length ?? 0;
  const bars: Bar[] = [];
  for (let i = 0; i < length; i += 1) {
    const time = body.t?.[i];
    const open = body.o?.[i];
    const high = body.h?.[i];
    const low = body.l?.[i];
    const close = body.c?.[i];
    const volume = body.v?.[i];
    if (time == null || open == null || high == null || low == null || close == null || close <= 0) continue;
    bars.push({
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: volume != null && volume > 0 ? volume : null,
    });
  }
  return bars.sort((a, b) => a.time - b.time);
}
