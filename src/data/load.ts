import { PSX_EXPLANATION, STOCK_KEY_EXPLANATION } from '../catalog';
import { ago } from '../format';
import { readSeriesCache, saveSeriesCache } from '../store';
import type { ApiKeys, Interval, SymbolInfo } from '../types';
import { loadAlphaVantageForex, loadAlphaVantageStock } from './alphavantage';
import { loadBinance } from './binance';
import { loadBiquote } from './biquote';
import { loadBybit } from './bybit';
import { coinbaseSupports, loadCoinbase } from './coinbase';
import { loadFutures } from './futures';
import { loadFinnhub, finnhubQuote } from './finnhub';
import { loadFrankfurter } from './frankfurter';
import { getJson, isAbort } from './http';
import { krakenSupports, loadKraken } from './kraken';
import { loadOkx } from './okx';
import { loadTwelveData } from './twelvedata';
import { FeedUnavailable, idleStart, type LoadedSeries } from './types';

export async function loadSeries(
  symbol: SymbolInfo,
  interval: Interval,
  keys: ApiKeys,
  signal: AbortSignal,
): Promise<LoadedSeries> {
  if (symbol.market === 'psx') throw new FeedUnavailable(PSX_EXPLANATION);
  try {
    const loaded = await loadFresh(symbol, interval, keys, signal);
    await saveSeriesCache(cacheKey(symbol, interval), loaded.bars, loaded.meta);
    return loaded;
  } catch (error) {
    if (isAbort(error) && signal.aborted) throw error;
    if (error instanceof FeedUnavailable) throw error;
    const cached = await readSeriesCache(cacheKey(symbol, interval));
    if (cached) {
      return {
        bars: cached.bars,
        meta: {
          ...cached.meta,
          label: `Cached · ${ago(cached.savedAt)} · not live`,
          detail: `${cached.meta.detail} Network failed, so this is the last series saved in this browser (${new Date(cached.savedAt).toISOString()}).`,
        },
        start: idleStart,
      };
    }
    throw error;
  }
}

async function loadFresh(
  symbol: SymbolInfo,
  interval: Interval,
  keys: ApiKeys,
  signal: AbortSignal,
): Promise<LoadedSeries> {
  if (symbol.unavailable) throw new FeedUnavailable(symbol.unavailable);
  if (symbol.contract === 'perp' || symbol.contract === 'delivery') return loadFutures(symbol, interval, signal);
  if (symbol.market === 'crypto') return loadCrypto(symbol.ticker, interval, signal);
  if (symbol.market === 'us-stock') return loadStock(symbol.ticker, interval, keys, signal);
  return loadIndicative(symbol, interval, keys, signal);
}

async function loadCrypto(ticker: string, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  const attempts: Array<[string, () => Promise<LoadedSeries>]> = [
    ['Binance', () => loadBinance(ticker, interval, signal)],
    ['Bybit', () => loadBybit(ticker, interval, signal)],
    ['OKX', () => loadOkx(ticker, interval, signal)],
  ];
  if (coinbaseSupports(interval)) attempts.push(['Coinbase', () => loadCoinbase(ticker, interval, signal)]);
  if (krakenSupports(interval)) attempts.push(['Kraken', () => loadKraken(ticker, interval, signal)]);
  const errors: string[] = [];
  for (const [name, run] of attempts) {
    try {
      return await run();
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`${name}: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  throw new Error(`No exchange returned ${ticker} ${interval} candles.\n${errors.join('\n')}`);
}

async function loadStock(ticker: string, interval: Interval, keys: ApiKeys, signal: AbortSignal): Promise<LoadedSeries> {
  const errors: string[] = [];
  if (!keys.twelveData && !keys.alphaVantage && !keys.finnhub) {
    throw new FeedUnavailable(STOCK_KEY_EXPLANATION);
  }
  if (keys.twelveData) {
    try {
      return await loadTwelveData(ticker, interval, keys.twelveData, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Twelve Data: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (keys.alphaVantage) {
    try {
      return await loadAlphaVantageStock(ticker, interval, keys.alphaVantage, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Alpha Vantage: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (keys.finnhub) {
    try {
      return await loadFinnhub(ticker, interval, keys.finnhub, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Finnhub candles: ${error instanceof Error ? error.message : 'failed'}`);
      try {
        const quote = await finnhubQuote(ticker, keys.finnhub, signal);
        errors.push(quote);
      } catch (quoteError) {
        if (signal.aborted) throw quoteError;
        errors.push(`Finnhub quote: ${quoteError instanceof Error ? quoteError.message : 'failed'}`);
      }
    }
  }
  throw new Error(`${STOCK_KEY_EXPLANATION}\n\nLatest attempt:\n${errors.join('\n')}`);
}

async function loadIndicative(
  symbol: SymbolInfo,
  interval: Interval,
  keys: ApiKeys,
  signal: AbortSignal,
): Promise<LoadedSeries> {
  const errors: string[] = [];
  try {
    return await loadBiquote(symbol.ticker, interval, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    errors.push(`biquote: ${error instanceof Error ? error.message : 'failed'}`);
  }
  if (symbol.market === 'forex' && keys.twelveData && /^[A-Z]{6}$/.test(symbol.ticker)) {
    try {
      return await loadTwelveData(`${symbol.ticker.slice(0, 3)}/${symbol.ticker.slice(3)}`, interval, keys.twelveData, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Twelve Data: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (symbol.market === 'forex' && keys.alphaVantage && /^[A-Z]{6}$/.test(symbol.ticker)) {
    try {
      return await loadAlphaVantageForex(symbol.ticker, interval, keys.alphaVantage, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Alpha Vantage: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (symbol.market === 'forex' && (interval === '1D' || interval === '1W' || interval === '1M')) {
    try {
      return await loadFrankfurter(symbol.ticker, interval, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Frankfurter: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (symbol.ticker === 'XAUUSD') {
    const spot = await goldSpot(signal);
    if (spot) {
      throw new Error(
        `Gold candles are unavailable right now (${errors.join(' ')}).\n\nSpot from gold-api.com: $${spot.price.toFixed(2)} as of ${spot.updated}. That is one price, not a chart, so nothing is drawn.`,
      );
    }
  }
  const intradayNote =
    symbol.market === 'forex' && interval !== '1D' && interval !== '1W' && interval !== '1M'
      ? '\n\nIntraday forex needs the biquote feed (or a Twelve Data / Alpha Vantage key). Daily reference rates, when the feed is down, are on the 1D timeframe.'
      : '';
  throw new Error(`No candle source for ${symbol.ticker}.\n${errors.join('\n')}${intradayNote}`);
}

async function goldSpot(signal: AbortSignal): Promise<{ price: number; updated: string } | null> {
  try {
    const body = await getJson<{ price?: number; updatedAt?: string }>('https://api.gold-api.com/price/XAU', signal);
    if (typeof body.price !== 'number') return null;
    return { price: body.price, updated: body.updatedAt ?? 'unknown' };
  } catch {
    return null;
  }
}

function cacheKey(symbol: SymbolInfo, interval: Interval): string {
  return `${symbol.id}|${interval}`;
}
