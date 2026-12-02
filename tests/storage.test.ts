import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { sampleNormal } from '../src/data/sample';
import { makeBackup, parseBackup, restoreBackup } from '../src/lib/backup';
import { getAll, getByReport, write, type StoreName } from '../src/store/db';
import { currentReports, deleteReports, loadReports, photoRefs, saveReport, updateReport } from '../src/store/reports';
import type { DailyReport } from '../src/types/report';

const JPEG = 'data:image/jpeg;base64,/9j/2wBDAAEB';
const ALL: StoreName[] = ['reports', 'photos', 'originals', 'extractions', 'pending', 'kv'];
const report = (id: string, date: string, photos: string[] = []): DailyReport => ({
  ...structuredClone(sampleNormal),
  id,
  date,
  meals: sampleNormal.meals.map((m) => ({ ...structuredClone(m), photos: m.type === 'lunch' ? photos : [] })),
});
const original = (hash: string) => ({ hash, name: `${hash}.png`, type: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer });
const extraction = {
  at: '2026-11-25T00:00:00Z', model: 'm', demo: false, hashes: ['h'], warnings: [],
  extraction: {
    date: null, images: [], meals: [], nutrients: [], exercises: [], advice: null, sleep: null, unclear: [],
    summary: { healthScore: 1, intakeKcal: null, targetKcal: null, burnedKcal: null, weightKg: null, bodyFatPct: null, steps: null },
  },
};
const clear = async () => {
  await write(ALL, (tx) => ALL.forEach((s) => tx.objectStore(s).clear()));
  await loadReports();
};
const text = (b: Blob) => b.text();
const extras = { layout: { version: 1 }, settings: { model: 'x' } };

beforeEach(clear);

describe('保存', () => {
  it('写真を別に保存し、読み直しても残る', async () => {
    await saveReport(report('a', '2026-11-25', [JPEG]));
    await loadReports();
    expect(photoRefs(currentReports()[0])).toHaveLength(1);
    expect((await getAll('photos'))[0].data.byteLength).toBeGreaterThan(0);
  });
  it('外した写真は消すが、ほかのレポートが使っている写真は残す', async () => {
    const a = await saveReport(report('a', '2026-11-25', [JPEG]));
    await saveReport(report('b', '2026-11-26', photoRefs(a)));
    await deleteReports(['a']);
    expect(await getAll('photos')).toHaveLength(1);
    await updateReport('b', (r) => ({ ...r, meals: r.meals.map((m) => ({ ...m, photos: [] })) }));
    expect(await getAll('photos')).toHaveLength(0);
  });
  it('続けて写真を足しても消し合わない', async () => {
    await saveReport(report('a', '2026-11-25'));
    const add = () => updateReport('a', (r) => ({ ...r, meals: r.meals.map((m) => (m.type === 'lunch' ? { ...m, photos: [...m.photos, JPEG] } : m)) }));
    await Promise.all([add(), add(), add()]);
    expect(photoRefs(currentReports()[0])).toHaveLength(3);
    expect(await getAll('photos')).toHaveLength(3);
  });
  it('元画像・抽出結果・修正後を分けて持ち、削除で一緒に消える', async () => {
    await saveReport(report('a', '2026-11-25'), { originals: [original('h')], extraction });
    await updateReport('a', (r) => ({ ...r, summary: { ...r.summary, healthScore: 99 } }));
    expect((await getByReport('extractions', 'a'))[0].extraction.summary.healthScore).toBe(1);
    expect(currentReports()[0].summary.healthScore).toBe(99);
    expect(await getByReport('originals', 'a')).toHaveLength(1);
    await deleteReports(['a']);
    for (const s of ['reports', 'originals', 'extractions'] as const) expect(await getAll(s)).toHaveLength(0);
  });
  it('日付を変えて別の日にまとめると、1件になり元画像も引き継ぐ', async () => {
    const a = await saveReport(report('a', '2026-11-25', [JPEG]), { originals: [original('h')], extraction });
    await saveReport(report('b', '2026-11-26'));
    await saveReport({ ...a, id: 'b', date: '2026-11-26' }, { replaces: 'a' });
    expect(currentReports().map((r) => r.id)).toEqual(['b']);
    expect((await getAll('reports')).map((r) => r.id)).toEqual(['b']);
    expect(await getAll('photos')).toHaveLength(1);
    expect(await getByReport('originals', 'b')).toHaveLength(1);
    expect(await getByReport('extractions', 'b')).toHaveLength(1);
    expect(await getByReport('originals', 'a')).toHaveLength(0);
  });
});

describe('バックアップ', () => {
  it('作って全部消して戻すと、写真・元画像・抽出結果まで元どおり', async () => {
    await saveReport(report('a', '2026-11-25', [JPEG]), { originals: [original('h')], extraction });
    const before = currentReports()[0];
    const photo = (await getAll('photos'))[0];
    const json = await text(await makeBackup(currentReports(), extras, true));
    await clear();
    await restoreBackup(parseBackup(json), false);
    const after = currentReports()[0];
    // needsReview は false と項目なしが同じ意味。写真の番号は復元時に付け直す
    const plain = (r: DailyReport) =>
      JSON.parse(JSON.stringify({ ...r, meals: r.meals.map((m) => ({ ...m, photos: m.photos.length })) }, (k, v) => (k === 'needsReview' && !v ? undefined : v)));
    expect(plain(after)).toEqual(plain(before));
    const restored = (await getAll('photos'))[0];
    expect(new Uint8Array(restored.data)).toEqual(new Uint8Array(photo.data));
    expect(`photo:${restored.id}`).toBe(photoRefs(after)[0]);
    expect(await getByReport('originals', 'a')).toHaveLength(1);
    expect(await getByReport('extractions', 'a')).toHaveLength(1);
  });
  it('元画像は選んだときだけ入り、何度復元しても増えない', async () => {
    await saveReport(report('a', '2026-11-25', [JPEG]), { originals: [original('h')], extraction });
    const json = await text(await makeBackup(currentReports(), extras, false));
    expect(parseBackup(json).originals).toHaveLength(0);
    await restoreBackup(parseBackup(json), true);
    await restoreBackup(parseBackup(json), true);
    expect(await getAll('reports')).toHaveLength(1);
    expect(await getAll('photos')).toHaveLength(1);
    expect(await getAll('extractions')).toHaveLength(1);
  });
  it('同じ日付：残す／置き換えるを選べ、ほかの日は変わらない', async () => {
    await saveReport({ ...report('a', '2026-11-25'), reviewNotes: ['backup'] });
    const json = await text(await makeBackup(currentReports(), extras, false));
    await clear();
    await saveReport({ ...report('z', '2026-11-25'), reviewNotes: ['now'] });
    await saveReport(report('other', '2026-11-20'));
    await restoreBackup(parseBackup(json), false);
    expect(currentReports().find((r) => r.date === '2026-11-25')!.reviewNotes).toEqual(['now']);
    await restoreBackup(parseBackup(json), true);
    expect(currentReports().find((r) => r.date === '2026-11-25')).toMatchObject({ id: 'z', reviewNotes: ['backup'] });
    expect(currentReports()).toHaveLength(2);
  });
  it('番号が同じで日付が違うレポートを壊さない', async () => {
    await saveReport(report('a', '2026-11-25'));
    const json = await text(await makeBackup(currentReports(), extras, false));
    await updateReport('a', (r) => ({ ...r, date: '2026-11-30' }));
    await restoreBackup(parseBackup(json), true);
    expect(currentReports().map((r) => r.date)).toEqual(['2026-11-30', '2026-11-25']);
  });
  it('別のファイルや壊れた内容を受け付けない', () => {
    expect(() => parseBackup('こわれた')).toThrow('JSON');
    expect(() => parseBackup('{"foo":1}')).toThrow('このアプリ');
    expect(() => parseBackup('{"app":"asken-report","version":9,"reports":[]}')).toThrow('新しい版');
    const p = parseBackup(JSON.stringify({ app: 'asken-report', version: 1, reports: [
      { id: 'x', date: '2026-99-99' },
      { id: 'y', date: '2026-01-01', meals: [{ type: 'lunch', photos: ['https://evil.example/a.png', 'photo:none'], items: 'x' }] },
    ] }));
    expect(p.skipped).toBe(1);
    expect(p.reports[0].meals[1].photos).toEqual(['photo:none']);
  });
});
