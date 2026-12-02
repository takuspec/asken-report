import type { AiExtraction, AiJudgement, AiMealType } from './schema';

/**
 * Claude とやり取りする JSON の形。
 * 構造化出力には「null でもよい項目」の数に上限があるため、値はすべて文字列で受け取り（無ければ空文字）、
 * アプリ側で数値や null に直す。数値として読めないものは推測せず null にして、確認が必要な点に加える。
 */
const s = (description: string) => ({ type: 'string', description });
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items: unknown) => ({ type: 'array', items });

export const WIRE_SCHEMA = obj({
  date: s('記録日 YYYY-MM-DD。年が表示されていなければ MM-DD。日付が無ければ空文字'),
  images: arr(
    obj({
      index: { type: 'integer', description: '画像の番号（0始まり、送った順）' },
      date: s('その画像に表示されている記録日 YYYY-MM-DD（年が無ければ MM-DD）。無ければ空文字'),
      content: s('画像の内容（例: 食事記録の朝食部分、栄養素一覧の上半分）'),
    }),
  ),
  summary: obj({
    healthScore: s('あすけん健康度（点）'),
    intakeKcal: s('摂取カロリー（kcal）'),
    targetKcal: s('目標カロリー（kcal）'),
    burnedKcal: s('消費カロリー（kcal）'),
    weightKg: s('体重（kg）'),
    bodyFatPct: s('体脂肪率（%）'),
    steps: s('歩数'),
  }),
  meals: arr(
    obj({
      type: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'], description: '朝食/昼食/夕食/間食' },
      time: s('食事時刻 HH:MM'),
      totalKcal: s('画像に表示された食事全体のカロリー'),
      items: arr(
        obj({
          name: s('食品名・料理名'),
          amount: s('摂取量（画像の表記のまま）'),
          kcal: s('食品ごとのカロリー'),
          unclear: { type: 'boolean', description: '不鮮明などで確認が必要なら true' },
        }),
      ),
    }),
  ),
  nutrients: arr(
    obj({
      name: s('栄養素名（画像の表記のまま）'),
      amount: s('摂取量'),
      unit: s('単位（g, mg, µg など）'),
      reference: s('基準値・目標量'),
      rangeMin: s('適正範囲の下限'),
      rangeMax: s('適正範囲の上限'),
      judgement: { type: 'string', enum: ['deficient', 'adequate', 'excess', 'none'], description: '画像に表示された判定（不足/適正/過剰）。表示が無ければ none' },
      unclear: { type: 'boolean', description: '不鮮明などで確認が必要なら true' },
    }),
  ),
  exercises: arr(obj({ name: s('運動の内容'), minutes: s('時間（分）'), kcal: s('消費カロリー') })),
  advice: s('あすけんのアドバイス文'),
  sleep: s('カラダ記録の睡眠（画像の表記のまま。例: 6時間30分）'),
  unclear: arr({ type: 'string', description: '確認が必要な点（日本語）' }),
});

export class WireError extends Error {}

type Obj = Record<string, unknown>;

export function parseWire(text: string): AiExtraction {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new WireError('解析結果の形式が正しくありません');
  }
  const root = asObj(raw);
  const sum = asObj(root.summary);
  const unclear: string[] = list(root.unclear).map(String);

  const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
  const num = (v: unknown, label: string): number | null => {
    const t = str(v);
    if (t == null) return null;
    const n = t.normalize('NFKC').replace(/,/g, '').trim();
    if (/^-?\d+(\.\d+)?$/.test(n)) return Number(n);
    unclear.push(`${label}「${t}」を数値として読み取れませんでした`);
    return null;
  };
  const MEAL = { breakfast: '朝食', lunch: '昼食', dinner: '夕食', snack: '間食' } as const;

  return {
    date: str(root.date),
    images: list(root.images).map((x) => {
      const im = asObj(x);
      return { index: typeof im.index === 'number' ? im.index : 0, date: str(im.date), content: str(im.content) ?? '' };
    }),
    summary: {
      healthScore: num(sum.healthScore, '健康度'),
      intakeKcal: num(sum.intakeKcal, '摂取カロリー'),
      targetKcal: num(sum.targetKcal, '目標カロリー'),
      burnedKcal: num(sum.burnedKcal, '消費カロリー'),
      weightKg: num(sum.weightKg, '体重'),
      bodyFatPct: num(sum.bodyFatPct, '体脂肪率'),
      steps: num(sum.steps, '歩数'),
    },
    meals: list(root.meals).map((x) => {
      const m = asObj(x);
      if (!(String(m.type) in MEAL)) throw new WireError('解析結果の形式が正しくありません');
      const type = m.type as AiMealType;
      return {
        type,
        time: time(str(m.time)),
        totalKcal: num(m.totalKcal, `${MEAL[type]}のカロリー`),
        items: list(m.items).map((y) => {
          const f = asObj(y);
          const name = str(f.name) ?? '';
          return { name, amount: str(f.amount), kcal: num(f.kcal, `${MEAL[type]}「${name}」のカロリー`), unclear: f.unclear === true };
        }),
      };
    }),
    nutrients: list(root.nutrients).map((x) => {
      const n = asObj(x);
      const name = str(n.name) ?? '';
      return {
        name,
        amount: num(n.amount, name),
        unit: str(n.unit),
        reference: num(n.reference, `${name}の基準値`),
        rangeMin: num(n.rangeMin, `${name}の下限`),
        rangeMax: num(n.rangeMax, `${name}の上限`),
        judgement: ['deficient', 'adequate', 'excess'].includes(String(n.judgement)) ? (n.judgement as AiJudgement) : null,
        unclear: n.unclear === true,
      };
    }),
    exercises: list(root.exercises).map((x) => {
      const e = asObj(x);
      const name = str(e.name) ?? '';
      return { name, minutes: num(e.minutes, `${name}の時間`), kcal: num(e.kcal, `${name}のカロリー`) };
    }),
    advice: str(root.advice),
    sleep: str(root.sleep),
    unclear,
  };
}

/** "7:05" を入力欄で扱える "07:05" にする。時刻として読めないものは null */
function time(t: string | null): string | null {
  const m = t && /^(\d{1,2}):(\d{2})$/.exec(t.normalize('NFKC'));
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

function asObj(v: unknown): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new WireError('解析結果の形式が正しくありません');
  return v as Obj;
}
function list(v: unknown): unknown[] {
  if (!Array.isArray(v)) throw new WireError('解析結果の形式が正しくありません');
  return v;
}
