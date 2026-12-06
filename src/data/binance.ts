import { freshnessFromBar } from '../intervals';
import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const REST = 'https://data-api.binance.vision';
const WS = 'wss://data-stream.binance.vision/ws';

const INTERVAL: Record<Interval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '4h': '4h',
  '1D': '1d',
  '1W': '1w',
  '1M': '1M',
};

type Kline = [
  number,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  number,
  string,
  string,
  string,
];

export async function loadBinance(ticker: string, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  const rows = await getJson<Kline[]>(
    `${REST}/api/v3/klines?symbol=${encodeURIComponent(ticker)}&interval=${INTERVAL[interval]}&limit=1000`,
    signal,
  );
  const bars = rows.map(parseRest).filter((bar): bar is Bar => bar != null);
  if (bars.length < 2) throw new Error('Binance returned no candles.');
  const detail = 'Binance public market data (data-api.binance.vision). Exchange volume.';
  return {
    bars,
    meta: {
      sourceName: 'Binance',
      label: 'Connecting',
      detail,
      volumeKind: 'exchange',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      const stream = `${ticker.toLowerCase()}@kline_${INTERVAL[interval]}`;
      let seen = false;
      openSocket(`${WS}/${stream}`, {
        signal: liveSignal,
        onMessage(raw) {
          const bar = parseWs(raw);
          if (!bar) return;
          if (!seen) {
            seen = true;
            onEvent({ type: 'status', label: 'Live' });
          }
          onEvent({ type: 'bar', bar });
        },
      });
      window.setTimeout(() => {
        if (!seen && !liveSignal.aborted) {
          onEvent({ type: 'status', label: freshnessFromBar(bars[bars.length - 1].time, interval) });
        }
      }, 8000);
    },
  };
}

function parseRest(row: Kline): Bar | null {
  const open = finite(row[1]);
  const high = finite(row[2]);
  const low = finite(row[3]);
  const close = finite(row[4]);
  const volume = finite(row[5]);
  if (open == null || high == null || low == null || close == null || close <= 0) return null;
  return {
    time: Math.floor(row[0] / 1000),
    open,
    high: Math.max(high, open, close),
    low: Math.min(low, open, close),
    close,
    volume,
  };
}

function parseWs(raw: string): Bar | null {
  try {
    const message = JSON.parse(raw) as { k?: { t: number; o: string; h: string; l: string; c: string; v: string } };
    if (!message.k) return null;
    const open = finite(message.k.o);
    const high = finite(message.k.h);
    const low = finite(message.k.l);
    const close = finite(message.k.c);
    const volume = finite(message.k.v);
    if (open == null || high == null || low == null || close == null) return null;
    return {
      time: Math.floor(message.k.t / 1000),
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume,
    };
  } catch {
    return null;
  }
}
