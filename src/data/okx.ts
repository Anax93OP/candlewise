import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const REST = 'https://www.okx.com/api/v5/market/candles';
const WS = 'wss://ws.okx.com/ws/v5/business';

const BAR: Record<Interval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1H',
  '4h': '4H',
  '1D': '1Dutc',
  '1W': '1Wutc',
  '1M': '1Mutc',
};

interface OkxResponse {
  code: string;
  msg: string;
  data?: string[][];
}

export async function loadOkx(
  ticker: string,
  interval: Interval,
  signal: AbortSignal,
  options?: { instId?: string; detail?: string; sourceName?: string },
): Promise<LoadedSeries> {
  const instId = options?.instId ?? `${ticker.replace(/USDT$/, '')}-USDT`;
  const bar = BAR[interval];
  const rows: string[][] = [];
  let after = '';
  for (let page = 0; page < 2; page += 1) {
    const url = `${REST}?instId=${encodeURIComponent(instId)}&bar=${bar}&limit=300${after ? `&after=${after}` : ''}`;
    const body = await getJson<OkxResponse>(url, signal);
    if (body.code !== '0') throw new Error(body.msg || 'OKX returned no candles.');
    const batch = body.data ?? [];
    if (!batch.length) break;
    rows.push(...batch);
    after = batch[batch.length - 1][0];
    if (batch.length < 300) break;
  }
  const bars = rows.map(parseRow).filter((item): item is Bar => item != null).sort((a, b) => a.time - b.time);
  if (bars.length < 2) throw new Error('OKX returned no candles.');
  return {
    bars,
    meta: {
      sourceName: options?.sourceName ?? 'OKX',
      label: 'Connecting',
      detail: options?.detail ?? 'OKX spot public market data. Daily and longer candles use the UTC session. Exchange volume.',
      volumeKind: 'exchange',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      let seen = false;
      openSocket(WS, {
        signal: liveSignal,
        onOpen(send) {
          send({ op: 'subscribe', args: [{ channel: `candle${bar}`, instId }] });
          const ping = window.setInterval(() => send('ping'), 20_000);
          liveSignal.addEventListener('abort', () => window.clearInterval(ping), { once: true });
        },
        onMessage(raw) {
          if (raw === 'ping') return;
          const barRow = parseWs(raw);
          if (!barRow) return;
          if (!seen) {
            seen = true;
            onEvent({ type: 'status', label: 'Live' });
          }
          onEvent({ type: 'bar', bar: barRow });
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
    const message = JSON.parse(raw) as { data?: string[][] };
    const row = message.data?.[0];
    if (!row) return null;
    return parseRow(row);
  } catch {
    return null;
  }
}
