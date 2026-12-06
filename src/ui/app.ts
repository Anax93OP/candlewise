import { searchSymbols, symbolById } from '../catalog';
import { ChartView, themeColors, type ChartModel } from '../chart/chart';
import { FeedUnavailable, type LoadedSeries } from '../data/types';
import { loadSeries } from '../data/load';
import { loadQuotes } from '../data/quotes';
import { testAlphaVantage } from '../data/alphavantage';
import { finnhubQuote } from '../data/finnhub';
import { testTwelveData } from '../data/twelvedata';
import { loadDrawings, saveDrawings } from '../draw/persist';
import { renderIndicatorDialog } from './indicator-dialog';
import { mountDrawBar } from './draw-bar';
import { refreshFuturesCatalog } from '../futures-catalog';
import { refreshTrackedPerps, trackedMatchForListed } from '../tracked-perps';
import { contractLabel, decimalsFor, displayTicker, escapeHtml, formatPct, formatPrice } from '../format';
import { INTERVALS } from '../intervals';
import { loadPrefs, savePrefs, type Prefs } from '../store';
import type { ChartType, Quote, SymbolInfo } from '../types';

const CHART_TYPES: Array<{ id: ChartType; label: string }> = [
  { id: 'candles', label: 'Candles' },
  { id: 'line', label: 'Line' },
  { id: 'heikin', label: 'Heikin Ashi' },
];

export function startApp(root: HTMLElement): void {
  const prefs = loadPrefs();
  const quotes = new Map<string, Quote>();
  let symbol = symbolById(prefs.symbolId) ?? symbolById('crypto:BTCUSDT')!;
  let sheet: 'watch' | 'settings' | 'indicators' | null = null;
  let searchOpen = false;
  let loadAbort = new AbortController();
  let liveAbort = new AbortController();
  let current: LoadedSeries | null = null;
  let installPrompt: BeforeInstallPromptEvent | null = null;

  root.innerHTML = `
    <div class="app">
      <header class="header">
        <a class="brand" href="#chart">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 14h4v12H6zM14 7h4v16h-4zM22 11h4v10h-4z" fill="currentColor"/><path d="M8 8v20M16 4v22M24 6v18" stroke="#e2b340" stroke-width="1.4"/></svg>
          <span>Candlewise</span>
        </a>
        <div class="search">
          <label class="sr" for="symbol-search">Search symbols</label>
          <input id="symbol-search" type="search" placeholder="Search BTC, EURUSD, gold, AAPL" autocomplete="off" spellcheck="false" />
          <div id="search-results" class="search-results" hidden></div>
        </div>
        <div class="header-actions">
          <button type="button" id="theme-btn" class="icon-btn" aria-label="Toggle color theme"></button>
          <button type="button" id="settings-btn" class="icon-btn" aria-label="Settings">Settings</button>
          <button type="button" id="install-btn" class="text-btn" hidden>Install</button>
        </div>
      </header>
      <div class="toolbar">
        <div class="scroller" id="intervals" role="group" aria-label="Timeframe"></div>
        <div class="scroller" id="chart-types" role="group" aria-label="Chart type"></div>
        <button type="button" id="indicators-btn" class="text-btn">Indicators</button>
        <button type="button" id="watch-toggle" class="text-btn">Watch</button>
        <div id="aux" class="aux" hidden></div>
        <div id="headline" class="headline" hidden></div>
        <div id="badge" class="badge" title=""></div>
      </div>
      <aside class="watch" id="watch">
        <div class="panel-head">Watchlist</div>
        <div id="watch-list" class="watch-list"></div>
      </aside>
      <main class="stage" id="chart">
        <div id="legend" class="legend"></div>
        <div id="chart-host" class="chart-host"></div>
        <div id="overlay" class="overlay" hidden></div>
      </main>
      <footer class="footer">
        <p>Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™</a>. Copyright (c) 2025 TradingView, Inc. Prices are for viewing, not trading advice.</p>
      </footer>
      <nav class="mobile-nav">
        <button type="button" id="nav-watch">Watchlist</button>
        <button type="button" id="nav-settings">Settings</button>
      </nav>
      <div id="sheet" class="sheet" hidden></div>
      <button type="button" id="sheet-backdrop" class="backdrop" hidden aria-label="Close panel"></button>
    </div>
  `;

  const searchInput = root.querySelector<HTMLInputElement>('#symbol-search')!;
  const searchResults = root.querySelector<HTMLElement>('#search-results')!;
  const intervalHost = root.querySelector<HTMLElement>('#intervals')!;
  const typeHost = root.querySelector<HTMLElement>('#chart-types')!;
  const indicatorBtn = root.querySelector<HTMLButtonElement>('#indicators-btn')!;
  const watchList = root.querySelector<HTMLElement>('#watch-list')!;
  const badge = root.querySelector<HTMLElement>('#badge')!;
  const overlay = root.querySelector<HTMLElement>('#overlay')!;
  const sheetEl = root.querySelector<HTMLElement>('#sheet')!;
  const backdrop = root.querySelector<HTMLButtonElement>('#sheet-backdrop')!;
  const themeBtn = root.querySelector<HTMLButtonElement>('#theme-btn')!;
  const chart = new ChartView(
    root.querySelector<HTMLElement>('#chart-host')!,
    root.querySelector<HTMLElement>('#legend')!,
    themeColors(prefs.theme),
  );

  mountDrawBar(root.querySelector<HTMLElement>('#chart')!, chart, (state) => {
    void saveDrawings(state.symbolId, state.drawings);
  });
  applyTheme(prefs.theme);
  renderControls();
  renderWatch();
  void refreshQuotes();
  void openSymbol(symbol, false);
  void Promise.all([refreshFuturesCatalog(), refreshTrackedPerps()])
    .then(() => {
      if (searchOpen) renderSearch(searchInput.value);
      renderWatch();
    })
    .catch(() => undefined);
  window.setInterval(() => void refreshQuotes(), 15_000);

  searchInput.addEventListener('input', () => {
    searchOpen = true;
    renderSearch(searchInput.value);
  });
  searchInput.addEventListener('focus', () => {
    searchOpen = true;
    renderSearch(searchInput.value);
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSearch();
    if (event.key === 'Enter') {
      const first = searchSymbols(searchInput.value)[0];
      if (first) void selectSymbol(first);
    }
  });
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Node)) return;
    if (!searchInput.contains(event.target) && !searchResults.contains(event.target)) closeSearch();
  });

  themeBtn.addEventListener('click', () => {
    prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark';
    persist();
    applyTheme(prefs.theme);
    chart.applyTheme(themeColors(prefs.theme));
  });
  indicatorBtn.addEventListener('click', () => openSheet('indicators'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sheet) closeSheet();
  });
  root.querySelector('#settings-btn')!.addEventListener('click', () => openSheet('settings'));
  root.querySelector('#nav-settings')!.addEventListener('click', () => openSheet('settings'));
  root.querySelector('#nav-watch')!.addEventListener('click', () => openSheet('watch'));
  root.querySelector('#watch-toggle')!.addEventListener('click', () => toggleWatch(symbol));
  backdrop.addEventListener('click', closeSheet);
  root.querySelector('#install-btn')!.addEventListener('click', () => void promptInstall());

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event as BeforeInstallPromptEvent;
    root.querySelector<HTMLButtonElement>('#install-btn')!.hidden = false;
  });

  function persist(): void {
    prefs.symbolId = symbol.id;
    savePrefs(prefs);
  }

  function applyTheme(theme: Prefs['theme']): void {
    document.documentElement.dataset.theme = theme;
    const color = theme === 'dark' ? '#0c1016' : '#f3f6f8';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    themeBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
    themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }

  function renderControls(): void {
    intervalHost.replaceChildren(
      ...INTERVALS.map((interval) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = interval;
        button.className = interval === prefs.interval ? 'on' : '';
        button.setAttribute('aria-pressed', String(interval === prefs.interval));
        button.addEventListener('click', () => {
          if (prefs.interval === interval) return;
          prefs.interval = interval;
          persist();
          renderControls();
          void openSymbol(symbol, false);
        });
        return button;
      }),
    );
    const ohlc = current?.meta.ohlc !== false;
    typeHost.replaceChildren(
      ...CHART_TYPES.map((type) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = type.label;
        const selected = prefs.chartType === type.id;
        button.className = selected ? 'on' : '';
        button.setAttribute('aria-pressed', String(selected));
        button.disabled = !ohlc && type.id !== 'line';
        button.title = button.disabled ? 'This source publishes a close, not OHLC' : '';
        button.addEventListener('click', () => {
          prefs.chartType = type.id;
          persist();
          renderControls();
          pushModel(true);
        });
        return button;
      }),
    );
    const visibleCount = prefs.indicators.filter((instance) => instance.visible).length;
    indicatorBtn.textContent = visibleCount ? `Indicators ${visibleCount}` : 'Indicators';
    const watching = prefs.watchlist.includes(symbol.id);
    const watchBtn = root.querySelector<HTMLButtonElement>('#watch-toggle')!;
    watchBtn.textContent = watching ? 'In watchlist' : 'Add to watchlist';
    watchBtn.setAttribute('aria-pressed', String(watching));
    document.title = `${displayTicker(symbol)} · Candlewise`;
  }

  function renderWatch(): void {
    watchList.replaceChildren();
    if (!prefs.watchlist.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'No symbols yet. Search and choose Add to watchlist.';
      watchList.append(empty);
      return;
    }
    for (const id of prefs.watchlist) {
      const item = symbolById(id);
      if (!item) continue;
      const row = document.createElement('div');
      row.className = `watch-row${item.id === symbol.id ? ' active' : ''}`;
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'watch-open';
      const main = document.createElement('span');
      main.className = 'watch-main';
      const ticker = document.createElement('span');
      ticker.className = 'ticker';
      ticker.textContent = displayTicker(item);
      const tagText = item.contract === 'perp' || item.contract === 'delivery' || item.unavailable ? contractLabel(item) : null;
      if (tagText) {
        const tag = document.createElement('span');
        tag.className = item.unavailable ? 'tag warn' : 'tag';
        tag.textContent = tagText;
        ticker.append(tag);
      }
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = item.name;
      main.append(ticker, name);
      const px = document.createElement('span');
      px.className = 'watch-px';
      px.dataset.quote = item.id;
      open.append(main, px);
      open.addEventListener('click', () => {
        void selectSymbol(item);
        closeSheet();
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'watch-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove ${item.name} from watchlist`);
      remove.addEventListener('click', () => {
        prefs.watchlist = prefs.watchlist.filter((entry) => entry !== item.id);
        persist();
        renderWatch();
        renderControls();
      });
      row.append(open, remove);
      watchList.append(row);
    }
    paintQuotes();
  }

  function paintQuotes(): void {
    for (const node of watchList.querySelectorAll<HTMLElement>('[data-quote]')) {
      const quote = quotes.get(node.dataset.quote ?? '');
      node.replaceChildren();
      if (!quote) {
        const pending = document.createElement('span');
        pending.className = 'muted';
        const item = symbolById(node.dataset.quote ?? '');
        pending.textContent = item?.unavailable ? 'No feed' : '…';
        node.append(pending);
        continue;
      }
      const price = document.createElement('span');
      price.className = 'num';
      const item = symbolById(node.dataset.quote ?? '');
      const digits = item && item.market !== 'crypto' ? item.digits : decimalsFor(quote.price);
      price.textContent = formatPrice(quote.price, digits);
      node.append(price);
      if (quote.changePercent != null) {
        const change = document.createElement('span');
        change.className = `chg num ${quote.changePercent > 0 ? 'up' : quote.changePercent < 0 ? 'down' : ''}`;
        change.textContent = formatPct(quote.changePercent);
        node.append(change);
      }
      if (quote.closed) {
        const closed = document.createElement('span');
        closed.className = 'closed';
        closed.textContent = 'closed';
        node.append(closed);
      }
    }
  }

  async function refreshQuotes(): Promise<void> {
    const symbols = prefs.watchlist.map((id) => symbolById(id)).filter((item): item is SymbolInfo => item != null);
    try {
      const next = await loadQuotes(symbols, new AbortController().signal);
      next.forEach((quote, id) => quotes.set(id, quote));
      paintQuotes();
    } catch {
      /* Quotes retry on the next pass. The chart has its own error state. */
    }
  }

  function renderSearch(query: string): void {
    const results = searchSymbols(query);
    searchResults.replaceChildren();
    searchResults.hidden = !searchOpen;
    if (!results.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'No matching symbol.';
      searchResults.append(empty);
      return;
    }
    let group = '';
    for (const item of results) {
      if (item.group !== group) {
        group = item.group;
        const head = document.createElement('div');
        head.className = 'search-group';
        head.textContent = group;
        searchResults.append(head);
      }
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'search-row';
      const label = document.createElement('span');
      label.innerHTML = `<strong>${escapeHtml(displayTicker(item))}</strong> <span class="muted">${escapeHtml(item.name)}</span>`;
      const tagText = contractLabel(item);
      if (tagText) {
        const tag = document.createElement('span');
        tag.className = item.unavailable ? 'tag warn' : 'tag';
        tag.textContent = tagText;
        label.prepend(tag);
      }
      row.append(label);
      row.addEventListener('click', () => void selectSymbol(item));
      searchResults.append(row);
    }
  }

  function closeSearch(): void {
    searchOpen = false;
    searchResults.hidden = true;
  }

  async function selectSymbol(item: SymbolInfo): Promise<void> {
    symbol = item;
    persist();
    closeSearch();
    searchInput.value = '';
    renderWatch();
    renderControls();
    await openSymbol(item, false);
    void refreshQuotes();
  }

  function toggleWatch(item: SymbolInfo): void {
    if (prefs.watchlist.includes(item.id)) prefs.watchlist = prefs.watchlist.filter((id) => id !== item.id);
    else prefs.watchlist = [item.id, ...prefs.watchlist].slice(0, 100);
    persist();
    renderWatch();
    renderControls();
    void refreshQuotes();
  }

  async function openSymbol(item: SymbolInfo, preserveRange: boolean): Promise<void> {
    loadAbort.abort();
    liveAbort.abort();
    loadAbort = new AbortController();
    const signal = loadAbort.signal;
    chart.armDrawings(item.id);
    showOverlay('Loading ' + displayTicker(item) + '…');
    badge.textContent = 'Loading';
    badge.title = '';
    setAux(undefined);
    setHeadline(undefined);
    try {
      const loaded = await loadSeries(item, prefs.interval, prefs.keys, signal);
      if (signal.aborted) return;
      current = loaded;
      const drawings = await loadDrawings(item.id);
      if (signal.aborted || symbol.id !== item.id) return;
      hideOverlay();
      setBadge(loaded.meta.sourceName, loaded.meta.label, loaded.meta.detail);
      setAux(loaded.meta.aux);
      setHeadline(loaded.meta.headline);
      renderControls();
      pushModel(preserveRange);
      chart.showDrawings(item.id, drawings);
      liveAbort = new AbortController();
      const liveSignal = liveAbort.signal;
      loaded.start((event) => {
        if (liveSignal.aborted || symbol.id !== item.id) return;
        if (event.type === 'status') {
          setBadge(loaded.meta.sourceName, event.label, loaded.meta.detail);
          return;
        }
        chart.applyBar(event.bar);
        const previous = quotes.get(item.id);
        quotes.set(item.id, {
          price: event.bar.close,
          changePercent: previous?.changePercent ?? null,
          at: Date.now(),
          closed: previous?.closed ?? loaded.meta.label === 'Market closed',
        });
        paintQuotes();
      }, liveSignal);
    } catch (error) {
      if (signal.aborted) return;
      current = null;
      const message = error instanceof Error ? error.message : 'Could not load this symbol.';
      const tracked = symbol.market === 'listed' ? trackedMatchForListed(symbol.ticker) : undefined;
      if (tracked) {
        showTrackedOverlay(message, {
          label: `Open ${tracked.ticker} perpetual instead`,
          run: () => void selectSymbol(tracked),
        });
      } else {
        showOverlay(message);
      }
      badge.textContent = error instanceof FeedUnavailable ? 'No feed' : 'Unavailable';
      badge.title = message;
      chart.setModel(emptyModel(), false);
      chart.showDrawings(item.id, []);
      renderControls();
    }
  }

  function pushModel(preserveRange: boolean): void {
    if (!current) return;
    const digits = symbol.market === 'crypto' ? decimalsFor(current.bars[current.bars.length - 1]?.close ?? 1) : symbol.digits;
    const model: ChartModel = {
      bars: current.bars,
      chartType: prefs.chartType,
      ohlc: current.meta.ohlc,
      volumeKind: current.meta.volumeKind,
      digits,
      indicators: prefs.indicators,
      theme: themeColors(prefs.theme),
    };
    chart.setModel(model, preserveRange);
  }

  function emptyModel(): ChartModel {
    return {
      bars: [],
      chartType: prefs.chartType,
      ohlc: true,
      volumeKind: 'none',
      digits: 2,
      indicators: prefs.indicators,
      theme: themeColors(prefs.theme),
    };
  }

  function setAux(text: string | undefined): void {
    const aux = root.querySelector<HTMLElement>('#aux')!;
    aux.hidden = !text;
    aux.textContent = text ?? '';
  }

  function setHeadline(text: string | undefined): void {
    const headline = root.querySelector<HTMLElement>('#headline')!;
    headline.hidden = !text;
    headline.textContent = text ?? '';
  }

  function showTrackedOverlay(message: string, action?: { label: string; run: () => void }): void {
    overlay.hidden = false;
    overlay.replaceChildren();
    const text = document.createElement('p');
    text.textContent = message;
    overlay.append(text);
    if (!action) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-btn';
    button.textContent = action.label;
    button.addEventListener('click', () => action.run());
    overlay.append(button);
  }

  function setBadge(source: string, label: string, detail: string): void {
    badge.textContent = `${source} · ${label}`;
    badge.title = detail;
    badge.dataset.kind = label.startsWith('Live') ? 'live' : label.startsWith('Cached') || label === 'No feed' || label === 'Unavailable' ? 'bad' : 'wait';
  }

  function showOverlay(message: string): void {
    overlay.hidden = false;
    overlay.textContent = message;
  }

  function hideOverlay(): void {
    overlay.hidden = true;
    overlay.textContent = '';
  }

  function openSheet(next: 'watch' | 'settings' | 'indicators'): void {
    const watch = root.querySelector<HTMLElement>('#watch')!;
    if (next === 'watch') {
      const open = !watch.classList.contains('drawer');
      watch.classList.toggle('drawer', open);
      sheet = open ? 'watch' : null;
      sheetEl.hidden = true;
      sheetEl.replaceChildren();
      backdrop.hidden = !open;
      return;
    }
    watch.classList.remove('drawer');
    sheet = sheet === next ? null : next;
    paintSheet();
  }

  function closeSheet(): void {
    sheet = null;
    root.querySelector('#watch')!.classList.remove('drawer');
    paintSheet();
  }

  function paintSheet(): void {
    const panel = sheet === 'settings' || sheet === 'indicators';
    backdrop.hidden = sheet == null || sheet === 'watch';
    sheetEl.hidden = !panel;
    sheetEl.classList.toggle('sheet-bottom', sheet === 'indicators');
    sheetEl.replaceChildren();
    if (sheet === 'settings') sheetEl.append(settingsPanel());
    if (sheet === 'indicators') {
      const wrap = document.createElement('div');
      renderIndicatorDialog(wrap, prefs.indicators, (next) => {
        prefs.indicators = next;
        persist();
        renderControls();
        pushModel(true);
        paintSheet();
      }, closeSheet);
      sheetEl.append(wrap);
    }
  }

  function settingsPanel(): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'settings';
    panel.innerHTML = `
      <div class="panel-head">Settings</div>
      <p class="help">Keys stay in this browser only. Crypto, forex, and commodities load without them. US stocks need one. Nothing here is sent to Candlewise — there is no server.</p>
      <label>Twelve Data key <input id="key-td" type="password" autocomplete="off" spellcheck="false" /></label>
      <label>Finnhub key <input id="key-fh" type="password" autocomplete="off" spellcheck="false" /></label>
      <label>Alpha Vantage key <input id="key-av" type="password" autocomplete="off" spellcheck="false" /></label>
      <div class="settings-actions">
        <button type="button" id="save-keys" class="text-btn">Save keys</button>
        <button type="button" id="test-keys" class="text-btn">Test keys</button>
      </div>
      <p id="key-result" class="help"></p>
      <p class="help">Twelve Data free Basic: US stocks and forex, not commodities, 8 calls/minute. Their Basic terms are personal use. Alpha Vantage free: about 25 calls/day, end-of-day stock OHLC confirmed; intraday depends on the key. Finnhub free: US quotes. Candle history is not on the free plan.</p>
      <p class="help">Install: Chrome or Edge on Windows shows an install icon in the address bar. Android uses Add to Home screen. iPhone uses Share, then Add to Home Screen.</p>
    `;
    const td = panel.querySelector<HTMLInputElement>('#key-td')!;
    const fh = panel.querySelector<HTMLInputElement>('#key-fh')!;
    const av = panel.querySelector<HTMLInputElement>('#key-av')!;
    td.value = prefs.keys.twelveData;
    fh.value = prefs.keys.finnhub;
    av.value = prefs.keys.alphaVantage;
    panel.querySelector('#save-keys')!.addEventListener('click', () => {
      prefs.keys = { twelveData: td.value.trim(), finnhub: fh.value.trim(), alphaVantage: av.value.trim() };
      persist();
      panel.querySelector('#key-result')!.textContent = 'Saved in this browser.';
    });
    panel.querySelector('#test-keys')!.addEventListener('click', () => {
      prefs.keys = { twelveData: td.value.trim(), finnhub: fh.value.trim(), alphaVantage: av.value.trim() };
      persist();
      void runKeyTest(panel.querySelector('#key-result')!);
    });
    return panel;
  }

  async function runKeyTest(output: Element): Promise<void> {
    const signal = new AbortController().signal;
    const lines: string[] = [];
    if (!prefs.keys.twelveData && !prefs.keys.finnhub && !prefs.keys.alphaVantage) {
      output.textContent = 'Paste a key first. The app already charts crypto, forex, and commodities without one.';
      return;
    }
    output.textContent = 'Checking…';
    if (prefs.keys.twelveData) {
      try { lines.push(await testTwelveData(prefs.keys.twelveData, signal)); }
      catch (error) { lines.push(`Twelve Data: ${error instanceof Error ? error.message : 'failed'}`); }
    }
    if (prefs.keys.alphaVantage) {
      try { lines.push(await testAlphaVantage(prefs.keys.alphaVantage, signal)); }
      catch (error) { lines.push(`Alpha Vantage: ${error instanceof Error ? error.message : 'failed'}`); }
    }
    if (prefs.keys.finnhub) {
      try { lines.push(await finnhubQuote('AAPL', prefs.keys.finnhub, signal)); }
      catch (error) { lines.push(`Finnhub: ${error instanceof Error ? error.message : 'failed'}`); }
    }
    output.textContent = lines.join('\n');
  }

  async function promptInstall(): Promise<void> {
    if (!installPrompt) return;
    await installPrompt.prompt();
    installPrompt = null;
    root.querySelector<HTMLButtonElement>('#install-btn')!.hidden = true;
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}
