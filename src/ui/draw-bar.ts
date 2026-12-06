import type { ChartView } from '../chart/chart';
import type { DrawState, DrawTool } from '../draw/types';

const TOOLS: Array<{ id: DrawTool; label: string; icon: string }> = [
  { id: 'select', label: 'Select', icon: 'M5 4l7 16 2.2-6.2L20 11.5z' },
  { id: 'trend', label: 'Trend line', icon: 'M5 19L19 5' },
  { id: 'hline', label: 'Horizontal line', icon: 'M4 12h16' },
  { id: 'vline', label: 'Vertical line', icon: 'M12 4v16' },
  { id: 'ray', label: 'Ray', icon: 'M5 17l10-8M15 9h4M19 9v4' },
  { id: 'fib', label: 'Fibonacci retracement', icon: 'M4 7h16M4 12h16M4 17h10' },
  { id: 'rect', label: 'Rectangle', icon: 'M5 6h14v12H5z' },
  { id: 'text', label: 'Text', icon: 'M6 6h12M12 6v12' },
];

export function mountDrawBar(
  stage: HTMLElement,
  chart: ChartView,
  onState: (state: DrawState) => void,
): void {
  const bar = document.createElement('div');
  bar.className = 'draw-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Drawing tools');
  let tool: DrawTool = 'select';
  const buttons = new Map<DrawTool, HTMLButtonElement>();

  for (const item of TOOLS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = item.id === 'select' ? 'on' : '';
    button.title = item.label;
    button.setAttribute('aria-label', item.label);
    button.setAttribute('aria-pressed', String(item.id === 'select'));
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${item.icon}"/></svg>`;
    button.addEventListener('click', () => {
      tool = item.id;
      chart.setDrawTool(item.id);
      for (const [id, node] of buttons) {
        const on = id === item.id;
        node.classList.toggle('on', on);
        node.setAttribute('aria-pressed', String(on));
      }
      textWrap.hidden = item.id !== 'text';
    });
    buttons.set(item.id, button);
    bar.append(button);
  }

  const magnet = document.createElement('button');
  magnet.type = 'button';
  magnet.title = 'Snap to OHLC';
  magnet.setAttribute('aria-label', 'Snap to OHLC');
  magnet.setAttribute('aria-pressed', 'false');
  magnet.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M6 11h4v8H6zM14 11h4v8h-4z"/></svg>';
  magnet.addEventListener('click', () => {
    const on = magnet.getAttribute('aria-pressed') !== 'true';
    magnet.setAttribute('aria-pressed', String(on));
    magnet.classList.toggle('on', on);
    chart.setDrawMagnet(on);
  });

  const color = document.createElement('input');
  color.type = 'color';
  color.value = '#e2b340';
  color.title = 'Drawing color';
  color.setAttribute('aria-label', 'Drawing color');
  color.addEventListener('input', () => chart.setDrawColor(color.value));

  const textWrap = document.createElement('label');
  textWrap.className = 'draw-text';
  textWrap.hidden = true;
  const textInput = document.createElement('input');
  textInput.type = 'text';
  textInput.maxLength = 80;
  textInput.value = 'Text';
  textInput.setAttribute('aria-label', 'Text label');
  textInput.addEventListener('input', () => chart.setDrawLabel(textInput.value));
  textWrap.append(textInput);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.title = 'Delete selected';
  remove.setAttribute('aria-label', 'Delete selected');
  remove.disabled = true;
  remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V5h6v2M8 7l1 13h6l1-13"/></svg>';
  remove.addEventListener('click', () => chart.deleteSelectedDrawing());

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.title = 'Clear drawings on this symbol';
  clear.setAttribute('aria-label', 'Clear drawings');
  clear.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 7l1 13h8l1-13M9 7V4h6v3"/></svg>';
  clear.addEventListener('click', () => {
    if (!window.confirm('Remove all drawings on this symbol?')) return;
    chart.clearDrawings();
  });

  bar.append(magnet, color, textWrap, remove, clear);
  stage.append(bar);

  chart.onDrawings((state) => {
    remove.disabled = state.selectedId == null;
    const selected = state.drawings.find((item) => item.id === state.selectedId);
    if (selected && color.value !== selected.color) color.value = selected.color;
    const showText = tool === 'text' || selected?.tool === 'text';
    textWrap.hidden = !showText;
    if (selected?.tool === 'text' && document.activeElement !== textInput && textInput.value !== (selected.text ?? '')) {
      textInput.value = selected.text ?? 'Text';
    }
    onState(state);
  });
}
