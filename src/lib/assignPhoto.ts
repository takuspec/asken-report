import { MEAL_LABELS, type Meal, type MealType } from '../types/report';

export interface Assignment {
  /** 振り分け先。決められなければ null（手で選んでもらう） */
  meal: MealType | null;
  /** 理由（画面に出す） */
  note: string;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
/** 食事時刻との差がこれを超えたら、その食事とはみなさない */
const MAX_GAP = 3 * HOUR;

const at = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`);

/**
 * 撮影時刻から、どの食事の写真かを仮に決める。
 * 食事時刻が読み取れている食事を優先し、無いときだけ一般的な時間帯で決める。
 * 1日の区切りが午前9時のとき（夜勤）は生活時間が人によって違うため、時間帯では決めない。
 */
export function assignPhoto(takenAt: string | null, date: string, meals: Meal[], boundary: number): Assignment {
  if (!takenAt) return { meal: null, note: '撮影時刻が残っていません' };
  const t = Date.parse(`${takenAt}:00Z`);
  const start = at(date, `${String(boundary).padStart(2, '0')}:00`);
  const clock = takenAt.slice(11);
  const label = `${Number(takenAt.slice(5, 7))}/${Number(takenAt.slice(8, 10))} ${clock}`;

  // 深夜0時をまたぐ食事は、翌日の時刻としても比べる
  const lateUntil = boundary === 0 ? 4 : boundary;
  let best: { type: MealType; gap: number } | null = null;
  for (const m of meals) {
    if (!m.time) continue;
    const base = at(date, m.time);
    const times = Number(m.time.slice(0, 2)) < lateUntil ? (boundary === 0 ? [base, base + 24 * HOUR] : [base + 24 * HOUR]) : [base];
    for (const x of times) {
      const gap = Math.abs(t - x);
      if (gap <= MAX_GAP && (!best || gap < best.gap)) best = { type: m.type, gap };
    }
  }
  if (best) return { meal: best.type, note: `${label}（${MEAL_LABELS[best.type]}の時刻に近い）` };

  if (t < start || t >= start + 24 * HOUR + (boundary === 0 ? lateUntil * HOUR : 0)) return { meal: null, note: `${label}（記録日と違う日の写真）` };
  if (boundary !== 0) return { meal: null, note: `${label}（近い時刻の食事がありません）` };

  const h = Number(clock.slice(0, 2)) + Number(clock.slice(3)) / 60;
  const guess: MealType = h >= 4 && h < 10.5 ? 'breakfast' : h >= 10.5 && h < 14.5 ? 'lunch' : h >= 17 && h < 22 ? 'dinner' : 'snack';
  // 時刻が分かっている食事と合わなかったのに、時間帯だけで同じ食事に入れない
  if (meals.find((m) => m.type === guess)?.time) return { meal: null, note: `${label}（近い時刻の食事がありません）` };
  return { meal: guess, note: `${label}（時間帯から）` };
}
