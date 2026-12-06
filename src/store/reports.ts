import { repairReport } from '../lib/repair';
import { useSyncExternalStore } from 'react';
import { sampleReports } from '../data/sample';
import { fromBase64, uid } from '../lib/binary';
import type { DailyReport } from '../types/report';
import { getAll, write, type ExtractionRec, type OriginalRec, type PhotoRec } from './db';

/** レポートの保存先。IndexedDB に書けたあとで画面の内容を更新する */

interface State {
  ready: boolean;
  error: string | null;
  reports: DailyReport[];
}
let state: State = { ready: false, error: null, reports: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useReportsState = () => useSyncExternalStore(subscribe, () => state);
export const useReports = () => useSyncExternalStore(subscribe, () => state.reports);
export const currentReports = () => state.reports;

/** 保存済みのレポート。無ければ見本（sample-…）から探す */
export function findReport(reports: DailyReport[], id: string): DailyReport | undefined {
  return reports.find((r) => r.id === id) ?? sampleReports.find((r) => r.id === id);
}

const byDateDesc = (list: DailyReport[]) => [...list].sort((a, b) => b.date.localeCompare(a.date));

export async function loadReports() {
  try {
    const reports = byDateDesc(await getAll('reports'));
    set({ reports, ready: true, error: null });
    // 以前の版で読み取れなかった基準値や、食べていない食事に入った時刻を直して保存し直す
    for (const r of reports) if (repairReport(r)) void updateReport(r.id, (x) => repairReport(x) ?? x).catch(console.error);
  } catch (e) {
    console.error(e);
    set({ ready: true, error: '端末内の保存領域を開けませんでした。プライベートブラウズでは使えないことがあります。' });
  }
}

/* 別のウィンドウで保存されたら読み直す */
const channel = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('asken-report') : null;
if (channel) channel.onmessage = () => void loadReports();
const notify = () => channel?.postMessage('changed');

/* 保存は1つずつ順番に行う（続けて押しても上書きし合わない） */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export const photoRefs = (r: DailyReport): string[] => r.meals.flatMap((m) => m.photos).filter((p) => p.startsWith('photo:'));

/** 新しく追加された写真（data URL）を photos に移し、参照に置き換える */
function externalizePhotos(r: DailyReport): { report: DailyReport; photos: PhotoRec[] } {
  const photos: PhotoRec[] = [];
  const meals = r.meals.map((m) => ({
    ...m,
    photos: m.photos.map((p) => {
      const hit = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(p);
      if (!hit) return p;
      const id = uid();
      photos.push({ id, type: hit[1], data: fromBase64(hit[2]) });
      return `photo:${id}`;
    }),
  }));
  return { report: { ...r, meals }, photos };
}

export interface SaveOptions {
  /** 日付変更などで、このレポートに吸収されて無くなるレポートの id */
  replaces?: string;
  originals?: Omit<OriginalRec, 'key' | 'reportId'>[];
  extraction?: Omit<ExtractionRec, 'id' | 'reportId'>;
}

async function doSave(input: DailyReport, opts: SaveOptions): Promise<DailyReport> {
  const { report, photos } = externalizePhotos(input);
  const next = { ...report, meta: { ...report.meta, updatedAt: new Date().toISOString() } };
  const old = opts.replaces !== next.id ? opts.replaces : undefined;
  const isGone = (r: DailyReport) => r.id === next.id || r.id === old;
  const rest = state.reports.filter((x) => !isGone(x));
  const used = new Set([...rest, next].flatMap(photoRefs));
  const dropped = state.reports.filter(isGone).flatMap(photoRefs).filter((p) => !used.has(p));

  await write(['reports', 'photos', 'originals', 'extractions'], (tx) => {
    tx.objectStore('reports').put(next);
    photos.forEach((p) => tx.objectStore('photos').put(p));
    dropped.forEach((p) => tx.objectStore('photos').delete(p.slice(6)));
    opts.originals?.forEach((o) => tx.objectStore('originals').put({ ...o, reportId: next.id, key: `${next.id}:${o.hash}` }));
    if (opts.extraction) tx.objectStore('extractions').put({ ...opts.extraction, id: uid(), reportId: next.id });
    if (!old) return;
    tx.objectStore('reports').delete(old);
    // 元画像と抽出結果は引き継ぐ
    for (const name of ['originals', 'extractions'] as const) {
      const store = tx.objectStore(name);
      const req = store.index('reportId').getAll(old);
      req.onsuccess = () => {
        for (const v of req.result) {
          if (name === 'originals') {
            store.delete(v.key);
            store.put({ ...v, reportId: next.id, key: `${next.id}:${v.hash}` });
          } else store.put({ ...v, reportId: next.id });
        }
      };
    }
  });
  set({ reports: byDateDesc([...rest, next]) });
  notify();
  // ブラウザに「勝手に消さない」よう頼む（断られても動作には影響しない）
  void navigator.storage?.persist?.().catch(() => false);
  return next;
}

export const saveReport = (r: DailyReport, opts: SaveOptions = {}) => enqueue(() => doSave(r, opts));

/** 今の内容をもとに一部だけ変えて保存する */
export const updateReport = (id: string, fn: (r: DailyReport) => DailyReport) =>
  enqueue(async () => {
    const r = state.reports.find((x) => x.id === id);
    if (r) await doSave(fn(r), {});
  });

export const deleteReports = (ids: string[]) =>
  enqueue(async () => {
    const del = new Set(ids);
    const rest = state.reports.filter((r) => !del.has(r.id));
    const used = new Set(rest.flatMap(photoRefs));
    const dropped = state.reports.filter((r) => del.has(r.id)).flatMap(photoRefs).filter((p) => !used.has(p));
    await write(['reports', 'photos', 'originals', 'extractions'], (tx) => {
      ids.forEach((id) => tx.objectStore('reports').delete(id));
      dropped.forEach((p) => tx.objectStore('photos').delete(p.slice(6)));
      for (const name of ['originals', 'extractions'] as const) {
        const store = tx.objectStore(name);
        for (const id of ids) {
          const req = store.index('reportId').getAllKeys(id);
          req.onsuccess = () => req.result.forEach((k) => store.delete(k));
        }
      }
    });
    set({ reports: rest });
    notify();
  });

/** 復元など、まとめて書き込む処理を保存の順番待ちに入れ、終わったら読み直す */
export const runExclusive = (fn: () => Promise<void>) =>
  enqueue(async () => {
    await fn();
    await loadReports();
    notify();
  });

/** 見本を複製してレポートを作る。同じ日のレポートがあれば置き換える（呼ぶ前に確認すること） */
export async function createFromSample(base: DailyReport, date: string): Promise<DailyReport> {
  const now = new Date().toISOString();
  const same = state.reports.find((r) => r.date === date);
  return saveReport({
    ...structuredClone(base),
    id: same?.id ?? `r-${uid()}`,
    date,
    meta: { source: 'sample', createdAt: now, updatedAt: now },
  });
}
