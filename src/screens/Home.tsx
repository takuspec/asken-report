import { useState } from 'react';
import { Button, Card } from '../components/Layout';
import { MonthCalendar } from '../components/MonthCalendar';
import { sampleHeavy, sampleNormal } from '../data/sample';
import { formatJaDate, weekdayJa } from '../lib/date';
import { fmt } from '../lib/nutrition';
import { navigate } from '../lib/router';
import { storageErrorMessage } from '../store/db';
import { useImportState } from '../store/importDraft';
import { createFromSample, useReports } from '../store/reports';
import { logicalToday, useSettings } from '../store/settings';

const SAMPLES = { normal: sampleNormal, heavy: sampleHeavy };

export function Home() {
  const reports = useReports();
  const settings = useSettings();
  const [date, setDate] = useState(() => logicalToday(settings.dayBoundaryHour));
  const [base, setBase] = useState<keyof typeof SAMPLES>('normal');

  const { draft, images } = useImportState();

  const create = async () => {
    if (!date) return;
    if (reports.some((r) => r.date === date) && !confirm(`${formatJaDate(date)}のレポートをサンプルで置き換えます。元の内容は消えます。よろしいですか？`)) return;
    try {
      const r = await createFromSample(SAMPLES[base], date);
      navigate(`/report/${r.id}`);
    } catch (e) {
      alert(storageErrorMessage(e));
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid content-start gap-4">
        {draft ? (
          <Card>
            <p className="text-sm">確認途中のレポートがあります（{formatJaDate(draft.report.date)}）。</p>
            <Button variant="primary" className="mt-2" onClick={() => navigate('/edit/draft')}>
              続きから確認する
            </Button>
          </Card>
        ) : (
          images.length > 0 && (
            <Card>
              <p className="text-sm">登録した画像が{images.length}枚残っています。</p>
              <Button className="mt-2" onClick={() => navigate(`/import?date=${date}`)}>
                画像の登録に戻る
              </Button>
            </Card>
          )
        )}
        <Card title="新規レポート作成">
          <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end">
            <label className="grid gap-1 text-sm">
              記録日
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-xl border border-gray-300 px-3 py-2"
              />
            </label>
            <label className="grid gap-1 text-sm">
              元にするサンプル
              <select
                value={base}
                onChange={(e) => setBase(e.target.value as keyof typeof SAMPLES)}
                className="rounded-xl border border-gray-300 px-3 py-2"
              >
                <option value="normal">標準的な1日</option>
                <option value="heavy">夜勤・品目が多い日</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => navigate(`/import?date=${date}`)}>
              スクリーンショットから作成
            </Button>
            <Button onClick={() => void create()}>サンプルデータで作成</Button>
          </div>
          <p className="mt-3 text-xs text-gray-500">
            記録日はスクリーンショットから読み取ります（読み取れないときは上の日付を使います）。レポートはこの端末の中に保存されます。
          </p>
        </Card>

        <Card title="最近のレポート">
          {reports.length === 0 ? (
            <p className="text-sm text-gray-500">まだレポートがありません。上の「スクリーンショットから作成」から始めてください。</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {reports.slice(0, 8).map((r) => (
                <li key={r.id}>
                  <button
                    onClick={() => navigate(`/report/${r.id}`)}
                    className="flex w-full items-center gap-3 rounded-xl border border-gray-200 p-3 text-left hover:border-brand-200 hover:bg-brand-50"
                  >
                    <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                      <span className="text-lg font-bold leading-none">{r.date.slice(8)}</span>
                      <span className="text-[10px] leading-none">{weekdayJa(r.date)}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold">{formatJaDate(r.date)}</div>
                      <div className="text-xs text-gray-500">
                        {fmt(r.summary.intakeKcal)} kcal ・ 健康度 {fmt(r.summary.healthScore)}点
                        {r.meta.source === 'sample' && ' ・ サンプル'}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card title="カレンダー">
          <MonthCalendar
            reportDates={reports.map((r) => r.date)}
            onSelect={(d) => {
              const r = reports.find((x) => x.date === d);
              if (r) navigate(`/report/${r.id}`);
            }}
          />
        </Card>
        <Card title="設定">
          <p className="text-sm text-gray-600">
            1日の区切り：{settings.dayBoundaryHour === 9 ? '午前9時（夜勤向け）' : '午前0時'}
          </p>
          <Button className="mt-3" onClick={() => navigate('/settings')}>
            設定を開く
          </Button>
        </Card>
      </div>
    </div>
  );
}
