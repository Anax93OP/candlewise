import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const MINUTES: Partial<Record<Interval, number>> = {
  '1m': 1,
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '4h': 240,
  '1D': 1440,
  '1W': 10080,
};

export function krakenSupports(interval: Interval): boolean {
  return MINUTES[interval] != null;
}

interface KrakenResponse {
  error: string[];
  result?: Record<string, unknown>;
}

export async function loadKraken(ticker: string, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  const minutes = MINUTES[interval];
  if (!minutes) throw new Error('Kraken does not publish this timeframe.');
  const pair = restPair(ticker);
  const body = await getJson<KrakenResponse>(
    `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${minutes}`,
    signal,
  );
  if (body.error?.length) throw new Error(body.error.join(' '));
  const rows = Object.values(body.result ?? {}).find((value) => Array.isArray(value)) as unknown[] | undefined;
  const bars = (rows ?? [])
    .map((row) => {
      if (!Array.isArray(row)) return null;
      const time = finite(row[0]);
      const open = finite(row[1]);
      const high = finite(row[2]);
      const low = finite(row[3]);
      const close = finite(row[4]);
      const volume = finite(row[6]);
      if (time == null || open == null || high == null || low == null || close == null || close <= 0) return null;
      return {
        time,
        open,
        high: Math.max(high, open, close),
        low: Math.min(low, open, close),
        close,
        volume,
      } satisfies Bar;
    })
    .filter((bar): bar is Bar => bar != null);
  if (bars.length < 2) throw new Error('Kraken returned no candles.');
  const wsSymbol = `${ticker.replace(/USDT$/, '')}/USD`;
  return {
    bars,
    meta: {
      sourceName: 'Kraken',
      label: 'Connecting',
      detail: 'Kraken public OHLC. Monthly candles are not published by Kraken. Exchange volume.',
      volumeKind: 'exchange',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      let seen = false;
      openSocket('wss://ws.kraken.com/v2', {
        signal: liveSignal,
        onOpen(send) {
          send({ method: 'subscribe', params: { channel: 'ohlc', symbol: [wsSymbol], interval: minutes } });
        },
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
    },
  };
}

function restPair(ticker: string): string {
  const base = ticker.replace(/USDT$/, '');
  return `${base === 'BTC' ? 'XBT' : base}USD`;
}

function parseWs(raw: string): Bar | null {
  try {
    const message = JSON.parse(raw) as { channel?: string; data?: Array<Record<string, unknown>> };
    if (message.channel !== 'ohlc' || !message.data?.[0]) return null;
    const row = message.data[0];
    const open = finite(row.open);
    const high = finite(row.high);
    const low = finite(row.low);
    const close = finite(row.close);
    const volume = finite(row.volume);
    const begin = typeof row.interval_begin === 'string' ? Math.floor(Date.parse(row.interval_begin) / 1000) : null;
    if (begin == null || open == null || high == null || low == null || close == null) return null;
    return {
      time: begin,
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
