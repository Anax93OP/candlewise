import { findFuturesSymbol, futuresPool, listedFutures } from './futures-catalog';
import { findTracked, trackedPool } from './tracked-perps';
import type { Market, SymbolInfo } from './types';

const crypto: Array<[string, string]> = [
  ['BTCUSDT', 'Bitcoin'],
  ['ETHUSDT', 'Ether'],
  ['SOLUSDT', 'Solana'],
  ['BNBUSDT', 'BNB'],
  ['XRPUSDT', 'XRP'],
  ['ADAUSDT', 'Cardano'],
  ['DOGEUSDT', 'Dogecoin'],
  ['AVAXUSDT', 'Avalanche'],
  ['DOTUSDT', 'Polkadot'],
  ['LINKUSDT', 'Chainlink'],
  ['LTCUSDT', 'Litecoin'],
  ['BCHUSDT', 'Bitcoin Cash'],
  ['TRXUSDT', 'TRON'],
  ['TONUSDT', 'Toncoin'],
  ['ATOMUSDT', 'Cosmos'],
  ['UNIUSDT', 'Uniswap'],
  ['NEARUSDT', 'NEAR'],
  ['APTUSDT', 'Aptos'],
  ['SUIUSDT', 'Sui'],
  ['FILUSDT', 'Filecoin'],
  ['ETCUSDT', 'Ethereum Classic'],
  ['XLMUSDT', 'Stellar'],
  ['AAVEUSDT', 'Aave'],
  ['INJUSDT', 'Injective'],
  ['OPUSDT', 'Optimism'],
  ['ARBUSDT', 'Arbitrum'],
  ['TIAUSDT', 'Celestia'],
  ['PEPEUSDT', 'Pepe'],
  ['SHIBUSDT', 'Shiba Inu'],
  ['WLDUSDT', 'Worldcoin'],
  ['RENDERUSDT', 'Render'],
  ['FETUSDT', 'Artificial Superintelligence Alliance'],
  ['IMXUSDT', 'Immutable'],
  ['STXUSDT', 'Stacks'],
  ['LDOUSDT', 'Lido DAO'],
  ['GRTUSDT', 'The Graph'],
  ['SEIUSDT', 'Sei'],
  ['JUPUSDT', 'Jupiter'],
  ['PYTHUSDT', 'Pyth'],
  ['TAOUSDT', 'Bittensor'],
  ['HBARUSDT', 'Hedera'],
  ['ICPUSDT', 'Internet Computer'],
  ['ALGOUSDT', 'Algorand'],
  ['VETUSDT', 'VeChain'],
  ['EGLDUSDT', 'MultiversX'],
  ['SANDUSDT', 'The Sandbox'],
  ['MANAUSDT', 'Decentraland'],
  ['AXSUSDT', 'Axie Infinity'],
  ['CHZUSDT', 'Chiliz'],
  ['PAXGUSDT', 'Pax Gold (tokenized gold on Binance, not spot XAU)'],
];

const forex: Array<[string, string, number]> = [
  ['EURUSD', 'Euro / US dollar', 5],
  ['GBPUSD', 'British pound / US dollar', 5],
  ['USDJPY', 'US dollar / Japanese yen', 3],
  ['USDCHF', 'US dollar / Swiss franc', 5],
  ['AUDUSD', 'Australian dollar / US dollar', 5],
  ['USDCAD', 'US dollar / Canadian dollar', 5],
  ['NZDUSD', 'New Zealand dollar / US dollar', 5],
  ['EURGBP', 'Euro / British pound', 5],
  ['EURJPY', 'Euro / Japanese yen', 3],
  ['GBPJPY', 'British pound / Japanese yen', 3],
  ['EURCHF', 'Euro / Swiss franc', 5],
  ['AUDJPY', 'Australian dollar / Japanese yen', 3],
  ['EURAUD', 'Euro / Australian dollar', 5],
  ['GBPAUD', 'British pound / Australian dollar', 5],
  ['GBPCAD', 'British pound / Canadian dollar', 5],
  ['NZDJPY', 'New Zealand dollar / Japanese yen', 3],
  ['USDNOK', 'US dollar / Norwegian krone', 4],
  ['USDSEK', 'US dollar / Swedish krona', 4],
  ['USDMXN', 'US dollar / Mexican peso', 4],
  ['USDZAR', 'US dollar / South African rand', 4],
  ['USDTRY', 'US dollar / Turkish lira', 3],
  ['EURTRY', 'Euro / Turkish lira', 3],
];

const commodities: Array<[string, string, number]> = [
  ['XAUUSD', 'Gold spot', 2],
  ['XAGUSD', 'Silver spot', 3],
  ['XPTUSD', 'Platinum', 2],
  ['XPDUSD', 'Palladium', 2],
  ['USOIL', 'WTI crude oil', 3],
  ['UKOIL', 'Brent crude oil', 3],
  ['XCUUSD', 'Copper', 2],
];

const stocks: Array<[string, string]> = [
  ['AAPL', 'Apple'],
  ['MSFT', 'Microsoft'],
  ['NVDA', 'NVIDIA'],
  ['AMZN', 'Amazon'],
  ['GOOGL', 'Alphabet'],
  ['META', 'Meta'],
  ['TSLA', 'Tesla'],
  ['AMD', 'AMD'],
  ['AVGO', 'Broadcom'],
  ['NFLX', 'Netflix'],
  ['JPM', 'JPMorgan'],
  ['BAC', 'Bank of America'],
  ['XOM', 'Exxon Mobil'],
  ['CVX', 'Chevron'],
  ['UNH', 'UnitedHealth'],
  ['JNJ', 'Johnson & Johnson'],
  ['WMT', 'Walmart'],
  ['COST', 'Costco'],
  ['DIS', 'Disney'],
  ['KO', 'Coca-Cola'],
  ['PEP', 'PepsiCo'],
  ['INTC', 'Intel'],
  ['CSCO', 'Cisco'],
  ['ORCL', 'Oracle'],
  ['CRM', 'Salesforce'],
  ['ADBE', 'Adobe'],
  ['IBM', 'IBM'],
  ['NKE', 'Nike'],
  ['BA', 'Boeing'],
  ['CAT', 'Caterpillar'],
  ['SPY', 'SPDR S&P 500 ETF'],
  ['QQQ', 'Invesco QQQ'],
  ['IWM', 'iShares Russell 2000'],
  ['DIA', 'SPDR Dow Jones ETF'],
];

const psx: Array<[string, string]> = [
  ['OGDC', 'Oil & Gas Development'],
  ['PPL', 'Pakistan Petroleum'],
  ['PSO', 'Pakistan State Oil'],
  ['MARI', 'Mari Petroleum'],
  ['POL', 'Pakistan Oilfields'],
  ['HUBC', 'The Hub Power Company'],
  ['KEL', 'K-Electric'],
  ['LUCK', 'Lucky Cement'],
  ['ENGRO', 'Engro Holdings'],
  ['FFC', 'Fauji Fertilizer'],
  ['EFERT', 'Engro Fertilizers'],
  ['HBL', 'Habib Bank'],
  ['UBL', 'United Bank'],
  ['MCB', 'MCB Bank'],
  ['BAFL', 'Bank Alfalah'],
  ['NBP', 'National Bank of Pakistan'],
  ['SYS', 'Systems Limited'],
  ['TRG', 'TRG Pakistan'],
  ['COLG', 'Colgate-Palmolive Pakistan'],
  ['ATRL', 'Attock Refinery'],
  ['KSE100', 'KSE 100 index'],
];

function rows(
  market: Market,
  group: SymbolInfo['group'],
  items: Array<[string, string, number?]>,
  digits = 2,
): SymbolInfo[] {
  return items.map(([ticker, name, places]) => ({
    id: `${market}:${ticker}`,
    market,
    ticker,
    name,
    digits: places ?? digits,
    group,
  }));
}

export const CATALOG: SymbolInfo[] = [
  ...rows('crypto', 'Crypto', crypto),
  ...rows('forex', 'Forex', forex),
  ...rows('commodity', 'Metals & energy', commodities),
  ...rows('us-stock', 'US stocks', stocks),
  ...rows('psx', 'Pakistan', psx),
];

const byId = new Map(CATALOG.map((symbol) => [symbol.id, symbol]));

export function symbolById(id: string): SymbolInfo | null {
  return byId.get(id) ?? findFuturesSymbol(id) ?? findTracked(id) ?? customCrypto(id);
}

export function customCrypto(id: string): SymbolInfo | null {
  const [market, ticker] = id.split(':');
  if (market !== 'crypto' || !ticker || !/^[A-Z0-9]{2,20}$/.test(ticker) || !ticker.endsWith('USDT')) {
    return null;
  }
  return {
    id,
    market: 'crypto',
    ticker,
    name: `${ticker.slice(0, -4)} on Binance-style USDT markets`,
    digits: 2,
    group: 'Crypto',
  };
}

function searchable(): SymbolInfo[] {
  return [...CATALOG, ...futuresPool(), ...trackedPool(), ...listedFutures];
}

function contractRank(symbol: SymbolInfo): number {
  if (symbol.unavailable) return 4;
  if ((symbol.contract ?? 'spot') === 'spot') return 0;
  if (symbol.contract === 'perp') return 1;
  return 2;
}

export function searchSymbols(query: string): SymbolInfo[] {
  const q = query.trim().toLowerCase().replace(/[\s/_-]/g, '');
  if (!q) return CATALOG.slice(0, 12);
  const scored = searchable().map((symbol) => ({ symbol, score: scoreSymbol(symbol, q) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || contractRank(a.symbol) - contractRank(b.symbol) || a.symbol.ticker.localeCompare(b.symbol.ticker));
  const results = scored.slice(0, 40).map((row) => row.symbol);
  const lookup = lookupTicker(q);
  const trackedHit = results.some((symbol) => symbol.id.startsWith('track:'));
  if (lookup && !trackedHit && !results.some((symbol) => symbol.id === lookup.id)) {
    if (results.length === 0 || q.endsWith('usdt')) results.unshift(lookup);
  }
  return results;
}

function scoreSymbol(symbol: SymbolInfo, q: string): number {
  const ticker = symbol.ticker.toLowerCase().replace(/[\s/_-]/g, '');
  const name = symbol.name.toLowerCase().replace(/[\s/_-]/g, '');
  if (ticker === q || name === q) return 100;
  if (ticker.startsWith(q)) return 80;
  if (name.startsWith(q)) return 70;
  if (ticker.includes(q)) return 50;
  if (name.includes(q)) return 40;
  return 0;
}

function lookupTicker(q: string): SymbolInfo | null {
  const upper = q.toUpperCase();
  if (!/^[A-Z0-9]{2,15}$/.test(upper)) return null;
  const ticker = upper.endsWith('USDT') ? upper : `${upper}USDT`;
  if (ticker.length > 20) return null;
  const id = `crypto:${ticker}`;
  if (byId.has(id)) return null;
  return customCrypto(id);
}

export const PSX_EXPLANATION = `Pakistan Stock Exchange has no free price feed this browser can read.

The exchange data site (dps.psx.com.pk) does not send Access-Control-Allow-Origin, so a web page cannot read it. www.psx.com.pk was down for maintenance when this app was checked. No keyless API that works from a browser was found.

Candlewise will not draw a stand-in chart.`;

export const STOCK_KEY_EXPLANATION = `US stock candles need a free API key in Settings.

Yahoo Finance and Nasdaq publish prices, but those servers block browser calls from another site. Stooq sits behind a bot check. There is no reliable keyless source left.

Alpha Vantage’s free key returns end-of-day OHLC (about 25 requests a day). Twelve Data’s free key can return intraday US stock and forex candles (8 requests a minute, 800 a day). Finnhub’s free plan includes a latest US quote, not candle history.

Keys stay in this browser and are sent only to the provider you paste.`;
