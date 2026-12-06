import type { PointerEvent } from 'react';
import { clockLabel } from '../lib/mealTimes';
import { niceScale } from '../lib/trends';
import { MEAL_LABELS, type MealType } from '../types/report';

export const MEAL_COLORS: Record<MealType, string> = {
  breakfast: '#e08a1e',
  lunch: '#2f9e5a',
  dinner: '#3b6fd8',
  snack: '#a04fc4',
};
const GRID = '#e8ecea';
const MUTED = '#5f6b64';

/**
 * 食事ごとの折れ線。横が日付。
 * time：縦が時刻（上が早い） / kcal：縦がカロリー（下が0）
 */
export function MealTimeChart({
  days,
  series,
  mode = 'time',
  dayStart = 4,
  width,
  height,
  active,
  onActive,
}: {
  days: string[];
  series: { type: MealType; values: (number | null)[] }[];
  mode?: 'time' | 'kcal';
  /** 時刻の縦軸の始まり（時）。ここから24時間を描く */
  dayStart?: number;
  width: number;
  height: number;
  active: number | null;
  onActive: (i: number | null) => void;
}) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  let lo: number;
  let hi: number;
  let ticks: number[] = [];
  if (mode === 'time') {
    // いつも同じ24時間（1日の区切りから翌日の区切りまで）を描き、月が変わっても縦の幅を変えない。
    // 夜勤で翌日の区切りを越えた食事があるときだけ下へ伸ばす
    lo = dayStart;
    hi = Math.max(dayStart + 24, all.length ? Math.ceil(Math.max(...all)) : 0);
    for (let t = Math.ceil(lo / 3) * 3; t <= hi; t += 3) ticks.push(t);
  } else {
    const s = niceScale(all.length ? all : [0, 500], true, 4);
    lo = s.min;
    hi = s.max;
    ticks = s.ticks;
  }
  const label = (v: number) => (mode === 'time' ? clockLabel(v) : v.toLocaleString('ja-JP'));

  const left = 52;
  const right = 10;
  const top = 10;
  const bottom = 24;
  const w = Math.max(10, width - left - right);
  const h = Math.max(10, height - top - bottom);
  const band = w / Math.max(1, days.length);
  const x = (i: number) => left + band * (i + 0.5);
  // 時刻は上が早い、カロリーは上が多い
  const y = (v: number) => (mode === 'time' ? top + ((v - lo) / (hi - lo)) * h : top + h - ((v - lo) / (hi - lo)) * h);
  const labelEvery = band < 14 ? 7 : band < 26 ? 3 : 1;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - box.left - left) / band);
    onActive(i >= 0 && i < days.length ? i : null);
  };

  return (
    <svg width={width} height={height} className="block touch-pan-y select-none" onPointerDown={pick} onPointerMove={(e) => e.buttons && pick(e)} role="img" aria-label={mode === 'time' ? '食事の時刻の推移' : '食事ごとのカロリーの推移'}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke={GRID} />
          <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={MUTED}>
            {label(t)}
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
                <title>{`${MEAL_LABELS[s.type]} ${label(p.v)}${mode === 'kcal' ? 'kcal' : ''}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
