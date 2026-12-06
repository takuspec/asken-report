import { useState } from 'react';
import { BackupCard } from '../components/BackupCard';
import { Card } from '../components/Layout';
import { navigate } from '../lib/router';
import { formatUsd } from '../ai/pricing';
import { MODEL_OPTIONS, updateSettings, useSettings } from '../store/settings';
import { clearUsage, useUsageRecords, type UsageRecord } from '../store/usage';

export function Settings() {
  const s = useSettings();
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <Card title="1日の区切り">
        <div className="grid gap-2">
          {([0, 9] as const).map((h) => (
            <label key={h} className="flex items-center gap-2">
              <input
                type="radio"
                name="boundary"
                checked={s.dayBoundaryHour === h}
                onChange={() => updateSettings({ dayBoundaryHour: h })}
                className="accent-brand-500"
              />
              {h === 0 ? '午前0時（通常）' : '午前9時（夜勤向け）'}
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500">
          新規作成時の「今日」の日付に使います。あすけんから読み取った記録日や食事区分は変更しません。変更したい場合は編集画面で手動で直してください。
        </p>
      </Card>

      <Card title="表示の配置（iPad）">
        <p className="text-sm text-gray-600">1日分の表示画面のパーツの位置や大きさを、横向き・縦向きそれぞれ自由に変えられます。</p>
        <button
          onClick={() => navigate('/layout')}
          className="mt-3 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-bold text-white"
        >
          配置を編集する
        </button>
      </Card>

      <ApiKeyCard />

      <Card title="画像解析のモデル">
        <select
          value={s.model}
          onChange={(e) => updateSettings({ model: e.target.value })}
          className="w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
        >
          {MODEL_OPTIONS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <p className="mt-2 text-xs text-gray-500">料金：{MODEL_OPTIONS.find((m) => m.id === s.model)?.price}</p>
      </Card>

      <UsageCard />

      <BackupCard />
      <p className="text-center text-xs text-gray-400">アプリの版：{new Date(__BUILD_TIME__).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })}</p>
    </div>
  );
}

/** Claude の API キー */
function ApiKeyCard() {
  const s = useSettings();
  const [text, setText] = useState('');
  const key = text.trim();
  const odd = key !== '' && !/^sk-ant-[\w-]+$/.test(key);
  return (
    <Card title="AI解析（Claude）">
      {s.apiKey ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>APIキー：登録済み（末尾 {s.apiKey.slice(-4)}）</span>
          <button
            className="text-red-700 underline"
            onClick={() => {
              if (confirm('この端末からAPIキーを消しますか？')) updateSettings({ apiKey: '' });
            }}
          >
            消す
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1 text-sm">
            APIキー
            <input
              type="password"
              value={text}
              placeholder="sk-ant-…"
              onChange={(e) => setText(e.target.value)}
              className="rounded-xl border border-gray-300 px-3 py-2 text-base"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <button
            disabled={!key || odd}
            onClick={() => {
              updateSettings({ apiKey: key });
              setText('');
            }}
            className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40"
          >
            登録
          </button>
        </div>
      )}
      {odd && <p className="mt-2 text-sm text-red-700">「sk-ant-」で始まるキーを、そのまま貼り付けてください。</p>}
      <p className="mt-3 text-xs text-gray-500">
        Claude Console で作ったキーを入れます。キーはこの端末にだけ保存され、バックアップには入りません。解析するときだけ、スクリーンショットが Anthropic に直接送られ、使った分の料金がかかります。
        未登録のときは見本の結果になります。
      </p>
    </Card>
  );
}

/** API 利用量（トークン数と推定料金） */
function UsageCard() {
  const records = useUsageRecords();
  const real = records.filter((r) => !r.demo);
  const sum = (f: (r: UsageRecord) => number) => real.reduce((a, r) => a + f(r), 0);
  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = real.filter((r) => r.at.startsWith(month));
  return (
    <Card title="API の利用量">
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat label="解析回数" value={`${real.length}回`} />
        <Stat label="入力トークン" value={sum((r) => r.usage.input_tokens + r.usage.cache_creation_input_tokens + r.usage.cache_read_input_tokens).toLocaleString()} />
        <Stat label="出力トークン" value={sum((r) => r.usage.output_tokens).toLocaleString()} />
        <Stat label="推定料金（合計）" value={formatUsd(sum((r) => r.costUsd ?? 0))} />
      </dl>
      <p className="mt-2 text-xs text-gray-500">
        今月：{thisMonth.length}回・推定 {formatUsd(thisMonth.reduce((a, r) => a + (r.costUsd ?? 0), 0))}。推定料金は公開されている単価からの概算で、実際の請求額とは異なることがあります。
      </p>
      {real.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <thead className="text-left text-xs text-gray-500">
              <tr>
                <th className="py-1 font-normal">日時</th>
                <th className="font-normal">モデル</th>
                <th className="text-right font-normal">画像</th>
                <th className="text-right font-normal">入力</th>
                <th className="text-right font-normal">出力</th>
                <th className="text-right font-normal">推定料金</th>
              </tr>
            </thead>
            <tbody>
              {real.slice(0, 20).map((r) => (
                <tr key={r.at} className="border-t border-gray-100">
                  <td className="py-1">{new Date(r.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{r.model.replace('claude-', '')}</td>
                  <td className="text-right tabular-nums">{r.images}</td>
                  <td className="text-right tabular-nums">{(r.usage.input_tokens + r.usage.cache_creation_input_tokens + r.usage.cache_read_input_tokens).toLocaleString()}</td>
                  <td className="text-right tabular-nums">{r.usage.output_tokens.toLocaleString()}</td>
                  <td className="text-right tabular-nums">{formatUsd(r.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {records.length > 0 && (
        <button
          className="mt-3 text-xs text-gray-500 underline"
          onClick={() => {
            if (confirm('利用量の記録を消しますか？（解析結果やレポートは消えません）')) clearUsage();
          }}
        >
          記録を消す
        </button>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="font-bold tabular-nums">{value}</dd>
    </div>
  );
}
