import type { DailyReport, FoodItem, LimitType, Meal, MealType, Nutrient } from '../types/report';
import { MEAL_LABELS, MEAL_ORDER } from '../types/report';
import { uid } from '../lib/binary';
import type { AiExtraction, AiFood, AiNutrient } from './schema';

/**
 * AI の抽出結果（AiExtraction）を DailyReport に変換する。値は補正しない。
 * 複数回に分けて解析した結果の統合もここで行う。
 */

/** 既知の栄養素：表記ゆれを吸収してキー・表示名・基準の種類を決める */
const KNOWN_NUTRIENTS: { key: string; name: string; limit: LimitType; aliases: string[] }[] = [
  { key: 'energy', name: 'エネルギー', limit: 'range', aliases: ['エネルギー'] },
  { key: 'protein', name: 'たんぱく質', limit: 'range', aliases: ['たんぱく質', 'タンパク質', '蛋白質'] },
  { key: 'fat', name: '脂質', limit: 'range', aliases: ['脂質'] },
  { key: 'carbohydrate', name: '炭水化物', limit: 'range', aliases: ['炭水化物'] },
  { key: 'sugar', name: '糖質', limit: 'range', aliases: ['糖質'] },
  { key: 'potassium', name: 'カリウム', limit: 'lower', aliases: ['カリウム'] },
  { key: 'calcium', name: 'カルシウム', limit: 'range', aliases: ['カルシウム'] },
  { key: 'magnesium', name: 'マグネシウム', limit: 'lower', aliases: ['マグネシウム'] },
  { key: 'iron', name: '鉄', limit: 'range', aliases: ['鉄', '鉄分'] },
  { key: 'zinc', name: '亜鉛', limit: 'range', aliases: ['亜鉛'] },
  { key: 'vitaminA', name: 'ビタミンA', limit: 'range', aliases: ['ビタミンa'] },
  { key: 'vitaminD', name: 'ビタミンD', limit: 'range', aliases: ['ビタミンd'] },
  { key: 'vitaminE', name: 'ビタミンE', limit: 'range', aliases: ['ビタミンe'] },
  { key: 'vitaminB1', name: 'ビタミンB1', limit: 'lower', aliases: ['ビタミンb1'] },
  { key: 'vitaminB2', name: 'ビタミンB2', limit: 'lower', aliases: ['ビタミンb2'] },
  { key: 'vitaminB6', name: 'ビタミンB6', limit: 'range', aliases: ['ビタミンb6'] },
  { key: 'vitaminC', name: 'ビタミンC', limit: 'lower', aliases: ['ビタミンc'] },
  { key: 'fiber', name: '食物繊維', limit: 'lower', aliases: ['食物繊維'] },
  { key: 'saturatedFat', name: '飽和脂肪酸', limit: 'upper', aliases: ['飽和脂肪酸'] },
  { key: 'salt', name: '食塩相当量', limit: 'upper', aliases: ['食塩相当量', '食塩', '塩分'] },
];

/** 全角英数を半角に、空白を除き、小文字にする */
function normalizeName(s: string): string {
  return s
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '')
    .toLowerCase();
}

function findKnown(name: string) {
  const n = normalizeName(name);
  return KNOWN_NUTRIENTS.find((k) => k.aliases.some((a) => normalizeName(a) === n));
}

/* ---------- 統合 ---------- */

export interface MergeResult {
  extraction: AiExtraction;
  /** 統合時に見つかった食い違いなど */
  warnings: string[];
}

/**
 * 分けて解析した結果の食品をまとめる。別々の解析に写った同じ行は1つにするが、
 * 1回の解析の中で2行に分かれていた同じ食品（2回食べた記録）はそのまま残す。
 */
function unionFoods(groups: AiFood[][]): AiFood[] {
  const out: AiFood[] = [];
  const have = new Map<string, number>();
  for (const g of groups) {
    const seen = new Map<string, number>();
    for (const f of g) {
      const k = foodKey(f);
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      if (n > (have.get(k) ?? 0)) {
        out.push(f);
        have.set(k, n);
      }
    }
  }
  return out;
}

const foodKey = (f: AiFood) => `${normalizeName(f.name)}|${f.amount ?? ''}|${f.kcal ?? ''}`;

/**
 * 複数回の解析結果を1つにまとめる。値が食い違うときは先の値を残して警告を出す（勝手に選び直さない）。
 */
export function mergeExtractions(list: AiExtraction[]): MergeResult {
  const warnings: string[] = [];
  if (list.length === 1) return { extraction: list[0], warnings };

  const first = <T>(label: string, values: (T | null)[]): T | null => {
    const known = values.filter((v): v is T => v != null);
    if (new Set(known.map(String)).size > 1) warnings.push(`${label}の値が画像によって異なります（${[...new Set(known.map(String))].join(' / ')}）`);
    return known[0] ?? null;
  };

  let offset = 0;
  const images = list.flatMap((e) => {
    const r = e.images.map((im) => ({ ...im, index: im.index + offset }));
    offset += Math.max(e.images.length, ...e.images.map((i) => i.index + 1), 0);
    return r;
  });

  const s0 = list.map((e) => e.summary);
  const summary = {
    healthScore: first('健康度', s0.map((s) => s.healthScore)),
    intakeKcal: first('摂取カロリー', s0.map((s) => s.intakeKcal)),
    targetKcal: first('目標カロリー', s0.map((s) => s.targetKcal)),
    burnedKcal: first('消費カロリー', s0.map((s) => s.burnedKcal)),
    weightKg: first('体重', s0.map((s) => s.weightKg)),
    bodyFatPct: first('体脂肪率', s0.map((s) => s.bodyFatPct)),
    steps: first('歩数', s0.map((s) => s.steps)),
  };

  const meals = MEAL_ORDER.flatMap((t) => {
    const ms = list.flatMap((e) => e.meals.filter((m) => m.type === t));
    if (ms.length === 0) return [];
    const items = unionFoods(list.map((e) => e.meals.filter((m) => m.type === t).flatMap((m) => m.items)));
    return [
      {
        type: t,
        time: first(`${MEAL_LABELS[t]}の時刻`, ms.map((m) => m.time)),
        totalKcal: first(`${MEAL_LABELS[t]}のカロリー`, ms.map((m) => m.totalKcal)),
        items,
      },
    ];
  });

  const nutMap = new Map<string, AiNutrient>();
  for (const n of list.flatMap((e) => e.nutrients)) {
    const k = findKnown(n.name)?.key ?? normalizeName(n.name);
    const prev = nutMap.get(k);
    if (!prev) nutMap.set(k, n);
    else if (prev.amount == null && n.amount != null) nutMap.set(k, { ...n });
    else if (prev.amount != null && n.amount != null && prev.amount !== n.amount)
      warnings.push(`${n.name}の値が画像によって異なります（${prev.amount} / ${n.amount}）`);
  }

  const exSeen = new Set<string>();
  const exercises = list
    .flatMap((e) => e.exercises)
    .filter((x) => {
      const k = `${normalizeName(x.name)}|${x.minutes}|${x.kcal}`;
      if (exSeen.has(k)) return false;
      exSeen.add(k);
      return true;
    });

  return {
    extraction: {
      date: first('記録日', list.map((e) => e.date)),
      images,
      summary,
      meals,
      nutrients: [...nutMap.values()],
      exercises,
      advice: list.map((e) => e.advice).find((a) => a) ?? null,
      sleep: list.map((e) => e.sleep).find((a) => a) ?? null,
      unclear: [...new Set(list.flatMap((e) => e.unclear))],
    },
    warnings,
  };
}

/** 画像ごとの日付が混在していないか調べる */
export function dateWarnings(e: AiExtraction): string[] {
  // 年のある画像と無い画像が混ざるので、月日でそろえて比べる（年どうしが違う場合も拾う）
  const all = [e.date, ...e.images.map((i) => i.date)].filter((d): d is string => !!d);
  const days = new Set(all.map((d) => d.slice(-5)));
  const years = new Set(all.filter((d) => d.length === 10).map((d) => d.slice(0, 4)));
  const dates = [...new Set(all)];
  if (days.size > 1 || years.size > 1) return [`異なる日付の画像が混在しています（${dates.join('、')}）。記録日を確認してください。`];
  return [];
}

/** 実在する日付（YYYY-MM-DD）か */
export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 月日だけの記録日に、選んだ日付にいちばん近くなる年を補う */
export function completeYear(monthDay: string, near: string): string | null {
  if (!/^\d{2}-\d{2}$/.test(monthDay) || !isValidDate(near)) return null;
  const y = Number(near.slice(0, 4));
  const time = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const list = [y - 1, y, y + 1].map((v) => `${v}-${monthDay}`).filter(isValidDate);
  list.sort((a, b) => Math.abs(time(a) - time(near)) - Math.abs(time(b) - time(near)));
  return list[0] ?? null;
}

/* ---------- DailyReport への変換 ---------- */

export function extractionToReport(e: AiExtraction, fallbackDate: string, base?: DailyReport): DailyReport {
  const now = new Date().toISOString();
  const reviewNotes = [...e.unclear];
  const completed = e.date ? completeYear(e.date, fallbackDate) : null;
  const date = isValidDate(e.date) ? e.date : (completed ?? fallbackDate);
  if (completed) reviewNotes.unshift(`画像に年が無いため、記録日を${date.slice(0, 4)}年としています`);
  else if (date !== e.date) reviewNotes.unshift('記録日を読み取れなかったため、作成時に選んだ日付にしています');

  const meals: Meal[] = MEAL_ORDER.map((t: MealType) => {
    const same = e.meals.filter((x) => x.type === t);
    const m = same[0];
    const keepPhotos = base?.meals.find((x) => x.type === t)?.photos ?? [];
    if (!m) return { type: t, time: null, totalKcal: null, items: [], photos: keepPhotos };
    // 同じ区分が複数に分かれて返ってきたら、食品はすべて残す。値が食い違うものは選ばずに確認してもらう
    const pick = <T,>(label: string, values: (T | null)[]): T | null => {
      const known = [...new Set(values.filter((v): v is T => v != null))];
      if (known.length > 1) reviewNotes.push(`${MEAL_LABELS[t]}の${label}が複数あります（${known.join(' / ')}）`);
      return known.length === 1 ? known[0] : null;
    };
    const items: FoodItem[] = same.flatMap((x) => x.items).map((f) => ({
      id: uid(),
      name: f.name,
      amount: f.amount,
      kcal: f.kcal,
      needsReview: f.unclear || undefined,
    }));
    return { type: t, time: pick('時刻', same.map((x) => x.time)), totalKcal: pick('カロリー', same.map((x) => x.totalKcal)), items, photos: keepPhotos };
  });

  const known: Nutrient[] = [];
  const others: Nutrient[] = [];
  for (const n of e.nutrients) {
    const k = findKnown(n.name);
    let key = k?.key ?? `other:${normalizeName(n.name)}`;
    if ([...known, ...others].some((x) => x.key === key)) {
      reviewNotes.push(`${n.name}が2回読み取られています`);
      key = `${key}:${uid()}`;
    }
    // 画像に下限・上限の両方があれば範囲、片方だけならその種類。どちらも無ければ一般的な種類
    const limit: LimitType =
      n.rangeMin != null && n.rangeMax != null ? 'range' : n.rangeMax != null ? 'upper' : n.rangeMin != null ? 'lower' : (k?.limit ?? 'range');
    const nutrient: Nutrient = {
      key,
      name: k?.name ?? n.name,
      amount: n.amount,
      unit: n.unit ?? '',
      reference: n.reference,
      rangeMin: n.rangeMin,
      rangeMax: n.rangeMax,
      limitType: limit,
      sourceJudgement: n.judgement,
      needsReview: n.unclear || undefined,
    };
    (k ? known : others).push(nutrient);
  }
  const order = KNOWN_NUTRIENTS.map((k) => k.key);
  known.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));

  return {
    id: base?.id ?? `r-${uid()}`,
    date,
    summary: { ...e.summary },
    meals,
    nutrients: [...known, ...others],
    exercises: e.exercises.map((x) => ({ id: uid(), ...x })),
    notes: {
      sleep: e.sleep ?? base?.notes.sleep ?? null,
      condition: base?.notes.condition ?? null,
      freeText: base?.notes.freeText ?? null,
      advice: e.advice,
    },
    reviewNotes,
    meta: { source: 'ai', createdAt: base?.meta.createdAt ?? now, updatedAt: now },
  };
}
