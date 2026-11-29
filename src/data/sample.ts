import type { DailyReport, FoodItem, Nutrient } from '../types/report';
import { samplePhotos } from './samplePhotos';

/**
 * 動作確認用のサンプルデータ（架空の記録）。API未接続でもレポートを確認できるようにする。
 */

let seq = 0;
const id = () => `s${++seq}`;
const food = (name: string, amount: string | null, kcal: number | null, needsReview = false): FoodItem => ({
  id: id(),
  name,
  amount,
  kcal,
  needsReview,
});

type N = Omit<Nutrient, 'sourceJudgement' | 'needsReview'> & Partial<Pick<Nutrient, 'sourceJudgement' | 'needsReview'>>;
const nut = (n: N): Nutrient => ({ sourceJudgement: null, ...n });

/** 標準的な基準値（サンプル用：30〜40代女性・身体活動レベル普通を想定した目安） */
function nutrients(values: Record<string, number | null>, review: string[] = []): Nutrient[] {
  const defs: N[] = [
    { key: 'protein', name: 'たんぱく質', unit: 'g', amount: null, reference: 70, rangeMin: 58, rangeMax: 88, limitType: 'range' },
    { key: 'fat', name: '脂質', unit: 'g', amount: null, reference: 55, rangeMin: 40, rangeMax: 60, limitType: 'range' },
    { key: 'carbohydrate', name: '炭水化物', unit: 'g', amount: null, reference: 260, rangeMin: 230, rangeMax: 300, limitType: 'range' },
    { key: 'calcium', name: 'カルシウム', unit: 'mg', amount: null, reference: 650, rangeMin: 650, rangeMax: 2500, limitType: 'range' },
    { key: 'magnesium', name: 'マグネシウム', unit: 'mg', amount: null, reference: 290, rangeMin: 290, rangeMax: null, limitType: 'lower' },
    { key: 'iron', name: '鉄', unit: 'mg', amount: null, reference: 10.5, rangeMin: 10.5, rangeMax: 40, limitType: 'range' },
    { key: 'zinc', name: '亜鉛', unit: 'mg', amount: null, reference: 8, rangeMin: 8, rangeMax: 35, limitType: 'range' },
    { key: 'vitaminA', name: 'ビタミンA', unit: 'µg', amount: null, reference: 700, rangeMin: 700, rangeMax: 2700, limitType: 'range' },
    { key: 'vitaminD', name: 'ビタミンD', unit: 'µg', amount: null, reference: 9, rangeMin: 9, rangeMax: 100, limitType: 'range' },
    { key: 'vitaminE', name: 'ビタミンE', unit: 'mg', amount: null, reference: 6, rangeMin: 6, rangeMax: 700, limitType: 'range' },
    { key: 'vitaminB1', name: 'ビタミンB1', unit: 'mg', amount: null, reference: 1.1, rangeMin: 1.1, rangeMax: null, limitType: 'lower' },
    { key: 'vitaminB2', name: 'ビタミンB2', unit: 'mg', amount: null, reference: 1.2, rangeMin: 1.2, rangeMax: null, limitType: 'lower' },
    { key: 'vitaminB6', name: 'ビタミンB6', unit: 'mg', amount: null, reference: 1.1, rangeMin: 1.1, rangeMax: 45, limitType: 'range' },
    { key: 'vitaminC', name: 'ビタミンC', unit: 'mg', amount: null, reference: 100, rangeMin: 100, rangeMax: null, limitType: 'lower' },
    { key: 'fiber', name: '食物繊維', unit: 'g', amount: null, reference: 18, rangeMin: 18, rangeMax: null, limitType: 'lower' },
    { key: 'saturatedFat', name: '飽和脂肪酸', unit: 'g', amount: null, reference: 15, rangeMin: null, rangeMax: 15, limitType: 'upper' },
    { key: 'salt', name: '食塩相当量', unit: 'g', amount: null, reference: 6.5, rangeMin: null, rangeMax: 6.5, limitType: 'upper' },
  ];
  return defs.map((d) => nut({ ...d, amount: values[d.key] ?? null, needsReview: review.includes(d.key) }));
}

const now = '2026-11-27T09:00:00+09:00';

export const sampleNormal: DailyReport = {
  id: 'sample-2026-11-25',
  date: '2026-11-25',
  summary: {
    healthScore: 82,
    intakeKcal: 1742,
    targetKcal: 1800,
    burnedKcal: 2010,
    weightKg: 58.4,
    bodyFatPct: 26.1,
    steps: 8432,
  },
  meals: [
    {
      type: 'breakfast',
      time: '07:10',
      totalKcal: 412,
      photos: [samplePhotos.breakfast],
      items: [
        food('ごはん（白米）', '茶碗1杯（150g）', 234),
        food('納豆', '1パック（45g）', 90),
        food('わかめの味噌汁', '1杯', 38),
        food('卵焼き', '1切れ（30g）', 50),
      ],
    },
    {
      type: 'lunch',
      time: '12:20',
      totalKcal: 586,
      photos: [samplePhotos.lunch, samplePhotos.lunch2],
      items: [
        food('鶏むね肉のサラダ', '1皿', 248),
        food('全粒粉パン', '1個（60g）', 160),
        food('ミネストローネ', '1杯', 118),
        food('ヨーグルト（無糖）', '1個（100g）', 60),
      ],
    },
    {
      type: 'dinner',
      time: '19:00',
      totalKcal: 624,
      photos: [samplePhotos.dinner],
      items: [
        food('ごはん（白米）', '茶碗軽く1杯（120g）', 187),
        food('鮭の塩焼き', '1切れ（80g）', 195),
        food('ほうれん草のおひたし', '小鉢1杯', 25),
        food('豚汁', '1杯', 140),
        food('冷奴', '1/3丁（100g）', 77),
      ],
    },
    {
      type: 'snack',
      time: '15:30',
      totalKcal: 120,
      photos: [samplePhotos.snack],
      items: [food('みかん', '2個', 70), food('アーモンド', '8粒', 50)],
    },
  ],
  nutrients: nutrients({
    protein: 78.2,
    fat: 48.5,
    carbohydrate: 232.4,
    calcium: 512,
    magnesium: 268,
    iron: 7.8,
    zinc: 8.4,
    vitaminA: 820,
    vitaminD: 18.2,
    vitaminE: 7.1,
    vitaminB1: 1.02,
    vitaminB2: 1.25,
    vitaminB6: 1.45,
    vitaminC: 112,
    fiber: 19.6,
    saturatedFat: 11.2,
    salt: 8.1,
  }),
  exercises: [
    { id: id(), name: 'ウォーキング', minutes: 40, kcal: 128 },
    { id: id(), name: 'ストレッチ', minutes: 15, kcal: 30 },
  ],
  notes: {
    sleep: '6時間40分',
    condition: '良好。夕方に軽い肩こり。',
    freeText: '昼は会社近くの定食屋。間食を果物とナッツに置き換えた。',
    advice:
      'カルシウムと鉄がやや不足しています。乳製品や小松菜、赤身の肉・魚を取り入れましょう。食塩はやや多めなので、汁物を1日1杯にすると良いでしょう。',
  },
  reviewNotes: [],
  meta: { source: 'sample', createdAt: now, updatedAt: now },
};

/** 夜勤日・品目が多い日のサンプル（1ページに収まらない場合の警告確認用） */
export const sampleHeavy: DailyReport = {
  id: 'sample-2026-11-26',
  date: '2026-11-26',
  summary: {
    healthScore: 64,
    intakeKcal: 2386,
    targetKcal: 1800,
    burnedKcal: 1890,
    weightKg: 58.9,
    bodyFatPct: null,
    steps: 5120,
  },
  meals: [
    {
      type: 'breakfast',
      time: '09:30',
      totalKcal: 520,
      photos: [],
      items: [
        food('コンビニおにぎり（鮭）', '1個', 180),
        food('コンビニおにぎり（ツナマヨ）', '1個', 230),
        food('野菜ジュース', '200ml', 70),
        food('ゆで卵', '1個', 40, true),
      ],
    },
    {
      type: 'lunch',
      time: '16:00',
      totalKcal: 710,
      photos: [samplePhotos.ramen],
      items: [
        food('醤油ラーメン', '1杯', 480),
        food('餃子', '3個', 170),
        food('ウーロン茶', '500ml', 0),
        food('杏仁豆腐', '1個', 60),
      ],
    },
    {
      type: 'dinner',
      time: '02:15',
      totalKcal: 836,
      photos: [samplePhotos.gyudon],
      items: [
        food('牛丼（並）', '1杯', 656),
        food('サラダ', '1皿', 20),
        food('味噌汁', '1杯', 30),
        food('ポテトサラダ', '小鉢1杯', 130),
      ],
    },
    {
      type: 'snack',
      time: '23:40',
      totalKcal: 320,
      photos: [],
      items: [
        food('チョコレート', '5かけ', 140),
        food('カフェラテ', 'Mサイズ', 120),
        food('せんべい', '2枚', 60),
        food('ガム', '2粒', 0),
        food('のど飴', '3粒', null, true),
        food('ミックスナッツ', '1袋', null),
        food('ブラックコーヒー', '1杯', null),
        food('バナナ', '1本', null),
        food('チーズ', '1個', null),
        food('プリン', '1個', null),
        food('炭酸水', '500ml', null),
        food('ビーフジャーキー', '1袋', null),
      ],
    },
  ],
  nutrients: nutrients(
    {
      protein: 72.5,
      fat: 86.3,
      carbohydrate: 318.0,
      calcium: 348,
      magnesium: 215,
      iron: 6.2,
      zinc: 7.9,
      vitaminA: 410,
      vitaminD: 3.1,
      vitaminE: 6.8,
      vitaminB1: 0.92,
      vitaminB2: 0.88,
      vitaminB6: 1.12,
      vitaminC: 64,
      fiber: 11.4,
      saturatedFat: 24.8,
      salt: 12.6,
    },
    ['vitaminD'],
  ),
  exercises: [{ id: id(), name: '立ち仕事（夜勤）', minutes: 480, kcal: null }],
  notes: {
    sleep: '4時間（日中）',
    condition: '眠気あり。胃もたれ気味。',
    freeText: '夜勤明け前に牛丼。間食が多かった。',
    advice: null,
  },
  reviewNotes: ['朝食「ゆで卵」のカロリーが不鮮明', 'ビタミンDの摂取量が不鮮明'],
  meta: { source: 'sample', createdAt: now, updatedAt: now },
};

export const sampleReports: DailyReport[] = [sampleHeavy, sampleNormal];
