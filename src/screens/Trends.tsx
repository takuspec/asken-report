import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatValue, slotLabel, TrendChart } from '../components/TrendChart';
import { formatJaDate } from '../lib/date';
import { navigate } from '../lib/router';
import { gridFor, makeSlots, PERIODS, slotValues, trendItems, trendReports, type PeriodId, type Slot, type TrendItem } from '../lib/trends';
import { useReports } from '../store/reports';

const KEY = 'asken-report:trends';
const GAP = 10;
/** グラフがこれより低くなるときは、縮めずに縦スクロールにする */
const MIN_HEIGHT = 118;
/** 見出し（項目名と値）の高さ */
const HEAD = 46;

interface Saved {
  items: string[];
  period: PeriodId;
}
const DEFAULT: Saved = { items: ['weight', 'intake', 'steps'], period: '30' };

function loadSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return {
      items: Array.isArray(v.items) ? v.items.filter((x) => typeof x === 'string') : DEFAULT.items,
      period: PERIODS.find((p) => p.id === v.period)?.id ?? DEFAULT.period,
    };
  } catch {
    return DEFAULT;
  }
}

/** 推移：見る項目を選び、選んだ数に合わせて1画面に並べる */
export function Trends() {
  const all = useReports();
  const reports = useMemo(() => trendReports(all), [all]);
  const items = useMemo(() => trendItems(reports), [reports]);
  const [saved, setSaved] = useState(loadSaved);
  const [picking, setPicking] = useState(false);
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const update = (patch: Partial<Saved>) => {
    const next = { ...saved, ...patch };
    setSaved(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const { slots, weekly } = useMemo(() => makeSlots(reports, saved.period), [reports, saved.period]);
  const chosen = useMemo(() => items.filter((i) => saved.items.includes(i.id)), [items, saved.items]);
  const series = useMemo(
    () =>
      chosen.map((item) => ({
        item,
        values: slotValues(reports, slots, item.get),
        targets: item.target ? slotValues(reports, slots, item.target.get) : null,
      })),
    [chosen, reports, slots],
  );
  const showing = reports.length > 0 && chosen.length > 0 && !table;

  useLayoutEffect(() => {
    const el = area.current;
    if (!el || !showing) return;
    setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [showing]);

  const { cols, rows } = gridFor(chosen.length, size.w, size.h, GAP);
  const cw = Math.floor((size.w - GAP * (cols - 1)) / cols);
  const ch = Math.max(MIN_HEIGHT, Math.floor((size.h - GAP * (rows - 1)) / rows));
  // 最後の段に空きがあれば、その段のグラフを広げる
  const rest = chosen.length % cols;
  const lastRow = rest === 0 ? cols : rest;
  const lastW = Math.floor((size.w - GAP * (lastRow - 1)) / lastRow);
  const pick = active != null ? slots[active] : null;
  const dayReport = pick && pick.from === pick.to ? reports.find((r) => r.date === pick.from) : undefined;

  return (
    <div className="flex h-dvh flex-col bg-gray-100">
      <header className="safe-top shrink-0 border-b border-gray-200 bg-white">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2">
          <button onClick={() => navigate('/')} className="rounded-lg px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100">
            ‹<span className="hidden sm:inline"> ホーム</span>
          </button>
          <h1 className="mr-auto text-lg font-bold">推移</h1>
          <div className="order-last flex w-full rounded-lg border border-gray-300 p-0.5 sm:order-none sm:w-auto" role="group" aria-label="期間">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                aria-pressed={saved.period === p.id}
                onClick={() => {
                  setActive(null);
                  update({ period: p.id });
                }}
                className={`flex-1 whitespace-nowrap rounded-md px-2 py-1 text-sm sm:px-3 ${saved.period === p.id ? 'bg-brand-500 font-bold text-white' : 'text-gray-600'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button onClick={() => setTable((v) => !v)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700">
            {table ? 'グラフ' : '表'}
          </button>
          <button onClick={() => setPicking(true)} className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-bold text-white">
            項目（{chosen.length}）
          </button>
        </div>
      </header>

      {reports.length === 0 ? (
        <p className="p-8 text-center text-gray-500">まだ記録がありません。（サンプルのレポートは推移に含めません）</p>
      ) : chosen.length === 0 ? (
        <div className="grid justify-items-center gap-3 p-8 text-center text-gray-500">
          見る項目を選んでください。
          <button onClick={() => setPicking(true)} className="rounded-xl bg-brand-500 px-4 py-2 font-bold text-white">
            項目を選ぶ
          </button>
        </div>
      ) : (
        <>
          <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 px-3 pt-2 text-sm text-gray-600">
            {pick ? (
              <>
                <b className="text-gray-800">{pick.from === pick.to ? formatJaDate(pick.from) : `${slotLabel(pick)} の平均`}</b>
                {dayReport && (
                  <button className="text-brand-700 underline" onClick={() => navigate(`/report/${dayReport.id}`)}>
                    この日のレポート
                  </button>
                )}
                <button className="text-gray-500 underline" onClick={() => setActive(null)}>
                  選択を解除
                </button>
              </>
            ) : (
              <span>
                {formatJaDate(slots[0].from)}〜{formatJaDate(slots[slots.length - 1].to)}
                {weekly && '（1週間ごとの平均）'}
              </span>
            )}
          </div>
          {table ? (
            <TrendTable slots={slots} series={series} weekly={weekly} />
          ) : (
            <div className="safe-bottom min-h-0 flex-1 px-3 py-2">
              <div ref={area} className="h-full overflow-y-auto">
                {size.w > 0 && (
                  <div className="flex flex-wrap" style={{ gap: GAP }}>
                    {series.map(({ item, values, targets }, i) => (
                      <Tile key={item.id} item={item} slots={slots} values={values} targets={targets} width={i >= chosen.length - lastRow ? lastW : cw} height={ch} active={active} onActive={setActive} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {picking && <Picker items={items} selected={saved.items} onChange={(v) => update({ items: v })} onClose={() => setPicking(false)} />}
    </div>
  );
}

interface Series {
  item: TrendItem;
  values: (number | null)[];
  targets: (number | null)[] | null;
}

function Tile({
  item,
  slots,
  values,
  targets,
  width,
  height,
  active,
  onActive,
}: Series & { slots: Slot[]; width: number; height: number; active: number | null; onActive: (i: number | null) => void }) {
  const known = values.filter((v): v is number => v != null);
  const last = known[known.length - 1] ?? null;
  const value = active != null ? values[active] : last;
  const target = targets ? (active != null ? targets[active] : ([...targets].reverse().find((v) => v != null) ?? null)) : null;
  const f = (v: number | null) => formatValue(v, item.digits);

  let note = '';
  if (known.length > 1) {
    if (item.kind === 'bar') note = `平均 ${f(known.reduce((a, b) => a + b, 0) / known.length)}`;
    else {
      const d = known[known.length - 1] - known[0];
      note = `期間の変化 ${d > 0 ? '+' : d < 0 ? '−' : '±'}${f(Math.abs(d))}`;
    }
  }
  const r = item.range;
  const limit =
    targets && target != null
      ? `- - ${item.target?.label} ${f(target)}`
      : r && (r.min != null || r.max != null)
        ? `- - 適正 ${r.min != null ? f(r.min) : ''}${r.min != null && r.max != null ? '〜' : r.min != null ? '以上' : ''}${r.max != null ? f(r.max) + (r.min == null ? '以下' : '') : ''}`
        : '';

  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white" style={{ width, height }}>
      <div className="px-3 pt-1.5" style={{ height: HEAD }}>
        <div className="flex items-baseline gap-2 whitespace-nowrap">
          <h2 className="min-w-0 truncate text-sm font-bold text-brand-700">{item.label}</h2>
          <span className="ml-auto">
            <b className="text-base tabular-nums">{f(value)}</b>
            <span className="ml-0.5 text-xs text-gray-500">{item.unit}</span>
          </span>
        </div>
        <div className="flex gap-3 overflow-hidden whitespace-nowrap text-[11px] leading-4 text-gray-500">
          <span>{slots[0].from === slots[0].to ? (active != null ? '選んだ日' : '最新') : active != null ? '選んだ週' : '最新の週'}</span>
          <span>{note}</span>
          {width > 260 && <span className="truncate">{limit}</span>}
        </div>
      </div>
      {known.length === 0 ? (
        <p className="px-3 py-4 text-center text-sm text-gray-400">この期間の記録がありません</p>
      ) : (
        <TrendChart item={item} slots={slots} values={values} targets={targets} width={width - 2} height={height - HEAD - 2} active={active} onActive={onActive} />
      )}
    </section>
  );
}

function TrendTable({ slots, series, weekly }: { slots: Slot[]; series: Series[]; weekly: boolean }) {
  const rows = slots.map((s, i) => ({ s, i })).filter(({ i }) => series.some((x) => x.values[i] != null)).reverse();
  return (
    <div className="safe-bottom min-h-0 flex-1 overflow-auto px-3 py-2">
      <table className="w-full rounded-xl bg-white text-sm">
        <thead className="sticky top-0 bg-white text-xs text-gray-500">
          <tr>
            <th className="px-3 py-2 text-left">{weekly ? '週' : '日付'}</th>
            {series.map(({ item }) => (
              <th key={item.id} className="whitespace-nowrap px-3 py-2 text-right">
                {item.label}（{item.unit}）
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ s, i }) => (
            <tr key={s.to} className="border-t border-gray-100">
              <td className="whitespace-nowrap px-3 py-1.5">{weekly ? slotLabel(s) : formatJaDate(s.to)}</td>
              {series.map(({ item, values }) => (
                <td key={item.id} className="px-3 py-1.5 text-right tabular-nums">
                  {formatValue(values[i], item.digits)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-6 text-center text-gray-500">この期間の記録がありません</p>}
    </div>
  );
}

function Picker({
  items,
  selected,
  onChange,
  onClose,
}: {
  items: TrendItem[];
  selected: string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  const groups = [...new Set(items.map((i) => i.group))];
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-3" onClick={onClose} role="dialog" aria-modal aria-label="見る項目">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-2xl bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
          <h2 className="mr-auto font-bold text-brand-700">見る項目</h2>
          <button className="text-sm text-gray-500 underline" onClick={() => onChange([])}>
            すべて外す
          </button>
          <button className="rounded-lg bg-brand-500 px-4 py-1.5 text-sm font-bold text-white" onClick={onClose}>
            閉じる
          </button>
        </div>
        <div className="grid gap-3 overflow-y-auto p-4">
          {groups.map((g) => (
            <section key={g}>
              <h3 className="mb-1.5 text-xs font-bold text-gray-500">{g}</h3>
              <div className="flex flex-wrap gap-2">
                {items
                  .filter((i) => i.group === g)
                  .map((i) => {
                    const on = selected.includes(i.id);
                    return (
                      <button
                        key={i.id}
                        aria-pressed={on}
                        onClick={() => toggle(i.id)}
                        className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-brand-500 bg-brand-500 font-bold text-white' : 'border-gray-300 text-gray-700'}`}
                      >
                        {on ? '✓ ' : ''}
                        {i.label}
                      </button>
                    );
                  })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
