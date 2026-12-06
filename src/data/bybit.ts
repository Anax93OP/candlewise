import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const HOSTS = ['https://api.bybit.com', 'https://api.bytick.com'];

export type BybitCategory = 'spot' | 'linear' | 'inverse';

const INTERVAL: Record<Interval, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '4h': '240',
  '1D': 'D',
  '1W': 'W',
  '1M': 'M',
};

interface KlineResponse {
  retCode: number;
  retMsg: string;
  result?: { list?: string[][] };
}

export async function loadBybit(
  ticker: string,
  interval: Interval,
  signal: AbortSignal,
  category: BybitCategory = 'spot',
  detail?: string,
): Promise<LoadedSeries> {
  let lastError: Error | null = null;
  let hostUsed = HOSTS[0];
  let rows: string[][] | null = null;
  for (const host of HOSTS) {
    try {
      const body = await getJson<KlineResponse>(
        `${host}/v5/market/kline?category=${category}&symbol=${encodeURIComponent(ticker)}&interval=${INTERVAL[interval]}&limit=1000`,
        signal,
        category === 'spot' ? 12000 : 6000,
      );
      if (body.retCode !== 0 || !body.result?.list?.length) {
        throw new Error(body.retMsg || 'Bybit returned no candles.');
      }
      rows = body.result.list;
      hostUsed = host;
      break;
    } catch (error) {
      if (signal.aborted) throw error;
      lastError = error instanceof Error ? error : new Error('Bybit failed.');
    }
  }
  if (!rows) throw lastError ?? new Error('Bybit failed.');
  const bars = rows.map(parseRow).filter((bar): bar is Bar => bar != null).sort((a, b) => a.time - b.time);
  if (bars.length < 2) throw new Error('Bybit returned no candles.');
  const streamHost = hostUsed.includes('bytick') ? 'wss://stream.bytick.com' : 'wss://stream.bybit.com';
  const stream = `${streamHost}/v5/public/${category}`;
  return {
    bars,
    meta: {
      sourceName: category === 'spot' ? 'Bybit' : 'Bybit futures',
      label: 'Connecting',
      detail: detail ?? 'Bybit spot public market data. Exchange volume.',
      volumeKind: 'exchange',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      const topic = `kline.${INTERVAL[interval]}.${ticker}`;
      let seen = false;
      openSocket(stream, {
        signal: liveSignal,
        onOpen(send) {
          send({ op: 'subscribe', args: [topic] });
          const ping = window.setInterval(() => send({ op: 'ping' }), 20_000);
          liveSignal.addEventListener('abort', () => window.clearInterval(ping), { once: true });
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
    const message = JSON.parse(raw) as { topic?: string; data?: Array<Record<string, string | number>> };
    const row = message.data?.[0];
    if (!row || !message.topic?.startsWith('kline.')) return null;
    const time = finite(row.start);
    const open = finite(row.open);
    const high = finite(row.high);
    const low = finite(row.low);
    const close = finite(row.close);
    const volume = finite(row.volume);
    if (time == null || open == null || high == null || low == null || close == null) return null;
    return {
      time: Math.floor(time / 1000),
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
