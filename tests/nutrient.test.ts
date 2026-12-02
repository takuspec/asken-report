import { describe, expect, it } from 'vitest';
import { judgeNutrient, nutrientBar, rangeLabel } from '../src/lib/nutrition';
import type { Nutrient } from '../src/types/report';

const n = (p: Partial<Nutrient>): Nutrient => ({
  key: 'x', name: 'x', amount: null, unit: 'mg', reference: null, rangeMin: null, rangeMax: null, limitType: 'range', sourceJudgement: null, ...p,
});

describe('栄養素のバー', () => {
  it('大きな上限は線にせず文字で出す（バーがつぶれない）', () => {
    const ca = n({ amount: 660, rangeMin: 800, rangeMax: 2500 });
    const bar = nutrientBar(ca);
    expect(bar.fill).toBeGreaterThan(60);
    expect(bar.marks).toHaveLength(1);
    expect(rangeLabel(ca)).toBe('800〜2,500mg');
  });
  it('上限だけの栄養素は上限の線を引く', () => {
    const salt = n({ amount: 6.9, unit: 'g', rangeMax: 7.5, limitType: 'upper' });
    expect(nutrientBar(salt).marks).toHaveLength(1);
    expect(nutrientBar(salt).fill).toBeLessThan(nutrientBar(salt).marks[0]);
    expect(rangeLabel(salt)).toBe('7.5g未満');
    expect(judgeNutrient(salt)).toBe('adequate');
  });
  it('上限を超えたら上限の線も出る', () => {
    expect(nutrientBar(n({ amount: 3000, rangeMin: 800, rangeMax: 2500 })).marks).toHaveLength(2);
  });
  it('下限だけ・値なし', () => {
    expect(rangeLabel(n({ amount: 3525, rangeMin: 3000, limitType: 'lower' }))).toBe('3,000mg以上');
    expect(nutrientBar(n({}))).toEqual({ fill: null, marks: [] });
    expect(nutrientBar(n({ rangeMin: 10 })).fill).toBeNull();
  });
});
