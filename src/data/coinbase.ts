import { bucketStart } from '../intervals';
import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const GRANULARITY: Partial<Record<Interval, number>> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '1D': 86400,
};

export function coinbaseSupports(interval: Interval): boolean {
  return GRANULARITY[interval] != null;
}

export async function loadCoinbase(ticker: string, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  const granularity = GRANULARITY[interval];
  if (!granularity) throw new Error('Coinbase does not publish this timeframe.');
  const product = `${ticker.replace(/USDT$/, '')}-USD`;
  const rows = await getJson<number[][]>(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/candles?granularity=${granularity}`,
    signal,
  );
  const bars = rows
    .map((row) => {
      const time = finite(row[0]);
      const low = finite(row[1]);
      const high = finite(row[2]);
      const open = finite(row[3]);
      const close = finite(row[4]);
      const volume = finite(row[5]);
      if (time == null || low == null || high == null || open == null || close == null || close <= 0) return null;
      return {
        time,
        open,
        high: Math.max(high, open, close),
        low: Math.min(low, open, close),
        close,
        volume,
      } satisfies Bar;
    })
    .filter((bar): bar is Bar => bar != null)
    .sort((a, b) => a.time - b.time);
  if (bars.length < 2) throw new Error('Coinbase returned no candles.');
  return {
    bars,
    meta: {
      sourceName: 'Coinbase',
      label: 'Connecting',
      detail: 'Coinbase Exchange public candles. The live candle is updated from trades. Supported timeframes are 1m, 5m, 15m, 1h, and 1D.',
      volumeKind: 'exchange',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      let current = bars[bars.length - 1];
      let seen = false;
      openSocket('wss://ws-feed.exchange.coinbase.com', {
        signal: liveSignal,
        onOpen(send) {
          send({
            type: 'subscribe',
            product_ids: [product],
            channels: ['matches', 'heartbeat'],
          });
        },
        onMessage(raw) {
          const trade = parseTrade(raw);
          if (!trade) return;
          const bucket = bucketStart(trade.time, interval);
          if (bucket < current.time) return;
          if (bucket > current.time) {
            current = {
              time: bucket,
              open: trade.price,
              high: trade.price,
              low: trade.price,
              close: trade.price,
              volume: trade.size,
            };
          } else {
            current = {
              ...current,
              high: Math.max(current.high, trade.price),
              low: Math.min(current.low, trade.price),
              close: trade.price,
              volume: (current.volume ?? 0) + trade.size,
            };
          }
          if (!seen) {
            seen = true;
            onEvent({ type: 'status', label: 'Live' });
          }
          onEvent({ type: 'bar', bar: current });
        },
      });
    },
  };
}

function parseTrade(raw: string): { time: number; price: number; size: number } | null {
  try {
    const message = JSON.parse(raw) as { type?: string; time?: string; price?: string; size?: string };
    if (message.type !== 'match' && message.type !== 'last_match') return null;
    const price = finite(message.price);
    const size = finite(message.size);
    const time = message.time ? Math.floor(Date.parse(message.time) / 1000) : null;
    if (price == null || size == null || time == null || !Number.isFinite(time)) return null;
    return { time, price, size };
  } catch {
    return null;
  }
}
