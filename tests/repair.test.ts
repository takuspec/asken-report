import { describe, expect, it } from 'vitest';
import { sampleNormal } from '../src/data/sample';
import { repairRangeNotes } from '../src/lib/repair';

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
