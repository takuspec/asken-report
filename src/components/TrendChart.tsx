import type { KeyboardEvent, PointerEvent } from 'react';
import { niceScale, type Slot, type TrendItem } from '../lib/trends';

const GREEN = '#2f9e5a';
const BLUE = '#3478d4';
const RED = '#d64545';
const REF = '#8a948e';
const GRID = '#e8ecea';
const MUTED = '#5f6b64';

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
export const slotLabel = (s: Slot) => (s.from === s.to ? md(s.from) : `${md(s.from)}〜${md(s.to)}`);

export const formatValue = (v: number | null, digits: number) =>
  // 体重 103.2kg のように 100 を超えても小数を落とさない
  v == null ? '—' : v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 1項目の推移。日付の選択（縦線）は全部のグラフで共通 */
export function TrendChart({
  item,
  slots,
  values,
  targets,
  width,
  height,
  active,
  onActive,
}: {
  item: TrendItem;
  slots: Slot[];
  values: (number | null)[];
  targets: (number | null)[] | null;
  width: number;
  height: number;
  active: number | null;
  onActive: (i: number | null) => void;
}) {
  const known = values.flatMap((v, i) => (v == null ? [] : [{ v, i }]));
  const refs = [...(targets ?? []), item.range?.min ?? null, item.range?.max ?? null].filter((v): v is number => v != null);
  const dataMax = Math.max(0, ...known.map((k) => k.v));
  // 適正範囲の上限がとても大きい栄養素では、グラフがつぶれるので線を描かない
  const lines = (targets ? [] : refs).filter((v) => v <= dataMax * 1.6);
  const scaleValues = [...known.map((k) => k.v), ...(targets ?? []).filter((v): v is number => v != null), ...lines];
  const { min, max, ticks } = niceScale(scaleValues, item.kind === 'bar', height < 110 ? 2 : 3, item.minSpan);

  const left = Math.max(...ticks.map((t) => t.toLocaleString('ja-JP').length)) * 6.6 + 12;
  const right = 8;
  const top = 8;
  const bottom = 20;
  const w = Math.max(10, width - left - right);
  const h = Math.max(10, height - top - bottom);
  const band = w / Math.max(1, slots.length);
  const x = (i: number) => left + band * (i + 0.5);
  const y = (v: number) => top + h - ((v - min) / (max - min)) * h;

  // 記録の無い日をまたぐ線は、3目盛りまでつなぎ、それより空いたら切る
  const path = (list: { v: number; i: number }[]) =>
    list.map((p, k) => `${k === 0 || p.i - list[k - 1].i > 3 ? 'M' : 'L'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  const barW = Math.min(24, Math.max(1, band - 2));
  const bar = (p: { v: number; i: number }) => {
    const x0 = x(p.i) - barW / 2;
    const y0 = Math.min(y(p.v), y(0));
    const bh = y(0) - y0;
    const r = Math.min(4, barW / 2, bh);
    return `M${x0} ${y0 + bh}V${y0 + r}Q${x0} ${y0} ${x0 + r} ${y0}H${x0 + barW - r}Q${x0 + barW} ${y0} ${x0 + barW} ${y0 + r}V${y0 + bh}Z`;
  };
  const dots = band >= 12 ? known : known.slice(-1);
  // 栄養素は適正範囲と比べて色を変える（下回れば青、範囲内は緑、上回れば赤）。カロリーなどは緑のまま
  const range = item.group === '栄養素' ? item.range : undefined;
  const colorOf = (v: number) =>
    range && range.min != null && v < range.min ? BLUE : range && range.max != null && v > range.max ? RED : GREEN;
  const on = active == null ? null : known.find((k) => k.i === active);

  const at = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - box.left - left) / band);
    onActive(Math.min(slots.length - 1, Math.max(0, i)));
  };
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    onActive(Math.min(slots.length - 1, Math.max(0, (active ?? slots.length - 1) + d)));
  };

  // 横軸の日付：両端と、幅があれば真ん中
  const xLabels = slots.length === 1 ? [0] : width > 300 ? [0, Math.floor((slots.length - 1) / 2), slots.length - 1] : [0, slots.length - 1];

  return (
    <svg
      width={width}
      height={height}
      role="img"
      tabIndex={0}
      aria-label={`${item.label}の推移。記録${known.length}件${known.length ? `、最後は${formatValue(known[known.length - 1].v, item.digits)}${item.unit}` : ''}`}
      className="block touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      onPointerDown={at}
      onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && at(e)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onActive(null)}
      onKeyDown={onKey}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke={GRID} />
          <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={MUTED}>
            {t.toLocaleString('ja-JP')}
          </text>
        </g>
      ))}
      {xLabels.map((i, k) => (
        <text
          key={i}
          x={k === 0 ? left : k === xLabels.length - 1 ? width - right : x(i)}
          y={height - 5}
          textAnchor={k === 0 ? 'start' : k === xLabels.length - 1 ? 'end' : 'middle'}
          fontSize={11}
          fill={MUTED}
        >
          {md(slots[i].to)}
        </text>
      ))}

      {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + h} stroke="#b9c1bc" />}

      {item.kind === 'bar' ? (
        known.map((p) => <path key={p.i} d={bar(p)} fill={colorOf(p.v)} opacity={active != null && active !== p.i ? 0.45 : 1} />)
      ) : (
        <>
          <path d={path(known)} fill="none" stroke={GREEN} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {dots.map((p) => (
            <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={4} fill={GREEN} stroke="#fff" strokeWidth={2} />
          ))}
        </>
      )}

      {lines.map((v) => (
        <line key={v} x1={left} x2={width - right} y1={y(v)} y2={y(v)} stroke={REF} strokeWidth={1.5} strokeDasharray="5 4" />
      ))}
      {targets && (
        <path
          d={path(targets.flatMap((v, i) => (v == null ? [] : [{ v, i }])))}
          fill="none"
          stroke={REF}
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
      )}
      {on && item.kind === 'line' && <circle cx={x(on.i)} cy={y(on.v)} r={5.5} fill={GREEN} stroke="#fff" strokeWidth={2} />}
    </svg>
  );
}
