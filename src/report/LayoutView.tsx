import type { ReactNode } from 'react';
import type { PartBox } from '../layout/types';
import type { DailyReport, Meal, MealType } from '../types/report';
import { KcalPart, MealPart, NotesPart, NutrientsPart, PfcPart, StatPart, emptyMeal } from './parts';

export interface PartHandlers {
  editing?: boolean;
  onOpenPhoto?: (meal: Meal, index: number) => void;
  onAddPhotos?: (meal: MealType, files: File[]) => void;
  onRemovePhoto?: (meal: MealType, index: number) => void;
}

/** 1つのパーツを描く */
export function renderPart(box: PartBox, report: DailyReport, h: PartHandlers = {}): ReactNode {
  const id = box.id;
  if (id === 'kcal') return <KcalPart report={report} />;
  if (id === 'pfc') return <PfcPart nutrients={report.nutrients} />;
  if (id === 'nutrients') return <NutrientsPart nutrients={report.nutrients} columns={box.nutrients?.columns ?? 1} />;
  if (id === 'notes') return <NotesPart report={report} />;
  if (id.startsWith('stat:')) return <StatPart report={report} kind={id.slice(5) as never} />;
  const type = id.slice(5) as MealType;
  const meal = report.meals.find((m) => m.type === type) ?? emptyMeal(type);
  return (
    <MealPart
      meal={meal}
      options={box.meal}
      editing={h.editing}
      onOpen={(i) => h.onOpenPhoto?.(meal, i)}
      onAddPhotos={(files) => h.onAddPhotos?.(type, files)}
      onRemovePhoto={(i) => h.onRemovePhoto?.(type, i)}
    />
  );
}

/** パーツの間のすき間（px） */
export const PART_GAP = 5;

/**
 * レイアウトに従ってパーツを配置する（iPad 用）。位置と大きさは親要素に対する %。
 * overlay を渡すと各パーツの上に重ねて描く（レイアウト編集画面で使う）。
 */
export function LayoutView({
  boxes,
  report,
  handlers,
  overlay,
  raised,
}: {
  boxes: PartBox[];
  report: DailyReport;
  handlers?: PartHandlers;
  overlay?: (box: PartBox) => ReactNode;
  /** 一番上に重ねて描くパーツ（編集中に選んだもの） */
  raised?: string | null;
}) {
  return (
    <div className="absolute inset-0" style={{ padding: PART_GAP }}>
      <div className="relative h-full w-full">
        {boxes
          .filter((b) => b.visible)
          .map((b) => (
            <div
              key={b.id}
              className="absolute"
              style={{
                left: `${b.x}%`,
                top: `${b.y}%`,
                width: `${b.w}%`,
                height: `${b.h}%`,
                padding: PART_GAP,
                zIndex: b.id === raised ? 10 : undefined,
              }}
            >
              {renderPart(b, report, handlers)}
              {overlay?.(b)}
            </div>
          ))}
      </div>
    </div>
  );
}
