import { useSyncExternalStore } from 'react';
import { defaultBoxes, normalizeLayout, type Layout, type Orientation, type PartBox } from '../layout/types';

/** 表示レイアウトの保存先（この端末の localStorage） */
const KEY = 'asken-report:layout';

function load(): Layout {
  try {
    return normalizeLayout(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return normalizeLayout(null);
  }
}

let current = load();
const listeners = new Set<() => void>();

// 別のタブ・ウィンドウで変えた配置も反映する
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  current = load();
  listeners.forEach((l) => l());
});

function commit(next: Layout) {
  current = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function useLayout(): Layout {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function setBoxes(o: Orientation, boxes: PartBox[]) {
  commit({ ...current, [o]: boxes });
}

export function resetBoxes(o: Orientation) {
  commit({ ...current, [o]: defaultBoxes(o) });
}

export function importLayout(json: string) {
  commit(normalizeLayout(JSON.parse(json)));
}

export function exportLayout(): string {
  return JSON.stringify(current, null, 2);
}
