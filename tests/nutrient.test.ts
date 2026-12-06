import { describe, expect, it } from 'vitest';
import { judgeNutrient, nutrientBar, pfcBalance, rangeLabel } from '../src/lib/nutrition';
import type { Nutrient } from '../src/types/report';

const n = (p: Partial<Nutrient>): Nutrient => ({
  key: 'x', name: 'x', amount: null, unit: 'mg', reference: null, rangeMin: null, rangeMax: null, limitType: 'range', sourceJudgement: null, ...p,
});

describe('栄養素のバー', () => {
  it('どの栄養素も基準がバーの真ん中に来る', () => {
    const ca = n({ amount: 660, rangeMin: 800, rangeMax: 2500 });
    const salt = n({ amount: 6.9, unit: 'g', rangeMax: 7.5, limitType: 'upper' });
    const fiber = n({ amount: 12, unit: 'g', rangeMin: 21, limitType: 'lower' });
    for (const x of [ca, salt, fiber]) expect(nutrientBar(x).marks[0]).toBe(50);
    expect(nutrientBar(ca).fill).toBeCloseTo(41.25);
    expect(nutrientBar(salt).fill).toBeCloseTo(46);
  });
  it('物差しから外れる上限は線にせず文字で出す', () => {
    const ca = n({ amount: 660, rangeMin: 800, rangeMax: 2500 });
    expect(nutrientBar(ca).marks).toHaveLength(1);
    expect(rangeLabel(ca)).toBe('800〜2,500mg');
    const energy = n({ amount: 1800, unit: 'kcal', rangeMin: 1700, rangeMax: 2100 });
    expect(nutrientBar(energy).marks).toHaveLength(2);
  });
  it('基準の2倍を超えたらバーは端まで', () => {
    expect(nutrientBar(n({ amount: 20, unit: 'g', rangeMax: 7.5, limitType: 'upper' }))).toMatchObject({ fill: 100, over: true });
  });
  it('上限だけ・下限だけ・値なし', () => {
    const salt = n({ amount: 6.9, unit: 'g', rangeMax: 7.5, limitType: 'upper' });
    expect(rangeLabel(salt)).toBe('7.5g未満');
    expect(judgeNutrient(salt)).toBe('adequate');
    expect(rangeLabel(n({ amount: 3525, rangeMin: 3000, limitType: 'lower' }))).toBe('3,000mg以上');
    expect(nutrientBar(n({ amount: 5 }))).toEqual({ fill: null, marks: [], over: false });
    expect(nutrientBar(n({ rangeMin: 10 })).fill).toBeNull();
  });
});

describe('PFCバランス', () => {
  it('炭水化物が無ければ糖質＋食物繊維で計算する', () => {
    const list = [
      n({ key: 'protein', name: 'たんぱく質', amount: 94.6, unit: 'g' }),
      n({ key: 'fat', name: '脂質', amount: 41.4, unit: 'g' }),
      n({ key: 'sugar', name: '糖質', amount: 109.6, unit: 'g' }),
      n({ key: 'fiber', name: '食物繊維', amount: 23.6, unit: 'g' }),
    ];
    const b = pfcBalance(list);
    expect(b.totalKcal).toBeCloseTo(94.6 * 4 + 41.4 * 9 + 133.2 * 4);
    expect(pfcBalance(list.slice(0, 3)).p).toBeNull();
  });
});
