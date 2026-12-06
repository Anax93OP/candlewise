import { isInstance, makeInstance } from './indicator/defs';
import type { IndicatorInstance } from './indicator/types';
import type { Bar, ChartType, Interval, ApiKeys } from './types';
import type { SeriesMeta } from './data/types';

const PREFS_KEY = 'candlewise.v1';

export interface Prefs {
  theme: 'dark' | 'light';
  symbolId: string;
  interval: Interval;
  chartType: ChartType;
  indicators: IndicatorInstance[];
  watchlist: string[];
  keys: ApiKeys;
}

const INTERVALS = new Set<Interval>(['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W', '1M']);

export const DEFAULT_PREFS: Prefs = {
  theme: 'dark',
  symbolId: 'crypto:BTCUSDT',
  interval: '1h',
  chartType: 'candles',
  indicators: [],
  watchlist: ['crypto:BTCUSDT', 'crypto:ETHUSDT', 'crypto:SOLUSDT', 'forex:EURUSD', 'commodity:XAUUSD'],
  keys: { twelveData: '', finnhub: '', alphaVantage: '' },
};

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return structuredClone(DEFAULT_PREFS);
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      symbolId: typeof parsed.symbolId === 'string' ? parsed.symbolId : DEFAULT_PREFS.symbolId,
      interval: INTERVALS.has(parsed.interval as Interval) ? (parsed.interval as Interval) : DEFAULT_PREFS.interval,
      chartType: parsed.chartType === 'line' || parsed.chartType === 'heikin' ? parsed.chartType : 'candles',
      indicators: normalizeIndicators(parsed.indicators),
      watchlist: Array.isArray(parsed.watchlist)
        ? parsed.watchlist.filter((id): id is string => typeof id === 'string').slice(0, 100)
        : DEFAULT_PREFS.watchlist.slice(),
      keys: {
        twelveData: typeof parsed.keys?.twelveData === 'string' ? parsed.keys.twelveData : '',
        finnhub: typeof parsed.keys?.finnhub === 'string' ? parsed.keys.finnhub : '',
        alphaVantage: typeof parsed.keys?.alphaVantage === 'string' ? parsed.keys.alphaVantage : '',
      },
    };
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

export function savePrefs(prefs: Prefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

interface CacheRecord {
  savedAt: number;
  bars: Bar[];
  meta: SeriesMeta;
}

const DB_NAME = 'candlewise';
const STORE = 'series';

function normalizeIndicators(raw: unknown): IndicatorInstance[] {
  if (Array.isArray(raw)) {
    return raw.filter(isInstance).slice(0, 40).map((instance) => ({
      ...instance,
      visible: instance.visible !== false,
      params: { ...instance.params },
      colors: { ...instance.colors },
    }));
  }
  if (raw && typeof raw === 'object') {
    const old = raw as { rsi?: boolean; stoch?: boolean; stochRsi?: boolean };
    const migrated: IndicatorInstance[] = [];
    if (old.rsi) {
      const instance = makeInstance('rsi');
      if (instance) migrated.push(instance);
    }
    if (old.stoch) {
      const instance = makeInstance('stoch');
      if (instance) migrated.push(instance);
    }
    if (old.stochRsi) {
      const instance = makeInstance('stochrsi');
      if (instance) migrated.push(instance);
    }
    return migrated;
  }
  return [];
}

export function openCandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains('drawings')) db.createObjectStore('drawings');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveSeriesCache(key: string, bars: Bar[], meta: SeriesMeta): Promise<void> {
  try {
    const db = await openCandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ savedAt: Date.now(), bars, meta } satisfies CacheRecord, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* Cache is a convenience. A quota error must not block the chart. */
  }
}

export async function readSeriesCache(key: string): Promise<CacheRecord | null> {
  try {
    const db = await openCandleDb();
    const record = await new Promise<CacheRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(key);
      request.onsuccess = () => resolve((request.result as CacheRecord | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    if (!record || !Array.isArray(record.bars) || record.bars.length < 2) return null;
    return record;
  } catch {
    return null;
  }
}
