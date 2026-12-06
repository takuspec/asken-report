import { describe, expect, it } from 'vitest';
import { clockLabel, mealTimeValues, spreadOf } from '../src/lib/mealTimes';
import type { DailyReport, MealType } from '../src/types/report';

const day = (times: Partial<Record<MealType, string>>) =>
  ({ meals: (['breakfast', 'lunch', 'dinner', 'snack'] as const).map((type) => ({ type, time: times[type] ?? null, totalKcal: null, items: [], photos: [] })) }) as unknown as DailyReport;

describe('食事の時刻のグラフ', () => {
  it('ふつうの日はそのままの時刻', () => {
    expect(mealTimeValues(day({ breakfast: '07:30', lunch: '12:00', dinner: '19:15' }), 0)).toEqual({ breakfast: 7.5, lunch: 12, dinner: 19.25 });
  });
  it('夜勤で日付をまたいだ食事は「翌」として続けて描く', () => {
    const v = mealTimeValues(day({ breakfast: '19:28', lunch: '00:42', dinner: '03:57', snack: '02:00' }), 0);
    expect(v.lunch).toBeCloseTo(24.7);
    expect(v.dinner).toBeCloseTo(27.95);
    expect(v.snack).toBe(26);
    expect(clockLabel(v.dinner!)).toBe('翌3:57');
  });
  it('9時区切りでは9時より前は前の日の続き', () => {
    expect(mealTimeValues(day({ breakfast: '08:00' }), 9).breakfast).toBe(32);
  });
  it('早い・遅い・幅', () => {
    expect(spreadOf([7.5, 19.5, 12])).toEqual({ min: 7.5, max: 19.5, span: 12 });
    expect(spreadOf([])).toBeNull();
  });
});
