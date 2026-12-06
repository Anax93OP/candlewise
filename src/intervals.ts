import type { Interval } from './types';

export const INTERVALS: Interval[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W', '1M'];

export const INTERVAL_SECONDS: Record<Interval, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1D': 86400,
  '1W': 7 * 86400,
  '1M': 30 * 86400,
};

export function intervalSeconds(interval: Interval): number {
  return INTERVAL_SECONDS[interval];
}

/** Bucket start in unix seconds. Weeks begin Monday 00:00 UTC. Months begin on the 1st UTC. */
export function bucketStart(timeSec: number, interval: Interval): number {
  if (interval === '1D' || interval === '1W' || interval === '1M') {
    const d = new Date(timeSec * 1000);
    if (interval === '1M') {
      return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
    }
    if (interval === '1W') {
      const day = d.getUTCDay();
      const sinceMonday = (day + 6) % 7;
      return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday) / 1000);
    }
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
  }
  const step = INTERVAL_SECONDS[interval];
  return Math.floor(timeSec / step) * step;
}

/** Label for how old a bar is. Daily and higher timeframes are end-of-day series. */
export function freshnessFromBar(openTime: number, interval: Interval, nowSec = Date.now() / 1000): string {
  if (interval === '1D' || interval === '1W' || interval === '1M') return 'End of day';
  const delay = nowSec - (openTime + INTERVAL_SECONDS[interval]);
  if (delay < 90) return 'Live';
  if (delay < 3600) return `Delayed ${Math.max(1, Math.round(delay / 60))}m`;
  if (delay < 86400) return `Delayed ${Math.max(1, Math.round(delay / 3600))}h`;
  return `Delayed ${Math.max(1, Math.round(delay / 86400))}d`;
}
