import { sampleNormal } from '../data/sample';
import type { Settings } from '../store/settings';
import { addUsage, type UsageRecord } from '../store/usage';
import { dateWarnings, mergeExtractions } from './convert';
import { prepareForApi, type PreparedImage } from './images';
import type { AiExtraction } from './schema';

/** 1回のリクエストで送る画像の上限 */
export const IMAGES_PER_REQUEST = 20;

export class AnalyzeError extends Error {}

export type Progress =
  | { step: 'prepare'; done: number; total: number }
  | { step: 'send'; batch: number; batches: number }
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

/** 読み取り方を変えたら番号を上げ、前の読み取り結果を使わないようにする */
const CACHE_KEY = 'asken-report:analysis-cache:v2';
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
  const demo = !settings.apiKey;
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
    onProgress({ step: 'send', batch: b + 1, batches: batches.length });
    if (demo) {
      await new Promise((r) => setTimeout(r, 1500));
      results.push(demoExtraction(batch.length));
      usage.push(addUsage('demo', batch.length, { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, true));
      continue;
    }
    const { readScreenshots, ClaudeError } = await import('./claude').catch(() => {
      throw new AnalyzeError('解析の準備ができませんでした。通信状態を確認して、もう一度お試しください。');
    });
    try {
      const res = await readScreenshots(settings.apiKey, model, batch);
      results.push(res.extraction);
      usage.push(addUsage(res.model, batch.length, res.usage));
    } catch (e) {
      if (!(e instanceof ClaudeError)) throw e;
      // 失敗しても使ったトークンは記録する
      if (e.usage) addUsage(e.model ?? model, batch.length, e.usage);
      throw new AnalyzeError(e.message);
    }
  }

  const merged = mergeExtractions(results);
  const warnings = [...merged.warnings, ...dateWarnings(merged.extraction)];
  writeCache({ key: cacheKeyOf(demo ? 'demo' : model, hashes), at: new Date().toISOString(), extraction: merged.extraction, warnings });
  onProgress({ step: 'done' });
  return { extraction: merged.extraction, warnings, usage, cached: false, demo };
}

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
    sleep: r.notes.sleep,
    unclear: ['昼食「ミネストローネ」のカロリーの文字が小さく不鮮明（デモ）'],
  };
}
