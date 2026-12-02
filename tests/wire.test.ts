import { describe, expect, it } from 'vitest';
import { parseWire, WIRE_SCHEMA, WireError } from '../src/ai/wire';

const wire = (p: object = {}) =>
  JSON.stringify({
    date: '2026-11-25',
    images: [{ index: 0, date: '', content: 'x' }],
    summary: { healthScore: '82', intakeKcal: '1,742', targetKcal: '', burnedKcal: '', weightKg: '５８．４', bodyFatPct: '', steps: '8432歩' },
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
    expect(e.summary).toMatchObject({ healthScore: 82, intakeKcal: 1742, targetKcal: null, weightKg: 58.4, steps: null });
    expect(e.unclear).toEqual(['歩数「8432歩」を数値として読み取れませんでした']);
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
