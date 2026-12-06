import { describe, expect, it } from 'vitest';
import { sampleNormal } from '../src/data/sample';
import { clearSkippedTimes, repairRangeNotes, repairReport } from '../src/lib/repair';

describe('以前の版で読めなかった基準値を直す', () => {
  it('確認メモの文字から下限・上限を入れ、メモを消す', () => {
    const r = structuredClone(sampleNormal);
    const ca = r.nutrients.find((n) => n.name === 'カルシウム')!;
    Object.assign(ca, { rangeMin: null, rangeMax: null, reference: null });
    r.reviewNotes = ['カルシウムの基準値「800〜2500mg」を数値として読み取れませんでした', '別のメモ'];
    const fixed = repairRangeNotes(r)!;
    expect(fixed.nutrients.find((n) => n.name === 'カルシウム')).toMatchObject({ rangeMin: 800, rangeMax: 2500, limitType: 'range' });
    expect(fixed.reviewNotes).toEqual(['別のメモ']);
    expect(repairRangeNotes(fixed)).toBeNull();
  });
});

describe('食べていない食事の時刻', () => {
  it('食品も写真もカロリーも無い食事の時刻を消す', () => {
    const r = structuredClone(sampleNormal);
    r.meals = r.meals.map((m) => (m.type === 'snack' ? { ...m, items: [], photos: [], totalKcal: null, time: '15:00' } : m));
    const fixed = clearSkippedTimes(r)!;
    expect(fixed.meals.find((m) => m.type === 'snack')!.time).toBeNull();
    expect(fixed.meals.find((m) => m.type === 'lunch')!.time).toBe(r.meals.find((m) => m.type === 'lunch')!.time);
    expect(clearSkippedTimes(fixed)).toBeNull();
    expect(repairReport(fixed)).toBeNull();
  });
});
