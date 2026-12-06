import type { DailyReport, MealType } from '../types/report';
import { isSkippedMeal } from './meal';

/** 時刻 "HH:MM" を時間（小数）にする */
const hours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;

/**
 * 1日の食事時刻を、グラフの縦軸の値（時間）にする。
 * 区切りより前の時刻（0時区切りなら4時まで、9時区切りなら9時まで）は前の日の続きとして 24 を足す。
 * 朝食→昼食→夕食の順で前の食事より早ければ、日付をまたいだとみなして 24 を足す（夜勤の 19:28 → 0:42 → 3:57 など）。
 */
export function mealTimeValues(r: DailyReport, boundary: number): Partial<Record<MealType, number>> {
  const late = boundary === 0 ? 4 : boundary;
  const out: Partial<Record<MealType, number>> = {};
  let prev: number | null = null;
  for (const type of ['breakfast', 'lunch', 'dinner'] as const) {
    const meal = r.meals.find((m) => m.type === type);
    const t = meal && !isSkippedMeal(meal) ? meal.time : null;
    if (!t) continue;
    let v = hours(t);
    if (v < late) v += 24;
    if (prev != null && v < prev) v += 24;
    out[type] = v;
    prev = v;
  }
  const sm = r.meals.find((m) => m.type === 'snack');
  const snack = sm && !isSkippedMeal(sm) ? sm.time : null;
  if (snack) {
    const v = hours(snack);
    out.snack = v < late ? v + 24 : v;
  }
  return out;
}

/** 縦軸の値を時刻の文字にする（24 以上は「翌」） */
export function clockLabel(v: number): string {
  const total = Math.round(v * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h >= 24 ? '翌' : ''}${h % 24}:${String(m).padStart(2, '0')}`;
}

/** 食事ごとの、いちばん早い時刻・遅い時刻・幅（時間） */
export function spreadOf(values: number[]): { min: number; max: number; span: number } | null {
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { min, max, span: max - min };
}
