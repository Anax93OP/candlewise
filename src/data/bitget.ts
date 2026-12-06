import { freshnessFromBar } from '../intervals';
import { decimalsFor, formatPrice } from '../format';
import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const REST = 'https://api.bitget.com/api/v2/mix/market';
const WS = 'wss://ws.bitget.com/v2/ws/public';

const GRANULARITY: Record<Interval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1H',
  '4h': '4H',
  '1D': '1D',
  '1W': '1W',
  '1M': '1M',
};

interface BitgetResponse<T> {
  code: string;
  msg: string;
  data?: T;
}

export async function loadBitget(
  symbol: string,
  interval: Interval,
  signal: AbortSignal,
  detail: string,
): Promise<LoadedSeries> {
  const granularity = GRANULARITY[interval];
  const body = await getJson<BitgetResponse<string[][]>>(
    `${REST}/candles?symbol=${encodeURIComponent(symbol)}&productType=USDT-FUTURES&granularity=${granularity}&limit=200`,
    signal,
    8000,
  );
  if (body.code !== '00000') throw new Error(body.msg || 'Bitget returned no candles.');
  const bars = (body.data ?? []).map(parseRow).filter((bar): bar is Bar => bar != null).sort((a, b) => a.time - b.time);
  if (bars.length < 2) throw new Error('Bitget returned no candles.');
  const aux = await bitgetAux(symbol, signal);
  return {
    bars,
    meta: {
      sourceName: 'Bitget',
      label: freshnessFromBar(bars[bars.length - 1].time, interval),
      detail,
      volumeKind: 'exchange',
      ohlc: true,
      aux,
    },
    start(onEvent, liveSignal) {
      let seen = false;
      openSocket(WS, {
        signal: liveSignal,
        onOpen(send) {
          send({
            op: 'subscribe',
            args: [{ instType: 'USDT-FUTURES', channel: `candle${granularity}`, instId: symbol }],
          });
          const ping = window.setInterval(() => send('ping'), 25_000);
          liveSignal.addEventListener('abort', () => window.clearInterval(ping), { once: true });
        },
        onMessage(raw) {
          if (raw === 'pong') return;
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

export async function bitgetQuoteMap(signal: AbortSignal): Promise<Map<string, { price: number; changePercent: number | null; at: number }>> {
  const out = new Map<string, { price: number; changePercent: number | null; at: number }>();
  const body = await getJson<BitgetResponse<Array<{ symbol?: string; lastPr?: string; change24h?: string; ts?: string }>>>(
    `${REST}/tickers?productType=USDT-FUTURES`,
    signal,
  );
  for (const row of body.data ?? []) {
    const price = finite(row.lastPr);
    const change = finite(row.change24h);
    if (!row.symbol || price == null) continue;
    out.set(row.symbol, {
      price,
      changePercent: change == null ? null : change * 100,
      at: finite(row.ts) ?? Date.now(),
    });
  }
  return out;
}

export async function bitgetAux(symbol: string, signal: AbortSignal): Promise<string | undefined> {
  try {
    const body = await getJson<BitgetResponse<Array<{ markPrice?: string; fundingRate?: string }>>>(
      `${REST}/ticker?symbol=${encodeURIComponent(symbol)}&productType=USDT-FUTURES`,
      signal,
      5000,
    );
    const row = body.data?.[0];
    const mark = finite(row?.markPrice);
    const funding = finite(row?.fundingRate);
    if (mark == null) return undefined;
    const pct = (funding ?? 0) * 100;
    const sign = pct > 0 ? '+' : '';
    return `Mark ${formatPrice(mark, decimalsFor(mark))} · Funding ${sign}${pct.toFixed(4)}%`;
  } catch {
    return undefined;
  }
}

function parseRow(row: string[]): Bar | null {
  const time = finite(row[0]);
  const open = finite(row[1]);
  const high = finite(row[2]);
  const low = finite(row[3]);
  const close = finite(row[4]);
  const volume = finite(row[5]);
  if (time == null || open == null || high == null || low == null || close == null || close <= 0) return null;
  return {
    time: Math.floor(time / 1000),
    open,
    high: Math.max(high, open, close),
    low: Math.min(low, open, close),
    close,
    volume,
  };
}

function parseWs(raw: string): Bar | null {
  try {
    const message = JSON.parse(raw) as { data?: string[][] };
    const row = message.data?.[0];
    if (!row) return null;
    return parseRow(row);
  } catch {
    return null;
  }
}
