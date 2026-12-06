import { isSkippedMeal } from '../lib/meal';
import { useMemo, useState } from 'react';
import { Button, Card } from '../components/Layout';
import { weekdayJa } from '../lib/date';
import { navigate } from '../lib/router';
import { storageErrorMessage } from '../store/db';
import { updateReport, useReports } from '../store/reports';
import { MEAL_LABELS, MEAL_ORDER, type DailyReport, type MealType } from '../types/report';

type Times = Partial<Record<MealType, string>>;

const timeOf = (r: DailyReport, t: MealType) => r.meals.find((m) => m.type === t)?.time ?? '';

/** 食事の時刻だけを、1か月分まとめて入力する。ほかの内容は変えない */
export function MealTimeEditor({ month: initial }: { month: string | null }) {
  const all = useReports();
  const reports = useMemo(() => all.filter((r) => r.meta.source !== 'sample').sort((a, b) => a.date.localeCompare(b.date)), [all]);
  const months = useMemo(() => [...new Set(reports.map((r) => r.date.slice(0, 7)))].sort(), [reports]);
  const [month, setMonth] = useState<string | null>(initial);
  const current = month && months.includes(month) ? month : (months[months.length - 1] ?? null);
  const at = current ? months.indexOf(current) : -1;
  const rows = reports.filter((r) => current && r.date.startsWith(current));

  /** 直した分だけを持つ（レポートの番号 → 食事 → 時刻） */
  const [edits, setEdits] = useState<Record<string, Times>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const value = (r: DailyReport, t: MealType) => edits[r.id]?.[t] ?? timeOf(r, t);
  const changed = Object.entries(edits).filter(([id, times]) => {
    const r = reports.find((x) => x.id === id);
    return r && MEAL_ORDER.some((t) => times[t] != null && times[t] !== timeOf(r, t));
  });

  const set = (id: string, t: MealType, v: string) => {
    setMessage(null);
    setEdits((e) => ({ ...e, [id]: { ...e[id], [t]: v } }));
  };

  const leave = (to: string) => {
    if (changed.length > 0 && !confirm('保存していない時刻があります。保存せずに移りますか？')) return;
    navigate(to);
  };
  const go = (m: string) => {
    if (changed.length > 0 && !confirm('保存していない時刻があります。保存せずに別の月へ移りますか？')) return;
    setEdits({});
    setMessage(null);
    setMonth(m);
  };

  const save = async () => {
    setSaving(true);
    try {
      for (const [id, times] of changed)
        await updateReport(id, (r) => ({
          ...r,
          meals: MEAL_ORDER.map((t) => {
            const m = r.meals.find((x) => x.type === t) ?? { type: t, time: null, totalKcal: null, items: [], photos: [] };
            const v = times[t];
            return v == null ? m : { ...m, time: v === '' ? null : v };
          }),
          meta: { ...r.meta, updatedAt: new Date().toISOString() },
        }));
      setMessage({ ok: true, text: `${changed.length}日分の時刻を保存しました。` });
      setEdits({});
    } catch (e) {
      console.error(e);
      setMessage({ ok: false, text: `${storageErrorMessage(e)} 入力した時刻はこの画面に残っています。` });
    }
    setSaving(false);
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => leave('/photos')}>‹ 戻る</Button>
        <h1 className="mr-auto text-lg font-bold">食事の時刻をまとめて入力</h1>
        <Button variant="primary" disabled={saving || changed.length === 0} onClick={() => void save()}>
          {saving ? '保存中…' : changed.length ? `保存（${changed.length}日分）` : '保存'}
        </Button>
      </div>
      {message && <p className={`text-sm ${message.ok ? 'text-brand-700' : 'text-red-700'}`}>{message.text}</p>}

      <Card
        title={
          <span className="flex items-center justify-center gap-1">
            <button aria-label="前の月" disabled={at <= 0} onClick={() => go(months[at - 1])} className="grid size-9 place-items-center rounded-full text-2xl disabled:text-gray-300">
              ‹
            </button>
            <span className="min-w-[7.5em] text-center">{current ? `${Number(current.slice(0, 4))}年${Number(current.slice(5))}月` : '—'}</span>
            <button
              aria-label="次の月"
              disabled={at < 0 || at >= months.length - 1}
              onClick={() => go(months[at + 1])}
              className="grid size-9 place-items-center rounded-full text-2xl disabled:text-gray-300"
            >
              ›
            </button>
          </span>
        }
      >
        {rows.length === 0 ? (
          <p className="text-sm text-gray-500">この月のレポートはありません。</p>
        ) : (
          <div className="grid gap-1 text-sm">
            {/* iPad では1日1行・4列、iPhone では日付の下に2列ずつ並べる */}
            <div className="hidden grid-cols-[5.5rem_repeat(4,minmax(0,1fr))] gap-1 text-center text-xs text-gray-500 sm:grid">
              <span className="text-left">日付</span>
              {MEAL_ORDER.map((t) => (
                <span key={t}>{MEAL_LABELS[t]}</span>
              ))}
            </div>
            {rows.map((r) => (
              <div key={r.id} className="grid grid-cols-2 items-center gap-1 border-t border-gray-100 pt-1.5 sm:grid-cols-[5.5rem_repeat(4,minmax(0,1fr))] sm:pt-1">
                <span className="col-span-2 whitespace-nowrap font-bold sm:col-span-1 sm:font-normal">
                  {Number(r.date.slice(5, 7))}/{Number(r.date.slice(8))}
                  <span className="text-xs font-normal text-gray-500">（{weekdayJa(r.date)}）</span>
                </span>
                {MEAL_ORDER.map((t) => {
                  const v = value(r, t);
                  const dirty = edits[r.id]?.[t] != null && edits[r.id]?.[t] !== timeOf(r, t);
                  const meal = r.meals.find((m) => m.type === t);
                  // 食べていない食事には時刻を入れない
                  if (!meal || isSkippedMeal(meal))
                    return (
                      <div key={t} className="flex min-w-0 items-center gap-1">
                        <span className="w-7 shrink-0 text-xs text-gray-500 sm:hidden">{MEAL_LABELS[t]}</span>
                        <span className="w-full rounded-lg border border-dashed border-gray-200 px-1 py-1.5 text-center text-xs text-gray-400">食べていない</span>
                      </div>
                    );
                  return (
                    <div key={t} className="flex min-w-0 items-center gap-1">
                      <span className="w-7 shrink-0 text-xs text-gray-500 sm:hidden">{MEAL_LABELS[t]}</span>
                      <input
                        type="time"
                        aria-label={`${r.date} ${MEAL_LABELS[t]}の時刻`}
                        value={v}
                        onChange={(e) => set(r.id, t, e.target.value)}
                        className={`w-full min-w-0 rounded-lg border px-1 py-1.5 text-base tabular-nums ${dirty ? 'border-brand-500 bg-brand-50' : 'border-gray-300 bg-white'}`}
                      />
                      {/* iPhone の時刻の入力は空にできないので、消すボタンを付ける */}
                      <button
                        aria-label={`${r.date} ${MEAL_LABELS[t]}の時刻を消す`}
                        disabled={!v}
                        onClick={() => set(r.id, t, '')}
                        className="grid size-7 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-gray-100 disabled:invisible"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500">直した欄は緑になります。× で時刻を消せます。食品も写真も無い食事は「食べていない」として、時刻は入れられません。食品・写真など、時刻のほかは変わりません。夜勤で日付をまたいだ時刻（0:42 など）はそのまま入れてください。</p>
      </Card>
    </div>
  );
}
