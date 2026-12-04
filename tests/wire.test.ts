import { describe, expect, it } from 'vitest';
import { parseWire, WIRE_SCHEMA, WireError, parseRange } from '../src/ai/wire';

const wire = (p: object = {}) =>
  JSON.stringify({
    date: '2026-11-25',
    images: [{ index: 0, date: '', content: 'x' }],
    summary: { intakeKcal: '1,742', targetKcal: '', burnedKcal: '520kcal', weightKg: '５８．４', steps: '約8432歩' },
    meals: [{ type: 'lunch', time: '7:05', totalKcal: '', items: [{ name: '卵', amount: '', kcal: '0', unclear: false }] }],
    nutrients: [{ name: '鉄', amount: '7.8', unit: 'mg', reference: '', rangeMin: '', rangeMax: '', judgement: 'none', unclear: true }],
    exercises: [],
    advice: '',
    sleep: '6時間',
    unclear: [],
    ...p,
  });

describe('読み取り結果の変換', () => {
  it('空は null、数字は数値にし、読めない値は推測せず確認に回す', () => {
    const e = parseWire(wire());
    expect(e.summary).toMatchObject({ healthScore: null, intakeKcal: 1742, targetKcal: null, burnedKcal: 520, weightKg: 58.4, bodyFatPct: null, steps: null });
    expect(e.unclear).toEqual(['歩数「約8432歩」を数値として読み取れませんでした']);
    expect(e.meals[0]).toMatchObject({ time: '07:05', totalKcal: null });
    expect(e.meals[0].items[0]).toMatchObject({ kcal: 0, amount: null });
    expect(e.nutrients[0]).toMatchObject({ amount: 7.8, reference: null, judgement: null, unclear: true });
    expect(e.images[0].date).toBeNull();
  });
  it('形がおかしければエラーにする', () => {
    for (const t of ['x', '[]', wire({ meals: null }), wire({ meals: [{ type: 'brunch', items: [] }] })]) expect(() => parseWire(t)).toThrow(WireError);
  });
  it('スキーマは Claude の構造化出力の制限に収まる', () => {
    let union = 0;
    const walk = (n: unknown) => {
      if (typeof n !== 'object' || n === null) return;
      const o = n as Record<string, unknown>;
      if (o.anyOf || Array.isArray(o.type)) union++;
      if (o.type === 'object') {
        expect(o.additionalProperties).toBe(false);
        expect(o.required).toEqual(Object.keys(o.properties as object));
      }
      Object.values(o).forEach(walk);
    };
    walk(WIRE_SCHEMA);
    expect(union).toBe(0);
  });
});

describe('基準値の範囲の文字', () => {
  it('「A〜B」「A以上」「A未満」を下限・上限に分ける', () => {
    expect(parseRange('1556〜1956kcal')).toEqual({ min: 1556, max: 1956 });
    expect(parseRange('65.9～131.7g')).toEqual({ min: 65.9, max: 131.7 });
    expect(parseRange('3,000mg以上')).toEqual({ min: 3000, max: null });
    expect(parseRange('13.66g未満')).toEqual({ min: null, max: 13.66 });
    expect(parseRange('850〜2700µg')).toEqual({ min: 850, max: 2700 });
    expect(parseRange('120')).toBeNull();
    expect(parseRange('不明')).toBeNull();
  });
  it('基準値の欄に範囲が入っていても要確認にしない', () => {
    const json = JSON.stringify({
      date: '2026-12-01', images: [], meals: [], exercises: [], advice: '', sleep: '', unclear: [],
      summary: { intakeKcal: '1,742kcal', targetKcal: '', burnedKcal: '', weightKg: '', steps: '' },
      nutrients: [
        { name: 'エネルギー', amount: '1742', unit: 'kcal', reference: '1556〜1956kcal', rangeMin: '', rangeMax: '', judgement: 'adequate', unclear: false },
        { name: '塩分', amount: '8.1g', unit: 'g', reference: '7.5g未満', rangeMin: '', rangeMax: '', judgement: 'excess', unclear: false },
      ],
    });
    const e = parseWire(json);
    expect(e.unclear).toEqual([]);
    expect(e.summary.intakeKcal).toBe(1742);
    expect(e.nutrients[0]).toMatchObject({ reference: null, rangeMin: 1556, rangeMax: 1956 });
    expect(e.nutrients[1]).toMatchObject({ amount: 8.1, rangeMin: null, rangeMax: 7.5 });
  });
});
