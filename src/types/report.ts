/**
 * レポートのデータモデル。
 * AI抽出結果・ユーザー修正後のデータは同じ型で持ち、レイアウト（テンプレート）とは独立させる。
 * 取得できない値は推測せず null とする。
 */

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** 栄養素の判定 */
export type Judgement = 'deficient' | 'adequate' | 'excess' | 'unknown';

/**
 * 基準の種類。
 * - range: 適正範囲がある（不足・適正・過剰）
 * - upper: 上限のみ（食塩相当量・飽和脂肪酸など。少ないことは「不足」としない）
 * - lower: 下限のみ（食物繊維など。多いことは「過剰」としない）
 */
export type LimitType = 'range' | 'upper' | 'lower';

export interface FoodItem {
  id: string;
  name: string;
  /** 摂取量（画像の表記そのまま。例: "1杯(150g)"） */
  amount: string | null;
  kcal: number | null;
  needsReview?: boolean;
}

export interface Meal {
  type: MealType;
  /** "HH:MM" */
  time: string | null;
  /** 画像に表示された食事全体のカロリー（元の記録値。補正しない） */
  totalKcal: number | null;
  items: FoodItem[];
  /** 食事写真（data URL）。任意・複数可。先頭が代表写真 */
  photos: string[];
}

export interface Nutrient {
  key: string;
  name: string;
  amount: number | null;
  unit: string;
  /** 基準値（あすけんの目標量など） */
  reference: number | null;
  rangeMin: number | null;
  rangeMax: number | null;
  limitType: LimitType;
  /** 画像に表示された判定（あれば優先する） */
  sourceJudgement: Judgement | null;
  needsReview?: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  minutes: number | null;
  kcal: number | null;
}

export interface DailySummary {
  healthScore: number | null;
  intakeKcal: number | null;
  targetKcal: number | null;
  burnedKcal: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  steps: number | null;
}

export interface DailyNotes {
  /** 睡眠時間（例: "6時間30分"） */
  sleep: string | null;
  condition: string | null;
  freeText: string | null;
  /** あすけんのアドバイス（取得できる場合） */
  advice: string | null;
}

export interface DailyReport {
  id: string;
  /** 記録日 "YYYY-MM-DD"（あすけんの記録日を優先） */
  date: string;
  summary: DailySummary;
  meals: Meal[];
  nutrients: Nutrient[];
  exercises: Exercise[];
  notes: DailyNotes;
  /** 不鮮明などで確認が必要な項目の説明 */
  reviewNotes: string[];
  meta: {
    source: 'sample' | 'ai' | 'manual';
    createdAt: string;
    updatedAt: string;
  };
}

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '朝食',
  lunch: '昼食',
  dinner: '夕食',
  snack: '間食',
};

export const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
