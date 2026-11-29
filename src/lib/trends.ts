import type { DailyReport } from '../types/report';
import { pfcBalance } from './nutrition';

/** 推移で見られる項目 */
export interface TrendItem {
  id: string;
  label: string;
  unit: string;
  group: 'からだ' | '食事' | '活動' | '栄養素';
  /** line: 体重など水準を見るもの / bar: カロリーや歩数など1日の量（0から描く） */
  kind: 'line' | 'bar';
  digits: number;
  /** 縦軸の最低限の幅（わずかな変化を大げさに見せないため） */
  minSpan?: number;
  get: (r: DailyReport) => number | null;
  /** 比べる線（目標カロリーなど） */
  target?: { label: string; get: (r: DailyReport) => number | null };
  /** 画像から読み取った適正範囲（最後に記録されたもの） */
  range?: { min: number | null; max: number | null };
}

/** サンプルを除いた、推移に使うレポート（古い順） */
export const trendReports = (reports: DailyReport[]) =>
  reports.filter((r) => r.meta.source !== 'sample').sort((a, b) => a.date.localeCompare(b.date));

/** 記録にある項目を並べる。栄養素は記録に出てきたものだけ */
export function trendItems(reports: DailyReport[]): TrendItem[] {
  const base: TrendItem[] = [
    { id: 'weight', label: '体重', unit: 'kg', group: 'からだ', kind: 'line', digits: 1, minSpan: 1, get: (r) => r.summary.weightKg },
    { id: 'fat', label: '体脂肪率', unit: '%', group: 'からだ', kind: 'line', digits: 1, minSpan: 1, get: (r) => r.summary.bodyFatPct },
    { id: 'health', label: '健康度', unit: '点', group: 'からだ', kind: 'line', digits: 0, minSpan: 20, get: (r) => r.summary.healthScore },
    {
      id: 'intake', label: '摂取カロリー', unit: 'kcal', group: '食事', kind: 'bar', digits: 0, get: (r) => r.summary.intakeKcal,
      target: { label: '目標', get: (r) => r.summary.targetKcal },
    },
    ...(['p', 'f', 'c'] as const).map((k): TrendItem => ({
      id: `pfc:${k}`, label: { p: 'P たんぱく質の割合', f: 'F 脂質の割合', c: 'C 炭水化物の割合' }[k], unit: '%', group: '食事', kind: 'line', digits: 0, minSpan: 10,
      get: (r) => pfcBalance(r.nutrients)[k],
    })),
    { id: 'steps', label: '歩数', unit: '歩', group: '活動', kind: 'bar', digits: 0, get: (r) => r.summary.steps },
    { id: 'burned', label: '消費カロリー', unit: 'kcal', group: '活動', kind: 'bar', digits: 0, get: (r) => r.summary.burnedKcal },
  ];

  // 新しい記録の名前・単位・範囲を使う
  const seen = new Map<string, TrendItem>();
  for (const r of [...reports].sort((a, b) => b.date.localeCompare(a.date)))
    for (const n of r.nutrients) {
      const cur = seen.get(n.key);
      if (!cur) {
        const { key, unit } = n;
        seen.set(key, {
          id: `nut:${key}`, label: n.name || '（名前なし）', unit, group: '栄養素', kind: 'bar', digits: 1,
          // 単位の違う日は、並べると誤解するので含めない
          get: (x) => x.nutrients.find((y) => y.key === key && y.unit === unit)?.amount ?? null,
          range: { min: n.rangeMin, max: n.rangeMax },
        });
      } else if (cur.range && cur.unit === n.unit && cur.range.min == null && cur.range.max == null) cur.range = { min: n.rangeMin, max: n.rangeMax };
    }
  return [...base, ...seen.values()];
}

/* ---------- 期間 ---------- */

export const PERIODS = [
  { id: '14', label: '2週間', days: 14 },
  { id: '30', label: '1か月', days: 30 },
  { id: '90', label: '3か月', days: 90 },
  { id: '365', label: '1年', days: 365 },
  { id: 'all', label: '全部', days: null },
] as const;
export type PeriodId = (typeof PERIODS)[number]['id'];

/** グラフの1目盛り（1日、または1週間） */
export interface Slot {
  from: string;
  to: string;
}

const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDate = (t: number) => new Date(t).toISOString().slice(0, 10);

/** これより長い期間は、1日ずつではなく1週間の平均にする */
export const MAX_DAILY_SLOTS = 100;

/** 最後の記録日までの期間を区切る */
export function makeSlots(reports: DailyReport[], period: PeriodId): { slots: Slot[]; weekly: boolean } {
  if (reports.length === 0) return { slots: [], weekly: false };
  const dates = reports.map((r) => r.date).sort();
  const last = toTime(dates[dates.length - 1]);
  const days = PERIODS.find((p) => p.id === period)?.days ?? Math.max(7, Math.round((last - toTime(dates[0])) / DAY) + 1);
  const weekly = days > MAX_DAILY_SLOTS;
  const size = weekly ? 7 : 1;
  const count = Math.ceil(days / size);
  const slots = Array.from({ length: count }, (_, i) => {
    const to = last - (count - 1 - i) * size * DAY;
    return { from: toDate(to - (size - 1) * DAY), to: toDate(to) };
  });
  return { slots, weekly };
}

/** 目盛りごとの値（1週間なら記録のある日の平均）。記録が無ければ null */
export function slotValues(reports: DailyReport[], slots: Slot[], get: (r: DailyReport) => number | null): (number | null)[] {
  return slots.map((s) => {
    const v = reports.filter((r) => r.date >= s.from && r.date <= s.to).map(get).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
}

/* ---------- 目盛り ---------- */

/** きりのよい縦軸の範囲と目盛り */
export function niceScale(values: number[], fromZero: boolean, want = 3, minSpan = 0): { min: number; max: number; ticks: number[] } {
  let lo = fromZero ? 0 : Math.min(...values);
  let hi = Math.max(...values, fromZero ? 1 : -Infinity);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 1, ticks: [0, 1] };
  if (!fromZero && hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  if (hi - lo < 1e-9) {
    lo -= fromZero ? 0 : 1;
    hi += 1;
  }
  const raw = (hi - lo) / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw - 1e-9) ?? 10) * mag;
  const min = Math.floor(lo / step + 1e-9) * step;
  const max = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let i = 0; min + i * step <= max + step / 1e6; i++) ticks.push(Number((min + i * step).toFixed(6)));
  return { min, max, ticks };
}

/** 選んだ数と画面の大きさから、いちばん大きく見える並べ方を決める */
export function gridFor(n: number, width: number, height: number, gap = 10): { cols: number; rows: number } {
  let best = { cols: 1, rows: n, score: -1 };
  for (let cols = 1; cols <= Math.min(n, 5); cols++) {
    const rows = Math.ceil(n / cols);
    const w = (width - gap * (cols - 1)) / cols;
    const h = (height - gap * (rows - 1)) / rows;
    // 空きマスの多い並べ方は避ける（最後の段は広げて埋める）
    const score = Math.min(w / 1.9, h) * (n / (cols * rows)) ** 1.5;
    if (score > best.score + 0.5) best = { cols, rows, score };
  }
  return { cols: best.cols, rows: best.rows };
}
