import { INDICATORS, indicatorDef, indicatorTitle, makeInstance } from '../indicator/defs';
import type { IndicatorInstance } from '../indicator/types';

export function renderIndicatorDialog(
  host: HTMLElement,
  instances: IndicatorInstance[],
  onChange: (next: IndicatorInstance[]) => void,
  onClose?: () => void,
): void {
  host.replaceChildren();
  const panel = document.createElement('div');
  panel.className = 'indicator-dialog';
  const head = document.createElement('div');
  head.className = 'panel-head';
  head.textContent = 'Indicators';
  if (onClose) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'text-btn';
    close.textContent = 'Close';
    close.addEventListener('click', onClose);
    head.append(close);
  }
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Search SMA, MACD, Ichimoku…';
  search.autocomplete = 'off';
  const results = document.createElement('div');
  results.className = 'indicator-results';
  const active = document.createElement('div');
  active.className = 'indicator-active';

  const paintResults = () => {
    const query = search.value.trim().toLowerCase();
    results.replaceChildren();
    const matches = INDICATORS.filter((def) => !query || def.name.toLowerCase().includes(query) || def.id.includes(query));
    for (const kind of ['overlay', 'pane'] as const) {
      const group = matches.filter((def) => def.kind === kind);
      if (!group.length) continue;
      const label = document.createElement('div');
      label.className = 'search-group';
      label.textContent = kind === 'overlay' ? 'Overlays' : 'Panes';
      results.append(label);
      for (const def of group) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'search-row';
        button.textContent = def.name;
        button.addEventListener('click', () => {
          const instance = makeInstance(def.id);
          if (!instance || instances.length >= 40) return;
          onChange([...instances, instance]);
        });
        results.append(button);
      }
    }
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'No indicator matches.';
      results.append(empty);
    }
  };

  const paintActive = () => {
    active.replaceChildren();
    if (!instances.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'None added. Search above and add EMA, Bollinger, MACD, or any other study. You can add the same one more than once.';
      active.append(empty);
      return;
    }
    for (const instance of instances) {
      const def = indicatorDef(instance.defId);
      if (!def) continue;
      const card = document.createElement('div');
      card.className = 'indicator-card';
      const title = document.createElement('div');
      title.className = 'indicator-title';
      const name = document.createElement('strong');
      name.textContent = indicatorTitle(instance);
      const hide = document.createElement('button');
      hide.type = 'button';
      hide.className = 'text-btn';
      hide.textContent = instance.visible ? 'Hide' : 'Show';
      hide.addEventListener('click', () => {
        onChange(instances.map((row) => (row.id === instance.id ? { ...row, visible: !row.visible } : row)));
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-btn';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => onChange(instances.filter((row) => row.id !== instance.id)));
      title.append(name, hide, remove);
      card.append(title);
      for (const param of def.params) {
        const label = document.createElement('label');
        label.textContent = param.label;
        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(param.min);
        input.max = String(param.max);
        input.step = String(param.step);
        input.value = String(instance.params[param.key] ?? param.def);
        input.addEventListener('change', () => {
          const value = Number(input.value);
          if (!Number.isFinite(value)) return;
          const clamped = Math.min(param.max, Math.max(param.min, value));
          onChange(instances.map((row) => (row.id === instance.id ? { ...row, params: { ...row.params, [param.key]: clamped } } : row)));
        });
        label.append(input);
        card.append(label);
      }
      const colors = document.createElement('div');
      colors.className = 'indicator-colors';
      for (const output of def.outputs) {
        const label = document.createElement('label');
        label.textContent = output.label;
        const input = document.createElement('input');
        input.type = 'color';
        input.value = toColor(instance.colors[output.key] || output.color);
        input.addEventListener('change', () => {
          onChange(instances.map((row) => (row.id === instance.id ? { ...row, colors: { ...row.colors, [output.key]: input.value } } : row)));
        });
        label.append(input);
        colors.append(label);
      }
      card.append(colors);
      active.append(card);
    }
  };

  search.addEventListener('input', paintResults);
  panel.append(head, search, results, active);
  host.append(panel);
  paintResults();
  paintActive();
}

function toColor(value: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
  return '#e2b340';
}
