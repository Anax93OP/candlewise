import type { Bar } from '../types';
import { FIB_RATIOS, type Anchor, type Drawing } from './types';

export interface Point {
  x: number;
  y: number;
}

export interface Plotter {
  xy(anchor: Anchor): Point | null;
  xAt(time: number): number | null;
  yAt(price: number): number | null;
}

export interface PaneSize {
  width: number;
  height: number;
}

export type HitPart = 'body' | 'a' | 'b';

/** Map a unix time onto the bar index scale, interpolating between bars and extrapolating outside them. */
export function timeToLogical(times: number[], time: number): number {
  const last = times.length - 1;
  if (last < 0) return 0;
  if (last === 0) return time === times[0] ? 0 : (time - times[0]) / 60;
  if (time <= times[0]) return (time - times[0]) / step(times[1] - times[0]);
  if (time >= times[last]) return last + (time - times[last]) / step(times[last] - times[last - 1]);
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) lo = mid;
    else hi = mid;
  }
  const span = times[hi] - times[lo];
  return span === 0 ? lo : lo + (time - times[lo]) / span;
}

export function logicalToTime(times: number[], logical: number): number {
  const last = times.length - 1;
  if (last < 0) return 0;
  if (last === 0) return times[0] + logical * 60;
  if (logical <= 0) return times[0] + logical * step(times[1] - times[0]);
  if (logical >= last) return times[last] + (logical - last) * step(times[last] - times[last - 1]);
  const lo = Math.floor(logical);
  return times[lo] + (logical - lo) * (times[lo + 1] - times[lo]);
}

export function snapToBar(bars: Pick<Bar, 'time' | 'open' | 'high' | 'low' | 'close'>[], time: number, price: number): Anchor {
  if (!bars.length) return { time, price };
  let lo = 0;
  let hi = bars.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= time) lo = mid;
    else hi = mid;
  }
  const bar = Math.abs(bars[lo].time - time) <= Math.abs(bars[hi].time - time) ? bars[lo] : bars[hi];
  let best = bar.open;
  let dist = Math.abs(best - price);
  for (const level of [bar.high, bar.low, bar.close]) {
    const next = Math.abs(level - price);
    if (next < dist) {
      dist = next;
      best = level;
    }
  }
  return { time: bar.time, price: best };
}

export function fibPrice(from: number, to: number, ratio: number): number {
  return from + (to - from) * ratio;
}

export function shiftAnchors(anchors: Anchor[], times: number[], from: Anchor, to: Anchor): Anchor[] {
  const dLogical = timeToLogical(times, to.time) - timeToLogical(times, from.time);
  const dPrice = to.price - from.price;
  return anchors.map((anchor) => ({
    time: logicalToTime(times, timeToLogical(times, anchor.time) + dLogical),
    price: anchor.price + dPrice,
  }));
}

/** End of a ray that starts at A and passes through B, clipped to the pane. */
export function clipRay(ax: number, ay: number, bx: number, by: number, pane: PaneSize): Point {
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return { x: bx, y: by };
  let t = Number.POSITIVE_INFINITY;
  if (dx > 0) t = Math.min(t, (pane.width - ax) / dx);
  else if (dx < 0) t = Math.min(t, (0 - ax) / dx);
  if (dy > 0) t = Math.min(t, (pane.height - ay) / dy);
  else if (dy < 0) t = Math.min(t, (0 - ay) / dy);
  if (!Number.isFinite(t) || t < 0) t = 1;
  return { x: ax + dx * t, y: ay + dy * t };
}

export function hitDrawing(
  drawing: Drawing,
  plot: Plotter,
  x: number,
  y: number,
  pane: PaneSize,
  threshold: number,
  handles: boolean,
): HitPart | null {
  const a = drawing.anchors[0];
  const b = drawing.anchors[1];
  if (!a) return null;
  const pa = plot.xy(a);
  const pb = b ? plot.xy(b) : null;
  if (handles && pa && Math.hypot(x - pa.x, y - pa.y) <= threshold + 2) return 'a';
  if (handles && pb && Math.hypot(x - pb.x, y - pb.y) <= threshold + 2) return 'b';

  if (drawing.tool === 'hline') {
    const py = plot.yAt(a.price);
    return py != null && Math.abs(y - py) <= threshold ? 'body' : null;
  }
  if (drawing.tool === 'vline') {
    const px = plot.xAt(a.time);
    return px != null && Math.abs(x - px) <= threshold ? 'body' : null;
  }
  if (drawing.tool === 'text') {
    if (!pa) return null;
    const width = Math.max(24, (drawing.text?.length ?? 1) * 7);
    return x >= pa.x - 4 && x <= pa.x + width && y >= pa.y - 16 && y <= pa.y + 4 ? 'body' : null;
  }
  if (!pa || !pb) return null;
  if (drawing.tool === 'rect') {
    const left = Math.min(pa.x, pb.x);
    const right = Math.max(pa.x, pb.x);
    const top = Math.min(pa.y, pb.y);
    const bottom = Math.max(pa.y, pb.y);
    const inside = x >= left - threshold && x <= right + threshold && y >= top - threshold && y <= bottom + threshold;
    return inside ? 'body' : null;
  }
  if (drawing.tool === 'fib') {
    if (distanceToSegment(x, y, pa.x, pa.y, pb.x, pb.y) <= threshold) return 'body';
    const y1 = plot.yAt(a.price);
    const y2 = plot.yAt(b.price);
    if (y1 == null || y2 == null) return null;
    const left = Math.min(pa.x, pb.x);
    const right = Math.max(pa.x, pb.x);
    for (const ratio of FIB_RATIOS) {
      const py = y1 + (y2 - y1) * ratio;
      if (distanceToSegment(x, y, left, py, right, py) <= threshold) return 'body';
    }
    return null;
  }
  if (drawing.tool === 'ray') {
    const end = clipRay(pa.x, pa.y, pb.x, pb.y, pane);
    return distanceToSegment(x, y, pa.x, pa.y, end.x, end.y) <= threshold ? 'body' : null;
  }
  return distanceToSegment(x, y, pa.x, pa.y, pb.x, pb.y) <= threshold ? 'body' : null;
}

export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function step(span: number): number {
  return span > 0 ? span : 60;
}
