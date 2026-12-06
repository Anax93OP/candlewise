import { bucketStart, freshnessFromBar } from '../intervals';
import type { Bar, Interval, Quote } from '../types';
import { aggregateBars, dropClosedPlaceholder, overlayDailyWithHourly, type BiquoteBar } from '../transforms';
import { finite, getJson } from './http';
import type { LoadedSeries, SeriesMeta } from './types';

const BASE = 'https://biquote.io/api';

const NATIVE: Partial<Record<Interval, string>> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '4h': '4h',
  '1D': '1d',
};

interface ApiBar {
  openTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  tickVolume: number;
  isOpen: boolean;
}

interface OhlcResponse {
  bars?: ApiBar[];
}

interface Tick {
  mid?: number;
  bid?: number;
  ask?: number;
  dayDiffPercent?: number;
  timestamp?: string;
  stale?: boolean;
  marketState?: string;
  description?: string;
}

const DETAIL =
  'Indicative mid prices from biquote (broker/MT5 feed), not an official exchange print. Gaps are left blank. Volume is tick volume (how many price changes), not currency traded.';

export async function loadBiquote(ticker: string, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  const quote = await fetchTick(ticker, signal);
  const closed = quote?.closed ?? false;
  const bars = await fetchBars(ticker, interval, closed, signal);
  if (bars.length < 2) throw new Error(`${ticker} has no candle history on biquote.`);
  const meta = metaFor(quote, bars, interval);
  return {
    bars,
    meta,
    start(onEvent, liveSignal) {
      let timer = 0;
      let lastBar = bars[bars.length - 1];
      const poll = async () => {
        if (liveSignal.aborted || document.hidden) return;
        try {
          const nextQuote = await fetchTick(ticker, liveSignal);
          const marketClosed = nextQuote?.closed ?? closed;
          if (marketClosed) {
            onEvent({ type: 'status', label: 'Market closed' });
            return;
          }
          onEvent({ type: 'status', label: 'Live' });
          if (interval === '1D') {
            const hourly = dropClosedPlaceholder(await fetchNative(ticker, '1h', 48, liveSignal), false).map(toBar);
            const today = aggregateBars(hourly, '1D').at(-1);
            if (today) onEvent({ type: 'bar', bar: today });
            return;
          }
          if (interval === '1W' || interval === '1M') {
            const hourly = dropClosedPlaceholder(await fetchNative(ticker, '1h', 6, liveSignal), false).map(toBar);
            const tip = hourly.at(-1);
            if (!tip) return;
            const bucket = bucketStart(tip.time, interval);
            if (bucket < lastBar.time) return;
            if (bucket === lastBar.time) {
              lastBar = {
                ...lastBar,
                high: Math.max(lastBar.high, tip.high),
                low: Math.min(lastBar.low, tip.low),
                close: tip.close,
              };
            } else {
              lastBar = { ...tip, time: bucket };
            }
            onEvent({ type: 'bar', bar: lastBar });
            return;
          }
          const latest = dropClosedPlaceholder(await fetchNative(ticker, nativeInterval(interval), 2, liveSignal), false).map(toBar);
          const bar = latest.at(-1);
          if (bar) onEvent({ type: 'bar', bar });
        } catch {
          if (!liveSignal.aborted) onEvent({ type: 'status', label: meta.label });
        }
      };
      const delay = closed ? 60_000 : 5_000;
      const onVisible = () => {
        if (!document.hidden) void poll();
      };
      timer = window.setInterval(() => void poll(), delay);
      document.addEventListener('visibilitychange', onVisible);
      liveSignal.addEventListener(
        'abort',
        () => {
          window.clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisible);
        },
        { once: true },
      );
    },
  };
}

export async function biquoteQuotes(tickers: string[], signal: AbortSignal): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  if (!tickers.length) return out;
  const params = tickers.map((ticker) => `symbols=${encodeURIComponent(ticker)}`).join('&');
  const body = await getJson<Record<string, Tick>>(`${BASE}/latest?${params}`, signal);
  for (const ticker of tickers) {
    const quote = toQuote(body[ticker]);
    if (quote) out.set(ticker, quote);
  }
  return out;
}

async function fetchBars(ticker: string, interval: Interval, closed: boolean, signal: AbortSignal): Promise<Bar[]> {
  if (interval === '1W' || interval === '1M' || interval === '1D') {
    const [daily, hourly] = await Promise.all([
      fetchNative(ticker, '1d', 500, signal),
      fetchNative(ticker, '1h', 300, signal),
    ]);
    const dailyBars = dropClosedPlaceholder(daily, closed).map(toBar);
    const hourlyBars = dropClosedPlaceholder(hourly, closed).map(toBar);
    const merged = overlayDailyWithHourly(dailyBars, hourlyBars);
    if (interval === '1D') return merged;
    return aggregateBars(merged, interval);
  }
  const native = NATIVE[interval];
  if (!native) throw new Error('Unsupported timeframe.');
  const rows = await fetchNative(ticker, native, 500, signal);
  return dropClosedPlaceholder(rows, closed).map(toBar);
}

async function fetchNative(ticker: string, interval: string, limit: number, signal: AbortSignal): Promise<BiquoteBar[]> {
  const body = await getJson<OhlcResponse>(
    `${BASE}/${encodeURIComponent(ticker)}/ohlc?interval=${interval}&limit=${limit}`,
    signal,
  );
  return (body.bars ?? []).map(toBiquote).filter((bar): bar is BiquoteBar => bar != null);
}

function nativeInterval(interval: Interval): string {
  if (interval === '1W' || interval === '1M' || interval === '1D') return '1d';
  return NATIVE[interval] ?? '1h';
}

function toBiquote(row: ApiBar): BiquoteBar | null {
  const time = Math.floor(Date.parse(row.openTime) / 1000);
  const open = finite(row.open);
  const high = finite(row.high);
  const low = finite(row.low);
  const close = finite(row.close);
  if (!Number.isFinite(time) || open == null || high == null || low == null || close == null || close <= 0) return null;
  const tickVolume = finite(row.tickVolume) ?? 0;
  return {
    time,
    open,
    high: Math.max(high, open, close),
    low: Math.min(low, open, close),
    close,
    volume: tickVolume > 0 ? tickVolume : null,
    isOpen: Boolean(row.isOpen),
    tickVolume,
  };
}

function toBar(bar: BiquoteBar): Bar {
  return { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume };
}

async function fetchTick(ticker: string, signal: AbortSignal): Promise<Quote | null> {
  try {
    const body = await getJson<Tick>(`${BASE}/${encodeURIComponent(ticker)}`, signal);
    return toQuote(body);
  } catch {
    return null;
  }
}

function toQuote(tick: Tick | undefined): Quote | null {
  if (!tick) return null;
  const mid = finite(tick.mid) ?? (tick.bid != null && tick.ask != null ? ((finite(tick.bid) ?? 0) + (finite(tick.ask) ?? 0)) / 2 : null);
  if (mid == null || mid <= 0) return null;
  const at = tick.timestamp ? Date.parse(tick.timestamp) : Date.now();
  return {
    price: mid,
    changePercent: finite(tick.dayDiffPercent),
    at: Number.isFinite(at) ? at : Date.now(),
    closed: tick.marketState === 'closed' || tick.stale === true,
  };
}

function metaFor(quote: Quote | null, bars: Bar[], interval: Interval): SeriesMeta {
  const label = quote?.closed ? 'Market closed' : freshnessFromBar(bars[bars.length - 1].time, interval);
  const hasTicks = bars.some((bar) => (bar.volume ?? 0) > 0);
  return {
    sourceName: 'biquote',
    label,
    detail: DETAIL,
    volumeKind: hasTicks ? 'tick' : 'none',
    ohlc: true,
  };
}
