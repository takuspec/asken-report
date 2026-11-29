import { isValidDate } from '../ai/convert';
import { MEAL_ORDER, type DailyReport, type Judgement, type LimitType, type Meal } from '../types/report';
import { uid } from './binary';

/** 復元するファイルの中身を検証して、レポートの形に整える。使えないものは null */
export function normalizeReport(raw: unknown): DailyReport | null {
  if (!isObj(raw) || !isValidDate(raw.date) || typeof raw.id !== 'string' || !raw.id) return null;
  const s = isObj(raw.summary) ? raw.summary : {};
  const notes = isObj(raw.notes) ? raw.notes : {};
  const meta = isObj(raw.meta) ? raw.meta : {};
  const now = new Date().toISOString();
  const keys = new Set<string>();

  return {
    id: raw.id,
    date: raw.date,
    summary: {
      healthScore: num(s.healthScore),
      intakeKcal: num(s.intakeKcal),
      targetKcal: num(s.targetKcal),
      burnedKcal: num(s.burnedKcal),
      weightKg: num(s.weightKg),
      bodyFatPct: num(s.bodyFatPct),
      steps: num(s.steps),
    },
    meals: MEAL_ORDER.map((type): Meal => {
      const m = list(raw.meals).find((x) => x.type === type) ?? {};
      return {
        type,
        time: str(m.time),
        totalKcal: num(m.totalKcal),
        items: list(m.items).map((f) => ({
          id: str(f.id) ?? uid(),
          name: str(f.name) ?? '',
          amount: str(f.amount),
          kcal: num(f.kcal),
          ...(f.needsReview === true ? { needsReview: true } : {}),
        })),
        // 外部の URL は受け付けない
        photos: (Array.isArray(m.photos) ? m.photos : []).filter((p): p is string => typeof p === 'string' && /^(photo:|data:image\/)/.test(p)),
      };
    }),
    nutrients: list(raw.nutrients).map((n) => {
      let key = str(n.key) ?? `other:${uid()}`;
      if (keys.has(key)) key = `${key}:${uid()}`;
      keys.add(key);
      return {
        key,
        name: str(n.name) ?? '',
        amount: num(n.amount),
        unit: str(n.unit) ?? '',
        reference: num(n.reference),
        rangeMin: num(n.rangeMin),
        rangeMax: num(n.rangeMax),
        limitType: oneOf<LimitType>(n.limitType, ['range', 'upper', 'lower']) ?? 'range',
        sourceJudgement: oneOf<Judgement>(n.sourceJudgement, ['deficient', 'adequate', 'excess', 'unknown']),
        ...(n.needsReview === true ? { needsReview: true } : {}),
      };
    }),
    exercises: list(raw.exercises).map((x) => ({ id: str(x.id) ?? uid(), name: str(x.name) ?? '', minutes: num(x.minutes), kcal: num(x.kcal) })),
    notes: { sleep: str(notes.sleep), condition: str(notes.condition), freeText: str(notes.freeText), advice: str(notes.advice) },
    reviewNotes: (Array.isArray(raw.reviewNotes) ? raw.reviewNotes : []).filter((x): x is string => typeof x === 'string'),
    meta: {
      source: oneOf(meta.source, ['sample', 'ai', 'manual'] as const) ?? 'manual',
      createdAt: str(meta.createdAt) ?? now,
      updatedAt: str(meta.updatedAt) ?? now,
    },
  };
}

type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const oneOf = <T extends string>(v: unknown, opts: readonly T[]): T | null => (opts.includes(v as T) ? (v as T) : null);
