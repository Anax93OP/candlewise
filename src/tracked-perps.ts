import { getJson } from './data/http';
import type { FuturesRoute, SymbolInfo } from './types';

/** Friendly phrase and which listed future this perp is allowed to be linked from. */
const ALIASES: Record<string, { tracks: string; listed?: string }> = {
  XAU: { tracks: 'tracks gold', listed: 'GC' },
  XAG: { tracks: 'tracks silver', listed: 'SI' },
  XPT: { tracks: 'tracks platinum' },
  XPD: { tracks: 'tracks palladium' },
  XAUT: { tracks: 'tracks Tether Gold, a token, not COMEX gold' },
  PAXG: { tracks: 'tracks Pax Gold, a token, not COMEX gold' },
  SPX: { tracks: 'tracks the S&P 500 (SPX)', listed: 'ES' },
  SP500: { tracks: 'tracks the S&P 500 (SPX)', listed: 'ES' },
  US500: { tracks: 'tracks the S&P 500 (SPX)', listed: 'ES' },
  SPY: { tracks: 'tracks the S&P 500 (SPX)', listed: 'ES' },
  NDX: { tracks: 'tracks the Nasdaq-100 (NQ)', listed: 'NQ' },
  NDX100: { tracks: 'tracks the Nasdaq-100 (NQ)', listed: 'NQ' },
  NAS100: { tracks: 'tracks the Nasdaq-100 (NQ)', listed: 'NQ' },
  US100: { tracks: 'tracks the Nasdaq-100 (NQ)', listed: 'NQ' },
  QQQ: { tracks: 'tracks the Nasdaq-100 (NQ)', listed: 'NQ' },
  US30: { tracks: 'tracks the Dow (YM)', listed: 'YM' },
  DJI: { tracks: 'tracks the Dow (YM)', listed: 'YM' },
  DJ30: { tracks: 'tracks the Dow (YM)', listed: 'YM' },
  IWM: { tracks: 'tracks the Russell 2000 (RTY)', listed: 'RTY' },
  RUT: { tracks: 'tracks the Russell 2000 (RTY)', listed: 'RTY' },
  EURUSD: { tracks: 'tracks EUR/USD', listed: '6E' },
  GBPUSD: { tracks: 'tracks GBP/USD', listed: '6B' },
  USDJPY: { tracks: 'tracks USD/JPY', listed: '6J' },
  CL: { tracks: 'tracks WTI crude oil' },
  USOIL: { tracks: 'tracks WTI crude oil' },
  WTI: { tracks: 'tracks WTI crude oil' },
  UKOIL: { tracks: 'tracks Brent crude' },
  BRENT: { tracks: 'tracks Brent crude' },
  NATGAS: { tracks: 'tracks natural gas' },
};

const LISTED_PREFERENCE: Record<string, string[]> = {
  GC: ['XAU', 'XAUT', 'PAXG'],
  SI: ['XAG'],
  ES: ['SPX', 'SP500', 'US500', 'SPY'],
  NQ: ['NDX100', 'NAS100', 'US100', 'NDX', 'QQQ'],
  YM: ['US30', 'DJI', 'DJ30'],
  RTY: ['IWM', 'RUT'],
  '6E': ['EURUSD'],
  '6B': ['GBPUSD'],
  '6J': ['USDJPY'],
};

interface VenueHit {
  base: string;
  binance?: { market: 'usdm' | 'coinm'; symbol: string };
  bitget?: { symbol: string; digits: number };
  bybit?: { category: 'linear' | 'inverse'; symbol: string };
  okx?: { instId: string };
}

let live: SymbolInfo[] | null = null;

export function trackedPool(): SymbolInfo[] {
  return live ?? [];
}

export function findTracked(id: string): SymbolInfo | undefined {
  return trackedPool().find((symbol) => symbol.id === id);
}

export function matchTracked(pool: SymbolInfo[], listedTicker: string): SymbolInfo | undefined {
  const order = LISTED_PREFERENCE[listedTicker];
  if (!order) return undefined;
  for (const base of order) {
    const found = pool.find((symbol) => symbol.id === `track:${base}USDT`);
    if (found) return found;
  }
  return undefined;
}

export function trackedMatchForListed(listedTicker: string): SymbolInfo | undefined {
  return matchTracked(trackedPool(), listedTicker);
}

export async function refreshTrackedPerps(): Promise<number> {
  const signal = AbortSignal.timeout(15000);
  const [bitget, okx, binance, bybit] = await Promise.all([
    fetchBitget(signal),
    fetchOkx(signal),
    fetchBinance(signal),
    fetchBybit(signal),
  ]);
  const hits = new Map<string, VenueHit>();
  const bases = new Set<string>(Object.keys(ALIASES));
  for (const row of bitget) {
    if (row.isRwa !== 'YES' || row.symbolStatus !== 'normal' || row.quoteCoin !== 'USDT' || !row.baseCoin) continue;
    if (row.symbolType && row.symbolType !== 'perpetual') continue;
    bases.add(row.baseCoin);
    const hit = ensure(hits, row.baseCoin);
    hit.bitget = { symbol: row.symbol, digits: Number(row.pricePlace) || 2 };
  }
  for (const row of okx) {
    if (row.state !== 'live' || !row.instId.endsWith('-USDT-SWAP')) continue;
    const base = row.instId.slice(0, -'-USDT-SWAP'.length);
    if (!bases.has(base)) continue;
    ensure(hits, base).okx = { instId: row.instId };
  }
  for (const row of binance) {
    if (row.contractType !== 'PERPETUAL' || row.status !== 'TRADING' || row.quoteAsset !== 'USDT') continue;
    if (!bases.has(row.baseAsset)) continue;
    ensure(hits, row.baseAsset).binance = { market: 'usdm', symbol: row.symbol };
  }
  for (const row of bybit) {
    if (row.status !== 'Trading' || row.quoteCoin !== 'USDT' || !row.baseCoin) continue;
    if (!bases.has(row.baseCoin)) continue;
    ensure(hits, row.baseCoin).bybit = { category: 'linear', symbol: row.symbol };
  }
  const built = [...hits.values()].map(toSymbol).filter((symbol): symbol is SymbolInfo => symbol != null);
  if (built.length) live = built;
  return built.length;
}

function ensure(map: Map<string, VenueHit>, base: string): VenueHit {
  let hit = map.get(base);
  if (!hit) {
    hit = { base };
    map.set(base, hit);
  }
  return hit;
}

export function toSymbol(hit: VenueHit): SymbolInfo | null {
  if (!hit.bitget && !hit.okx && !hit.binance && !hit.bybit) return null;
  const alias = ALIASES[hit.base];
  const tracks = alias?.tracks ?? `tracks ${hit.base}, not the underlying share or future`;
  const venues: string[] = [];
  const route: FuturesRoute = { margin: 'usdt' };
  if (hit.binance) {
    route.binance = hit.binance;
    venues.push('Binance');
  }
  if (hit.bitget) {
    route.bitget = { symbol: hit.bitget.symbol };
    venues.push('Bitget');
  }
  if (hit.bybit) {
    route.bybit = hit.bybit;
    venues.push('Bybit');
  }
  if (hit.okx) {
    route.okx = hit.okx;
    venues.push('OKX');
  }
  return {
    id: `track:${hit.base}USDT`,
    market: 'crypto',
    ticker: `${hit.base}/USDT`,
    name: `${hit.base}/USDT perpetual (${tracks})`,
    digits: hit.bitget?.digits ?? 2,
    group: 'Tracked perps',
    contract: 'perp',
    tenor: 'perp',
    tracks,
    perpVenues: venues,
    route,
  };
}

export function trackedHeadline(symbol: SymbolInfo, venue: string): string | undefined {
  if (!symbol.tracks) return undefined;
  return `${symbol.ticker} perpetual on ${venue} (${symbol.tracks})`;
}

async function fetchBitget(signal: AbortSignal): Promise<BitgetContract[]> {
  try {
    const body = await getJson<{ data?: BitgetContract[] }>(
      'https://api.bitget.com/api/v2/mix/market/contracts?productType=usdt-futures',
      signal,
    );
    return body.data ?? [];
  } catch {
    return [];
  }
}

async function fetchOkx(signal: AbortSignal): Promise<OkxSwap[]> {
  try {
    const body = await getJson<{ data?: OkxSwap[] }>(
      'https://www.okx.com/api/v5/public/instruments?instType=SWAP',
      signal,
    );
    return body.data ?? [];
  } catch {
    return [];
  }
}

async function fetchBinance(signal: AbortSignal): Promise<BinanceContract[]> {
  try {
    const body = await getJson<{ symbols?: BinanceContract[] }>(
      'https://fapi.binance.com/fapi/v1/exchangeInfo',
      signal,
      6000,
    );
    return body.symbols ?? [];
  } catch {
    return [];
  }
}

async function fetchBybit(signal: AbortSignal): Promise<BybitContract[]> {
  try {
    const body = await getJson<{ result?: { list?: BybitContract[] } }>(
      'https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000',
      signal,
      6000,
    );
    return body.result?.list ?? [];
  } catch {
    return [];
  }
}

interface BitgetContract {
  symbol: string;
  baseCoin?: string;
  quoteCoin?: string;
  symbolType?: string;
  symbolStatus?: string;
  isRwa?: string;
  pricePlace?: string;
}

interface OkxSwap {
  instId: string;
  state?: string;
}

interface BinanceContract {
  symbol: string;
  contractType: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
}

interface BybitContract {
  symbol: string;
  baseCoin?: string;
  quoteCoin?: string;
  status?: string;
}
