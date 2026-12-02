import { MEAL_ORDER, type DailyReport } from '../types/report';
import { KcalPart, MealPart, NotesPart, NutrientsPart, PfcPart, StatPart, emptyMeal } from './parts';
import type { PartHandlers } from './LayoutView';

/** スマートフォン用：パーツを縦に並べる（縦スクロール） */
export function DayView({ report, handlers = {} }: { report: DailyReport; handlers?: PartHandlers }) {
  return (
    <div className="grid gap-2.5 p-2.5">
      <KcalPart report={report} />
      <div className="grid grid-cols-2 gap-2.5">
        <StatPart report={report} kind="health" />
        <StatPart report={report} kind="weight" />
        <StatPart report={report} kind="steps" />
        <StatPart report={report} kind="burned" />
      </div>
      {MEAL_ORDER.map((t) => {
        const meal = report.meals.find((m) => m.type === t) ?? emptyMeal(t);
        return (
          <MealPart
            key={t}
            meal={meal}
            flow
            editing={handlers.editing}
            onOpen={(i) => handlers.onOpenPhoto?.(meal, i)}
            onAddPhotos={(files) => handlers.onAddPhotos?.(t, files)}
            onRemovePhoto={(i) => handlers.onRemovePhoto?.(t, i)}
          />
        );
      })}
      <PfcPart nutrients={report.nutrients} />
      {/* 栄養素の数に合わせた高さ（iPhone では縦にスクロールして見る） */}
      <div style={{ height: `${4 + report.nutrients.length * 1.9}rem` }}>
        <NutrientsPart nutrients={report.nutrients} />
      </div>
      <NotesPart report={report} />
    </div>
  );
}
