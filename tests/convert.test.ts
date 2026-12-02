import { describe, expect, it } from 'vitest';
import { completeYear, dateWarnings, extractionToReport, isValidDate, mergeExtractions } from '../src/ai/convert';
import type { AiExtraction, AiFood, AiMeal, AiNutrient } from '../src/ai/schema';

const food = (name: string, kcal: number | null = 100): AiFood => ({ name, amount: '1個', kcal, unclear: false });
const meal = (type: AiMeal['type'], items: AiFood[], totalKcal: number | null = null, time: string | null = null): AiMeal => ({ type, time, totalKcal, items });
const nut = (name: string, amount: number, p: Partial<AiNutrient> = {}): AiNutrient => ({
  name, amount, unit: 'g', reference: null, rangeMin: null, rangeMax: null, judgement: null, unclear: false, ...p,
});
const ex = (p: Partial<AiExtraction> = {}): AiExtraction => ({
  date: '2026-11-25',
  images: [],
  summary: { healthScore: null, intakeKcal: null, targetKcal: null, burnedKcal: null, weightKg: null, bodyFatPct: null, steps: null },
  meals: [], nutrients: [], exercises: [], advice: null, sleep: null, unclear: [], ...p,
});

describe('統合', () => {
  it('別々の解析に写った同じ行は1つにする', () => {
    const a = ex({ meals: [meal('breakfast', [food('卵'), food('パン')])] });
    const b = ex({ meals: [meal('breakfast', [food('パン'), food('牛乳')])] });
    expect(mergeExtractions([a, b]).extraction.meals[0].items.map((f) => f.name)).toEqual(['卵', 'パン', '牛乳']);
  });
  it('1回の解析で2行あった同じ食品は減らさない', () => {
    const a = ex({ meals: [meal('snack', [food('みかん'), food('みかん')])] });
    const b = ex({ meals: [meal('snack', [food('みかん')])] });
    expect(mergeExtractions([a, b]).extraction.meals[0].items).toHaveLength(2);
  });
  it('別の食事の同じ食品は残す', () => {
    const a = ex({ meals: [meal('breakfast', [food('卵')])] });
    const b = ex({ meals: [meal('dinner', [food('卵')])] });
    expect(mergeExtractions([a, b]).extraction.meals).toHaveLength(2);
  });
  it('日付の混在を警告する', () => {
    const e = ex({ images: [{ index: 0, date: '2026-11-25', content: '' }, { index: 1, date: '2026-11-26', content: '' }] });
    expect(dateWarnings(e)).toHaveLength(1);
  });
});

describe('レポートへの変換', () => {
  it('同じ区分が2つに分かれていても食品を捨てず、食い違う値は確認に回す', () => {
    const r = extractionToReport(ex({ meals: [meal('snack', [food('A')], 100, '10:00'), meal('snack', [food('B')], 200, '10:00')] }), '2026-01-01');
    const s = r.meals.find((m) => m.type === 'snack')!;
    expect(s.items.map((f) => f.name)).toEqual(['A', 'B']);
    expect(s.time).toBe('10:00');
    expect(s.totalKcal).toBeNull();
    expect(r.reviewNotes.join()).toContain('間食のカロリー');
  });
  it('糖質を炭水化物と混同しない・キーが重ならない', () => {
    const r = extractionToReport(ex({ nutrients: [nut('炭水化物', 200), nut('糖質', 180), nut('炭水化物', 210)] }), '2026-01-01');
    expect(r.nutrients.find((n) => n.key === 'carbohydrate')!.amount).toBe(200);
    expect(r.nutrients.find((n) => n.name === '糖質')!.amount).toBe(180);
    expect(new Set(r.nutrients.map((n) => n.key)).size).toBe(3);
  });
  it('基準の種類は画像の上限・下限に従う', () => {
    const r = extractionToReport(ex({ nutrients: [nut('マグネシウム', 1, { rangeMin: 1, rangeMax: 2 }), nut('食塩相当量', 1, { rangeMax: 6 })] }), '2026-01-01');
    expect(r.nutrients.map((n) => n.limitType)).toEqual(['range', 'upper']);
  });
  it('年が無い日付は、選んだ日付に近い年を補う', () => {
    expect(completeYear('12-31', '2027-01-02')).toBe('2026-12-31');
    expect(completeYear('02-30', '2027-01-02')).toBeNull();
    const r = extractionToReport(ex({ date: '11-25' }), '2026-11-30');
    expect(r.date).toBe('2026-11-25');
    expect(r.reviewNotes[0]).toContain('2026年');
    const mixed = (a: string, b: string) => dateWarnings(ex({ date: null, images: [a, b].map((date, index) => ({ index, date, content: '' })) })).length;
    expect([mixed('2026-11-25', '11-25'), mixed('11-25', '11-26'), mixed('2025-11-25', '2026-11-25')]).toEqual([0, 1, 1]);
  });
  it('日付が読めなければ選んだ日付を使い、確認に回す', () => {
    const r = extractionToReport(ex({ date: '2026-02-31' }), '2026-01-01');
    expect(r.date).toBe('2026-01-01');
    expect(r.reviewNotes[0]).toContain('記録日');
    expect(isValidDate('2028-02-29')).toBe(true);
  });
});
