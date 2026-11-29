import { sampleNormal } from '../data/sample';
import type { Settings } from '../store/settings';
import { addUsage, type UsageRecord } from '../store/usage';
import { dateWarnings, mergeExtractions } from './convert';
import { prepareForApi, type PreparedImage } from './images';
import type { Usage } from './pricing';
import type { AiExtraction } from './schema';

/** 1回のリクエストで送る画像の上限（Worker と合わせる） */
export const IMAGES_PER_REQUEST = 20;
/** 通信エラーや混雑時にアプリ側で自動で再試行する回数（Worker 側でも API に対して2回まで再試行する） */
export const CLIENT_RETRIES = 1;

export class AnalyzeError extends Error {}

export type Progress =
  | { step: 'prepare'; done: number; total: number }
  | { step: 'send'; batch: number; batches: number; retry: number }
  | { step: 'done' };

export interface AnalyzeOutcome {
  extraction: AiExtraction;
  warnings: string[];
  usage: UsageRecord[];
  /** 以前の結果を使った（API を呼んでいない） */
  cached: boolean;
  demo: boolean;
}

/* ---------- 同じ画像の組み合わせの解析結果を残しておく（再解析を防ぐ） ---------- */

const CACHE_KEY = 'asken-report:analysis-cache';
const CACHE_MAX = 30;
type CacheEntry = { key: string; at: string; extraction: AiExtraction; warnings: string[] };

function readCache(): CacheEntry[] {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]');
  } catch {
    return [];
  }
}
function writeCache(entry: CacheEntry) {
  const list = [entry, ...readCache().filter((e) => e.key !== entry.key)].slice(0, CACHE_MAX);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(list));
  } catch {
    // 容量オーバーなどは無視（再解析を防げないだけ）
  }
}
export function cacheKeyOf(model: string, hashes: string[]): string {
  return `${model}:${[...hashes].sort().join(',')}`;
}
export function findCached(model: string, hashes: string[]): CacheEntry | undefined {
  const key = cacheKeyOf(model, hashes);
  return readCache().find((e) => e.key === key);
}

/* ---------- 解析 ---------- */

export async function analyzeImages(
  images: { hash: string; file: Blob }[],
  settings: Settings,
  onProgress: (p: Progress) => void,
  opts: { force?: boolean } = {},
): Promise<AnalyzeOutcome> {
  if (images.length === 0) throw new AnalyzeError('画像がありません');
  const demo = !settings.apiUrl.trim();
  const model = settings.model;
  const hashes = images.map((i) => i.hash);

  if (!opts.force) {
    const hit = findCached(demo ? 'demo' : model, hashes);
    if (hit) {
      onProgress({ step: 'done' });
      return { extraction: hit.extraction, warnings: hit.warnings, usage: [], cached: true, demo };
    }
  }

  // 圧縮
  const prepared: PreparedImage[] = [];
  for (let i = 0; i < images.length; i++) {
    onProgress({ step: 'prepare', done: i, total: images.length });
    prepared.push(await prepareForApi(images[i].file));
  }
  onProgress({ step: 'prepare', done: images.length, total: images.length });

  // 送信（20枚ずつ）
  const batches: PreparedImage[][] = [];
  for (let i = 0; i < prepared.length; i += IMAGES_PER_REQUEST) batches.push(prepared.slice(i, i + IMAGES_PER_REQUEST));

  const results: AiExtraction[] = [];
  const usage: UsageRecord[] = [];
  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b];
    if (demo) {
      onProgress({ step: 'send', batch: b + 1, batches: batches.length, retry: 0 });
      await new Promise((r) => setTimeout(r, 1500));
      results.push(demoExtraction(batch.length));
      usage.push(addUsage('demo', batch.length, { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, true));
      continue;
    }
    const res = await postWithRetry(settings, model, batch, (retry) =>
      onProgress({ step: 'send', batch: b + 1, batches: batches.length, retry }),
    );
    results.push(res.extraction);
    usage.push(addUsage(res.model ?? model, batch.length, res.usage));
  }

  const merged = mergeExtractions(results);
  const warnings = [...merged.warnings, ...dateWarnings(merged.extraction)];
  writeCache({ key: cacheKeyOf(demo ? 'demo' : model, hashes), at: new Date().toISOString(), extraction: merged.extraction, warnings });
  onProgress({ step: 'done' });
  return { extraction: merged.extraction, warnings, usage, cached: false, demo };
}

interface WorkerResponse {
  extraction: AiExtraction;
  usage: Usage;
  model?: string;
  error?: string;
}

async function postWithRetry(
  settings: Settings,
  model: string,
  images: PreparedImage[],
  onTry: (retry: number) => void,
): Promise<WorkerResponse> {
  const url = settings.apiUrl.replace(/\/+$/, '') + '/analyze';
  let lastError = '解析に失敗しました';
  for (let attempt = 0; attempt <= CLIENT_RETRIES; attempt++) {
    onTry(attempt);
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiToken}` },
        body: JSON.stringify({ model, images: images.map(({ media_type, data }) => ({ media_type, data })) }),
      });
    } catch {
      lastError = '中継サーバーに接続できませんでした。通信状態と設定の URL を確認してください';
      if (attempt < CLIENT_RETRIES) await wait(3000);
      continue;
    }
    let body: Partial<WorkerResponse> = {};
    try {
      body = await res.json();
    } catch {
      // 本文が JSON でない
    }
    if (res.ok && body.extraction) return body as WorkerResponse;

    // 失敗しても使ったトークンは記録する
    if (body.usage) addUsage(body.model ?? model, images.length, body.usage);
    lastError = body.error ?? `解析に失敗しました（${res.status}）`;
    const retryable = res.status === 429 || res.status === 503 || res.status >= 520;
    if (!retryable || attempt >= CLIENT_RETRIES) break;
    const after = Number(res.headers.get('Retry-After'));
    await wait(Number.isFinite(after) && after > 0 ? Math.min(after, 60) * 1000 : 5000);
  }
  throw new AnalyzeError(lastError);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- デモ接続（API を使わない） ---------- */

/** サンプルの日から「解析結果」を作る（スクロールで重複した行も含めて、統合の動きを確認できるようにする） */
function demoExtraction(imageCount: number): AiExtraction {
  const r = sampleNormal;
  const meals = r.meals.map((m) => ({
    type: m.type,
    time: m.time,
    totalKcal: m.totalKcal,
    items: m.items.map((f, i) => ({ name: f.name, amount: f.amount, kcal: f.kcal, unclear: m.type === 'lunch' && i === 2 })),
  }));
  return {
    date: r.date,
    images: Array.from({ length: imageCount }, (_, i) => ({
      index: i,
      date: r.date,
      content: ['食事記録（朝食・昼食）', '食事記録（夕食・間食）', '栄養素の一覧', '体重・歩数'][i % 4],
    })),
    summary: { ...r.summary },
    meals,
    nutrients: r.nutrients.map((n) => ({
      name: n.name,
      amount: n.amount,
      unit: n.unit,
      reference: n.reference,
      rangeMin: n.rangeMin,
      rangeMax: n.rangeMax,
      judgement: null,
      unclear: false,
    })),
    exercises: r.exercises.map(({ name, minutes, kcal }) => ({ name, minutes, kcal })),
    advice: r.notes.advice,
    unclear: ['昼食「ミネストローネ」のカロリーの文字が小さく不鮮明（デモ）'],
  };
}
