import type { AiExtraction } from '../ai/schema';
import { getAll, getOne, write, type ExtractionRec, type OriginalRec, type PhotoRec } from '../store/db';
import { currentReports, photoRefs, runExclusive } from '../store/reports';
import type { DailyReport } from '../types/report';
import { fromBase64, toBase64, uid } from './binary';
import { isObj, normalizeReport } from './normalize';

/**
 * JSON でのバックアップと復元。
 * 接続先の合言葉（API 中継の APP_TOKEN）は入れない。
 */
const APP = 'asken-report';
const VERSION = 1;

/** 設定や配置など、レポート以外で一緒に残すもの */
export interface BackupExtras {
  layout: unknown;
  settings: unknown;
}

export async function makeBackup(reports: DailyReport[], extras: BackupExtras, withOriginals: boolean): Promise<Blob> {
  // 写真が多くても1つの巨大な文字列を作らないよう、細かく分けて組み立てる
  const parts: string[] = [];
  const head = { app: APP, version: VERSION, exportedAt: new Date().toISOString(), ...extras, reports };
  parts.push(JSON.stringify(head).slice(0, -1));

  parts.push(',"photos":[');
  let first = true;
  const push = (v: unknown) => {
    parts.push((first ? '' : ',') + JSON.stringify(v));
    first = false;
  };
  for (const ref of new Set(reports.flatMap(photoRefs))) {
    const p = await getOne('photos', ref.slice(6));
    if (p) push({ id: p.id, type: p.type, data: toBase64(p.data) });
  }

  const ids = new Set(reports.map((r) => r.id));
  parts.push('],"extractions":[');
  first = true;
  (await getAll('extractions')).filter((e) => ids.has(e.reportId)).forEach(push);

  parts.push('],"originals":[');
  first = true;
  if (withOriginals) {
    const all = (await getAll('originals')).filter((o) => ids.has(o.reportId));
    for (const o of all) push({ reportId: o.reportId, hash: o.hash, name: o.name, type: o.type, data: toBase64(o.data) });
  }
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}

export interface ParsedBackup {
  exportedAt: string | null;
  reports: DailyReport[];
  /** 形がおかしくて読み込めなかったレポートの数 */
  skipped: number;
  photos: PhotoRec[];
  extractions: ExtractionRec[];
  originals: Omit<OriginalRec, 'key'>[];
  layout: unknown;
  settings: unknown;
}

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('JSON として読み込めませんでした。');
  }
  if (!isObj(raw) || raw.app !== APP || !Array.isArray(raw.reports)) throw new Error('このアプリのバックアップではありません。');
  if (typeof raw.version !== 'number' || raw.version > VERSION) throw new Error('新しい版のアプリで作られたバックアップです。アプリを更新してください。');

  const arr = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  const image = (o: Record<string, unknown>): { type: string; data: ArrayBuffer } | null => {
    if (typeof o.type !== 'string' || !/^image\/(jpeg|png|webp)$/.test(o.type) || typeof o.data !== 'string') return null;
    try {
      return { type: o.type, data: fromBase64(o.data) };
    } catch {
      return null;
    }
  };
  // 同じ日付が複数あれば後のものを使う
  const byDate = new Map<string, DailyReport>();
  let skipped = 0;
  for (const x of raw.reports) {
    const r = normalizeReport(x);
    if (r) byDate.set(r.date, r);
    else skipped++;
  }
  return {
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    reports: [...byDate.values()],
    skipped,
    photos: arr(raw.photos).flatMap((p) => {
      const im = image(p);
      return im && typeof p.id === 'string' ? [{ id: p.id, ...im }] : [];
    }),
    originals: arr(raw.originals).flatMap((o) => {
      const im = image(o);
      return im && typeof o.reportId === 'string' && typeof o.hash === 'string'
        ? [{ reportId: o.reportId, hash: o.hash, name: String(o.name ?? ''), ...im }]
        : [];
    }),
    extractions: arr(raw.extractions).flatMap((e) =>
      typeof e.reportId === 'string' && isExtraction(e.extraction)
        ? [
            {
              id: typeof e.id === 'string' ? e.id : uid(),
              reportId: e.reportId,
              at: String(e.at ?? ''),
              model: String(e.model ?? ''),
              demo: e.demo === true,
              hashes: Array.isArray(e.hashes) ? e.hashes.map(String) : [],
              warnings: Array.isArray(e.warnings) ? e.warnings.map(String) : [],
              extraction: e.extraction,
            },
          ]
        : [],
    ),
    layout: raw.layout,
    settings: raw.settings,
  };
}

function isExtraction(v: unknown): v is AiExtraction {
  return (
    isObj(v) &&
    isObj(v.summary) &&
    ['meals', 'nutrients', 'exercises', 'images', 'unclear'].every((k) => Array.isArray(v[k])) &&
    (v.meals as unknown[]).every((m) => isObj(m) && Array.isArray(m.items))
  );
}

/**
 * 復元する。端末にあるレポートは、同じ日付のもの以外は変えない。
 * 同じ日付は overwrite が true ならバックアップの内容に置き換え、false なら今のものを残す。
 */
export function restoreBackup(b: ParsedBackup, overwrite: boolean): Promise<void> {
  return runExclusive(async () => {
    const existing = currentReports();
    const takenIds = new Set(existing.map((r) => r.id));
    const idMap = new Map<string, string>();
    const photoMap = new Map<string, string>();
    const incomingPhotos = new Set(b.photos.map((p) => p.id));
    const puts: DailyReport[] = [];
    const replaced: DailyReport[] = [];

    for (const r of b.reports) {
      const same = existing.find((x) => x.date === r.date);
      if (same && !overwrite) continue;
      if (same) replaced.push(same);
      const id = same ? same.id : takenIds.has(r.id) ? `r-${uid()}` : r.id;
      takenIds.add(id);
      idMap.set(r.id, id);
      puts.push({
        ...r,
        id,
        // 写真は新しい番号で入れ直す。バックアップに実物が無い写真は参照を外す
        meals: r.meals.map((m) => ({
          ...m,
          photos: m.photos.flatMap((p) => {
            if (!p.startsWith('photo:')) return [p];
            const old = p.slice(6);
            if (!incomingPhotos.has(old)) return [];
            if (!photoMap.has(old)) photoMap.set(old, uid());
            return [`photo:${photoMap.get(old)}`];
          }),
        })),
      });
    }
    const replacedIds = new Set(replaced.map((r) => r.id));
    const stillUsed = new Set(existing.filter((r) => !replacedIds.has(r.id)).flatMap(photoRefs));
    const dropped = replaced.flatMap(photoRefs).filter((p) => !stillUsed.has(p));

    await write(['reports', 'photos', 'originals', 'extractions'], (tx) => {
      puts.forEach((r) => tx.objectStore('reports').put(r));
      dropped.forEach((p) => tx.objectStore('photos').delete(p.slice(6)));
      for (const p of b.photos) {
        const id = photoMap.get(p.id);
        if (id) tx.objectStore('photos').put({ ...p, id });
      }
      for (const o of b.originals) {
        const id = idMap.get(o.reportId);
        if (id) tx.objectStore('originals').put({ ...o, reportId: id, key: `${id}:${o.hash}` });
      }
      for (const e of b.extractions) {
        const id = idMap.get(e.reportId);
        // 同じレポートに戻すときは番号をそのまま使う（2回復元しても増えない）
        if (id) tx.objectStore('extractions').put({ ...e, id: id === e.reportId ? e.id : `${id}:${e.id}`, reportId: id });
      }
    });
  });
}
