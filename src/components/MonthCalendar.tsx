import { useState } from 'react';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** レポートのある日に印を付ける月カレンダー */
export function MonthCalendar({
  reportDates,
  onSelect,
  initial,
}: {
  reportDates: string[];
  onSelect: (date: string) => void;
  initial?: string;
}) {
  const start = initial ?? reportDates.slice().sort().at(-1) ?? new Date().toISOString().slice(0, 10);
  const [ym, setYm] = useState(() => ({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 }));
  const has = new Set(reportDates);

  const first = new Date(ym.y, ym.m, 1).getDay();
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const move = (d: number) => setYm(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button className="rounded-lg px-2 py-1 hover:bg-gray-100" onClick={() => move(-1)} aria-label="前の月">
          ‹
        </button>
        <span className="font-bold">
          {ym.y}年{ym.m + 1}月
        </span>
        <button className="rounded-lg px-2 py-1 hover:bg-gray-100" onClick={() => move(1)} aria-label="次の月">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-sm">
        {WEEK.map((w, i) => (
          <div key={w} className={`text-xs ${i === 0 ? 'text-red-500' : i === 6 ? 'text-blue-500' : 'text-gray-500'}`}>
            {w}
          </div>
        ))}
        {cells.map((d, i) => {
          if (d == null) return <div key={`e${i}`} />;
          const date = `${ym.y}-${p2(ym.m + 1)}-${p2(d)}`;
          const on = has.has(date);
          return (
            <button
              key={date}
              disabled={!on}
              onClick={() => onSelect(date)}
              className={`aspect-square rounded-lg ${
                on ? 'bg-brand-500 font-bold text-white hover:bg-brand-600' : 'text-gray-600 disabled:cursor-default'
              }`}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}
