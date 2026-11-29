import { useSyncExternalStore } from 'react';

export interface Settings {
  /** 1日の区切り（時）。夜勤向けに 9 を選べる。あすけんの記録日は変更しない */
  dayBoundaryHour: 0 | 9;
  /** 画像解析に使う Claude モデル */
  model: string;
  /** API 中継（Cloudflare Worker）の URL。空ならデモ接続（API を使わずサンプルの結果を返す） */
  apiUrl: string;
  /** Worker に送るアクセス用の合言葉（APP_TOKEN） */
  apiToken: string;
}

export const MODEL_OPTIONS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5（標準・高精度）', price: '入力 $4 / 出力 $20（100万トークンあたり）' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5（中くらい）', price: '入力 $2 / 出力 $10（100万トークンあたり）' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5（低価格）', price: '入力 $0.10 / 出力 $0.50（100万トークンあたり）' },
];

const KEY = 'asken-report:settings';
const DEFAULTS: Settings = { dayBoundaryHour: 0, model: 'claude-opus-5-5', apiUrl: '', apiToken: '' };

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

/** バックアップに入れる設定（接続先と合言葉は入れない） */
export const settingsForBackup = () => ({ dayBoundaryHour: current.dayBoundaryHour, model: current.model });

export function restoreSettings(raw: unknown) {
  const v = (raw ?? {}) as Partial<Settings>;
  const patch: Partial<Settings> = {};
  if (v.dayBoundaryHour === 0 || v.dayBoundaryHour === 9) patch.dayBoundaryHour = v.dayBoundaryHour;
  if (MODEL_OPTIONS.some((m) => m.id === v.model)) patch.model = v.model;
  updateSettings(patch);
}

/** 区切り時刻を考慮した「今日」の日付（YYYY-MM-DD） */
export function logicalToday(boundaryHour: number, now = new Date()): string {
  const d = new Date(now.getTime() - boundaryHour * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
