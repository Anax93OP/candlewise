import type { Time } from 'lightweight-charts';
import type { SymbolInfo } from './types';

export function decimalsFor(price: number): number {
  const abs = Math.abs(price);
  if (!Number.isFinite(abs) || abs === 0) return 2;
  if (abs >= 1000) return 2;
  if (abs >= 100) return 2;
  if (abs >= 1) return 4;
  if (abs >= 0.01) return 6;
  return 8;
}

export function formatPrice(value: number, digits: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function formatVolume(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  if (abs >= 100) return value.toFixed(0);
  return value.toFixed(2);
}

export function contractLabel(symbol: SymbolInfo): string | null {
  if (symbol.unavailable) return 'No free feed';
  if (symbol.perpVenues?.length) return `Perp · ${symbol.perpVenues.join(' · ')}`;
  if (symbol.contract === 'perp') return 'Perp';
  if (symbol.contract === 'delivery' && symbol.expiry) {
    const prefix = symbol.tenor === 'month' || symbol.tenor === 'next-month' ? 'Monthly' : 'Quarterly';
    return `${prefix} · ${formatExpiry(symbol.expiry)}`;
  }
  if (symbol.market === 'crypto') return 'Spot';
  return null;
}

function formatExpiry(sec: number): string {
  const date = new Date(sec * 1000);
  const month = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

export function displayTicker(symbol: SymbolInfo): string {
  if (symbol.ticker.includes('/')) return symbol.ticker;
  if (symbol.market === 'crypto' && symbol.ticker.endsWith('USDT')) {
    return `${symbol.ticker.slice(0, -4)}/USDT`;
  }
  if ((symbol.market === 'forex' || symbol.market === 'commodity') && /^[A-Z]{6}$/.test(symbol.ticker)) {
    return `${symbol.ticker.slice(0, 3)}/${symbol.ticker.slice(3)}`;
  }
  return symbol.ticker;
}

export function formatUtc(time: Time): string {
  const sec = timeToSeconds(time);
  if (sec == null) return '';
  return new Date(sec * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

export function formatTick(time: Time, withTime: boolean): string {
  const sec = timeToSeconds(time);
  if (sec == null) return '';
  const d = new Date(sec * 1000);
  const month = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = d.getUTCDate();
  if (!withTime) return `${month} ${day}`;
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${month} ${day} ${hh}:${mm}`;
}

function timeToSeconds(time: Time): number | null {
  if (typeof time === 'number') return time;
  if (typeof time === 'string') {
    const parsed = Date.parse(`${time}T00:00:00Z`);
    return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
  }
  return Math.floor(Date.UTC(time.year, time.month - 1, time.day) / 1000);
}

export function ago(fromMs: number, now = Date.now()): string {
  const sec = Math.max(0, Math.round((now - fromMs) / 1000));
  if (sec < 90) return 'just now';
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h ago`;
  return `${Math.round(sec / 86400)}d ago`;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}
