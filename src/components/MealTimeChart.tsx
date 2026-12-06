import type { PointerEvent } from 'react';
import { clockLabel } from '../lib/mealTimes';
import { MEAL_LABELS, type MealType } from '../types/report';

export const MEAL_COLORS: Record<MealType, string> = {
  breakfast: '#e08a1e',
  lunch: '#2f9e5a',
  dinner: '#3b6fd8',
  snack: '#a04fc4',
};
const GRID = '#e8ecea';
const MUTED = '#5f6b64';

/** 食事の時刻の推移。横が日付、縦が時刻（上が早い）。食事ごとに折れ線で描く */
export function MealTimeChart({
  days,
  series,
  width,
  height,
  active,
  onActive,
}: {
  days: string[];
  series: { type: MealType; values: (number | null)[] }[];
  width: number;
  height: number;
  active: number | null;
  onActive: (i: number | null) => void;
}) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  // 3時間ごとの目盛り。記録が無ければ 6時〜翌0時
  const lo = all.length ? Math.floor(Math.min(...all) / 3) * 3 : 6;
  const hi = all.length ? Math.max(lo + 6, Math.ceil(Math.max(...all) / 3) * 3) : 24;
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += 3) ticks.push(t);

  const left = 52;
  const right = 10;
  const top = 10;
  const bottom = 24;
  const w = Math.max(10, width - left - right);
  const h = Math.max(10, height - top - bottom);
  const band = w / Math.max(1, days.length);
  const x = (i: number) => left + band * (i + 0.5);
  const y = (v: number) => top + ((v - lo) / (hi - lo)) * h;
  const labelEvery = band < 14 ? 7 : band < 26 ? 3 : 1;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - box.left - left) / band);
    onActive(i >= 0 && i < days.length ? i : null);
  };

  return (
    <svg width={width} height={height} className="block touch-pan-y select-none" onPointerDown={pick} onPointerMove={(e) => e.buttons && pick(e)} role="img" aria-label="食事の時刻の推移">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke={GRID} />
          <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={MUTED}>
            {clockLabel(t)}
          </text>
        </g>
      ))}
      {days.map((d, i) =>
        i % labelEvery === 0 ? (
          <text key={d} x={x(i)} y={height - 6} textAnchor="middle" fontSize="11" fill={MUTED}>
            {Number(d.slice(8))}
          </text>
        ) : null,
      )}
      {active != null && <rect x={x(active) - band / 2} y={top} width={band} height={h} fill="#000" opacity="0.05" />}
      {series.map((s) => {
        const pts = s.values.flatMap((v, i) => (v == null ? [] : [{ v, i }]));
        // 記録の無い日が続くところは、3日までつなぎ、それより空いたら切る
        const d = pts.map((p, k) => `${k === 0 || p.i - pts[k - 1].i > 3 ? 'M' : 'L'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
        return (
          <g key={s.type}>
            <path d={d} fill="none" stroke={MEAL_COLORS[s.type]} strokeWidth="2" strokeLinejoin="round" />
            {pts.map((p) => (
              <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={active === p.i ? 5 : 3.2} fill={MEAL_COLORS[s.type]}>
                <title>{`${MEAL_LABELS[s.type]} ${clockLabel(p.v)}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
