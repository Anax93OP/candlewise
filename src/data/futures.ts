import type { Bar, Interval, SymbolInfo } from '../types';
import { decimalsFor, formatPrice } from '../format';
import { finite, getJson } from './http';
import { loadBitget } from './bitget';
import { loadBybit } from './bybit';
import { loadOkx } from './okx';
import { trackedHeadline } from '../tracked-perps';
import { openSocket } from './socket';
import type { LoadedSeries } from './types';

const BINANCE_INTERVAL: Record<Interval, string> = {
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

export async function loadFutures(symbol: SymbolInfo, interval: Interval, signal: AbortSignal): Promise<LoadedSeries> {
  const route = symbol.route;
  if (!route) throw new Error('This futures symbol has no route.');
  const errors: string[] = [];
  const perp = symbol.contract === 'perp';
  if (route.binance) {
    try {
      const loaded = await loadBinanceFutures(route.binance.market, route.binance.symbol, interval, signal);
      loaded.meta.aux = await auxBinance(route.binance.market, route.binance.symbol, perp, signal);
      return decorate(loaded, symbol, 'Binance');
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Binance futures: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (route.bitget) {
    try {
      const loaded = await loadBitget(
        route.bitget.symbol,
        interval,
        signal,
        `Bitget USDT-M perpetual. ${symbol.tracks ?? 'Crypto-exchange contract.'} This is not the stock, ETF, or CME/COMEX future. Exchange volume.`,
      );
      return decorate(loaded, symbol, 'Bitget');
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Bitget: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (route.bybit) {
    try {
      const kind = route.bybit.category === 'linear' ? 'USDT-margined' : 'coin-margined';
      const loaded = await loadBybit(
        route.bybit.symbol,
        interval,
        signal,
        route.bybit.category,
        `Bybit ${route.bybit.category} futures (${kind}). Exchange volume.`,
      );
      loaded.meta.aux = await auxBybit(route.bybit.category, route.bybit.symbol, perp, signal);
      return decorate(loaded, symbol, 'Bybit');
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`Bybit futures: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  if (route.okx) {
    try {
      const kind = route.margin === 'usdt' ? 'USDT-margined' : 'coin-margined';
      const loaded = await loadOkx(symbol.ticker, interval, signal, {
        instId: route.okx.instId,
        sourceName: 'OKX futures',
        detail: `OKX futures (${kind}). ${symbol.tracks ?? 'Public candles.'} Volume is exchange contract size. Binance, Bitget, and Bybit are tried first when they respond.`,
      });
      loaded.meta.aux = await auxOkx(route.okx.instId, perp, signal);
      return decorate(loaded, symbol, 'OKX');
    } catch (error) {
      if (signal.aborted) throw error;
      errors.push(`OKX futures: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  throw new Error(`No futures feed returned ${symbol.ticker} ${interval} candles.\n${errors.join('\n')}`);
}

function decorate(loaded: LoadedSeries, symbol: SymbolInfo, venue: string): LoadedSeries {
  const line = trackedHeadline(symbol, venue);
  if (line) loaded.meta.headline = line;
  return loaded;
}

async function loadBinanceFutures(
  market: 'usdm' | 'coinm',
  symbol: string,
  interval: Interval,
  signal: AbortSignal,
): Promise<LoadedSeries> {
  const rest = market === 'usdm' ? 'https://fapi.binance.com/fapi/v1/klines' : 'https://dapi.binance.com/dapi/v1/klines';
  const wsRoot = market === 'usdm' ? 'wss://fstream.binance.com/ws' : 'wss://dstream.binance.com/ws';
  const rows = await getJson<unknown[][]>(
    `${rest}?symbol=${encodeURIComponent(symbol)}&interval=${BINANCE_INTERVAL[interval]}&limit=1000`,
    signal,
    6000,
  );
  const bars = rows.map(parseKline).filter((bar): bar is Bar => bar != null);
  if (bars.length < 2) throw new Error('Binance futures returned no candles.');
  const product = market === 'usdm' ? 'USDT-M' : 'COIN-M';
  return {
    bars,
    meta: {
      sourceName: 'Binance futures',
      label: 'Connecting',
      detail: `Binance ${product} public futures (${market === 'usdm' ? 'fapi' : 'dapi'}). Exchange volume.`,
      volumeKind: 'exchange',
      ohlc: true,
    },
    start(onEvent, liveSignal) {
      const stream = `${symbol.toLowerCase()}@kline_${BINANCE_INTERVAL[interval]}`;
      let seen = false;
      openSocket(`${wsRoot}/${stream}`, {
        signal: liveSignal,
        onMessage(raw) {
          const bar = parseBinanceWs(raw);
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

function parseKline(row: unknown[]): Bar | null {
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

function parseBinanceWs(raw: string): Bar | null {
  try {
    const message = JSON.parse(raw) as { k?: { t: number; o: string; h: string; l: string; c: string; v: string } };
    if (!message.k) return null;
    return parseKline([message.k.t, message.k.o, message.k.h, message.k.l, message.k.c, message.k.v]);
  } catch {
    return null;
  }
}

async function auxBinance(market: 'usdm' | 'coinm', symbol: string, perp: boolean, signal: AbortSignal): Promise<string | undefined> {
  try {
    const root = market === 'usdm' ? 'https://fapi.binance.com/fapi/v1/premiumIndex' : 'https://dapi.binance.com/dapi/v1/premiumIndex';
    const body = await getJson<{ markPrice?: string; lastFundingRate?: string }>(
      `${root}?symbol=${encodeURIComponent(symbol)}`,
      signal,
      5000,
    );
    return formatAux(finite(body.markPrice), perp ? finite(body.lastFundingRate) : null);
  } catch {
    return undefined;
  }
}

async function auxBybit(
  category: 'linear' | 'inverse',
  symbol: string,
  perp: boolean,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    const body = await getJson<{ result?: { list?: Array<Record<string, string>> } }>(
      `https://api.bybit.com/v5/market/tickers?category=${category}&symbol=${encodeURIComponent(symbol)}`,
      signal,
      5000,
    );
    const row = body.result?.list?.[0];
    return formatAux(finite(row?.markPrice), perp ? finite(row?.fundingRate) : null);
  } catch {
    return undefined;
  }
}

async function auxOkx(instId: string, perp: boolean, signal: AbortSignal): Promise<string | undefined> {
  const instType = instId.endsWith('-SWAP') ? 'SWAP' : 'FUTURES';
  try {
    const mark = await getJson<{ data?: Array<{ markPx?: string }> }>(
      `https://www.okx.com/api/v5/public/mark-price?instType=${instType}&instId=${encodeURIComponent(instId)}`,
      signal,
      5000,
    );
    let funding: number | null = null;
    if (perp) {
      const fund = await getJson<{ data?: Array<{ fundingRate?: string }> }>(
        `https://www.okx.com/api/v5/public/funding-rate?instId=${encodeURIComponent(instId)}`,
        signal,
        5000,
      );
      funding = finite(fund.data?.[0]?.fundingRate);
    }
    return formatAux(finite(mark.data?.[0]?.markPx), funding);
  } catch {
    return undefined;
  }
}

function formatAux(mark: number | null, funding: number | null): string | undefined {
  if (mark == null) return undefined;
  const parts = [`Mark ${formatPrice(mark, decimalsFor(mark))}`];
  if (funding != null) {
    const pct = funding * 100;
    const sign = pct > 0 ? '+' : '';
    parts.push(`Funding ${sign}${pct.toFixed(4)}%`);
  }
  return parts.join(' · ');
}

export async function futuresQuotes(
  symbols: SymbolInfo[],
  signal: AbortSignal,
): Promise<Map<string, { price: number; changePercent: number | null; at: number }>> {
  const out = new Map<string, { price: number; changePercent: number | null; at: number }>();
  if (!symbols.length) return out;
  const [swaps, dated] = await Promise.all([
    getJson<{ data?: OkxTicker[] }>('https://www.okx.com/api/v5/market/tickers?instType=SWAP', signal).catch(() => ({ data: [] })),
    getJson<{ data?: OkxTicker[] }>('https://www.okx.com/api/v5/market/tickers?instType=FUTURES', signal).catch(() => ({ data: [] })),
  ]);
  const byInst = new Map<string, OkxTicker>();
  for (const row of [...(swaps.data ?? []), ...(dated.data ?? [])]) {
    if (row.instId) byInst.set(row.instId, row);
  }
  for (const symbol of symbols) {
    const instId = symbol.route?.okx?.instId;
    const row = instId ? byInst.get(instId) : undefined;
    const price = finite(row?.last);
    const open = finite(row?.open24h);
    if (price == null) continue;
    const change = open != null && open !== 0 ? ((price - open) / open) * 100 : null;
    const at = finite(row?.ts) ?? Date.now();
    out.set(symbol.id, { price, changePercent: change, at });
  }
  return out;
}

interface OkxTicker {
  instId?: string;
  last?: string;
  open24h?: string;
  ts?: string;
}
