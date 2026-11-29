import { useEffect, useState } from 'react';
import { makeBackup, parseBackup, restoreBackup, type ParsedBackup } from '../lib/backup';
import { formatJaDate } from '../lib/date';
import { formatBytes, saveFile } from '../lib/download';
import { storageErrorMessage } from '../store/db';
import { exportLayout, importLayout } from '../store/layout';
import { currentReports, useReports } from '../store/reports';
import { restoreSettings, settingsForBackup } from '../store/settings';
import { Button, Card } from './Layout';

/** バックアップに一緒に入れるもの */
export const backupExtras = () => ({ layout: JSON.parse(exportLayout()) as unknown, settings: settingsForBackup() });

const stamp = () => new Date().toLocaleDateString('sv-SE').replace(/-/g, '');

export function BackupCard() {
  const reports = useReports();
  const [withOriginals, setWithOriginals] = useState(false);
  const [file, setFile] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [withSettings, setWithSettings] = useState(false);
  const [usage, setUsage] = useState<string | null>(null);

  useEffect(() => {
    setFile(null); // 内容が変わったら作り直してもらう
    void (async () => {
      const est = await navigator.storage?.estimate?.();
      const kept = await navigator.storage?.persisted?.();
      if (est?.usage != null) setUsage(`使用量：約${formatBytes(est.usage)}${kept ? '（自動で消されない設定になっています）' : ''}`);
    })().catch(() => undefined);
  }, [reports]);

  const make = async () => {
    setBusy(true);
    setMsg(null);
    try {
      setFile(await makeBackup(reports, backupExtras(), withOriginals));
    } catch (e) {
      console.error(e);
      setMsg({ ok: false, text: 'バックアップを作れませんでした。' });
    }
    setBusy(false);
  };

  const pick = async (f: File) => {
    setMsg(null);
    setParsed(null);
    try {
      setParsed(parseBackup(await f.text()));
      setOverwrite(false);
      setWithSettings(false);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const conflicts = parsed ? parsed.reports.filter((r) => reports.some((x) => x.date === r.date)) : [];
  const dates = parsed ? parsed.reports.map((r) => r.date).sort() : [];

  const restore = async () => {
    if (!parsed) return;
    if (overwrite && conflicts.length > 0 && !confirm(`同じ日付の${conflicts.length}件を、バックアップの内容に置き換えます。今の内容は消えます。よろしいですか？`)) return;
    setBusy(true);
    try {
      const before = currentReports().length;
      await restoreBackup(parsed, overwrite);
      if (withSettings) {
        if (parsed.layout) importLayout(JSON.stringify(parsed.layout));
        restoreSettings(parsed.settings);
      }
      const added = currentReports().length - before;
      setMsg({
        ok: true,
        text: `復元しました（追加${added}件${overwrite ? `・置き換え${conflicts.length}件` : conflicts.length ? `・同じ日付の${conflicts.length}件は今のものを残しました` : ''}）。`,
      });
      setParsed(null);
    } catch (e) {
      console.error(e);
      setMsg({ ok: false, text: `${storageErrorMessage(e)} 端末の内容は変わっていません。` });
    }
    setBusy(false);
  };

  return (
    <Card title="バックアップ・復元">
      <p className="text-sm text-gray-600">
        レポート（{reports.length}件）・食事写真・AIの読み取り結果・表示の配置を、1つのJSONファイルにします。接続先と合言葉は入りません。
      </p>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={withOriginals}
          onChange={(e) => {
            setWithOriginals(e.target.checked);
            setFile(null);
          }}
          className="size-5 accent-brand-500"
        />
        元のスクリーンショットも入れる（ファイルが大きくなります）
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {file ? (
          <Button variant="primary" onClick={() => void saveFile(file, `食事レポート_バックアップ_${stamp()}.json`)}>
            ファイルを保存する（{formatBytes(file.size)}）
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || reports.length === 0} onClick={() => void make()}>
            {busy ? '処理中…' : 'バックアップを作る'}
          </Button>
        )}
        <label className="cursor-pointer rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50">
          バックアップから復元
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void pick(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {parsed && (
        <div className="mt-3 grid gap-2 rounded-xl border border-gray-200 p-3 text-sm">
          <div>
            レポート{parsed.reports.length}件{dates.length > 0 && `（${formatJaDate(dates[0])}〜${formatJaDate(dates[dates.length - 1])}）`}・写真{parsed.photos.length}枚
            {parsed.skipped > 0 && <span className="text-amber-700">・読み込めない{parsed.skipped}件は飛ばします</span>}
          </div>
          {conflicts.length > 0 && (
            <div className="grid gap-1">
              <span>同じ日付のレポートが{conflicts.length}件あります。</span>
              <label className="flex items-center gap-2">
                <input type="radio" checked={!overwrite} onChange={() => setOverwrite(false)} className="accent-brand-500" />
                今のものを残す
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={overwrite} onChange={() => setOverwrite(true)} className="accent-brand-500" />
                バックアップの内容に置き換える
              </label>
            </div>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={withSettings} onChange={(e) => setWithSettings(e.target.checked)} className="size-5 accent-brand-500" />
            表示の配置と設定も戻す
          </label>
          <div className="flex gap-2">
            <Button variant="primary" disabled={busy} onClick={() => void restore()}>
              {busy ? '処理中…' : '復元する'}
            </Button>
            <Button onClick={() => setParsed(null)}>やめる</Button>
          </div>
        </div>
      )}
      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-brand-700' : 'text-red-700'}`}>{msg.text}</p>}
      <p className="mt-3 text-xs text-gray-500">
        レポートはこの端末のこのアプリの中だけにあります。ホーム画面のアプリと Safari では別々に保存されます。機種変更や故障に備えて、ときどきバックアップしてください。{usage}
      </p>
    </Card>
  );
}
