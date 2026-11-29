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
  const g = (key: string) => nutrients.find((n) => n.key === key)?.amount ?? null;
  const p = g('protein');
  const f = g('fat');
  const c = g('carbohydrate');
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

/** 数値表示（null は「—」） */
export function fmt(v: number | null | undefined, digits = 0): string {
  if (v == null || Number.isNaN(v)) return '—';
  return v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** 栄養素の値を、単位に合った桁数で表示する */
export function fmtNutrient(v: number | null, unit: string): string {
  if (v == null) return '—';
  const a = Math.abs(v);
  // 元の値を丸めすぎないよう、小さい値ほど小数を残す
  const digits = a >= 100 ? 0 : unit === 'g' ? 1 : a < 10 ? (a < 1 ? 2 : 1) : unit === 'mg' ? 1 : 0;
  return v.toLocaleString('ja-JP', { maximumFractionDigits: digits });
}
