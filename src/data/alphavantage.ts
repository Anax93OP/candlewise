import { freshnessFromBar } from '../intervals';
import type { Bar, Interval } from '../types';
import { aggregateBars } from '../transforms';
import { finite, getJson, messageFromBody } from './http';
import { idleStart, type LoadedSeries } from './types';

const BASE = 'https://www.alphavantage.co/query';

export async function loadAlphaVantageStock(
  ticker: string,
  interval: Interval,
  apiKey: string,
  signal: AbortSignal,
): Promise<LoadedSeries> {
  if (interval === '4h') {
    const hourly = await fetchStock(ticker, '1h', apiKey, signal);
    const bars = aggregateBars(hourly, '4h');
    return series(bars, '4h bars are built from Alpha Vantage 1h bars. Free tier returns a short intraday window.');
  }
  const bars = await fetchStock(ticker, interval, apiKey, signal);
  return series(bars, 'Alpha Vantage free tier. Daily, weekly, and monthly series are end of day. Intraday length is whatever the free key returns.');
}

export async function loadAlphaVantageForex(
  ticker: string,
  interval: Interval,
  apiKey: string,
  signal: AbortSignal,
): Promise<LoadedSeries> {
  const base = ticker.slice(0, 3);
  const quote = ticker.slice(3);
  if (interval === '4h') {
    const hourly = await fetchFx(base, quote, '1h', apiKey, signal);
    return fxSeries(aggregateBars(hourly, '4h'));
  }
  return fxSeries(await fetchFx(base, quote, interval, apiKey, signal));
}

export async function testAlphaVantage(apiKey: string, signal: AbortSignal): Promise<string> {
  const body = await getJson<Record<string, unknown>>(
    `${BASE}?function=GLOBAL_QUOTE&symbol=AAPL&apikey=${encodeURIComponent(apiKey)}`,
    signal,
  );
  const note = noteOf(body);
  if (note) throw new Error(note);
  const quote = body['Global Quote'] as Record<string, string> | undefined;
  const price = quote?.['05. price'];
  if (!price) throw new Error('Alpha Vantage did not return an AAPL quote.');
  return `Alpha Vantage responded. AAPL last ${price} on ${quote?.['07. latest trading day'] ?? 'an unknown session'}.`;
}

async function fetchStock(ticker: string, interval: Interval, apiKey: string, signal: AbortSignal): Promise<Bar[]> {
  const url = stockUrl(ticker, interval, apiKey);
  const body = await getJson<Record<string, unknown>>(url, signal);
  return parseSeries(body, true);
}

async function fetchFx(base: string, quote: string, interval: Interval, apiKey: string, signal: AbortSignal): Promise<Bar[]> {
  const params = new URLSearchParams({ from_symbol: base, to_symbol: quote, apikey: apiKey });
  if (interval === '1D') params.set('function', 'FX_DAILY');
  else if (interval === '1W') params.set('function', 'FX_WEEKLY');
  else if (interval === '1M') params.set('function', 'FX_MONTHLY');
  else {
    params.set('function', 'FX_INTRADAY');
    params.set('interval', avIntra(interval));
    params.set('outputsize', 'compact');
  }
  const body = await getJson<Record<string, unknown>>(`${BASE}?${params}`, signal);
  return parseSeries(body, false);
}

function stockUrl(ticker: string, interval: Interval, apiKey: string): string {
  const params = new URLSearchParams({ symbol: ticker, apikey: apiKey });
  if (interval === '1D') params.set('function', 'TIME_SERIES_DAILY');
  else if (interval === '1W') params.set('function', 'TIME_SERIES_WEEKLY');
  else if (interval === '1M') params.set('function', 'TIME_SERIES_MONTHLY');
  else {
    params.set('function', 'TIME_SERIES_INTRADAY');
    params.set('interval', avIntra(interval));
    params.set('outputsize', 'compact');
  }
  if (interval === '1D') params.set('outputsize', 'compact');
  return `${BASE}?${params}`;
}

function avIntra(interval: Interval): string {
  if (interval === '1m') return '1min';
  if (interval === '5m') return '5min';
  if (interval === '15m') return '15min';
  if (interval === '30m') return '30min';
  return '60min';
}

function parseSeries(body: Record<string, unknown>, withVolume: boolean): Bar[] {
  const note = noteOf(body);
  if (note) throw new Error(note);
  const key = Object.keys(body).find((name) => name.toLowerCase().includes('time series') || name.toLowerCase().includes('weekly') || name.toLowerCase().includes('monthly'));
  const table = key ? body[key] : null;
  if (!table || typeof table !== 'object') throw new Error('Alpha Vantage did not return candles.');
  const bars: Bar[] = [];
  for (const [stamp, raw] of Object.entries(table as Record<string, Record<string, string>>)) {
    const open = finite(raw['1. open']);
    const high = finite(raw['2. high']);
    const low = finite(raw['3. low']);
    const close = finite(raw['4. close']);
    const volume = withVolume ? finite(raw['5. volume']) : null;
    const time = Math.floor(Date.parse(stamp.includes('T') ? stamp : `${stamp.replace(' ', 'T')}Z`) / 1000);
    if (!Number.isFinite(time) || open == null || high == null || low == null || close == null || close <= 0) continue;
    bars.push({
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume,
    });
  }
  bars.sort((a, b) => a.time - b.time);
  if (bars.length < 2) throw new Error('Alpha Vantage returned fewer than two candles.');
  return bars;
}

function noteOf(body: Record<string, unknown>): string | null {
  const direct = body.Note || body.Information || body['Error Message'];
  if (typeof direct === 'string' && direct.trim()) return direct.trim().slice(0, 280);
  return messageFromBody(JSON.stringify(body));
}

function series(bars: Bar[], detail: string): LoadedSeries {
  const last = bars[bars.length - 1];
  const interval = guessInterval(bars);
  return {
    bars,
    meta: {
      sourceName: 'Alpha Vantage',
      label: freshnessFromBar(last.time, interval),
      detail,
      volumeKind: bars.some((bar) => (bar.volume ?? 0) > 0) ? 'exchange' : 'none',
      ohlc: true,
    },
    start: idleStart,
  };
}

function fxSeries(bars: Bar[]): LoadedSeries {
  const loaded = series(bars, 'Alpha Vantage forex. No volume is published for these rates. Daily and higher series are end of day.');
  loaded.meta.volumeKind = 'none';
  return loaded;
}

function guessInterval(bars: Bar[]): Interval {
  if (bars.length < 2) return '1D';
  const step = bars[bars.length - 1].time - bars[bars.length - 2].time;
  if (step >= 20 * 86400) return '1M';
  if (step >= 5 * 86400) return '1W';
  if (step >= 20 * 3600) return '1D';
  if (step >= 3 * 3600) return '4h';
  if (step >= 45 * 60) return '1h';
  if (step >= 20 * 60) return '30m';
  if (step >= 10 * 60) return '15m';
  if (step >= 3 * 60) return '5m';
  return '1m';
}
