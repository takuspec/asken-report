import { NavMenu } from '../components/Layout';
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { PART_LABELS, PART_ORDER, type MealOptions, type Orientation, type PartBox, type PartId } from '../layout/types';
import { navigate } from '../lib/router';
import { formatJaDate } from '../lib/date';
import { LayoutView } from '../report/LayoutView';
import { exportLayout, importLayout, resetBoxes, setBoxes, useLayout } from '../store/layout';
import { sampleReports } from '../data/sample';
import { useReports } from '../store/reports';

/**
 * レイアウト編集画面。iPad と同じ大きさの枠の中で、パーツを動かしたり大きさを変えたりする。
 * 変更はすぐ保存され、表示画面にそのまま反映される。
 */

const DEVICES = [
  { id: 'ipad-l', label: 'iPad 横（1180×820）', w: 1180, h: 820 },
  { id: 'ipad-p', label: 'iPad 縦（820×1180）', w: 820, h: 1180 },
  { id: 'mini-l', label: 'iPad mini 横（1133×744）', w: 1133, h: 744 },
  { id: 'mini-p', label: 'iPad mini 縦（744×1133）', w: 744, h: 1133 },
  { id: 'pro-l', label: 'iPad Pro 13インチ 横（1376×1032）', w: 1376, h: 1032 },
  { id: 'pro-p', label: 'iPad Pro 13インチ 縦（1032×1376）', w: 1032, h: 1376 },
];

/** 表示画面の上部バーの高さ（px） */
const TOPBAR = 53;
/** 位置・大きさのきざみ（%） */
const SNAP = 0.5;
const MIN_SIZE = 4;

type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function initialDevice(): string {
  const tablet = window.innerWidth >= 700;
  if (!tablet) return 'ipad-l';
  return window.innerWidth >= window.innerHeight ? 'ipad-l' : 'ipad-p';
}

export function LayoutEditor({ query }: { query: URLSearchParams }) {
  const saved = useReports();
  // 保存済みの日に加えて、見本の日でも配置を確認できるようにする
  const reports = useMemo(() => [...saved, ...sampleReports], [saved]);
  const layout = useLayout();
  const [deviceId, setDeviceId] = useState(initialDevice);
  const [reportId, setReportId] = useState(() => query.get('report') ?? reports[0]?.id ?? '');
  const [selected, setSelected] = useState<PartId | null>('meal:breakfast');
  const [draft, setDraft] = useState<PartBox[] | null>(null);
  const [dialog, setDialog] = useState<'export' | 'import' | null>(null);

  const device = DEVICES.find((d) => d.id === deviceId) ?? DEVICES[0];
  const orientation: Orientation = device.w >= device.h ? 'landscape' : 'portrait';
  const boxes = draft ?? layout[orientation];
  const report = reports.find((r) => r.id === reportId) ?? reports[0];
  const sel = boxes.find((b) => b.id === selected);

  const update = (id: PartId, patch: Partial<PartBox>) =>
    setBoxes(
      orientation,
      boxes.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    );

  /* ---- 枠を画面に合わせて縮小表示する ---- */
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setScale(Math.min((width - 24) / device.w, (height - 24) / device.h, 1));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [device.w, device.h]);

  /* ---- ドラッグで移動・大きさ変更 ---- */
  const areaRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: PartId; handle: Handle; sx: number; sy: number; rect: DOMRect; start: PartBox } | null>(null);

  const onDown = (e: RPointerEvent, id: PartId, handle: Handle) => {
    e.preventDefault();
    e.stopPropagation();
    const area = areaRef.current?.querySelector<HTMLElement>('.relative.h-full.w-full');
    const start = boxes.find((b) => b.id === id);
    if (!area || !start) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    setSelected(id);
    dragRef.current = { id, handle, sx: e.clientX, sy: e.clientY, rect: area.getBoundingClientRect(), start };
    setDraft(boxes);
  };

  const onMove = (e: RPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = ((e.clientX - d.sx) / d.rect.width) * 100;
    const dy = ((e.clientY - d.sy) / d.rect.height) * 100;
    const s = d.start;
    let { x, y, w, h } = s;
    if (d.handle === 'move') {
      x = clamp(snap(s.x + dx), 0, 100 - s.w);
      y = clamp(snap(s.y + dy), 0, 100 - s.h);
    } else {
      if (d.handle.includes('e')) w = clamp(snap(s.w + dx), MIN_SIZE, 100 - s.x);
      if (d.handle.includes('s')) h = clamp(snap(s.h + dy), MIN_SIZE, 100 - s.y);
      if (d.handle.includes('w')) {
        x = clamp(snap(s.x + dx), 0, s.x + s.w - MIN_SIZE);
        w = s.x + s.w - x;
      }
      if (d.handle.includes('n')) {
        y = clamp(snap(s.y + dy), 0, s.y + s.h - MIN_SIZE);
        h = s.y + s.h - y;
      }
    }
    setDraft((cur) => (cur ?? boxes).map((b) => (b.id === d.id ? { ...b, x, y, w, h } : b)));
  };

  const onUp = () => {
    if (dragRef.current && draft) setBoxes(orientation, draft);
    dragRef.current = null;
    setDraft(null);
  };

  const overlay = (b: PartBox) => {
    const on = b.id === selected;
    return (
      <div
        className={`absolute inset-[5px] touch-none rounded-[14px] ${
          on ? 'cursor-move border-2 border-brand-500 bg-brand-500/5' : 'cursor-pointer border-2 border-dashed border-sky-400/70 hover:bg-sky-400/5'
        }`}
        onPointerDown={(e) => onDown(e, b.id, 'move')}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <span
          className={`pointer-events-none absolute left-1 top-1 rounded-md px-1.5 py-0.5 font-bold text-white ${
            on ? 'bg-brand-500' : 'bg-sky-500/80'
          }`}
          style={{ fontSize: 12 / Math.max(scale, 0.5) }}
        >
          {PART_LABELS[b.id]}
        </span>
        {on &&
          (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as Handle[]).map((hd) => (
            <span
              key={hd}
              onPointerDown={(e) => onDown(e, b.id, hd)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              className="absolute rounded-full border-2 border-white bg-brand-500 shadow"
              style={{ ...handlePos(hd), width: 22 / scale, height: 22 / scale, margin: -11 / scale, cursor: `${hd}-resize` }}
            />
          ))}
      </div>
    );
  };

  const visibleCount = useMemo(() => boxes.filter((b) => b.visible).length, [boxes]);

  if (!report) {
    return <div className="p-6">表示するレポートがありません。</div>;
  }

  return (
    <div className="flex h-dvh flex-col bg-gray-200">
      <header className="safe-top shrink-0 border-b border-gray-200 bg-white">
        <div className="flex h-13 items-center gap-2 px-3">
          <button onClick={() => history.back()} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100">
            ‹ 戻る
          </button>
          <h1 className="font-bold">表示の配置</h1>
          <span className="text-xs text-gray-500">
            {orientation === 'landscape' ? '横向き' : '縦向き'}の配置を編集中（自動保存）
          </span>
          <div className="ml-auto flex gap-2">
            <button className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm" onClick={() => setDialog('import')}>
              貼り付け
            </button>
            <button className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-bold text-white" onClick={() => setDialog('export')}>
              レイアウトをコピー
            </button>
            <NavMenu path="/layout" />
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* 枠 */}
        <div ref={stageRef} className="relative min-w-0 flex-1 overflow-hidden" onPointerDown={() => setSelected(null)}>
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden rounded-[18px] bg-gray-100 shadow-xl ring-8 ring-gray-800"
            style={{ width: device.w, height: device.h, transform: `translate(-50%, -50%) scale(${scale})` }}
          >
            <div
              className="flex items-center justify-center border-b border-gray-200 bg-white font-bold"
              style={{ height: TOPBAR }}
            >
              {formatJaDate(report.date)}
            </div>
            <div ref={areaRef} className="relative" style={{ height: device.h - TOPBAR }} onPointerDown={(e) => e.stopPropagation()}>
              <LayoutView boxes={boxes} report={report} overlay={overlay} raised={selected} />
            </div>
          </div>
        </div>

        {/* 設定パネル */}
        <aside className="w-72 shrink-0 overflow-y-auto border-l border-gray-200 bg-white p-3 text-sm">
          <Field label="画面の大きさ">
            <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} className="w-full rounded-lg border border-gray-300 px-2 py-1.5">
              {DEVICES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-gray-500">横向き・縦向きで別々の配置です。同じ向きならどの大きさにも同じ配置（%）が使われます。</p>
          </Field>
          <Field label="表示する日">
            <select value={report.id} onChange={(e) => setReportId(e.target.value)} className="w-full rounded-lg border border-gray-300 px-2 py-1.5">
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatJaDate(r.date)}
                  {sampleReports.includes(r) ? '（見本）' : ''}
                </option>
              ))}
            </select>
          </Field>

          <Field label={`パーツ（表示 ${visibleCount} / ${boxes.length}）`}>
            <ul className="grid gap-0.5">
              {PART_ORDER.map((id) => {
                const b = boxes.find((x) => x.id === id)!;
                return (
                  <li key={id} className={`flex items-center gap-2 rounded-lg px-2 py-1 ${selected === id ? 'bg-brand-50' : ''}`}>
                    <input
                      type="checkbox"
                      checked={b.visible}
                      onChange={(e) => update(id, { visible: e.target.checked })}
                      className="size-4 accent-brand-500"
                      aria-label={`${PART_LABELS[id]}を表示`}
                    />
                    <button className="flex-1 text-left" onClick={() => setSelected(id)}>
                      {PART_LABELS[id]}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Field>

          {sel && (
            <Field label={`「${PART_LABELS[sel.id]}」の設定`}>
              <div className="grid grid-cols-4 gap-1.5">
                {(['x', 'y', 'w', 'h'] as const).map((k) => (
                  <label key={k} className="grid gap-0.5 text-xs text-gray-500">
                    {{ x: '左', y: '上', w: '幅', h: '高さ' }[k]}
                    <input
                      type="number"
                      step={SNAP}
                      value={sel[k]}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) update(sel.id, { [k]: clamp(v, 0, 100) });
                      }}
                      className="w-full rounded-md border border-gray-300 px-1.5 py-1 text-sm text-gray-800"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-gray-500">単位は表示領域に対する %</p>

              {sel.meal && <MealSettings value={sel.meal} onChange={(meal) => update(sel.id, { meal })} />}

              {sel.nutrients && (
                <div className="mt-3">
                  <div className="mb-1 text-xs text-gray-500">列数</div>
                  <Segment
                    value={String(sel.nutrients.columns)}
                    options={[
                      ['1', '1列'],
                      ['2', '2列'],
                      ['3', '3列'],
                    ]}
                    onChange={(v) => update(sel.id, { nutrients: { columns: Number(v) as 1 | 2 | 3 } })}
                  />
                </div>
              )}
            </Field>
          )}

          <button
            className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-600"
            onClick={() => {
              if (confirm(`${orientation === 'landscape' ? '横向き' : '縦向き'}の配置を初期状態に戻しますか？`)) resetBoxes(orientation);
            }}
          >
            この向きを初期配置に戻す
          </button>
          <button className="mt-2 w-full rounded-lg px-3 py-2 text-brand-700" onClick={() => navigate(`/report/${report.id}`)}>
            表示画面で確認する
          </button>
        </aside>
      </div>

      {dialog && <JsonDialog mode={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

function handlePos(h: Handle): React.CSSProperties {
  const v = h.includes('n') ? { top: 0 } : h.includes('s') ? { top: '100%' } : { top: '50%' };
  const x = h.includes('w') ? { left: 0 } : h.includes('e') ? { left: '100%' } : { left: '50%' };
  return { ...v, ...x };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mb-4">
      <h2 className="mb-1.5 text-xs font-bold text-brand-700">{label}</h2>
      {children}
    </section>
  );
}

function Segment({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex rounded-lg border border-gray-300 p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={`flex-1 rounded-md px-2 py-1 text-xs ${value === v ? 'bg-brand-500 font-bold text-white' : 'text-gray-600'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function MealSettings({ value, onChange }: { value: MealOptions; onChange: (v: MealOptions) => void }) {
  return (
    <div className="mt-3 grid gap-3">
      <div>
        <div className="mb-1 text-xs text-gray-500">写真の位置</div>
        <Segment
          value={value.photo}
          options={[
            ['top', '上'],
            ['left', '左'],
            ['none', '出さない'],
          ]}
          onChange={(v) => onChange({ ...value, photo: v as MealOptions['photo'] })}
        />
      </div>
      {value.photo !== 'none' && (
        <>
          {value.photo === 'top' && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={!!value.photoAuto}
                onChange={(e) => onChange({ ...value, photoAuto: e.target.checked })}
                className="mt-0.5 size-4 accent-brand-500"
              />
              <span className="text-xs text-gray-600">
                写真の大きさを自動にする
                <br />
                <span className="text-gray-400">食品リストに必要な分を除いた残りを全部写真に使います</span>
              </span>
            </label>
          )}
          {!(value.photo === 'top' && value.photoAuto) && (
            <label className="grid gap-1">
              <span className="text-xs text-gray-500">
                写真の大きさ：{value.photoSize}%（カードの{value.photo === 'top' ? '高さ' : '幅'}に対して）
              </span>
              <input
                type="range"
                min={15}
                max={90}
                step={1}
                value={value.photoSize}
                onChange={(e) => onChange({ ...value, photoSize: Number(e.target.value) })}
                className="accent-brand-500"
              />
            </label>
          )}
          <div>
            <div className="mb-1 text-xs text-gray-500">写真の見せ方</div>
            <Segment
              value={value.photoFit}
              options={[
                ['cover', '枠いっぱい（端を切る）'],
                ['contain', '全体を見せる'],
              ]}
              onChange={(v) => onChange({ ...value, photoFit: v as MealOptions['photoFit'] })}
            />
          </div>
        </>
      )}
      <div>
        <div className="mb-1 text-xs text-gray-500">食品リストの列数</div>
        <Segment
          value={String(value.columns)}
          options={[
            ['1', '1列'],
            ['2', '2列'],
          ]}
          onChange={(v) => onChange({ ...value, columns: Number(v) as 1 | 2 })}
        />
      </div>
    </div>
  );
}

function JsonDialog({ mode, onClose }: { mode: 'export' | 'import'; onClose: () => void }) {
  const [text, setText] = useState(mode === 'export' ? exportLayout() : '');
  const [msg, setMsg] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg('コピーしました。チャットに貼り付けてください。');
    } catch {
      areaRef.current?.select();
      setMsg('自動でコピーできませんでした。選択された文字をコピーしてください。');
    }
  };
  const load = () => {
    try {
      importLayout(text);
      onClose();
    } catch {
      setMsg('読み込めませんでした。コピーした内容をそのまま貼り付けてください。');
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="grid w-full max-w-xl gap-3 rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-bold text-brand-700">{mode === 'export' ? 'レイアウトをコピー' : 'レイアウトを貼り付け'}</h2>
        <p className="text-sm text-gray-600">
          {mode === 'export'
            ? '横向き・縦向きの両方の配置が入っています。'
            : 'コピーしたレイアウトを貼り付けると、今の配置（横向き・縦向き）を置き換えます。'}
        </p>
        <textarea
          ref={areaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={mode === 'export'}
          className="h-64 w-full rounded-lg border border-gray-300 p-2 font-mono text-xs"
        />
        {msg && <p className="text-sm text-brand-700">{msg}</p>}
        <div className="flex justify-end gap-2">
          <button className="rounded-lg border border-gray-300 px-4 py-2 text-sm" onClick={onClose}>
            閉じる
          </button>
          {mode === 'export' ? (
            <button className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-bold text-white" onClick={copy}>
              コピー
            </button>
          ) : (
            <button className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-bold text-white" onClick={load} disabled={!text.trim()}>
              読み込む
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
