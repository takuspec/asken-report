import type { AiExtraction } from '../ai/schema';
import type { DailyReport } from '../types/report';

/**
 * 端末内の保存先（IndexedDB）。
 * - reports: 修正後のレポート（食事写真は photos への参照 "photo:<id>" で持つ）
 * - photos: 食事写真
 * - originals: 解析に使ったスクリーンショット（縮小したもの）
 * - extractions: AI の抽出結果（修正前）
 * - pending / kv: 取り込み途中の画像と下書き
 * 画像は Safari でも確実に読めるよう ArrayBuffer で保存する。
 */

export interface PhotoRec {
  id: string;
  type: string;
  data: ArrayBuffer;
}
export interface OriginalRec {
  /** `${reportId}:${hash}` */
  key: string;
  reportId: string;
  hash: string;
  name: string;
  type: string;
  data: ArrayBuffer;
}
export interface ExtractionRec {
  id: string;
  reportId: string;
  at: string;
  model: string;
  demo: boolean;
  hashes: string[];
  warnings: string[];
  extraction: AiExtraction;
}
export interface PendingRec {
  id: string;
  hash: string;
  name: string;
  type: string;
  data: ArrayBuffer;
  /** 'food' は食事写真（解析には送らず、解析のあとで食事に振り分ける） */
  kind?: 'food';
}

interface StoreMap {
  reports: DailyReport;
  photos: PhotoRec;
  originals: OriginalRec;
  extractions: ExtractionRec;
  pending: PendingRec;
  kv: { key: string; value: unknown };
}
export type StoreName = keyof StoreMap;

const NAME = 'asken-report';
const VERSION = 1;
let opening: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('reports', { keyPath: 'id' });
      db.createObjectStore('photos', { keyPath: 'id' });
      db.createObjectStore('originals', { keyPath: 'key' }).createIndex('reportId', 'reportId');
      db.createObjectStore('extractions', { keyPath: 'id' }).createIndex('reportId', 'reportId');
      db.createObjectStore('pending', { keyPath: 'id' });
      db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const reset = () => {
        opening = null;
      };
      db.onversionchange = () => {
        db.close();
        reset();
      };
      db.onclose = reset;
      resolve(db);
    };
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  });
  return opening;
}

/** 書き込みをまとめて行う。途中で失敗したら全部取り消される */
export async function write(stores: StoreName[], fn: (tx: IDBTransaction) => void): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('保存を中断しました'));
    try {
      fn(tx);
    } catch (e) {
      reject(e);
      tx.abort();
    }
  });
}

async function read<T>(store: StoreName, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(store).objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export const getAll = <S extends StoreName>(s: S) => read<StoreMap[S][]>(s, (o) => o.getAll());
export const getOne = <S extends StoreName>(s: S, key: string) => read<StoreMap[S] | undefined>(s, (o) => o.get(key));
export const getByReport = <S extends 'originals' | 'extractions'>(s: S, reportId: string) =>
  read<StoreMap[S][]>(s, (o) => o.index('reportId').getAll(reportId));

export async function getKv<T>(key: string): Promise<T | undefined> {
  return (await getOne('kv', key))?.value as T | undefined;
}
export const setKv = (key: string, value: unknown) => write(['kv'], (tx) => void tx.objectStore('kv').put({ key, value }));

/** 失敗の理由を画面用の文にする */
export function storageErrorMessage(e: unknown): string {
  if ((e as DOMException | null)?.name === 'QuotaExceededError') return '端末の空き容量が足りず、保存できませんでした。';
  return '端末への保存に失敗しました。';
}
