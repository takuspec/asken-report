/**
 * Claude にスクリーンショットから抽出させるデータの形（AIの出力）。
 * フロントエンドと Cloudflare Worker の両方で使う。レイアウトには使わず、DailyReport に変換してから表示する。
 * 取得できない値は null。推測させない。
 */

export type AiMealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type AiJudgement = 'deficient' | 'adequate' | 'excess';

export interface AiFood {
  name: string;
  amount: string | null;
  kcal: number | null;
  /** 文字が不鮮明などで確認が必要 */
  unclear: boolean;
}

export interface AiMeal {
  type: AiMealType;
  time: string | null;
  totalKcal: number | null;
  items: AiFood[];
}

export interface AiNutrient {
  /** 画像に書かれている栄養素名そのまま */
  name: string;
  amount: number | null;
  unit: string | null;
  reference: number | null;
  rangeMin: number | null;
  rangeMax: number | null;
  /** 画像に表示されている判定（無ければ null） */
  judgement: AiJudgement | null;
  unclear: boolean;
}

export interface AiExercise {
  name: string;
  minutes: number | null;
  kcal: number | null;
}

export interface AiImageInfo {
  /** 送った画像の番号（0始まり） */
  index: number;
  /** 画像に表示されている記録日（YYYY-MM-DD） */
  date: string | null;
  /** 画像の内容 */
  content: string;
}

export interface AiExtraction {
  /** 記録日（YYYY-MM-DD） */
  date: string | null;
  images: AiImageInfo[];
  summary: {
    healthScore: number | null;
    intakeKcal: number | null;
    targetKcal: number | null;
    burnedKcal: number | null;
    weightKg: number | null;
    bodyFatPct: number | null;
    steps: number | null;
  };
  meals: AiMeal[];
  nutrients: AiNutrient[];
  exercises: AiExercise[];
  advice: string | null;
  /** 確認が必要な点（不鮮明な箇所など） */
  unclear: string[];
}

/* ---------- JSON スキーマ（構造化出力用） ---------- */

const num = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const str = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const EXTRACTION_SCHEMA = obj({
  date: { ...str, description: '記録日 YYYY-MM-DD。画像から読み取れなければ null' },
  images: {
    type: 'array',
    items: obj({
      index: { type: 'integer', description: '画像の番号（0始まり、送った順）' },
      date: { ...str, description: 'その画像に表示されている記録日 YYYY-MM-DD。無ければ null' },
      content: { type: 'string', description: '画像の内容（例: 食事記録の朝食部分、栄養素一覧の上半分）' },
    }),
  },
  summary: obj({
    healthScore: { ...num, description: 'あすけん健康度（点）' },
    intakeKcal: { ...num, description: '摂取カロリー（kcal）' },
    targetKcal: { ...num, description: '目標カロリー（kcal）' },
    burnedKcal: { ...num, description: '消費カロリー（kcal）' },
    weightKg: { ...num, description: '体重（kg）' },
    bodyFatPct: { ...num, description: '体脂肪率（%）' },
    steps: { ...num, description: '歩数' },
  }),
  meals: {
    type: 'array',
    items: obj({
      type: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'], description: '朝食/昼食/夕食/間食' },
      time: { ...str, description: '食事時刻 HH:MM' },
      totalKcal: { ...num, description: '画像に表示された食事全体のカロリー' },
      items: {
        type: 'array',
        items: obj({
          name: { type: 'string', description: '食品名・料理名' },
          amount: { ...str, description: '摂取量（画像の表記のまま）' },
          kcal: { ...num, description: '食品ごとのカロリー' },
          unclear: { type: 'boolean', description: '不鮮明などで確認が必要なら true' },
        }),
      },
    }),
  },
  nutrients: {
    type: 'array',
    items: obj({
      name: { type: 'string', description: '栄養素名（画像の表記のまま）' },
      amount: { ...num, description: '摂取量' },
      unit: { ...str, description: '単位（g, mg, µg など）' },
      reference: { ...num, description: '基準値・目標量' },
      rangeMin: { ...num, description: '適正範囲の下限' },
      rangeMax: { ...num, description: '適正範囲の上限' },
      judgement: {
        anyOf: [{ type: 'string', enum: ['deficient', 'adequate', 'excess'] }, { type: 'null' }],
        description: '画像に表示された判定（不足/適正/過剰）。表示が無ければ null',
      },
      unclear: { type: 'boolean' },
    }),
  },
  exercises: {
    type: 'array',
    items: obj({
      name: { type: 'string' },
      minutes: num,
      kcal: num,
    }),
  },
  advice: { ...str, description: 'あすけんのアドバイス文（表示されていれば）' },
  unclear: { type: 'array', items: { type: 'string' }, description: '確認が必要な点' },
});

export const EXTRACTION_SYSTEM_PROMPT = `あなたは食事記録アプリ「あすけん」のスクリーンショットから記録内容を正確に書き写す担当です。
複数の画像は同じ日の記録を分けて撮影したもので、送られた順番は記録の順番と関係ありません。

守ること:
- 画像に書かれている値だけを書き写す。推測や計算で値を埋めない。読み取れない値は null にする。
- 元の記録値を補正しない（合計が合わなくてもそのまま書く）。記録日や食事区分も画像のとおりにする。
- スクロールして撮影したため、同じ部分が複数の画像に写っていることがある。同じ食事の同じ行が重なって写っている場合は1つにまとめる。
- ただし、同じ食品でも別の食事（朝食と夕食など）で食べたものはそれぞれ残す。同じ食事の中で同じ食品が別の行として記録されている場合も、画像で別の行と分かるならそれぞれ残す。
- 文字が不鮮明で自信がない値は unclear を true にし、unclear の一覧に何が不確かかを日本語で書く。
- 栄養素は画像に載っているものをすべて書く（たんぱく質・脂質・炭水化物・カルシウム・マグネシウム・鉄・亜鉛・ビタミンA/D/E/B1/B2/B6/C・食物繊維・飽和脂肪酸・食塩相当量など）。
- 栄養素の判定は、画像に「不足」「適正」「過剰」などの表示やグラフの色による区別がはっきりある場合だけ書き、無ければ null。
- images には、送られた画像1枚ごとに番号・その画像に表示されている日付・内容を書く。
- 数値は単位を除いた数字だけにする（例: "1,742kcal" → 1742）。`;
