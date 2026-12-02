import { useEffect, useState } from 'react';
import { AnalyzeError, analyzeImages, findCached, IMAGES_PER_REQUEST, type Progress } from '../ai/client';
import { extractionToReport } from '../ai/convert';
import { hashBuffer } from '../ai/images';
import { Button, Card } from '../components/Layout';
import { navigate } from '../lib/router';
import { uid } from '../lib/binary';
import { readPhotoInfo } from '../lib/exif';
import type { PendingRec } from '../store/db';
import { addImages, moveImage, removeImages, setDraft, useImportState } from '../store/importDraft';
import { logicalToday, MODEL_OPTIONS, useSettings } from '../store/settings';

/** 画像登録画面：スクリーンショットをまとめて登録し、AI で解析する */
export function ImportScreen({ fallbackDate }: { fallbackDate?: string | null }) {
  const { images: all, draft, persistFailed } = useImportState();
  /** 解析に送るスクリーンショット */
  const images = all.filter((i) => i.kind === 'shot');
  /** 一緒に登録する食事写真（送らない） */
  const foods = all.filter((i) => i.kind === 'food');
  const settings = useSettings();
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [foodNotice, setFoodNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const busy = progress != null && progress.step !== 'done';

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [busy]);

  const demo = !settings.apiKey;
  const modelLabel = MODEL_OPTIONS.find((m) => m.id === settings.model)?.label ?? settings.model;
  const cached = images.length > 0 && findCached(demo ? 'demo' : settings.model, images.map((i) => i.hash));

  /** 画像を登録する。スクリーンショットの欄にカメラの写真が混じっていたら、食事写真のほうに回す */
  const onFiles = async (files: FileList | File[], kind: 'shot' | 'food') => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    const added: PendingRec[] = [];
    let failed = 0;
    let moved = 0;
    let dup = 0;
    const known = new Set(all.map((i) => i.hash));
    for (const f of list) {
      let data: ArrayBuffer;
      let hash: string;
      try {
        data = await f.arrayBuffer();
        hash = await hashBuffer(data);
      } catch {
        failed++;
        continue;
      }
      if (known.has(hash)) {
        dup++;
        continue;
      }
      known.add(hash);
      const food = kind === 'food' || readPhotoInfo(data).camera;
      if (food && kind === 'shot') moved++;
      added.push({ id: uid(), hash, name: f.name, type: f.type, data, ...(food ? { kind: 'food' as const } : {}) });
    }
    void addImages(added);
    const text =
      [
        dup > 0 && `同じ画像が${dup}枚含まれていたため、登録しませんでした。`,
        failed > 0 && `読み込めない画像が${failed}枚ありました。`,
        moved > 0 && `カメラで撮った写真${moved}枚は、食事写真のほうに入れました。`,
      ]
        .filter(Boolean)
        .join(' ') || null;
    if (kind === 'shot') setNotice(text);
    else setFoodNotice(text);
    setError(null);
  };

  const run = async (force = false) => {
    if (draft && !confirm('確認途中のレポートがあります。新しい解析結果に置き換えますか？')) return;
    setError(null);
    setStartedAt(Date.now());
    // 解析中に画面が消えると通信が切れるため、消えないようにする（使えない端末では何もしない）
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      const out = await analyzeImages(images, settings, setProgress, { force });
      const report = extractionToReport(out.extraction, fallbackDate || logicalToday(settings.dayBoundaryHour));
      setDraft({
        report,
        extraction: out.extraction,
        model: out.demo ? 'demo' : settings.model,
        analyzedAt: new Date().toISOString(),
        hashes: images.map((i) => i.hash),
        warnings: out.warnings,
        usage: out.usage,
        cached: out.cached,
        demo: out.demo,
        food: foods.map((f) => f.id),
      });
      navigate('/edit/draft');
    } catch (e) {
      setProgress(null);
      setError(e instanceof AnalyzeError ? e.message : '解析中にエラーが発生しました。もう一度お試しください。');
    } finally {
      void lock?.release().catch(() => undefined);
    }
  };

  const elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const batches = Math.ceil(images.length / IMAGES_PER_REQUEST);

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex items-center gap-2">
        <Button onClick={() => navigate('/')}>‹ ホーム</Button>
        <h1 className="text-lg font-bold">スクリーンショットから作成</h1>
      </div>

      <Card>
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void onFiles(e.dataTransfer.files, 'shot');
          }}
          className={`grid cursor-pointer place-items-center gap-1 rounded-2xl border-2 border-dashed px-4 py-8 text-center ${
            dragOver ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:bg-gray-50'
          } ${busy ? 'pointer-events-none opacity-50' : ''}`}
        >
          <span className="text-base font-bold text-brand-700">あすけんのスクリーンショットを選ぶ</span>
          <span className="text-sm text-gray-500">まとめて選べます（ここにドラッグ＆ドロップも可）。1日分を10枚程度までが目安です。</span>
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            disabled={busy}
            onChange={(e) => {
              if (e.target.files) void onFiles(e.target.files, 'shot');
              e.target.value = '';
            }}
          />
        </label>
        {notice && <p className="mt-2 text-sm text-amber-700">{notice}</p>}
        {persistFailed && <p className="mt-2 text-sm text-red-700">登録した画像を端末に保存できませんでした。アプリを閉じると消えることがあります。</p>}
      </Card>

      {images.length > 0 && (
        <Card
          title={
            <span className="flex items-center justify-between">
              <span>登録した画像（{images.length}枚）</span>
              <button className="text-sm font-normal text-gray-500 underline" onClick={() => removeImages(images.map((i) => i.id))} disabled={busy}>
                すべて外す
              </button>
            </span>
          }
        >
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {images.map((im, i) => (
              <li key={im.id} className="grid gap-1.5">
                <div className="relative overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
                  <img src={im.url} alt={im.name} className="aspect-[9/16] w-full object-contain" />
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 text-xs font-bold text-white">{i + 1}</span>
                </div>
                <div className="flex gap-1">
                  <IconButton label="前へ" disabled={busy || i === 0} onClick={() => moveImage(im.id, -1)}>
                    ‹
                  </IconButton>
                  <IconButton label="後ろへ" disabled={busy || i === images.length - 1} onClick={() => moveImage(im.id, 1)}>
                    ›
                  </IconButton>
                  <IconButton label="外す" danger disabled={busy} onClick={() => removeImages([im.id])}>
                    ×
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-gray-500">並び順は解析結果に影響しません（確認しやすい順に並べ替えられます）。</p>
        </Card>
      )}

      <Card title={`食事写真（任意${foods.length > 0 ? `・${foods.length}枚` : ''}）`}>
        <label
          className={`grid cursor-pointer place-items-center gap-1 rounded-2xl border-2 border-dashed border-gray-300 px-4 py-5 text-center hover:bg-gray-50 ${busy ? 'pointer-events-none opacity-50' : ''}`}
        >
          <span className="font-bold text-brand-700">食事写真を選ぶ</span>
          <span className="text-xs text-gray-500">
            スクリーンショットと一緒に登録できます。写真は Claude に送らず、解析のあとで撮影時刻から朝・昼・夕・間食に振り分けます。
          </span>
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            disabled={busy}
            onChange={(e) => {
              if (e.target.files) void onFiles(e.target.files, 'food');
              e.target.value = '';
            }}
          />
        </label>
        {foodNotice && <p className="mt-2 text-sm text-amber-700">{foodNotice}</p>}
        {foods.length > 0 && (
          <>
            <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
              {foods.map((im) => (
                <li key={im.id} className="relative">
                  <img src={im.url} alt={im.name} className="aspect-square w-full rounded-lg bg-gray-100 object-cover" />
                  <button
                    aria-label="外す"
                    disabled={busy}
                    onClick={() => removeImages([im.id])}
                    className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-xs text-white"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <button className="mt-2 text-sm text-gray-500 underline" onClick={() => removeImages(foods.map((i) => i.id))} disabled={busy}>
              食事写真をすべて外す
            </button>
          </>
        )}
      </Card>

      <Card title="AI解析">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-gray-500">送り先</dt>
          <dd>{demo ? '見本の結果を返します（画像は送りません）' : 'この端末から Claude（Anthropic）へ直接送ります'}</dd>
          <dt className="text-gray-500">モデル</dt>
          <dd>{demo ? '—' : modelLabel}</dd>
          <dt className="text-gray-500">送信</dt>
          <dd>
            {images.length}枚
            {batches > 1 && `（${IMAGES_PER_REQUEST}枚ずつ${batches}回に分けて送ります）`}
            ・長辺1568pxに縮小して送ります
            {foods.length > 0 && `（食事写真${foods.length}枚は送りません）`}
          </dd>
        </dl>
        {demo && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            APIキーが未設定のため、登録した画像とは関係のない見本の結果になります。「設定」でAPIキーを入れると、実際に読み取ります。
          </p>
        )}
        {cached && (
          <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">
            この画像の組み合わせは解析済みです。「AI解析」を押すと前回の結果を使います（APIは使いません）。
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy || images.length === 0} onClick={() => void run(false)}>
            {busy ? '解析中…' : 'AI解析'}
          </Button>
          {cached && (
            <Button disabled={busy} onClick={() => void run(true)}>
              もう一度解析する
            </Button>
          )}
          <Button disabled={busy} onClick={() => navigate('/settings')}>
            設定
          </Button>
        </div>

        {busy && progress && (
          <div className="mt-4 grid gap-2 rounded-xl border border-gray-200 p-3 text-sm">
            {progress.step === 'prepare' && (
              <>
                <div>
                  画像を準備しています（{progress.done} / {progress.total}）
                </div>
                <Bar value={progress.done / progress.total} />
              </>
            )}
            {progress.step === 'send' && (
              <>
                <div>
                  {demo ? 'デモの解析結果を作っています' : 'Claude が画像を読み取っています'}
                  {progress.batches > 1 && `（${progress.batch} / ${progress.batches}回目）`}
                  ・{elapsed}秒経過
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                  <div className="h-full w-1/3 animate-pulse rounded-full bg-brand-500" />
                </div>
                {!demo && <div className="text-xs text-gray-500">画像の枚数によっては1〜2分かかります。終わるまで、このアプリを開いたままにしてください。</div>}
              </>
            )}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
            <b>解析できませんでした。</b> {error}
            <div className="mt-1 text-xs">登録した画像はそのまま残っています。</div>
            <Button className="mt-2" onClick={() => void run(false)}>
              再試行
            </Button>
          </div>
        )}
      </Card>
      <UsageHint />
    </div>
  );
}

function UsageHint() {
  return (
    <p className="text-xs text-gray-500">
      解析ごとのトークン数と推定料金は、解析後の確認画面と「設定」で確認できます。
    </p>
  );
}

function Bar({ value }: { value: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
      <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

function IconButton({
  children,
  label,
  onClick,
  disabled,
  danger,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex-1 rounded-lg border py-1 text-base leading-none disabled:opacity-30 ${
        danger ? 'border-red-200 text-red-600' : 'border-gray-300 text-gray-600'
      }`}
    >
      {children}
    </button>
  );
}
