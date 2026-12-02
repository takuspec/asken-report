import { useSyncExternalStore } from 'react';
import type { AiExtraction } from '../ai/schema';
import type { DailyReport } from '../types/report';
import { getAll, getKv, setKv, write, type PendingRec } from './db';
import type { UsageRecord } from './usage';

/**
 * 取り込み中の画像と、確認・修正中のレポート（下書き）。
 * アプリを閉じたり解析に失敗したりしても消えないよう、端末にも保存する。
 */

export interface ImportImage {
  id: string;
  hash: string;
  file: File;
  /** サムネイル表示用の URL */
  url: string;
  name: string;
  /** shot：あすけんのスクリーンショット（解析に送る）。food：食事写真（端末の中だけで使う） */
  kind: 'shot' | 'food';
}

export interface Draft {
  report: DailyReport;
  /** AI の抽出結果（修正前） */
  extraction: AiExtraction;
  model: string;
  analyzedAt: string;
  /** 解析に使った画像 */
  hashes: string[];
  /** 解析時の警告（日付の混在、値の食い違いなど） */
  warnings: string[];
  usage: UsageRecord[];
  cached: boolean;
  demo: boolean;
  /** 一緒に登録した食事写真（取り込み中の画像の id） */
  food?: string[];
  /** 食事写真を確認画面に読み込んだ */
  foodAdded?: boolean;
}

interface State {
  images: ImportImage[];
  draft: Draft | null;
  /** 取り込み途中の内容を端末に保存できなかった */
  persistFailed: boolean;
}

let state: State = { images: [], draft: null, persistFailed: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
/** 端末への保存は順番に行い、失敗しても画面の操作は続けられるようにする */
let queue: Promise<unknown> = Promise.resolve();
const persist = (fn: () => Promise<unknown>) => {
  queue = queue.then(fn).catch((e) => {
    console.error(e);
    set({ persistFailed: true });
  });
};
const persistOrder = () => {
  const ids = state.images.map((i) => i.id);
  persist(() => setKv('pendingOrder', ids));
};

export function useImportState(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
  );
}

/** 起動時に、前回の取り込み途中の内容を戻す */
export async function loadImportState() {
  try {
    const [recs, order, draft] = await Promise.all([getAll('pending'), getKv<string[]>('pendingOrder'), getKv<Draft | null>('draft')]);
    const rank = new Map((order ?? []).map((id, i) => [id, i]));
    const sorted = recs.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
    set({ images: sorted.map(fromRec), draft: draft ?? null });
  } catch (e) {
    console.error(e);
  }
}

function fromRec(r: PendingRec): ImportImage {
  const file = new File([r.data], r.name, { type: r.type });
  return { id: r.id, hash: r.hash, name: r.name, file, url: URL.createObjectURL(file), kind: r.kind === 'food' ? 'food' : 'shot' };
}

export async function addImages(recs: PendingRec[]) {
  set({ images: [...state.images, ...recs.map(fromRec)] });
  persist(() => write(['pending'], (tx) => recs.forEach((r) => tx.objectStore('pending').put(r))));
  persistOrder();
}

export function removeImages(ids: string[]) {
  const del = new Set(ids);
  state.images.filter((i) => del.has(i.id)).forEach((i) => URL.revokeObjectURL(i.url));
  set({ images: state.images.filter((i) => !del.has(i.id)) });
  persist(() => write(['pending'], (tx) => ids.forEach((id) => tx.objectStore('pending').delete(id))));
  persistOrder();
}

export function moveImage(id: string, delta: number) {
  const arr = [...state.images];
  const i = arr.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  set({ images: arr });
  persistOrder();
}

export function clearImages() {
  removeImages(state.images.map((i) => i.id));
}

/** 今の下書き（非同期の処理の途中でも最新を使うため） */
export const getDraft = () => state.draft;

let draftTimer: ReturnType<typeof setTimeout> | undefined;
/** 下書きを差し替える。入力のたびに書き込まないよう、端末への保存は少し待ってまとめる */
export function setDraft(draft: Draft | null, delay = 0) {
  set({ draft });
  clearTimeout(draftTimer);
  const save = () => persist(() => setKv('draft', draft));
  if (delay > 0) draftTimer = setTimeout(save, delay);
  else save();
}
