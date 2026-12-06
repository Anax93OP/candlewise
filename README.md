# Candlewise

Free, installable charts for one person. Candlesticks, line, and Heikin Ashi, with volume and a searchable indicator library. No broker, no orders, no account.

Market data stays in the browser (`localStorage` and IndexedDB). There is no Candlewise server.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173/. Production build uses the GitHub Pages base path `/candlewise/`:

```bash
npm test
npm run build
npm run preview
```

Preview is at http://127.0.0.1:4173/candlewise/.

## Charts

[TradingView Lightweight Charts™](https://www.tradingview.com/) Copyright (c) 2025 TradingView, Inc., Apache License 2.0. The required notice and link are in the app footer. Candlewise does not use that product's logo or name as its own brand.

Indicators is a searchable list of overlays and panes. Add as many as you want, including more than one of the same study, then edit inputs and colors or hide and remove them. The layout is saved in this browser.

Drawings (trend line, ray, horizontal and vertical lines, Fibonacci retracement, rectangle, and text) are stored per symbol in this browser. They stay put when you pan, zoom, or change timeframe.

## Data

Only sources that answer a browser `fetch` (CORS) are used. If a feed is missing, the chart says so. Nothing is filled in with sample prices.

| Market | Source | Freshness |
| --- | --- | --- |
| Crypto spot | Binance public market data (`data-api.binance.vision`) with a live kline websocket. If that fails: Bybit, then OKX, then Coinbase (1m, 5m, 15m, 1h, 1D), then Kraken (no monthly). | Live while the socket is connected. |
| Crypto futures | USDT-margined and coin-margined perpetuals, plus monthly and quarterly delivery (current and next). Binance fapi/dapi and their websockets are tried first, then Bybit linear/inverse, then OKX. Perps can show mark price and funding from the venue that served the candles. | Live when that venue's socket is connected. From some regions Binance futures REST is HTTP 451 and Bybit REST is geo-blocked; OKX then serves the candles. |
| Stock, index, gold, silver, FX, and oil exposure | USDT perpetuals discovered from Bitget (`isRwa`), OKX swap instruments, and Binance or Bybit when those listings are reachable. They track the underlying on a crypto exchange. They are not the stock and not CME/COMEX. The CME symbols stay labeled **No free feed** and link to the matching perp when one exists. | Live from the first venue that answers. Bitget's public candles and websocket are confirmed in the browser. |
| CME / COMEX futures (6E, 6B, 6J, ES, NQ, YM, RTY, GC, SI) | No keyless browser feed. Yahoo returns the prices but blocks CORS. Stooq, CME, and Nasdaq do not answer a page. Search lists them with **No free feed** and the chart explains what was tried. Crypto-exchange gold and index products are not substituted for these contracts. | Not available. |
| Forex | [biquote](https://biquote.io/) indicative mid prices, no key. Fallback: a Twelve Data or Alpha Vantage key, then Frankfurter reference rates on 1D / 1W / 1M only (close, not OHLC). | Live when the FX session is open. **Market closed** on the weekend. Tick volume, not exchange volume. |
| Gold, silver, platinum, palladium, WTI, Brent, copper | biquote indicative candles. If gold candles fail, a single spot print from gold-api.com is quoted in the error and is not drawn as a candle. | Same session rules as forex. |
| US stocks | No keyless browser source. Yahoo, Nasdaq, and Stooq block cross-origin reads. Paste a free [Alpha Vantage](https://www.alphavantage.co/support/#api-key) key (end of day, about 25 requests/day) or [Twelve Data](https://twelvedata.com/) key (free Basic: US stocks and forex, not commodities). [Finnhub](https://finnhub.io/register)'s free plan returns a quote; candle history is refused and shown as an error. | End of day, or whatever delay the key's payload timestamps show. |
| Pakistan (PSX) | No free feed this browser can read. `dps.psx.com.pk` does not send CORS headers. | Not available. |

Optional keys are typed into Settings and stored only in `localStorage`.

## Install and hosting

The app is a PWA (manifest, icons, service worker for the app shell). API responses are not cached by the service worker. A failed request can still show the last candles saved in IndexedDB, labeled **Cached · not live**.

GitHub Pages deploys from `.github/workflows/pages.yml` on every push to `main`. The site URL is https://anax93op.github.io/candlewise/.

In the repository settings, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The workflow cannot change that setting by itself.
