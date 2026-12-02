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

  // 朝食・昼食・夕食の順に並べ、前の食事より時刻が早ければ日付をまたいだと判断する
  // （例：朝食 19:28、昼食 00:42、夕食 03:57 → 昼食と夕食は翌日）
  const lateUntil = boundary === 0 ? 4 : boundary;
  const candidates: { type: MealType; times: number[] }[] = [];
  let prev: number | null = null;
  for (const type of ['breakfast', 'lunch', 'dinner'] as const) {
    const time = meals.find((m) => m.type === type)?.time;
    if (!time) continue;
    let x = at(date, time);
    if (prev == null) {
      // 最初の食事：区切りより前の時刻は翌日。区切りが0時なら両方の可能性を残す
      if (Number(time.slice(0, 2)) < lateUntil) {
        candidates.push({ type, times: boundary === 0 ? [x, x + 24 * HOUR] : [x + 24 * HOUR] });
        prev = boundary === 0 ? x : x + 24 * HOUR;
        continue;
      }
    } else if (x < prev) x += 24 * HOUR;
    candidates.push({ type, times: [x] });
    prev = x;
  }
  // 間食はいつでもありうるので、その日と翌日の両方で比べる
  const snack = meals.find((m) => m.type === 'snack')?.time;
  if (snack) candidates.push({ type: 'snack', times: [at(date, snack), at(date, snack) + 24 * HOUR] });

  let best: { type: MealType; gap: number } | null = null;
  for (const c of candidates)
    for (const x of c.times) {
      const gap = Math.abs(t - x);
      if (gap <= MAX_GAP && (!best || gap < best.gap)) best = { type: c.type, gap };
    }
  if (best) return { meal: best.type, note: `${label}（${MEAL_LABELS[best.type]}の時刻に近い）` };

  if (t < start || t >= start + 24 * HOUR + (boundary === 0 ? lateUntil * HOUR : 0)) return { meal: null, note: `${label}（記録日と違う日の写真）` };
  // 食事の時刻が分かっている日は、時間帯では推測しない（夜勤では時間帯が当てにならない）
  if (boundary !== 0 || candidates.length > 0) return { meal: null, note: `${label}（近い時刻の食事がありません）` };

  const h = Number(clock.slice(0, 2)) + Number(clock.slice(3)) / 60;
  const guess: MealType = h >= 4 && h < 10.5 ? 'breakfast' : h >= 10.5 && h < 14.5 ? 'lunch' : h >= 17 && h < 22 ? 'dinner' : 'snack';
  return { meal: guess, note: `${label}（時間帯から）` };
}
