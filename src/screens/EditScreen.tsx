import { clearSkippedTimes } from '../lib/repair';
import { isSkippedMeal } from '../lib/meal';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { compress } from '../ai/images';
import { extractionToReport, isValidDate } from '../ai/convert';
import { formatUsd } from '../ai/pricing';
import { Button, Card } from '../components/Layout';
import { Photo } from '../components/Photo';
import { PfcPart } from '../report/parts';
import { PhotoTray, readTrayPhotos, type NewTrayPhoto, type TrayPhoto } from '../components/PhotoTray';
import { SourceImages } from '../components/SourceImages';
import { uid } from '../lib/binary';
import { formatJaDate, weekdayJa } from '../lib/date';
import { orientForMeal, resizeImage, rotateImage } from '../lib/image';
import { JUDGEMENT_LABELS, judgeNutrient } from '../lib/nutrition';
import { navigate } from '../lib/router';
import { validateReport } from '../lib/validate';
import { getByReport, storageErrorMessage, type ExtractionRec } from '../store/db';
import { getDraft, removeImages, setDraft, useImportState } from '../store/importDraft';
import { saveReport, useReports } from '../store/reports';
import { updateSettings, useSettings } from '../store/settings';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  type DailyReport,
  type Exercise,
  type FoodItem,
  type Judgement,
  type LimitType,
  type Meal,
  type MealType,
  type Nutrient,
} from '../types/report';

/**
 * データ編集画面：AI の抽出結果（または保存済みのレポート）を確認し、全項目を手で直せる。
 * id が 'draft' のときは解析直後の下書きを編集する。
 */
export function EditScreen({ id }: { id: string }) {
  const reports = useReports();
  const { draft, images } = useImportState();
  const source = id === 'draft' ? draft?.report : reports.find((r) => r.id === id);
  const [r, setLocal] = useState<DailyReport | null>(() => (source ? structuredClone(source) : null));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [extraction, setExtraction] = useState<ExtractionRec | null>(null);
  const [tray, setTray] = useState<TrayPhoto[]>([]);
  const settings = useSettings();
  // 写真の読み込み中に直した内容を消さないよう、常に最新の内容をもとに変える
  const latestRef = useRef(r);
  const closed = useRef(false);
  /** 自動で横にした写真 → 元の縦の写真 */
  const [turned, setTurned] = useState<Map<string, string>>(new Map());
  /** 取り込み画面で一緒に登録した食事写真を、解析のあとに一度だけ読み込む */
  const ingestFood = useRef<(() => void) | null>(null);
  const [foodProgress, setFoodProgress] = useState<string | null>(null);
  useEffect(() => {
    if (id === 'draft' && draft?.food?.length && !draft.foodAdded) ingestFood.current?.();
  }, [id, draft]);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  // 保存済みのレポートは、最後の AI 抽出結果も読んでおく
  useEffect(() => {
    if (id === 'draft') return;
    getByReport('extractions', id)
      .then((list) => setExtraction(list.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null))
      .catch(console.error);
  }, [id]);

  /** 下書きは修正のたびに端末にも残す（アプリを閉じても続きから直せる） */
  const setR = (next: DailyReport) => {
    if (closed.current) return;
    latestRef.current = next;
    setLocal(next);
    setDirty(true);
    const cur = getDraft();
    if (id === 'draft' && cur) setDraft({ ...cur, report: next }, 500);
  };

  const issues = useMemo(() => (r ? validateReport(r) : []), [r]);

  if (!r) {
    return (
      <Card>
        <p>編集する内容がありません。</p>
        <Button className="mt-3" onClick={() => navigate('/')}>
          ホームへ戻る
        </Button>
      </Card>
    );
  }

  const up = (patch: Partial<DailyReport>) => setR({ ...(latestRef.current ?? r), ...patch });
  const allMeals = (x: DailyReport): Meal[] =>
    MEAL_ORDER.map((t) => x.meals.find((m) => m.type === t) ?? { type: t, time: null, totalKcal: null, items: [], photos: [] });
  const meals = allMeals(r);
  const mapMeals = (fn: (m: Meal) => Meal) => up({ meals: allMeals(latestRef.current ?? r).map(fn) });
  const setMeal = (t: MealType, fn: (m: Meal) => Meal) => mapMeals((m) => (m.type === t ? fn(m) : m));
  const moveItem = (from: MealType, item: FoodItem, to: MealType) =>
    mapMeals((m) => (m.type === from ? { ...m, items: m.items.filter((x) => x.id !== item.id) } : m.type === to ? { ...m, items: [...m.items, item] } : m));
  const photoError = () => alert('写真を処理できませんでした。');
  /** 食事に合わせて写真の向きをそろえる */
  const orient = async (src: string, to: MealType | null): Promise<string> => {
    const original = turned.get(src);
    if (to === 'snack') return original ?? src;
    if (to === null || original) return src;
    const next = await orientForMeal(src, to, settings.photoTurn);
    if (next !== src) setTurned((t) => new Map(t).set(next, src));
    return next;
  };
  const renameInTray = (from: string, to: string) => setTray((t) => t.map((p) => (p.src === from ? { ...p, src: to } : p)));
  /** 写真を指定した食事に付ける（ほかの食事からは外す）。null ならどこにも付けない */
  const placePhoto = async (src: string, to: MealType | null) => {
    try {
      const next = await orient(src, to);
      mapMeals((m) => {
        const photos = m.photos.filter((p) => p !== src && p !== next);
        return { ...m, photos: m.type === to ? [...photos, next] : photos };
      });
      renameInTray(src, next);
    } catch {
      photoError();
    }
  };
  /** 写真を同じ場所のまま差し替える */
  const replacePhoto = (from: string, to: string) => {
    mapMeals((m) => ({ ...m, photos: m.photos.map((p) => (p === from ? to : p)) }));
    renameInTray(from, to);
  };
  const rotatePhoto = async (src: string) => {
    try {
      replacePhoto(src, await rotateImage(src, 'cw'));
    } catch {
      photoError();
    }
  };
  /** 自動で横にした写真を全部逆向きにし、次からもその向きにする */
  const flipTurned = async () => {
    const turn = settings.photoTurn === 'cw' ? 'ccw' : 'cw';
    updateSettings({ photoTurn: turn });
    try {
      const next = new Map<string, string>();
      for (const [src, original] of turned) {
        const flipped = await rotateImage(original, turn);
        replacePhoto(src, flipped);
        next.set(flipped, original);
      }
      setTurned(next);
    } catch {
      photoError();
    }
  };
  const addTray = async (list: NewTrayPhoto[]) => {
    if (list.length === 0) return;
    const done: typeof list = [];
    for (const p of list) done.push({ ...p, src: await orient(p.src, p.meal).catch(() => p.src) });
    setTray((t) => [...t, ...done.map(({ base, src, note }) => ({ base, src, note }))]);
    mapMeals((m) => ({ ...m, photos: [...m.photos, ...done.filter((p) => p.meal === m.type).map((p) => p.src)] }));
  };
  ingestFood.current = () => {
    const d = getDraft();
    if (!d?.food?.length || d.foodAdded) return;
    setDraft({ ...d, foodAdded: true });
    const files = images.filter((im) => d.food!.includes(im.id)).map((im) => im.file);
    const cur = latestRef.current ?? r;
    const known = [...tray.map((p) => p.base), ...cur.meals.flatMap((m) => m.photos)];
    void readTrayPhotos(files, { date: cur.date, meals: allMeals(cur), boundary: settings.dayBoundaryHour, known }, setFoodProgress)
      .then(({ fresh }) => addTray(fresh))
      .catch(photoError)
      .finally(() => setFoodProgress(null));
  };
  const addPhotosTo = async (type: MealType, files: File[]) => {
    try {
      const urls: string[] = [];
      for (const f of files) urls.push(await orient(await resizeImage(f), type));
      setMeal(type, (m) => ({ ...m, photos: [...m.photos, ...urls] }));
    } catch {
      alert('写真を読み込めませんでした。');
    }
  };
  const canFlip = [...turned.keys()].some((src) => meals.some((m) => m.photos.includes(src)));

  const save = async () => {
    if (saving) return;
    setSaveError(null);
    if (!isValidDate(r.date)) {
      setSaveError('記録日を入力してください。');
      return;
    }
    const unplaced = tray.filter((p) => !meals.some((m) => m.photos.includes(p.src))).length;
    if (unplaced > 0 && !confirm(`食事を選んでいない写真が${unplaced}枚あります。この写真は保存されません。このまま保存しますか？`)) return;
    const sameDay = reports.find((x) => x.date === r.date && x.id !== r.id);
    // 食べていない食事（食品も写真も無い）の時刻は残さない
    let toSave = clearSkippedTimes(r) ?? r;
    if (sameDay) {
      if (!confirm(`${formatJaDate(r.date)}のレポートは既にあります。この内容で置き換えますか？（食事写真と、空欄にした睡眠・体調・メモは残します）`)) return;
      // 同じ日付のレポートを更新する（id を引き継ぐ）。
      // 新しい内容に無い食事写真・睡眠・体調・メモは、既存のレポートのものを残す
      const keep = <T,>(a: T | null, b: T | null) => (a == null || a === '' ? b : a);
      toSave = {
        ...toSave,
        id: sameDay.id,
        meals: toSave.meals.map((m) => {
          const old = sameDay.meals.find((x) => x.type === m.type);
          return old ? { ...m, photos: [...new Set([...old.photos, ...m.photos])] } : m;
        }),
        notes: {
          sleep: keep(r.notes.sleep, sameDay.notes.sleep),
          condition: keep(r.notes.condition, sameDay.notes.condition),
          freeText: keep(r.notes.freeText, sameDay.notes.freeText),
          advice: keep(r.notes.advice, sameDay.notes.advice),
        },
        meta: { ...r.meta, createdAt: sameDay.meta.createdAt },
      };
    }
    setSaving(true);
    try {
      const d = id === 'draft' ? draft : null;
      const used = d ? images.filter((im) => d.hashes.includes(im.hash)) : [];
      const originals = await Promise.all(
        used.map(async (im) => {
          const blob = await compress(im.file).then((c) => c.blob, () => im.file);
          return { hash: im.hash, name: im.name, type: blob.type, data: await blob.arrayBuffer() };
        }),
      );
      await saveReport(
        { ...toSave, meta: { ...toSave.meta, source: d?.demo ? 'sample' : toSave.meta.source === 'sample' && !d ? 'manual' : toSave.meta.source } },
        {
          // 保存済みのレポートの日付を別のレポートのある日に変えたときは、1つにまとめる
          replaces: !d && sameDay ? r.id : undefined,
          originals,
          extraction: d
            ? { at: d.analyzedAt, model: d.model, demo: d.demo, hashes: d.hashes, warnings: d.warnings, extraction: d.extraction }
            : undefined,
        },
      );
      if (d) {
        setDraft(null);
        removeImages([...used.map((im) => im.id), ...(d.food ?? [])]);
      }
      navigate(`/report/${toSave.id}`);
    } catch (e) {
      console.error(e);
      setSaveError(`${storageErrorMessage(e)} 内容はこの画面に残っています。`);
      setSaving(false);
    }
  };

  const latest = id === 'draft' ? draft?.extraction : extraction?.extraction;
  const revert = () => {
    if (!latest || !confirm('手で直した内容を取り消して、AIが読み取った内容に戻しますか？（食事写真・睡眠・体調・メモは残します）')) return;
    setR(extractionToReport(latest, r.date, r));
  };
  const discard = () => {
    if (!confirm('この下書きを捨てますか？（登録した画像は残ります）')) return;
    setDraft(null);
    navigate('/import');
  };
  const back = () => {
    if (id !== 'draft' && dirty && !confirm('保存していない修正があります。保存せずに戻りますか？')) return;
    history.back();
  };

  const fromAi = id === 'draft' && draft;
  const runCost = fromAi ? draft.usage.reduce((a, u) => a + (u.costUsd ?? 0), 0) : 0;
  const runTokens = fromAi ? draft.usage.reduce((a, u) => a + u.usage.input_tokens + u.usage.output_tokens, 0) : 0;
  const missingKeys = (Object.entries(r.summary) as [string, number | null][]).filter(([, v]) => v == null).length;

  return (
    <div className="grid grid-cols-1 gap-4 pb-24">
      <div className="z-10 sm:sticky sm:top-14 -mx-4 flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-100/95 px-4 py-2 backdrop-blur">
        <Button onClick={back}>‹ 戻る</Button>
        <h1 className="mr-auto font-bold">内容の確認・修正</h1>
        {latest && <Button onClick={revert}>AIの読み取りに戻す</Button>}
        {id === 'draft' && <Button onClick={discard}>下書きを捨てる</Button>}
        <Button variant="primary" disabled={saving} onClick={() => void save()}>
          {saving ? '保存中…' : '保存してレポートを見る'}
        </Button>
      </div>

      {fromAi && (
        <p className="text-sm text-gray-600">
          {draft.cached
            ? `同じ画像の以前の解析結果を使いました（APIは使っていません）。${draft.demo ? '（デモ接続）' : ''}`
            : draft.demo
              ? 'デモ接続の解析結果です（APIは使っていません）。'
              : `解析に使ったトークン：${runTokens.toLocaleString()}（推定 ${formatUsd(runCost)}）`}
          {' '}AIの読み取りには誤りがあることがあります。画像と見比べて確認してください。
        </p>
      )}

      {(draft?.warnings.length || issues.length > 0 || r.reviewNotes.length > 0) && (
        <div className="grid gap-1.5">
          {fromAi && draft.warnings.map((w) => <Notice key={w} kind="warning">{w}</Notice>)}
          {issues
            .filter((i) => i.level === 'warning')
            .map((i) => (
              <Notice key={i.message} kind="warning">
                {i.message}
              </Notice>
            ))}
          {r.reviewNotes.map((n, i) => (
            <Notice key={i} kind="review">
              <span className="flex items-start gap-2">
                <span className="flex-1">要確認：{n}</span>
                <button className="text-xs underline" onClick={() => up({ reviewNotes: r.reviewNotes.filter((_, k) => k !== i) })}>
                  確認した
                </button>
              </span>
            </Notice>
          ))}
        </div>
      )}

      <SourceImages reportId={id === 'draft' ? null : id} pending={id === 'draft' && draft ? images.filter((im) => draft.hashes.includes(im.hash)) : []} />

      <Card title="基本情報">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="記録日" wide>
            <div className="flex items-center gap-2">
              <input type="date" value={r.date} onChange={(e) => up({ date: e.target.value })} className={inputCls(!r.date)} />
              {r.date && <span className="text-sm text-gray-500">（{weekdayJa(r.date)}）</span>}
            </div>
          </Field>
          <NumField label="摂取カロリー（kcal）" value={r.summary.intakeKcal} onChange={(v) => up({ summary: { ...r.summary, intakeKcal: v } })} />
          <NumField label="目標カロリー（kcal）" value={r.summary.targetKcal} onChange={(v) => up({ summary: { ...r.summary, targetKcal: v } })} />
          <NumField label="消費カロリー（kcal）" value={r.summary.burnedKcal} onChange={(v) => up({ summary: { ...r.summary, burnedKcal: v } })} />
          <NumField label="体重（kg）" value={r.summary.weightKg} step="0.1" onChange={(v) => up({ summary: { ...r.summary, weightKg: v } })} />
          <NumField label="歩数" value={r.summary.steps} onChange={(v) => up({ summary: { ...r.summary, steps: v } })} />
        </div>
        {missingKeys > 0 && <p className="mt-2 text-xs text-amber-700">黄色の枠は画像から取得できなかった項目です（空欄のままでも保存できます）。</p>}
        <p className="mt-1 text-xs text-gray-500">記録日はあすけんの表示を優先しています。夜勤などで変えたい場合はここで直してください。</p>
      </Card>

      {foodProgress && <Notice kind="review">一緒に登録した食事写真を読み込んでいます。{foodProgress.replace('写真を読み込んでいます', '')}</Notice>}
      <PhotoTray
        photos={tray}
        meals={meals}
        date={r.date}
        boundary={settings.dayBoundaryHour}
        onAdd={addTray}
        onPlace={(src, to) => void placePhoto(src, to)}
        onRotate={(src) => void rotatePhoto(src)}
        onFlip={canFlip ? () => void flipTurned() : undefined}
        onRemove={(src) => {
          void placePhoto(src, null);
          setTray((t) => t.filter((p) => p.src !== src));
        }}
      />

      {meals.map((m) => (
        <MealEditor
          key={m.type}
          onMovePhoto={(src, to) => void placePhoto(src, to)}
          onRotatePhoto={(src) => void rotatePhoto(src)}
          onAddPhotos={(files) => void addPhotosTo(m.type, files)}
          meal={m}
          onChange={(fn) => setMeal(m.type, fn)}
          onMove={(item, to) => moveItem(m.type, item, to)}
        />
      ))}

      <NutrientEditor nutrients={r.nutrients} onChange={(nutrients) => up({ nutrients })} />

      <ExerciseEditor list={r.exercises} onChange={(exercises) => up({ exercises })} />

      <Card title="睡眠・体調・メモ">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="睡眠時間">
            <input
              value={r.notes.sleep ?? ''}
              placeholder="例：6時間30分"
              onChange={(e) => up({ notes: { ...r.notes, sleep: e.target.value || null } })}
              className={inputCls(false)}
            />
          </Field>
          <Field label="体調">
            <input
              value={r.notes.condition ?? ''}
              onChange={(e) => up({ notes: { ...r.notes, condition: e.target.value || null } })}
              className={inputCls(false)}
            />
          </Field>
          <Field label="メモ" wide>
            <textarea
              rows={3}
              value={r.notes.freeText ?? ''}
              onChange={(e) => up({ notes: { ...r.notes, freeText: e.target.value || null } })}
              className={inputCls(false)}
            />
          </Field>
          <Field label="あすけんのアドバイス" wide>
            <textarea
              rows={3}
              value={r.notes.advice ?? ''}
              onChange={(e) => up({ notes: { ...r.notes, advice: e.target.value || null } })}
              className={inputCls(false)}
            />
          </Field>
        </div>
      </Card>

      {saveError && <Notice kind="warning">{saveError}</Notice>}
      <div className="flex justify-end">
        <Button variant="primary" disabled={saving} onClick={() => void save()}>
          {saving ? '保存中…' : '保存してレポートを見る'}
        </Button>
      </div>
    </div>
  );
}

/* ---------- 食事 ---------- */

function MealEditor({
  meal,
  onChange,
  onMove,
  onMovePhoto,
  onRotatePhoto,
  onAddPhotos,
}: {
  meal: Meal;
  onChange: (fn: (m: Meal) => Meal) => void;
  onMove: (item: FoodItem, to: MealType) => void;
  onMovePhoto: (src: string, to: MealType) => void;
  onRotatePhoto: (src: string) => void;
  onAddPhotos: (files: File[]) => void;
}) {
  const sum = meal.items.reduce((a, f) => a + (f.kcal ?? 0), 0);
  const allKnown = meal.items.length > 0 && meal.items.every((f) => f.kcal != null);
  const setItem = (id: string, patch: Partial<FoodItem>) =>
    onChange((m) => ({ ...m, items: m.items.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));

  return (
    <Card title={MEAL_LABELS[meal.type]}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="時刻">
          {isSkippedMeal(meal) ? (
            <span className="block rounded-lg border border-dashed border-gray-200 px-2 py-2 text-sm text-gray-400">食べていない（食品か写真を入れると時刻を入れられます）</span>
          ) : (
            <div className="flex items-center gap-1">
              <input type="time" value={meal.time ?? ''} onChange={(e) => onChange((m) => ({ ...m, time: e.target.value || null }))} className={inputCls(false)} />
              <button
                aria-label="時刻を消す"
                disabled={!meal.time}
                onClick={() => onChange((m) => ({ ...m, time: null }))}
                className="grid size-8 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-gray-100 disabled:invisible"
              >
                ×
              </button>
            </div>
          )}
        </Field>
        <NumField label="食事全体（kcal）" value={meal.totalKcal} onChange={(v) => onChange((m) => ({ ...m, totalKcal: v }))} missingOk={meal.items.length === 0} />
        <div className="col-span-2 self-end text-sm text-gray-500">
          {allKnown && `食品の合計：${sum.toLocaleString()} kcal`}
          {allKnown && meal.totalKcal != null && Math.abs(sum - meal.totalKcal) > 5 && <span className="ml-2 text-amber-700">（食事全体の値と一致しません）</span>}
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              <th className="py-1 font-normal">食品名</th>
              <th className="font-normal">摂取量</th>
              <th className="w-24 font-normal">kcal</th>
              <th className="w-28 font-normal">区分</th>
              <th className="w-14 font-normal">要確認</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {meal.items.map((f) => (
              <tr key={f.id} className="border-t border-gray-100">
                <td className="py-1 pr-2">
                  <input value={f.name} onChange={(e) => setItem(f.id, { name: e.target.value })} className={inputCls(!f.name)} />
                </td>
                <td className="pr-2">
                  <input value={f.amount ?? ''} onChange={(e) => setItem(f.id, { amount: e.target.value || null })} className={inputCls(false)} />
                </td>
                <td className="pr-2">
                  <NumInput value={f.kcal} onChange={(v) => setItem(f.id, { kcal: v })} />
                </td>
                <td className="pr-2">
                  <select value={meal.type} onChange={(e) => onMove(f, e.target.value as MealType)} className={inputCls(false)}>
                    {MEAL_ORDER.map((t) => (
                      <option key={t} value={t}>
                        {MEAL_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="text-center">
                  <input type="checkbox" checked={!!f.needsReview} onChange={(e) => setItem(f.id, { needsReview: e.target.checked || undefined })} className="size-5 accent-amber-500" />
                </td>
                <td className="text-right">
                  <RemoveButton onClick={() => onChange((m) => ({ ...m, items: m.items.filter((x) => x.id !== f.id) }))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button className="mt-2" onClick={() => onChange((m) => ({ ...m, items: [...m.items, { id: uid(), name: '', amount: null, kcal: null }] }))}>
        ＋ 食品を追加
      </Button>

      <div className="mt-4">
        <div className="mb-1.5 text-xs text-gray-500">食事写真（任意）</div>
        <div className="flex flex-wrap gap-2">
          {meal.photos.map((p, i) => (
            <div key={p} className="relative grid gap-1">
              <Photo src={p} className="h-24 w-32 rounded-lg bg-gray-100 object-contain" />
              <button
                aria-label="写真を回す"
                onClick={() => onRotatePhoto(p)}
                className="absolute left-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-sm text-white"
              >
                ↻
              </button>
              <select
                aria-label="写真を別の食事に移す"
                value={meal.type}
                onChange={(e) => onMovePhoto(p, e.target.value as MealType)}
                className="w-32 rounded-lg border border-gray-300 bg-white px-1 py-1 text-base"
              >
                {MEAL_ORDER.map((t) => (
                  <option key={t} value={t}>
                    {MEAL_LABELS[t]}
                  </option>
                ))}
              </select>
              <button
                aria-label="写真を外す"
                onClick={() => onChange((m) => ({ ...m, photos: m.photos.filter((_, k) => k !== i) }))}
                className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-sm text-white"
              >
                ×
              </button>
            </div>
          ))}
          <label className="grid h-24 w-32 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-gray-300 text-sm text-gray-500 hover:bg-gray-50">
            ＋ 写真
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length) onAddPhotos(files);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
    </Card>
  );
}

/* ---------- 栄養素 ---------- */

const LIMIT_LABELS: Record<LimitType, string> = { range: '範囲', upper: '上限のみ', lower: '下限のみ' };

function NutrientEditor({ nutrients, onChange }: { nutrients: Nutrient[]; onChange: (n: Nutrient[]) => void }) {
  const set = (key: string, patch: Partial<Nutrient>) => onChange(nutrients.map((n) => (n.key === key ? { ...n, ...patch } : n)));
  return (
    <Card title="栄養素">
      {/* たんぱく質・脂質・炭水化物の量から計算する。入力に合わせてその場で変わる */}
      <div className="mb-3 grid max-w-xl gap-1">
        <PfcPart nutrients={nutrients} />
        <p className="text-xs text-gray-500">下の表のたんぱく質・脂質・炭水化物の摂取量から計算しています。3つとも入っていると表示されます。</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              <th className="py-1 font-normal">栄養素</th>
              <th className="w-24 font-normal">摂取量</th>
              <th className="w-16 font-normal">単位</th>
              <th className="w-20 font-normal">基準値</th>
              <th className="w-20 font-normal">下限</th>
              <th className="w-20 font-normal">上限</th>
              <th className="w-24 font-normal">基準の種類</th>
              <th className="w-28 font-normal">判定</th>
              <th className="w-12 font-normal">要確認</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {nutrients.map((n) => (
              <tr key={n.key} className="border-t border-gray-100">
                <td className="py-1 pr-2">
                  <input value={n.name} onChange={(e) => set(n.key, { name: e.target.value })} className={inputCls(!n.name)} />
                </td>
                <td className="pr-2">
                  <NumInput value={n.amount} step="0.01" onChange={(v) => set(n.key, { amount: v })} />
                </td>
                <td className="pr-2">
                  <input value={n.unit} onChange={(e) => set(n.key, { unit: e.target.value })} className={inputCls(false)} />
                </td>
                <td className="pr-2">
                  <NumInput value={n.reference} step="0.01" onChange={(v) => set(n.key, { reference: v })} missingOk />
                </td>
                <td className="pr-2">
                  <NumInput value={n.rangeMin} step="0.01" onChange={(v) => set(n.key, { rangeMin: v })} missingOk />
                </td>
                <td className="pr-2">
                  <NumInput value={n.rangeMax} step="0.01" onChange={(v) => set(n.key, { rangeMax: v })} missingOk />
                </td>
                <td className="pr-2">
                  <select value={n.limitType} onChange={(e) => set(n.key, { limitType: e.target.value as LimitType })} className={inputCls(false)}>
                    {(Object.keys(LIMIT_LABELS) as LimitType[]).map((k) => (
                      <option key={k} value={k}>
                        {LIMIT_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="pr-2">
                  <select
                    value={n.sourceJudgement ?? ''}
                    onChange={(e) => set(n.key, { sourceJudgement: (e.target.value || null) as Judgement | null })}
                    className={inputCls(false)}
                  >
                    <option value="">自動（{JUDGEMENT_LABELS[judgeNutrient({ ...n, sourceJudgement: null })]}）</option>
                    <option value="deficient">不足</option>
                    <option value="adequate">適正</option>
                    <option value="excess">過剰</option>
                  </select>
                </td>
                <td className="text-center">
                  <input type="checkbox" checked={!!n.needsReview} onChange={(e) => set(n.key, { needsReview: e.target.checked || undefined })} className="size-5 accent-amber-500" />
                </td>
                <td className="text-right">
                  <RemoveButton onClick={() => onChange(nutrients.filter((x) => x.key !== n.key))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        className="mt-2"
        onClick={() =>
          onChange([
            ...nutrients,
            { key: `other:${uid()}`, name: '', amount: null, unit: '', reference: null, rangeMin: null, rangeMax: null, limitType: 'range', sourceJudgement: null },
          ])
        }
      >
        ＋ 栄養素を追加
      </Button>
      <p className="mt-2 text-xs text-gray-500">
        判定は、画像に表示があればその判定を使います。「自動」は基準の種類と下限・上限から計算します（食塩など「上限のみ」は少なくても不足にしません）。
      </p>
    </Card>
  );
}

/* ---------- 運動 ---------- */

function ExerciseEditor({ list, onChange }: { list: Exercise[]; onChange: (l: Exercise[]) => void }) {
  const set = (id: string, patch: Partial<Exercise>) => onChange(list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <Card title="運動">
      {list.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              <th className="py-1 font-normal">内容</th>
              <th className="w-24 font-normal">分</th>
              <th className="w-24 font-normal">kcal</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id} className="border-t border-gray-100">
                <td className="py-1 pr-2">
                  <input value={x.name} onChange={(e) => set(x.id, { name: e.target.value })} className={inputCls(!x.name)} />
                </td>
                <td className="pr-2">
                  <NumInput value={x.minutes} onChange={(v) => set(x.id, { minutes: v })} missingOk />
                </td>
                <td className="pr-2">
                  <NumInput value={x.kcal} onChange={(v) => set(x.id, { kcal: v })} missingOk />
                </td>
                <td className="text-right">
                  <RemoveButton onClick={() => onChange(list.filter((y) => y.id !== x.id))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Button className="mt-2" onClick={() => onChange([...list, { id: uid(), name: '', minutes: null, kcal: null }])}>
        ＋ 運動を追加
      </Button>
    </Card>
  );
}

/* ---------- 部品 ---------- */

/** 16px 以上にして iPhone の自動拡大を防ぐ */
const inputCls = (missing: boolean) =>
  `w-full rounded-lg border px-2 py-1.5 text-base ${missing ? 'border-amber-400 bg-amber-50' : 'border-gray-300 bg-white'}`;

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`grid gap-1 text-xs text-gray-500 ${wide ? 'col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  );
}

function NumInput({
  value,
  onChange,
  step = 'any',
  missingOk = false,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step?: string;
  missingOk?: boolean;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setText(value == null ? '' : String(value));
  }
  return (
    <input
      inputMode="decimal"
      step={step}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/,/g, '');
        setText(t);
        const n = t.trim() === '' ? null : Number(t);
        if (n == null || Number.isFinite(n)) {
          setPrev(n);
          onChange(n);
        }
      }}
      className={inputCls(!missingOk && value == null)}
    />
  );
}

function NumField({
  label,
  value,
  onChange,
  step,
  missingOk,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  step?: string;
  missingOk?: boolean;
}) {
  return (
    <Field label={label}>
      <NumInput value={value} onChange={onChange} step={step} missingOk={missingOk} />
    </Field>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button aria-label="削除" title="削除" onClick={onClick} className="grid size-8 place-items-center rounded-lg text-lg text-gray-400 hover:bg-red-50 hover:text-red-600">
      ×
    </button>
  );
}

function Notice({ kind, children }: { kind: 'warning' | 'review'; children: ReactNode }) {
  const cls = kind === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-gray-200 bg-white text-gray-700';
  return <div className={`rounded-xl border px-4 py-2.5 text-sm ${cls}`}>{children}</div>;
}
