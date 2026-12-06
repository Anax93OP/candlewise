import type { CanvasRenderingTarget2D } from 'fancy-canvas';
import type {
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import { clipRay, fibPrice, timeToLogical } from './geometry';
import { FIB_RATIOS, type Drawing } from './types';

interface Scope {
  chart: SeriesAttachedParameter<Time>['chart'];
  series: ISeriesApi<SeriesType, Time>;
  requestUpdate: () => void;
}

export class DrawingOverlay implements ISeriesPrimitive<Time> {
  private scope: Scope | null = null;
  private readonly views: readonly IPrimitivePaneView[];

  constructor(
    private readonly items: () => Drawing[],
    private readonly draft: () => Drawing | null,
    private readonly selectedId: () => string | null,
    private readonly showHandles: () => boolean,
    private readonly times: () => number[],
  ) {
    const renderer = {
      draw: (target: CanvasRenderingTarget2D) => this.draw(target),
    };
    this.views = [{
      zOrder: () => 'top',
      renderer: () => renderer,
    }];
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.scope = { chart: param.chart, series: param.series, requestUpdate: param.requestUpdate };
  }

  detached(): void {
    this.scope = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  refresh(): void {
    this.scope?.requestUpdate();
  }

  private draw(target: CanvasRenderingTarget2D): void {
    const scope = this.scope;
    if (!scope) return;
    const times = this.times();
    const drawings = this.draft() ? [...this.items(), this.draft() as Drawing] : this.items();
    if (!drawings.length) return;
    const selected = this.selectedId();
    const handles = this.showHandles();
    target.useBitmapCoordinateSpace((bitmap) => {
      const ctx = bitmap.context;
      const pane = { width: bitmap.mediaSize.width, height: bitmap.mediaSize.height };
      ctx.save();
      ctx.scale(bitmap.horizontalPixelRatio, bitmap.verticalPixelRatio);
      ctx.beginPath();
      ctx.rect(0, 0, pane.width, pane.height);
      ctx.clip();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.font = '11px Segoe UI, system-ui, sans-serif';
      for (const drawing of drawings) this.stroke(ctx, drawing, times, scope, pane, handles && drawing.id === selected);
      ctx.restore();
    });
  }

  private stroke(
    ctx: CanvasRenderingContext2D,
    drawing: Drawing,
    times: number[],
    scope: Scope,
    pane: { width: number; height: number },
    handles: boolean,
  ): void {
    const point = (index: number) => {
      const anchor = drawing.anchors[index];
      if (!anchor) return null;
      return this.project(anchor.time, anchor.price, times, scope);
    };
    const a = point(0);
    const b = point(1);
    ctx.strokeStyle = drawing.color;
    ctx.fillStyle = drawing.color;
    ctx.lineWidth = handles ? 2.4 : 1.5;
    if (drawing.tool === 'hline' && a) {
      line(ctx, 0, a.y, pane.width, a.y);
    } else if (drawing.tool === 'vline' && a) {
      line(ctx, a.x, 0, a.x, pane.height);
    } else if (drawing.tool === 'text' && a) {
      ctx.fillText(drawing.text || 'Text', a.x, a.y);
    } else if (a && b && drawing.tool === 'rect') {
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      ctx.save();
      ctx.globalAlpha = 0.15;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      ctx.strokeRect(x, y, w, h);
    } else if (a && b && drawing.tool === 'ray') {
      const end = clipRay(a.x, a.y, b.x, b.y, pane);
      line(ctx, a.x, a.y, end.x, end.y);
    } else if (a && b && drawing.tool === 'fib') {
      line(ctx, a.x, a.y, b.x, b.y);
      const left = Math.min(a.x, b.x);
      const right = Math.max(a.x, b.x);
      ctx.lineWidth = 1;
      for (const ratio of FIB_RATIOS) {
        const price = fibPrice(drawing.anchors[0].price, drawing.anchors[1].price, ratio);
        const y = this.project(drawing.anchors[0].time, price, times, scope)?.y;
        if (y == null) continue;
        line(ctx, left, y, right, y);
        ctx.fillText(`${ratioLabel(ratio)}  ${formatLevel(price)}`, right + 4, y - 2);
      }
    } else if (a && b) {
      line(ctx, a.x, a.y, b.x, b.y);
    }
    if (handles) {
      if (a) handle(ctx, a.x, a.y, drawing.color);
      if (b && drawing.tool !== 'hline' && drawing.tool !== 'vline' && drawing.tool !== 'text') handle(ctx, b.x, b.y, drawing.color);
    }
  }

  private project(time: number, price: number, times: number[], scope: Scope): { x: number; y: number } | null {
    const logical = timeToLogical(times, time);
    const x = scope.chart.timeScale().logicalToCoordinate(logical as Logical);
    const y = scope.series.priceToCoordinate(price);
    if (x == null || y == null) return null;
    return { x, y };
  }
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function handle(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.fillRect(x - 4, y - 4, 8, 8);
  ctx.strokeRect(x - 4, y - 4, 8, 8);
  ctx.restore();
}

function ratioLabel(ratio: number): string {
  return ratio === 0 || ratio === 1 ? String(ratio) : ratio.toFixed(3);
}

function formatLevel(price: number): string {
  const abs = Math.abs(price);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
  return price.toFixed(digits);
}
