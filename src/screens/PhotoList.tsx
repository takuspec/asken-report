import { useMemo, useState } from 'react';
import { Photo } from '../components/Photo';
import { weekdayJa } from '../lib/date';
import { navigate } from '../lib/router';
import { useReports } from '../store/reports';
import { MEAL_LABELS, MEAL_ORDER, type MealType } from '../types/report';

const KEY = 'asken-report:photo-list';
type Filter = 'all' | MealType;

/** 1か月分の食事写真を、朝食・昼食・夕食・間食ごとに並べる（「こんなものを食べています」を見せる画面） */
export function PhotoList() {
  const all = useReports();
  // 見本のレポートは入れない
  const reports = useMemo(() => all.filter((r) => r.meta.source !== 'sample').sort((a, b) => a.date.localeCompare(b.date)), [all]);
  const months = useMemo(() => [...new Set(reports.map((r) => r.date.slice(0, 7)))].sort(), [reports]);
  const [month, setMonth] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(() => (localStorage.getItem(KEY) as Filter | null) ?? 'all');
  const current = month && months.includes(month) ? month : (months[months.length - 1] ?? null);
  const at = current ? months.indexOf(current) : -1;

  const sections = useMemo(() => {
    const inMonth = reports.filter((r) => r.date.startsWith(current ?? '-'));
    return MEAL_ORDER.map((type) => ({
      type,
      photos: inMonth.flatMap((r) =>
        (r.meals.find((m) => m.type === type)?.photos ?? []).map((src, i) => ({ src, key: `${r.id}:${i}:${src}`, reportId: r.id, date: r.date })),
      ),
    }));
  }, [reports, current]);
  const shown = filter === 'all' ? sections : sections.filter((s) => s.type === filter);
  const total = sections.reduce((n, s) => n + s.photos.length, 0);

  const choose = (f: Filter) => {
    setFilter(f);
    localStorage.setItem(KEY, f);
  };

  return (
    <div className="min-h-dvh bg-gray-100">
      <header className="safe-top sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2">
          <button onClick={() => navigate('/')} className="rounded-lg px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100">
            ‹<span className="hidden sm:inline"> ホーム</span>
          </button>
          <h1 className="text-lg font-bold">食事写真</h1>
          <div className="mx-auto flex items-center">
            <button
              aria-label="前の月"
              disabled={at <= 0}
              onClick={() => setMonth(months[at - 1])}
              className="grid size-9 place-items-center rounded-full text-2xl text-brand-700 disabled:text-gray-300"
            >
              ‹
            </button>
            <span className="min-w-[7.5em] text-center font-bold">{current ? `${Number(current.slice(0, 4))}年${Number(current.slice(5))}月` : '—'}</span>
            <button
              aria-label="次の月"
              disabled={at < 0 || at >= months.length - 1}
              onClick={() => setMonth(months[at + 1])}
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
        </div>
      </header>

      {total === 0 ? (
        <p className="p-8 text-center text-gray-500">{current ? 'この月の食事写真はまだありません。' : 'まだ記録がありません。'}</p>
      ) : (
        <div className="grid gap-4 p-3 sm:p-4">
          {shown.map((s) => (
            <section key={s.type}>
              <h2 className="mb-2 flex items-baseline gap-2 font-bold text-brand-700">
                {MEAL_LABELS[s.type]}
                <span className="text-sm font-normal text-gray-500">{s.photos.length}枚</span>
              </h2>
              {s.photos.length === 0 ? (
                <p className="text-sm text-gray-400">写真なし</p>
              ) : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
                  {s.photos.map((p) => (
                    <li key={p.key}>
                      <button
                        onClick={() => navigate(`/report/${encodeURIComponent(p.reportId)}`)}
                        className="relative block w-full overflow-hidden rounded-xl bg-gray-200"
                        aria-label={`${Number(p.date.slice(5, 7))}月${Number(p.date.slice(8))}日の${MEAL_LABELS[s.type]}を開く`}
                      >
                        <Photo src={p.src} className="aspect-[4/3] w-full object-cover" />
                        <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-bold text-white">
                          {Number(p.date.slice(5, 7))}/{Number(p.date.slice(8))}（{weekdayJa(p.date)}）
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
