import { describe, expect, it } from 'vitest';
import { sampleNormal } from '../src/data/sample';
import { gridFor, makeSlots, niceScale, slotValues, trendItems, trendReports } from '../src/lib/trends';
import type { DailyReport } from '../src/types/report';

const rep = (date: string, weightKg: number | null, source: 'ai' | 'sample' = 'ai', iron: [number, string] = [7, 'mg']): DailyReport => ({
  ...structuredClone(sampleNormal),
  id: date,
  date,
  summary: { ...sampleNormal.summary, weightKg },
  nutrients: sampleNormal.nutrients.map((n) => (n.key === 'iron' ? { ...n, amount: iron[0], unit: iron[1] } : { ...n })),
  meta: { ...sampleNormal.meta, source },
});

describe('推移', () => {
  it('サンプルは含めず、古い順に並べる', () => {
    expect(trendReports([rep('2026-11-03', 1), rep('2026-11-02', 1, 'sample'), rep('2026-11-01', 1)]).map((r) => r.date)).toEqual(['2026-11-01', '2026-11-03']);
  });
  it('最後の記録日までの期間で、記録の無い日は null', () => {
    const rs = [rep('2026-11-01', 58), rep('2026-11-30', 57.5), rep('2026-11-29', null)];
    const { slots, weekly } = makeSlots(rs, '14');
    expect([slots.length, slots[0].from, slots[13].to, weekly]).toEqual([14, '2026-11-17', '2026-11-30', false]);
    expect(slotValues(rs, slots, (r) => r.summary.weightKg).slice(-3)).toEqual([null, null, 57.5]);
  });
  it('長い期間は1週間の平均にし、全部の期間を含める', () => {
    const rs = [rep('2026-01-01', 60), rep('2026-11-24', 58), rep('2026-11-30', 57)];
    const { slots, weekly } = makeSlots(rs, 'all');
    expect(weekly).toBe(true);
    expect(slots[0].from <= '2026-01-01').toBe(true);
    const v = slotValues(rs, slots, (r) => r.summary.weightKg);
    expect(v[v.length - 1]).toBe(57.5);
    expect(v.filter((x) => x != null)).toHaveLength(2);
    for (let i = 1; i < slots.length; i++) expect(Date.parse(slots[i].from) - Date.parse(slots[i - 1].to)).toBe(86_400_000);
  });
  it('単位の違う日は混ぜない', () => {
    const rs = [rep('2026-11-01', 1, 'ai', [7000, 'µg']), rep('2026-11-02', 1, 'ai', [7, 'mg'])];
    const iron = trendItems(rs).find((i) => i.id === 'nut:iron')!;
    expect([iron.unit, ...rs.map(iron.get)]).toEqual(['mg', null, 7]);
  });
  it('目盛りはきりがよく、値を全部含む', () => {
    for (const [vals, zero] of [[[58.1, 58.9], false], [[1742, 2386], true], [[0], true], [[58.4], false], [[0.92, 1.1], true]] as [number[], boolean][]) {
      const s = niceScale(vals, zero);
      expect(s.min).toBeLessThanOrEqual(Math.min(...vals));
      expect(s.max).toBeGreaterThanOrEqual(Math.max(...vals));
      expect(s.ticks.length).toBeGreaterThanOrEqual(2);
      expect(s.ticks.length).toBeLessThanOrEqual(6);
      if (zero) expect(s.min).toBe(0);
    }
  });
  it('選んだ数に合わせて並べ方が変わる', () => {
    expect(gridFor(1, 1150, 680)).toEqual({ cols: 1, rows: 1 });
    for (const n of [2, 3, 4, 6, 9, 12]) {
      const g = gridFor(n, 1150, 680);
      expect(g.cols * g.rows).toBeGreaterThanOrEqual(n);
    }
    expect(gridFor(9, 1150, 680).cols).toBe(3);
    expect(gridFor(3, 350, 600).cols).toBe(1);
  });
});
