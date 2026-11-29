import { useMemo, useState } from 'react';
import { backupExtras } from '../components/BackupCard';
import { Button, Card } from '../components/Layout';
import { MonthCalendar } from '../components/MonthCalendar';
import { makeBackup } from '../lib/backup';
import { formatJaDate, weekdayJa } from '../lib/date';
import { saveFile } from '../lib/download';
import { fmt } from '../lib/nutrition';
import { navigate } from '../lib/router';
import { storageErrorMessage } from '../store/db';
import { deleteReports, useReports } from '../store/reports';

/** 履歴：カレンダーと一覧。期間で絞り込み、複数の日をまとめて書き出し・削除できる */
export function History() {
  const reports = useReports();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const shown = useMemo(() => reports.filter((r) => (!from || r.date >= from) && (!to || r.date <= to)), [reports, from, to]);
  // 絞り込みで見えていない日は、選んだことにしない
  const chosen = shown.filter((r) => picked.has(r.id));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const stop = () => {
    setSelecting(false);
    setPicked(new Set());
  };

  const remove = async () => {
    const names = chosen.slice(0, 5).map((r) => formatJaDate(r.date)).join('、');
    if (!confirm(`${chosen.length}件のレポートを削除します（${names}${chosen.length > 5 ? ' ほか' : ''}）。写真や元のスクリーンショットも消え、元に戻せません。よろしいですか？`)) return;
    setBusy(true);
    try {
      await deleteReports(chosen.map((r) => r.id));
      stop();
    } catch (e) {
      alert(storageErrorMessage(e).replace('保存', '変更'));
    }
    setBusy(false);
  };

  const exportPicked = async () => {
    setBusy(true);
    try {
      const dates = chosen.map((r) => r.date).sort();
      const blob = await makeBackup(chosen, backupExtras(), false);
      await saveFile(blob, `食事レポート_${dates[0]}_${dates[dates.length - 1]}.json`);
    } catch (e) {
      console.error(e);
      alert('書き出せませんでした。');
    }
    setBusy(false);
  };

  const dateCls = 'min-w-0 rounded-lg border border-gray-300 px-2 py-1.5 text-base';
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[20rem_minmax(0,1fr)]">
      <Card title="カレンダー" className="self-start">
        <MonthCalendar
          reportDates={reports.map((r) => r.date)}
          onSelect={(d) => {
            const r = reports.find((x) => x.date === d);
            if (r) navigate(`/report/${r.id}`);
          }}
        />
      </Card>
      <Card
        title={
          <span className="flex items-center justify-between gap-2">
            <span>
              一覧（{shown.length}件{shown.length !== reports.length && ` / 全${reports.length}件`}）
            </span>
            {reports.length > 0 && (
              <button className="text-sm font-normal text-brand-700 underline" onClick={() => (selecting ? stop() : setSelecting(true))}>
                {selecting ? '選択をやめる' : '選択する'}
              </button>
            )}
          </span>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <input type="date" aria-label="この日から" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={dateCls} />
          〜
          <input type="date" aria-label="この日まで" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={dateCls} />
          {(from || to) && (
            <button
              className="text-gray-500 underline"
              onClick={() => {
                setFrom('');
                setTo('');
              }}
            >
              絞り込みを解除
            </button>
          )}
        </div>

        {selecting && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-brand-50 p-2 text-sm">
            <span className="px-1">{chosen.length}件選択中</span>
            <Button disabled={busy || shown.length === 0} onClick={() => setPicked(new Set(shown.map((r) => r.id)))}>
              すべて選ぶ
            </Button>
            <Button disabled={busy || chosen.length === 0} onClick={() => void exportPicked()}>
              書き出す
            </Button>
            <Button disabled={busy || chosen.length === 0} onClick={() => void remove()} className="text-red-700">
              削除
            </Button>
          </div>
        )}

        {shown.length === 0 ? (
          <p className="text-sm text-gray-500">{reports.length === 0 ? 'まだレポートがありません。' : 'この期間のレポートはありません。'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-gray-500">
                <tr>
                  {selecting && <th className="w-9" />}
                  <th className="py-1">記録日</th>
                  <th className="text-right">摂取</th>
                  <th className="text-right">目標</th>
                  <th className="text-right">健康度</th>
                  <th className="text-right">体重</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => (selecting ? toggle(r.id) : navigate(`/report/${r.id}`))}
                    className="cursor-pointer border-t border-gray-100 hover:bg-brand-50"
                  >
                    {selecting && (
                      <td>
                        <input
                          type="checkbox"
                          readOnly
                          checked={picked.has(r.id)}
                          aria-label={`${formatJaDate(r.date)}を選ぶ`}
                          className="size-5 accent-brand-500"
                        />
                      </td>
                    )}
                    <td className="whitespace-nowrap py-2">
                      {formatJaDate(r.date)}（{weekdayJa(r.date)}）{r.meta.source === 'sample' && <span className="text-xs text-gray-400"> サンプル</span>}
                    </td>
                    <td className="text-right tabular-nums">{fmt(r.summary.intakeKcal)}</td>
                    <td className="text-right tabular-nums">{fmt(r.summary.targetKcal)}</td>
                    <td className="text-right tabular-nums">{fmt(r.summary.healthScore)}</td>
                    <td className="text-right tabular-nums">{fmt(r.summary.weightKg, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
