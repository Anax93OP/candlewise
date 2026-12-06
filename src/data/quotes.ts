import type { Quote, SymbolInfo } from '../types';
import { biquoteQuotes } from './biquote';
import { bitgetQuoteMap } from './bitget';
import { futuresQuotes } from './futures';
import { finite, getJson } from './http';

interface Ticker {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  closeTime: number;
}

export async function loadQuotes(symbols: SymbolInfo[], signal: AbortSignal): Promise<Map<string, Quote>> {
  const quotes = new Map<string, Quote>();
  const crypto = symbols.filter((symbol) => symbol.market === 'crypto' && (symbol.contract ?? 'spot') === 'spot');
  const futures = symbols.filter((symbol) => symbol.contract === 'perp' || symbol.contract === 'delivery');
  const indicative = symbols.filter((symbol) => symbol.market === 'forex' || symbol.market === 'commodity');
  const [cryptoMap, fxMap, futuresMap] = await Promise.all([
    cryptoQuotes(crypto, signal),
    indicative.length
      ? biquoteQuotes(indicative.map((symbol) => symbol.ticker), signal).catch(() => new Map<string, Quote>())
      : Promise.resolve(new Map<string, Quote>()),
    futures.length ? futuresQuotes(futures, signal).catch(() => new Map()) : Promise.resolve(new Map()),
  ]);
  for (const symbol of crypto) {
    const quote = cryptoMap.get(symbol.ticker);
    if (quote) quotes.set(symbol.id, quote);
  }
  if (futures.some((symbol) => symbol.route?.bitget)) {
    const bitget = await bitgetQuoteMap(signal).catch(() => new Map());
    for (const symbol of futures) {
      if (!symbol.route?.bitget) continue;
      const row = bitget.get(symbol.route.bitget.symbol);
      if (row) futuresMap.set(symbol.id, row);
    }
  }
  for (const [id, quote] of futuresMap) {
    quotes.set(id, { ...quote, closed: false });
  }
  for (const symbol of indicative) {
    const quote = fxMap.get(symbol.ticker);
    if (quote) quotes.set(symbol.id, quote);
  }
  return quotes;
}

async function cryptoQuotes(symbols: SymbolInfo[], signal: AbortSignal): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  if (!symbols.length) return out;
  try {
    mergeTickers(out, await fetchTickers(symbols.map((symbol) => symbol.ticker), signal));
    return out;
  } catch (error) {
    if (signal.aborted) throw error;
  }
  for (const symbol of symbols) {
    if (signal.aborted) break;
    try {
      mergeTickers(out, await fetchTickers([symbol.ticker], signal));
    } catch {
      /* One unknown symbol should not blank the rest of the list. */
    }
  }
  return out;
}

async function fetchTickers(tickers: string[], signal: AbortSignal): Promise<Ticker[]> {
  const url = `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(tickers))}`;
  const body = await getJson<Ticker[] | Ticker>(url, signal);
  return Array.isArray(body) ? body : [body];
}

function mergeTickers(out: Map<string, Quote>, rows: Ticker[]): void {
  for (const row of rows) {
    const price = finite(row.lastPrice);
    const change = finite(row.priceChangePercent);
    if (price == null) continue;
    out.set(row.symbol, {
      price,
      changePercent: change,
      at: row.closeTime || Date.now(),
      closed: false,
    });
  }
}
