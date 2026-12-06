import { getJson } from './data/http';
import type { FuturesRoute, FuturesTenor, SymbolInfo } from './types';

export interface OkxInstrument {
  instId: string;
  instFamily?: string;
  alias?: string;
  state?: string;
  ctType?: string;
  expTime?: string;
}

const PERP_BASES = new Set([
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'AVAX', 'DOT', 'LINK', 'LTC', 'BCH', 'ADA', 'TRX', 'TON',
  'ATOM', 'UNI', 'NEAR', 'APT', 'SUI', 'FIL', 'ETC', 'XLM', 'AAVE', 'INJ', 'OP', 'ARB', 'TIA', 'PEPE',
  'SHIB', 'WLD', 'IMX', 'STX', 'LDO', 'SEI', 'JUP', 'PYTH', 'TAO', 'HBAR', 'ICP', 'ALGO',
]);

const DELIVERY_BASES = new Set(['BTC', 'ETH', 'SOL']);

const ASSET_NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ether',
  SOL: 'Solana',
  BNB: 'BNB',
  XRP: 'XRP',
  DOGE: 'Dogecoin',
  AVAX: 'Avalanche',
  DOT: 'Polkadot',
  LINK: 'Chainlink',
  LTC: 'Litecoin',
  BCH: 'Bitcoin Cash',
  ADA: 'Cardano',
  TRX: 'TRON',
  TON: 'Toncoin',
  ATOM: 'Cosmos',
  UNI: 'Uniswap',
  NEAR: 'NEAR',
  APT: 'Aptos',
  SUI: 'Sui',
  FIL: 'Filecoin',
  ETC: 'Ethereum Classic',
  XLM: 'Stellar',
  AAVE: 'Aave',
  INJ: 'Injective',
  OP: 'Optimism',
  ARB: 'Arbitrum',
  TIA: 'Celestia',
  PEPE: 'Pepe',
  SHIB: 'Shiba Inu',
  WLD: 'Worldcoin',
  IMX: 'Immutable',
  STX: 'Stacks',
  LDO: 'Lido DAO',
  SEI: 'Sei',
  JUP: 'Jupiter',
  PYTH: 'Pyth',
  TAO: 'Bittensor',
  HBAR: 'Hedera',
  ICP: 'Internet Computer',
  ALGO: 'Algorand',
};

const DELIVERY_ALIAS: Record<string, FuturesTenor> = {
  this_month: 'month',
  next_month: 'next-month',
  quarter: 'quarter',
  next_quarter: 'next-quarter',
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const LISTED_FUTURES_EXPLANATION = `No free candle feed for these exchange-traded futures works in this browser.

Checked from here:
- Yahoo Finance chart API for ES=F, NQ=F, YM=F, RTY=F, GC=F, SI=F, 6E=F, 6B=F, and 6J=F returned futures prices (CME, CBOT, COMEX) but no Access-Control-Allow-Origin header, so a page cannot read them.
- Stooq's futures CSV is an anti-bot page and sends no CORS header.
- CME Group's quote API returned 403 and no CORS header.
- Nasdaq's quote API rejected assetclass=futures and sends no CORS header.
- biquote returned 404 for ES, GC, and 6E. It does publish CFD index quotes such as USTEC and US500. Those are not CME contracts, so they are not shown as ES or NQ.
- Crypto exchanges list USDT perpetuals that track gold, silver, indexes, and currencies. Those are not relabeled as GC, SI, ES, or NQ. When one of those perps is listed, the panel offers to open it.
- Twelve Data and Finnhub answer the browser but reject calls with no API key. No keyless candle for these symbols was found.

Nothing is drawn.`;

const LISTED: Array<[string, string]> = [
  ['6E', 'Euro FX futures (CME 6E)'],
  ['6B', 'British pound futures (CME 6B)'],
  ['6J', 'Japanese yen futures (CME 6J)'],
  ['ES', 'E-mini S&P 500 futures (CME ES)'],
  ['NQ', 'E-mini Nasdaq-100 futures (CME NQ)'],
  ['YM', 'E-mini Dow futures (CBOT YM)'],
  ['RTY', 'E-mini Russell 2000 futures (CME RTY)'],
  ['GC', 'Gold futures (COMEX GC)'],
  ['SI', 'Silver futures (COMEX SI)'],
];

export const listedFutures: SymbolInfo[] = LISTED.map(([ticker, name]) => ({
  id: `listed:${ticker}`,
  market: 'listed',
  ticker,
  name,
  digits: 2,
  group: 'Listed futures',
  unavailable: LISTED_FUTURES_EXPLANATION,
}));

let liveFutures: SymbolInfo[] | null = null;

export function futuresPool(): SymbolInfo[] {
  return liveFutures ?? FALLBACK;
}

export function findFuturesSymbol(id: string): SymbolInfo | undefined {
  return futuresPool().find((symbol) => symbol.id === id) ?? listedFutures.find((symbol) => symbol.id === id);
}

export async function refreshFuturesCatalog(): Promise<number> {
  const signal = AbortSignal.timeout(15000);
  const [swaps, dated] = await Promise.all([
    getJson<{ data?: OkxInstrument[] }>('https://www.okx.com/api/v5/public/instruments?instType=SWAP', signal),
    getJson<{ data?: OkxInstrument[] }>('https://www.okx.com/api/v5/public/instruments?instType=FUTURES', signal),
  ]);
  const built = [...(swaps.data ?? []), ...(dated.data ?? [])]
    .map((row) => symbolFromOkx(row))
    .filter((symbol): symbol is SymbolInfo => symbol != null);
  if (built.length > 0) liveFutures = built;
  return built.length;
}

export function symbolFromOkx(row: OkxInstrument): SymbolInfo | null {
  if (row.state !== 'live' || !row.instId) return null;
  if (row.instId.endsWith('-USDT-SWAP')) {
    const base = row.instId.slice(0, -'-USDT-SWAP'.length);
    if (!PERP_BASES.has(base)) return null;
    return makeSymbol(base, 'usdt', 'perp', 'perp', row.instId, undefined);
  }
  if (row.instId.endsWith('-USD-SWAP')) {
    const base = row.instId.slice(0, -'-USD-SWAP'.length);
    if (!PERP_BASES.has(base)) return null;
    return makeSymbol(base, 'coin', 'perp', 'perp', row.instId, undefined);
  }
  const tenor = row.alias ? DELIVERY_ALIAS[row.alias] : undefined;
  if (!tenor || !row.instFamily || !row.expTime) return null;
  const family = parseFamily(row.instFamily);
  if (!family || !DELIVERY_BASES.has(family.base)) return null;
  const expiryMs = Number(row.expTime);
  if (!Number.isFinite(expiryMs)) return null;
  return makeSymbol(family.base, family.margin, 'delivery', tenor, row.instId, Math.floor(expiryMs / 1000));
}

function parseFamily(family: string): { base: string; margin: 'usdt' | 'coin' } | null {
  if (family.endsWith('-USD_UM')) return { base: family.slice(0, -'-USD_UM'.length), margin: 'usdt' };
  if (family.endsWith('-USD')) return { base: family.slice(0, -4), margin: 'coin' };
  return null;
}

function makeSymbol(
  base: string,
  margin: 'usdt' | 'coin',
  contract: 'perp' | 'delivery',
  tenor: FuturesTenor,
  instId: string,
  expiry: number | undefined,
): SymbolInfo {
  const quote = margin === 'usdt' ? 'USDT' : 'USD';
  const asset = ASSET_NAMES[base] ?? base;
  const marginLabel = margin === 'usdt' ? 'USDT-margined' : 'coin-margined';
  const kindLabel = contract === 'perp' ? 'perpetual' : tenorPhrase(tenor);
  const route: FuturesRoute = {
    margin,
    okx: { instId },
    binance: binanceRoute(base, margin, contract, expiry),
    bybit: bybitRoute(base, margin, contract, expiry),
  };
  return {
    id: `fut:${instId}`,
    market: 'crypto',
    ticker: `${base}/${quote}`,
    name: `${asset} ${kindLabel}, ${marginLabel}`,
    digits: 2,
    group: 'Crypto',
    contract,
    tenor,
    expiry,
    route,
  };
}

function tenorPhrase(tenor: FuturesTenor): string {
  if (tenor === 'month') return 'monthly';
  if (tenor === 'next-month') return 'next-month';
  if (tenor === 'quarter') return 'quarterly';
  if (tenor === 'next-quarter') return 'next-quarter';
  return 'delivery';
}

function binanceRoute(
  base: string,
  margin: 'usdt' | 'coin',
  contract: 'perp' | 'delivery',
  expiry: number | undefined,
): FuturesRoute['binance'] {
  if (margin === 'usdt') {
    const symbol = contract === 'perp' ? `${base}USDT` : `${base}USDT_${yymmdd(expiry)}`;
    return { market: 'usdm', symbol };
  }
  const symbol = contract === 'perp' ? `${base}USD_PERP` : `${base}USD_${yymmdd(expiry)}`;
  return { market: 'coinm', symbol };
}

function bybitRoute(
  base: string,
  margin: 'usdt' | 'coin',
  contract: 'perp' | 'delivery',
  expiry: number | undefined,
): FuturesRoute['bybit'] {
  if (!expiry && contract === 'delivery') return undefined;
  if (margin === 'usdt') {
    const symbol = contract === 'perp' ? `${base}USDT` : `${base}USDT-${bybitDate(expiry!)}`;
    return { category: 'linear', symbol };
  }
  const symbol = contract === 'perp' ? `${base}USD` : `${base}USD-${bybitDate(expiry!)}`;
  return { category: 'inverse', symbol };
}

function yymmdd(expiry: number | undefined): string {
  const d = new Date((expiry ?? 0) * 1000);
  const yy = String(d.getUTCFullYear()).slice(2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function bybitDate(expiry: number): string {
  const d = new Date(expiry * 1000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${dd}${MONTHS[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`;
}

const FALLBACK_ROWS: OkxInstrument[] = [
  { instId: 'BTC-USDT-SWAP', state: 'live' },
  { instId: 'ETH-USDT-SWAP', state: 'live' },
  { instId: 'SOL-USDT-SWAP', state: 'live' },
  { instId: 'XRP-USDT-SWAP', state: 'live' },
  { instId: 'DOGE-USDT-SWAP', state: 'live' },
  { instId: 'BTC-USD-SWAP', state: 'live' },
  { instId: 'ETH-USD-SWAP', state: 'live' },
  { instId: 'BTC-USD_UM-270326', instFamily: 'BTC-USD_UM', alias: 'quarter', state: 'live', expTime: String(Date.UTC(2027, 2, 26, 8)) },
  { instId: 'BTC-USD_UM-270625', instFamily: 'BTC-USD_UM', alias: 'next_quarter', state: 'live', expTime: String(Date.UTC(2027, 5, 25, 8)) },
  { instId: 'BTC-USD-270326', instFamily: 'BTC-USD', alias: 'quarter', state: 'live', expTime: String(Date.UTC(2027, 2, 26, 8)) },
  { instId: 'BTC-USD-270625', instFamily: 'BTC-USD', alias: 'next_quarter', state: 'live', expTime: String(Date.UTC(2027, 5, 25, 8)) },
  { instId: 'ETH-USD_UM-270326', instFamily: 'ETH-USD_UM', alias: 'quarter', state: 'live', expTime: String(Date.UTC(2027, 2, 26, 8)) },
  { instId: 'ETH-USD_UM-270625', instFamily: 'ETH-USD_UM', alias: 'next_quarter', state: 'live', expTime: String(Date.UTC(2027, 5, 25, 8)) },
  { instId: 'ETH-USD-270326', instFamily: 'ETH-USD', alias: 'quarter', state: 'live', expTime: String(Date.UTC(2027, 2, 26, 8)) },
  { instId: 'ETH-USD-270625', instFamily: 'ETH-USD', alias: 'next_quarter', state: 'live', expTime: String(Date.UTC(2027, 5, 25, 8)) },
];

const FALLBACK = FALLBACK_ROWS.map((row) => symbolFromOkx(row)).filter((symbol): symbol is SymbolInfo => symbol != null);
