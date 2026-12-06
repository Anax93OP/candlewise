import { freshnessFromBar } from '../intervals';
import type { Bar, Interval } from '../types';
import { finite, getJson } from './http';
import type { LoadedSeries } from './types';

const INTERVAL: Record<Interval, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '1h': '1h',
  '4h': '4h',
  '1D': '1day',
  '1W': '1week',
  '1M': '1month',
};

interface TdResponse {
  status?: string;
  message?: string;
  values?: Array<Record<string, string>>;
}

export async function loadTwelveData(
  symbol: string,
  interval: Interval,
  apiKey: string,
  signal: AbortSignal,
  outputsize = 500,
): Promise<LoadedSeries> {
  const params = new URLSearchParams({
    symbol,
    interval: INTERVAL[interval],
    outputsize: String(outputsize),
    timezone: 'UTC',
    apikey: apiKey,
  });
  const body = await getJson<TdResponse>(`https://api.twelvedata.com/time_series?${params}`, signal);
  if (body.status === 'error' || !body.values) throw new Error(body.message || 'Twelve Data returned no candles.');
  const bars: Bar[] = [];
  for (const row of body.values) {
    const open = finite(row.open);
    const high = finite(row.high);
    const low = finite(row.low);
    const close = finite(row.close);
    const volume = finite(row.volume);
    const stamp = row.datetime;
    const time = stamp ? Math.floor(Date.parse(`${stamp.replace(' ', 'T')}Z`) / 1000) : NaN;
    if (!Number.isFinite(time) || open == null || high == null || low == null || close == null || close <= 0) continue;
    bars.push({
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: volume != null && volume > 0 ? volume : null,
    });
  }
  bars.sort((a, b) => a.time - b.time);
  if (bars.length < 2) throw new Error('Twelve Data returned fewer than two candles.');
  const hasVolume = bars.some((bar) => bar.volume != null);
  return {
    bars,
    meta: {
      sourceName: 'Twelve Data',
      label: freshnessFromBar(bars[bars.length - 1].time, interval),
      detail: 'Twelve Data. The free Basic plan covers US stocks and forex, not commodities. Respect their personal-use terms.',
      volumeKind: hasVolume ? 'exchange' : 'none',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      if (interval === '1D' || interval === '1W' || interval === '1M') return;
      const timer = window.setInterval(() => {
        if (liveSignal.aborted || document.hidden) return;
        void loadTwelveData(symbol, interval, apiKey, liveSignal, 5)
          .then((loaded) => {
            const bar = loaded.bars[loaded.bars.length - 1];
            if (!bar || liveSignal.aborted) return;
            onEvent({ type: 'status', label: freshnessFromBar(bar.time, interval) });
            onEvent({ type: 'bar', bar });
          })
          .catch(() => undefined);
      }, 20_000);
      liveSignal.addEventListener('abort', () => window.clearInterval(timer), { once: true });
    },
  };
}

export async function testTwelveData(apiKey: string, signal: AbortSignal): Promise<string> {
  const body = await getJson<Record<string, unknown>>(
    `https://api.twelvedata.com/quote?symbol=AAPL&apikey=${encodeURIComponent(apiKey)}`,
    signal,
  );
  if (body.status === 'error' || body.code) throw new Error(String(body.message || 'Twelve Data rejected the key.'));
  const close = body.close;
  if (typeof close !== 'string' && typeof close !== 'number') throw new Error('Twelve Data did not return an AAPL quote.');
  return `Twelve Data responded. AAPL last ${close}.`;
}
