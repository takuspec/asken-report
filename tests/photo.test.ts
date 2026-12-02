import { describe, expect, it } from 'vitest';
import { assignPhoto } from '../src/lib/assignPhoto';
import { readPhotoInfo } from '../src/lib/exif';
import type { Meal, MealType } from '../src/types/report';

/** Exif だけを持つ最小のデータを作る */
function exif(le: boolean, opt: { taken?: string; make?: string }): ArrayBuffer {
  const b = new Uint8Array(200);
  b.set([0xff, 0xd8, 0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  const t = 12;
  const v = new DataView(b.buffer, t);
  b.set(le ? [0x49, 0x49, 0x2a, 0] : [0x4d, 0x4d, 0, 0x2a], t);
  v.setUint32(4, 8, le);
  const put = (p: number, tag: number, type: number, count: number, value: number) => {
    v.setUint16(p, tag, le);
    v.setUint16(p + 2, type, le);
    v.setUint32(p + 4, count, le);
    v.setUint32(p + 8, value, le);
  };
  const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  v.setUint16(8, opt.make ? 2 : 1, le);
  let p = 10;
  if (opt.make) {
    put(p, 0x010f, 2, opt.make.length + 1, 120);
    str(120, opt.make);
    p += 12;
  }
  put(p, 0x8769, 4, 1, 60);
  v.setUint16(60, opt.taken ? 1 : 0, le);
  if (opt.taken) {
    put(62, 0x9003, 2, 20, 90);
    str(90, opt.taken);
  }
  return b.buffer;
}

describe('撮影時刻の読み取り', () => {
  it('どちらのバイト順でも読める', () => {
    for (const le of [true, false])
      expect(readPhotoInfo(exif(le, { taken: '2026:11:25 12:34:56', make: 'Apple' }))).toEqual({ takenAt: '2026-11-25T12:34', camera: true });
  });
  it('無い・壊れているときは null（代わりの日付を使わない）', () => {
    expect(readPhotoInfo(exif(true, {}))).toEqual({ takenAt: null, camera: false });
    expect(readPhotoInfo(exif(true, { taken: '0000:00:00 00:00:00' })).takenAt).toBeNull();
    expect(readPhotoInfo(new Uint8Array(50).buffer).takenAt).toBeNull();
    expect(readPhotoInfo(exif(true, { taken: '2026:11:25 12:34:56' }).slice(0, 40)).takenAt).toBeNull();
  });
});

const meals = (times: Partial<Record<MealType, string>>): Meal[] =>
  (['breakfast', 'lunch', 'dinner', 'snack'] as const).map((type) => ({ type, time: times[type] ?? null, totalKcal: null, items: [], photos: [] }));
const D = '2026-11-25';
const go = (t: string | null, times: Partial<Record<MealType, string>> = {}, boundary = 0) => assignPhoto(t, D, meals(times), boundary).meal;

describe('振り分け', () => {
  it('食事時刻に近い食事に入れる', () => {
    const t = { breakfast: '09:30', lunch: '16:00', dinner: '19:00' };
    expect(go('2026-11-25T15:40', t)).toBe('lunch');
    expect(go('2026-11-25T09:10', t)).toBe('breakfast');
  });
  it('夜勤：日をまたいだ食事にも入る', () => {
    const t = { breakfast: '09:30', lunch: '16:00', dinner: '02:15', snack: '23:40' };
    expect(go('2026-11-26T02:20', t, 9)).toBe('dinner');
    expect(go('2026-11-25T23:30', t, 9)).toBe('snack');
    expect(go('2026-11-25T02:20', t, 9)).toBeNull();
    expect(go('2026-11-26T02:20', t, 0)).toBe('dinner');
  });
  it('夜勤：食事の順番から日付をまたいだと判断する（実際の記録の時刻）', () => {
    const t = { breakfast: '19:28', lunch: '00:42', dinner: '03:57' };
    expect(go('2026-11-25T19:30', t)).toBe('breakfast');
    expect(go('2026-11-26T00:50', t)).toBe('lunch');
    expect(go('2026-11-26T04:05', t)).toBe('dinner');
    expect(go('2026-11-25T00:50', t)).toBeNull();
    const late = { breakfast: '18:00', lunch: '23:30', dinner: '06:10' };
    expect(go('2026-11-26T06:00', late)).toBe('dinner');
  });
  it('食事時刻が無ければ時間帯で決める（夜勤の設定では決めない）', () => {
    expect(['07:10', '12:20', '15:30', '19:00', '23:00'].map((x) => go(`2026-11-25T${x}`))).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'snack']);
    expect(go('2026-11-25T12:20', {}, 9)).toBeNull();
  });
  it('決められないものは選ばない', () => {
    expect(go(null)).toBeNull();
    expect(go('2026-11-24T12:00')).toBeNull();
    expect(go('2026-11-27T12:00')).toBeNull();
    expect(go('2026-11-25T12:00', { lunch: '18:00' })).toBeNull();
  });
});
