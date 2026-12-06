import { parseRange } from '../ai/wire';
import type { DailyReport } from '../types/report';
import { isSkippedMeal } from './meal';

const NOTE = /^(.+)の基準値「(.+)」を数値として読み取れませんでした$/;

/**
 * 以前の版で読み取れなかった基準値（「1556〜1956kcal」など）を、確認メモに残った文字から直す。
 * 直すものが無ければ null。
 */
export function repairRangeNotes(r: DailyReport): DailyReport | null {
  let changed = false;
  const nutrients = r.nutrients.map((n) => ({ ...n }));
  const reviewNotes = r.reviewNotes.filter((note) => {
    const m = NOTE.exec(note);
    if (!m) return true;
    const n = nutrients.find((x) => x.name === m[1]);
    const range = parseRange(m[2]);
    if (!n || !range || n.rangeMin != null || n.rangeMax != null) return true;
    n.rangeMin = range.min;
    n.rangeMax = range.max;
    n.limitType = range.min != null && range.max != null ? 'range' : range.min != null ? 'lower' : 'upper';
    changed = true;
    return false;
  });
  return changed ? { ...r, nutrients, reviewNotes } : null;
}

/** 食べていない食事に入ってしまった時刻を消す。直すものが無ければ null */
export function clearSkippedTimes(r: DailyReport): DailyReport | null {
  if (!r.meals.some((m) => m.time && isSkippedMeal(m))) return null;
  return { ...r, meals: r.meals.map((m) => (m.time && isSkippedMeal(m) ? { ...m, time: null } : m)) };
}

/** 読み込んだときに直すもの（以前の版の基準値・食べていない食事の時刻）。無ければ null */
export function repairReport(r: DailyReport): DailyReport | null {
  const a = repairRangeNotes(r) ?? r;
  const b = clearSkippedTimes(a) ?? a;
  return b === r ? null : b;
}
