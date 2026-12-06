import { NavMenu } from '../components/Layout';
import { isSkippedMeal } from '../lib/meal';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MEAL_COLORS, MealTimeChart } from '../components/MealTimeChart';
import { clockLabel, mealTimeValues, spreadOf } from '../lib/mealTimes';
import { useSettings } from '../store/settings';
import { Photo } from '../components/Photo';
import { weekdayJa } from '../lib/date';
import { navigate } from '../lib/router';
import { useReports } from '../store/reports';
import { MEAL_LABELS, MEAL_ORDER, type MealType } from '../types/report';

const KEY = 'asken-report:photo-list';
const VIEW_KEY = 'asken-report:photo-list-view';
type Filter = 'all' | MealType;
type View = 'photo' | 'time' | 'kcal';

/**
 * 1か月分の食事を、朝食・昼食・夕食・間食ごとに見る。
 * 写真：「こんなものを食べています」を見せる / 時刻：食事の時刻がどれだけ動いているかを折れ線で見せる
 */
export function PhotoList() {
  const all = useReports();
  // 見本のレポートは入れない
  const reports = useMemo(() => all.filter((r) => r.meta.source !== 'sample').sort((a, b) => a.date.localeCompare(b.date)), [all]);
  const months = useMemo(() => [...new Set(reports.map((r) => r.date.slice(0, 7)))].sort(), [reports]);
  const [month, setMonth] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(() => (localStorage.getItem(KEY) as Filter | null) ?? 'all');
  const [view, setView] = useState<View>(() => {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'time' || v === 'kcal' ? v : 'photo';
  });
  const { dayBoundaryHour } = useSettings();
  const current = month && months.includes(month) ? month : (months[months.length - 1] ?? null);
  const at = current ? months.indexOf(current) : -1;

  const sections = useMemo(() => {
    const inMonth = reports.filter((r) => r.date.startsWith(current ?? '-'));
    // 写真と、食べていない日（記録はあるが食品も写真も無い）を日付順に並べる。記録の無い日は出さない
    return MEAL_ORDER.map((type) => {
      const tiles = inMonth.flatMap((r): { src: string | null; key: string; reportId: string; date: string; time: string | null }[] => {
        const meal = r.meals.find((m) => m.type === type);
        if (!meal || isSkippedMeal(meal)) return [{ src: null, key: `${r.id}:skip`, reportId: r.id, date: r.date, time: null }];
        // 時刻は朝食・昼食・夕食だけ出す（間食は出さない）
        const time = type === 'snack' || !meal.time ? null : `${Number(meal.time.slice(0, 2))}:${meal.time.slice(3, 5)}`;
        return meal.photos.map((src, i) => ({ src, key: `${r.id}:${i}:${src}`, reportId: r.id, date: r.date, time }));
      });
      return { type, tiles, photoCount: tiles.filter((t) => t.src).length, skipCount: tiles.filter((t) => !t.src).length };
    });
  }, [reports, current]);
  const shown = filter === 'all' ? sections : sections.filter((s) => s.type === filter);
  const total = sections.reduce((n, s) => n + s.tiles.length, 0);

  // 時刻のグラフ：その月の毎日を横に並べる
  const times = useMemo(() => {
    if (!current) return null;
    const [y, m] = current.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const days = Array.from({ length: last }, (_, i) => `${current}-${String(i + 1).padStart(2, '0')}`);
    const inMonth = new Map(reports.filter((r) => r.date.startsWith(current)).map((r) => [r.date, r]));
    const byDate = new Map([...inMonth].map(([d, r]) => [d, mealTimeValues(r, dayBoundaryHour)]));
    // 食事ごとのカロリー。食べていない食事は 0、記録の無い日は空ける
    const kcalOf = (d: string, type: MealType): number | null => {
      const r = inMonth.get(d);
      const meal = r?.meals.find((m) => m.type === type);
      if (!r) return null;
      if (!meal || isSkippedMeal(meal)) return 0;
      if (meal.totalKcal != null) return meal.totalKcal;
      const known = meal.items.filter((f) => f.kcal != null);
      return known.length ? known.reduce((a, f) => a + (f.kcal ?? 0), 0) : null;
    };
    return {
      days,
      series: MEAL_ORDER.map((type) => ({ type, values: days.map((d) => byDate.get(d)?.[type] ?? null) })),
      kcal: MEAL_ORDER.map((type) => ({ type, values: days.map((d) => kcalOf(d, type)) })),
    };
  }, [reports, current, dayBoundaryHour]);
  const baseSeries = times ? (view === 'kcal' ? times.kcal : times.series) : [];
  const timeSeries = filter === 'all' ? baseSeries : baseSeries.filter((s) => s.type === filter);
  const fmtVal = (v: number) => (view === 'kcal' ? `${Math.round(v).toLocaleString('ja-JP')}kcal` : clockLabel(v));
  const timeCount = timeSeries.reduce((n, s) => n + s.values.filter((v) => v != null).length, 0);
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const chartBox = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = chartBox.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, timeCount]);

  const switchView = (v: View) => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  const choose = (f: Filter) => {
    setFilter(f);
    localStorage.setItem(KEY, f);
  };

  return (
    <div className={`bg-gray-100 ${view !== 'photo' ? 'flex h-dvh flex-col' : 'min-h-dvh'}`}>
      <header className="safe-top sticky top-0 z-20 shrink-0 border-b border-gray-200 bg-white">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2">
          <h1 className="text-lg font-bold">{{ photo: '食事写真', time: '食事の時刻', kcal: '食事のカロリー' }[view]}</h1>
          <div className="flex rounded-lg border border-gray-300 p-0.5" role="group" aria-label="見かた">
            {(['photo', 'time', 'kcal'] as View[]).map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => switchView(v)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-sm ${view === v ? 'bg-brand-500 font-bold text-white' : 'text-gray-600'}`}
              >
                {{ photo: '写真', time: '時刻', kcal: 'カロリー' }[v]}
              </button>
            ))}
          </div>
          <div className="order-4 flex w-full items-center justify-center sm:order-none sm:mx-auto sm:w-auto">
            <button
              aria-label="前の月"
              disabled={at <= 0}
              onClick={() => {
                setMonth(months[at - 1]);
                setActiveDay(null);
              }}
              className="grid size-9 place-items-center rounded-full text-2xl text-brand-700 disabled:text-gray-300"
            >
              ‹
            </button>
            <span className="min-w-[7.5em] text-center font-bold">{current ? `${Number(current.slice(0, 4))}年${Number(current.slice(5))}月` : '—'}</span>
            <button
              aria-label="次の月"
              disabled={at < 0 || at >= months.length - 1}
              onClick={() => {
                setMonth(months[at + 1]);
                setActiveDay(null);
              }}
              className="grid size-9 place-items-center rounded-full text-2xl text-brand-700 disabled:text-gray-300"
            >
              ›
            </button>
          </div>
          <div className="order-last flex w-full rounded-lg border border-gray-300 p-0.5 sm:order-none sm:w-auto" role="group" aria-label="時間帯">
            {(['all', ...MEAL_ORDER] as Filter[]).map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => choose(f)}
                className={`flex-1 whitespace-nowrap rounded-md px-2 py-1 text-sm sm:px-3 ${filter === f ? 'bg-brand-500 font-bold text-white' : 'text-gray-600'}`}
              >
                {f === 'all' ? 'すべて' : MEAL_LABELS[f]}
              </button>
            ))}
          </div>
          {/* iPhone でも1段目の右端に置く */}
          <div className="order-3 ml-auto sm:order-none sm:ml-0">
            <NavMenu path="/photos" />
          </div>
        </div>
      </header>

      {view !== 'photo' ? (
        timeCount === 0 && view === 'kcal' ? (
          <p className="p-8 text-center text-gray-500">この月の食事の記録はまだありません。</p>
        ) : timeCount === 0 ? (
          <div className="grid justify-items-center gap-3 p-8 text-center">
            <p className="text-gray-500">この月は食事の時刻が入っていません。</p>
            {current && (
              <button onClick={() => navigate(`/mealtimes?month=${current}`)} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-bold text-white">
                時刻をまとめて入力
              </button>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-3 sm:p-4">
            {/* 食事ごとの、いちばん早い・遅い時刻と、その幅 */}
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {timeSeries.map((s) => {
                const vals = s.values.filter((v): v is number => v != null);
                const sp = spreadOf(vals);
                return (
                  <li key={s.type} className="flex items-center gap-1.5">
                    <i className="inline-block size-2.5 rounded-full" style={{ background: MEAL_COLORS[s.type] }} />
                    <b>{MEAL_LABELS[s.type]}</b>
                    {!sp ? (
                      <span className="text-gray-400">記録なし</span>
                    ) : view === 'kcal' ? (
                      <span className="text-gray-600">
                        平均 {Math.round(vals.reduce((a, v) => a + v, 0) / vals.length).toLocaleString('ja-JP')}kcal
                        <span className="ml-1">（{Math.round(sp.min).toLocaleString('ja-JP')}〜{Math.round(sp.max).toLocaleString('ja-JP')}）</span>
                      </span>
                    ) : (
                      <span className="text-gray-600">
                        {clockLabel(sp.min)}〜{clockLabel(sp.max)}
                        <span className="ml-1 font-bold text-gray-800">（幅 {Math.round(sp.span * 10) / 10}時間）</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className={`flex justify-end ${view === 'kcal' ? 'hidden' : ''}`}>
              <button onClick={() => navigate(`/mealtimes?month=${current}`)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700">
                時刻をまとめて入力
              </button>
            </div>
            <p className="min-h-5 text-sm text-gray-700">
              {activeDay != null && times
                ? `${Number(times.days[activeDay].slice(5, 7))}/${Number(times.days[activeDay].slice(8))}（${weekdayJa(times.days[activeDay])}）　` +
                  timeSeries.map((s) => `${MEAL_LABELS[s.type]} ${s.values[activeDay] != null ? fmtVal(s.values[activeDay]!) : '—'}`).join('　')
                : `グラフを押すと、その日の${view === 'kcal' ? 'カロリー' : '時刻'}が出ます。`}
            </p>
            <div ref={chartBox} className="min-h-[220px] flex-1 rounded-2xl border border-gray-200 bg-white p-2">
              {size.w > 0 && times && (
                <MealTimeChart mode={view === 'kcal' ? 'kcal' : 'time'} dayStart={dayBoundaryHour === 0 ? 4 : dayBoundaryHour} days={times.days} series={timeSeries} width={size.w - 16} height={Math.max(200, size.h - 16)} active={activeDay} onActive={setActiveDay} />
              )}
            </div>
          </div>
        )
      ) : total === 0 ? (
        <p className="p-8 text-center text-gray-500">{current ? 'この月の食事写真はまだありません。' : 'まだ記録がありません。'}</p>
      ) : (
        <div className="grid gap-4 p-3 sm:p-4">
          {shown.map((s) => (
            <section key={s.type}>
              <h2 className="mb-2 flex items-baseline gap-2 font-bold text-brand-700">
                {MEAL_LABELS[s.type]}
                <span className="text-sm font-normal text-gray-500">
                  {s.photoCount}枚{s.skipCount > 0 && `・食べていない日 ${s.skipCount}日`}
                </span>
              </h2>
              {s.tiles.length === 0 ? (
                <p className="text-sm text-gray-400">写真なし</p>
              ) : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
                  {s.tiles.map((p) => (
                    <li key={p.key}>
                      <button
                        onClick={() => navigate(`/report/${encodeURIComponent(p.reportId)}`)}
                        className="relative block w-full overflow-hidden rounded-xl bg-gray-200"
                        aria-label={`${Number(p.date.slice(5, 7))}月${Number(p.date.slice(8))}日の${MEAL_LABELS[s.type]}を開く`}
                      >
                        {p.src ? (
                          <Photo src={p.src} className="aspect-[4/3] w-full object-cover" />
                        ) : (
                          // 写真と同じ大きさで「食べていない」と分かるようにする
                          <span className="grid aspect-[4/3] w-full place-items-center border-2 border-dashed border-gray-300 bg-gray-50 text-base font-bold text-gray-400">
                            食べていない
                          </span>
                        )}
                        <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-bold text-white">
                          {Number(p.date.slice(5, 7))}/{Number(p.date.slice(8))}（{weekdayJa(p.date)}）{p.time && ` ${p.time}`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
