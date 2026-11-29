import { useEffect, useState } from 'react';
import { formatJaDate, weekdayJa } from '../lib/date';
import { orientForMeal, resizeImage } from '../lib/image';
import { navigate } from '../lib/router';
import { validateReport } from '../lib/validate';
import { DayView } from '../report/DayView';
import { LayoutView, type PartHandlers } from '../report/LayoutView';
import { PhotoViewer } from '../report/parts';
import { useLayout } from '../store/layout';
import { useSettings } from '../store/settings';
import { storageErrorMessage } from '../store/db';
import { findReport, updateReport, useReports } from '../store/reports';
import { useViewport } from '../lib/viewport';
import { MEAL_ORDER, type Meal, type MealType } from '../types/report';

/** 1日分の表示画面。iPad では画面いっぱいに表示し、前日・翌日へ移動できる */
export function ReportScreen({ id }: { id: string }) {
  const reports = useReports();
  const report = findReport(reports, id);
  const saved = reports.some((r) => r.id === id);
  const [editing, setEditing] = useState(false);
  const [zoom, setZoom] = useState<{ meal: Meal; index: number } | null>(null);
  const layout = useLayout();
  const { photoTurn } = useSettings();
  const vp = useViewport();

  useEffect(() => {
    if (report) document.title = `食事レポート ${report.date}`;
    return () => {
      document.title = '食事・健康管理レポート';
    };
  }, [report]);

  if (!report) {
    return (
      <div className="p-6">
        <p>レポートが見つかりません。</p>
        <button className="mt-3 rounded-xl border px-4 py-2" onClick={() => navigate('/')}>
          ホームへ戻る
        </button>
      </div>
    );
  }

  // 日付順（古い→新しい）で前後の日を探す
  const ordered = [...reports].sort((a, b) => a.date.localeCompare(b.date));
  const idx = ordered.findIndex((r) => r.id === id);
  const prev = ordered[idx - 1];
  const next = idx >= 0 ? ordered[idx + 1] : undefined;

  const updateMeal = (type: MealType, fn: (m: Meal) => Meal) => {
    void updateReport(id, (r) => ({
      ...r,
      meals: MEAL_ORDER.map(
        (t) => r.meals.find((m) => m.type === t) ?? { type: t, time: null, totalKcal: null, items: [], photos: [] },
      ).map((m) => (m.type === type ? fn(m) : m)),
    })).catch((e) => alert(storageErrorMessage(e)));
  };

  const addPhotos = async (type: MealType, files: File[]) => {
    try {
      const urls = await Promise.all(files.map(async (f) => orientForMeal(await resizeImage(f), type, photoTurn)));
      updateMeal(type, (m) => ({ ...m, photos: [...m.photos, ...urls] }));
    } catch {
      alert('写真を読み込めませんでした。');
    }
  };

  const issues = editing ? validateReport(report) : [];

  const handlers: PartHandlers = {
    editing,
    onOpenPhoto: (meal, index) => setZoom({ meal, index }),
    onAddPhotos: (t, files) => void addPhotos(t, files),
    onRemovePhoto: (t, i) => updateMeal(t, (m) => ({ ...m, photos: m.photos.filter((_, k) => k !== i) })),
  };

  return (
    <div className="flex min-h-dvh flex-col bg-gray-100 md:h-dvh">
      <header className="safe-top shrink-0 border-b border-gray-200 bg-white">
        <div className="flex h-13 items-center gap-2 px-3">
          <button onClick={() => navigate('/')} className="whitespace-nowrap rounded-lg px-2 py-2 text-sm text-gray-600 hover:bg-gray-100 sm:px-3">
            ‹<span className="hidden sm:inline"> ホーム</span>
          </button>
          <div className="mx-auto flex items-center sm:gap-1">
            <DayButton label="前の日" disabled={!prev} onClick={() => prev && navigate(`/report/${prev.id}`)}>
              ‹
            </DayButton>
            <h1 className="whitespace-nowrap text-center text-base font-bold sm:min-w-[11em] sm:text-lg">
              {formatJaDate(report.date)}
              <span className="ml-1 text-sm font-normal text-gray-500 sm:text-base">（{weekdayJa(report.date)}）</span>
            </h1>
            <DayButton label="次の日" disabled={!next} onClick={() => next && navigate(`/report/${next.id}`)}>
              ›
            </DayButton>
          </div>
          {editing && (
            <button
              onClick={() => navigate(`/edit/${encodeURIComponent(report.id)}`)}
              className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-brand-700 hover:bg-brand-50"
            >
              内容を修正
            </button>
          )}
          {editing && vp.tablet && (
            <button
              onClick={() => navigate(`/layout?report=${encodeURIComponent(report.id)}`)}
              className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-brand-700 hover:bg-brand-50"
            >
              配置を変える
            </button>
          )}
          {!saved && <span className="whitespace-nowrap px-3 text-sm text-gray-500">見本</span>}
          <button
            hidden={!saved}
            onClick={() => setEditing((v) => !v)}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold ${
              editing ? 'bg-brand-500 text-white' : 'text-brand-700 hover:bg-brand-50'
            }`}
          >
            {editing ? '完了' : '編集'}
          </button>
        </div>
        {editing && issues.length > 0 && (
          <ul className="grid gap-1 border-t border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            {issues.map((i) => (
              <li key={i.message}>{i.message}</li>
            ))}
          </ul>
        )}
      </header>
      {vp.tablet ? (
        <div className="relative min-h-0 flex-1">
          <LayoutView boxes={layout[vp.orientation]} report={report} handlers={handlers} />
        </div>
      ) : (
        <DayView report={report} handlers={handlers} />
      )}
      {zoom && <PhotoViewer meal={zoom.meal} start={zoom.index} onClose={() => setZoom(null)} />}
    </div>
  );
}

function DayButton({
  children,
  label,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-full text-2xl text-brand-700 hover:bg-brand-50 disabled:text-gray-300 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}
