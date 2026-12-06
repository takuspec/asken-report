import type { Judgement, Nutrient } from '../types/report';

export const JUDGEMENT_LABELS: Record<Judgement, string> = {
  deficient: '不足',
  adequate: '適正',
  excess: '過剰',
  unknown: '未取得',
};

/**
 * 栄養素の判定。画像に判定があればそれを優先し、無ければ基準の種類に従って計算する。
 * 上限型（食塩など）は少なくても「不足」にしない。下限型（食物繊維など）は多くても「過剰」にしない。
 */
export function judgeNutrient(n: Nutrient): Judgement {
  if (n.sourceJudgement) return n.sourceJudgement;
  if (n.amount == null) return 'unknown';
  const min = n.rangeMin;
  const max = n.rangeMax;
  switch (n.limitType) {
    case 'upper':
      if (max == null) return 'unknown';
      return n.amount > max ? 'excess' : 'adequate';
    case 'lower':
      if (min == null) return 'unknown';
      return n.amount < min ? 'deficient' : 'adequate';
    case 'range':
    default:
      if (min == null && max == null) return 'unknown';
      if (min != null && n.amount < min) return 'deficient';
      if (max != null && n.amount > max) return 'excess';
      return 'adequate';
  }
}

/** 基準値に対する割合（%）。基準値が無ければ null */
export function percentOfReference(n: Nutrient): number | null {
  const ref = n.reference ?? n.rangeMax ?? n.rangeMin;
  if (n.amount == null || ref == null || ref === 0) return null;
  return (n.amount / ref) * 100;
}

export interface PfcBalance {
  /** エネルギー比（%）。計算できなければ null */
  p: number | null;
  f: number | null;
  c: number | null;
  totalKcal: number | null;
}

/** たんぱく質・脂質・炭水化物（g）からエネルギー比を計算する */
export function pfcBalance(nutrients: Nutrient[]): PfcBalance {
  // 手で追加した栄養素（番号が決まっていないもの）は名前で探す
  const g = (key: string, name: string) => (nutrients.find((n) => n.key === key) ?? nutrients.find((n) => n.name.trim() === name))?.amount ?? null;
  const p = g('protein', 'たんぱく質');
  const f = g('fat', '脂質');
  // 炭水化物が無い日（あすけんの web 版など）は、糖質＋食物繊維を炭水化物とみなす
  const sugar = g('sugar', '糖質');
  const fiber = g('fiber', '食物繊維');
  const c = g('carbohydrate', '炭水化物') ?? (sugar != null && fiber != null ? sugar + fiber : null);
  if (p == null || f == null || c == null) return { p: null, f: null, c: null, totalKcal: null };
  const pk = p * 4;
  const fk = f * 9;
  const ck = c * 4;
  const total = pk + fk + ck;
  if (total === 0) return { p: null, f: null, c: null, totalKcal: 0 };
  return { p: (pk / total) * 100, f: (fk / total) * 100, c: (ck / total) * 100, totalKcal: total };
}

/** 日本人の食事摂取基準（2025年版）のエネルギー産生栄養素バランスの目標量（%エネルギー） */
export const PFC_TARGETS = {
  p: { min: 13, max: 20 },
  f: { min: 20, max: 30 },
  c: { min: 50, max: 65 },
} as const;

/** 基準値の文字（例：800〜2,500mg、3,000mg以上、7.5g未満）。無ければ null */
export function rangeLabel(n: Nutrient): string | null {
  const f = (v: number) => fmtNutrient(v, n.unit);
  const { rangeMin: lo, rangeMax: hi } = n;
  if (lo != null && hi != null) return `${f(lo)}〜${f(hi)}${n.unit}`;
  if (lo != null) return `${f(lo)}${n.unit}以上`;
  if (hi != null) return `${f(hi)}${n.unit}未満`;
  if (n.reference != null) return `${f(n.reference)}${n.unit}`;
  return null;
}

/**
 * 栄養素のバーの目盛り。どの栄養素も同じ物差しで見られるよう、
 * 基準（下限。上限だけの栄養素は上限）をバーの真ん中に置き、バーの端を基準の2倍とする。
 * 物差しから外れる上限（カルシウムの2,500mgなど）は線にせず、文字で出す。
 */
export const BAR_BASE = 50;
export function nutrientBar(n: Nutrient): { fill: number | null; marks: number[]; over: boolean } {
  const lo = n.rangeMin;
  const hi = n.rangeMax;
  const base = n.limitType === 'upper' ? (hi ?? lo) : (lo ?? hi ?? n.reference);
  if (base == null || !(base > 0)) return { fill: null, marks: [], over: false };
  const domain = (base * 100) / BAR_BASE;
  const pos = (v: number) => (v / domain) * 100;
  const marks = [lo ?? (hi == null ? n.reference : null), hi].filter((v): v is number => v != null && v > 0 && v <= domain).map(pos);
  if (n.amount == null) return { fill: null, marks, over: false };
  return { fill: Math.min(100, pos(Math.max(0, n.amount))), marks, over: n.amount > domain };
}

/** 数値表示（null は「—」） */
export function fmt(v: number | null | undefined, digits = 0): string {
  if (v == null || Number.isNaN(v)) return '—';
  return v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** 栄養素の値。記録の値を丸めすぎないよう、小数は2桁まで出す（あすけんの表示と同じ桁になる） */
export function fmtNutrient(v: number | null, _unit?: string): string {
  if (v == null) return '—';
  return v.toLocaleString('ja-JP', { maximumFractionDigits: 2 });
}
