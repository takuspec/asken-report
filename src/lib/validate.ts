import { MEAL_LABELS, type DailyReport } from '../types/report';

export interface ValidationIssue {
  level: 'warning' | 'info';
  message: string;
}

/** 合計の許容誤差（kcal）。あすけんの表示は四捨五入されるため少しの差は許容する */
const KCAL_TOLERANCE = 5;

/**
 * データの整合性チェック。値は補正せず、不整合を警告として返すだけにする。
 */
export function validateReport(r: DailyReport): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const meal of r.meals) {
    const known = meal.items.map((i) => i.kcal).filter((k): k is number => k != null);
    if (meal.totalKcal != null && known.length > 0 && known.length === meal.items.length) {
      const sum = known.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - meal.totalKcal) > KCAL_TOLERANCE) {
        issues.push({
          level: 'warning',
          message: `${MEAL_LABELS[meal.type]}：食品の合計 ${sum}kcal と食事全体 ${meal.totalKcal}kcal が一致しません`,
        });
      }
    }
  }

  const mealTotals = r.meals.map((m) => m.totalKcal);
  if (r.summary.intakeKcal != null && mealTotals.length > 0 && mealTotals.every((t) => t != null)) {
    const sum = (mealTotals as number[]).reduce((a, b) => a + b, 0);
    if (Math.abs(sum - r.summary.intakeKcal) > KCAL_TOLERANCE) {
      issues.push({
        level: 'warning',
        message: `食事の合計 ${sum}kcal と摂取カロリー ${r.summary.intakeKcal}kcal が一致しません`,
      });
    }
  }

  const missing: string[] = [];
  if (r.summary.intakeKcal == null) missing.push('摂取カロリー');
  if (r.summary.targetKcal == null) missing.push('目標カロリー');
  if (r.summary.healthScore == null) missing.push('健康度');
  if (r.summary.weightKg == null) missing.push('体重');
  if (r.summary.steps == null) missing.push('歩数');
  if (missing.length) issues.push({ level: 'info', message: `未取得の項目：${missing.join('・')}` });

  for (const note of r.reviewNotes) issues.push({ level: 'info', message: `要確認：${note}` });

  return issues;
}
