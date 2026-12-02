import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { MEAL_LABELS, type DailyReport, type Meal, type MealType, type Nutrient } from '../types/report';
import type { MealOptions, StatKind } from '../layout/types';
import { JUDGEMENT_LABELS, PFC_TARGETS, fmt, fmtNutrient, judgeNutrient, nutrientBar, pfcBalance, rangeLabel } from '../lib/nutrition';
import { Photo } from '../components/Photo';
import './parts.css';

/**
 * 1日分の表示のパーツ。どれも与えられた枠いっぱいに広がる。
 * 配置はレイアウト（LayoutView）またはスマートフォン用の縦並び（DayView）が決める。
 */

export function emptyMeal(type: MealType): Meal {
  return { type, time: null, totalKcal: null, items: [], photos: [] };
}

/* ---------- サマリー ---------- */

export function KcalPart({ report }: { report: DailyReport }) {
  const s = report.summary;
  const ratio = s.intakeKcal != null && s.targetKcal ? s.intakeKcal / s.targetKcal : null;
  const over = ratio != null && ratio > 1;
  return (
    <div className="pt-box pt-kcal">
      <div className="pt-label">摂取カロリー / 目標</div>
      <div className="pt-kcal-value">
        <b className={over ? 'is-over' : ''}>{fmt(s.intakeKcal)}</b>
        <span className="pt-unit"> / {fmt(s.targetKcal)} kcal</span>
        {ratio != null && <span className={`pt-kcal-pct ${over ? 'is-over' : ''}`}>{fmt(ratio * 100)}%</span>}
      </div>
      <div className="pt-kcal-track">
        {ratio != null && (
          <span className={`pt-kcal-fill ${over ? 'is-over' : ''}`} style={{ width: `${(Math.min(ratio, 1.5) / 1.5) * 100}%` }} />
        )}
        <span className="pt-kcal-target" style={{ left: `${100 / 1.5}%` }} />
      </div>
    </div>
  );
}

const STAT_DEF: Record<StatKind, { label: string; unit: string; value: (r: DailyReport) => string; sub?: (r: DailyReport) => string | undefined }> = {
  health: { label: '健康度', unit: '点', value: (r) => fmt(r.summary.healthScore) },
  weight: {
    label: '体重',
    unit: 'kg',
    value: (r) => fmt(r.summary.weightKg, 1),
    sub: (r) => (r.summary.bodyFatPct != null ? `体脂肪 ${fmt(r.summary.bodyFatPct, 1)}%` : undefined),
  },
  steps: { label: '歩数', unit: '歩', value: (r) => fmt(r.summary.steps) },
  burned: { label: '消費', unit: 'kcal', value: (r) => fmt(r.summary.burnedKcal) },
};

export function StatPart({ report, kind }: { report: DailyReport; kind: StatKind }) {
  const d = STAT_DEF[kind];
  const v = d.value(report);
  const sub = d.sub?.(report);
  return (
    <div className="pt-box pt-stat">
      <div className="pt-label">{d.label}</div>
      <div className="pt-stat-value">
        <b className={v === '—' ? 'is-empty' : ''}>{v}</b>
        <span className="pt-unit">{d.unit}</span>
      </div>
      {sub && <div className="pt-sub">{sub}</div>}
    </div>
  );
}

/* ---------- 食事 ---------- */

export const DEFAULT_MEAL_OPTIONS: MealOptions = { photo: 'top', photoSize: 50, photoFit: 'contain', columns: 1 };

export function MealPart({
  meal,
  options = DEFAULT_MEAL_OPTIONS,
  editing = false,
  flow = false,
  onOpen,
  onAddPhotos,
  onRemovePhoto,
}: {
  meal: Meal;
  options?: MealOptions;
  editing?: boolean;
  /** スマートフォンの縦並び（高さの制限なし） */
  flow?: boolean;
  onOpen?: (index: number) => void;
  onAddPhotos?: (files: File[]) => void;
  onRemovePhoto?: (index: number) => void;
}) {
  const hasPhoto = meal.photos.length > 0;
  // 間食は縦の写真が多いので、2枚まで並べて見せる
  const shown = meal.photos.slice(0, meal.type === 'snack' ? 2 : 1);
  const rest = meal.photos.length - shown.length;
  const showPhoto = options.photo !== 'none' && (hasPhoto || editing);
  // 自動：リストに必要な分を除いた残りを写真に使う（上配置のときだけ）
  const auto = !!options.photoAuto && options.photo === 'top' && showPhoto;
  // 自動のときは最初から量を同じ行に出して、写真に回せる高さを増やす
  // さらに、カードの幅に余裕があれば食品リストを2列にしてリストの高さを抑える
  const ref = useFitDensity(flow, auto ? 1 : 0, auto, [meal, editing, options]);
  const style = {
    '--photo': `${options.photoSize}%`,
    '--fit': options.photoFit,
    '--cols': options.columns,
  } as CSSProperties;

  return (
    <article
      ref={ref}
      className={`pt-box pt-meal ${flow ? 'is-flow' : ''}`}
      data-photo={options.photo}
      data-fit={options.photoFit}
      data-size={auto ? 'auto' : 'fixed'}
      style={style}
    >
      <header className="pt-meal-head">
        <span className="pt-meal-type">{MEAL_LABELS[meal.type]}</span>
        <span className="pt-meal-time">{meal.time ?? ''}</span>
        <span className="pt-meal-kcal">
          <b>{fmt(meal.totalKcal)}</b> kcal
        </span>
      </header>
      <div className="pt-meal-body">
        {showPhoto && (
          <div className={`pt-photo ${shown.length > 1 ? 'is-pair' : ''}`}>
            {hasPhoto ? (
              shown.map((src, i) => (
                <button key={src} className="pt-photo-btn" onClick={() => onOpen?.(i)} aria-label={`${MEAL_LABELS[meal.type]}の写真${i + 1}を拡大`}>
                  <Photo src={src} />
                  {rest > 0 && i === shown.length - 1 && <span className="pt-photo-count">+{rest}</span>}
                </button>
              ))
            ) : (
              <div className="pt-photo-empty">写真なし</div>
            )}
            {editing && (
              <div className="pt-photo-tools">
                <label className="pt-tool">
                  ＋ 写真
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length) onAddPhotos?.(files);
                      e.target.value = '';
                    }}
                  />
                </label>
                {hasPhoto && (
                  <button className="pt-tool is-danger" onClick={() => onRemovePhoto?.(0)}>
                    × 外す
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <ul className="pt-foods">
          {meal.items.length === 0 && <li className="pt-empty">記録なし</li>}
          {meal.items.map((f) => (
            <li key={f.id}>
              <span className="pt-food-name">
                {f.name}
                {f.amount && <small>{f.amount}</small>}
              </span>
              <span className="pt-food-kcal">{f.kcal ?? '—'}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

/** 詰め方の段階（0: 通常 / 1: 量を同じ行に / 2: 文字を小さく / 3: さらに小さく行間を詰める） */
const MAX_DENSITY = 3;

/**
 * 食品リストが枠に収まるまで詰め方の段階を上げる。品目は省略しない
 * （それでも収まらなければリストがスクロールし、下端に影が出る）。
 */
/** 写真の大きさ「自動」で食品リストを2列にするカードの幅（px） */
const AUTO_TWO_COLUMNS_WIDTH = 380;

function useFitDensity(flow: boolean, start: number, autoCols: boolean, deps: unknown[]) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    const list = card?.querySelector<HTMLElement>('.pt-foods');
    if (!card || !list) return;
    const fit = () => {
      if (flow) {
        card.dataset.density = '0';
        card.dataset.autocols = '';
        return;
      }
      card.dataset.autocols = autoCols && card.clientWidth >= AUTO_TWO_COLUMNS_WIDTH ? '2' : '';
      for (let d = start; d <= MAX_DENSITY; d++) {
        card.dataset.density = String(d);
        if (list.scrollHeight <= list.clientHeight + 1 && list.scrollWidth <= list.clientWidth + 1) return;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(card);
    const imgs = Array.from(card.querySelectorAll('img'));
    imgs.forEach((i) => i.addEventListener('load', fit));
    return () => {
      ro.disconnect();
      imgs.forEach((i) => i.removeEventListener('load', fit));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/* ---------- 写真の拡大表示 ---------- */

export function PhotoViewer({ meal, start, onClose }: { meal: Meal; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const n = meal.photos.length;
  return (
    <div className="pt-viewer" onClick={onClose} role="dialog" aria-modal>
      <div className="pt-viewer-inner" onClick={(e) => e.stopPropagation()}>
        <div className="pt-viewer-photo">
          <Photo src={meal.photos[i]} />
          {n > 1 && (
            <>
              <button className="pt-nav is-prev" onClick={() => setI((i - 1 + n) % n)} aria-label="前の写真">
                ‹
              </button>
              <button className="pt-nav is-next" onClick={() => setI((i + 1) % n)} aria-label="次の写真">
                ›
              </button>
              <div className="pt-dots">
                {meal.photos.map((_, k) => (
                  <span key={k} className={k === i ? 'is-on' : ''} />
                ))}
              </div>
            </>
          )}
        </div>
        <aside className="pt-viewer-side">
          <div className="pt-viewer-title">
            {MEAL_LABELS[meal.type]}
            <span>{meal.time ?? ''}</span>
          </div>
          <div className="pt-viewer-kcal">
            <b>{fmt(meal.totalKcal)}</b> kcal
          </div>
          <ul className="pt-foods">
            {meal.items.map((f) => (
              <li key={f.id}>
                <span className="pt-food-name">
                  {f.name}
                  {f.amount && <small>{f.amount}</small>}
                </span>
                <span className="pt-food-kcal">{f.kcal ?? '—'}</span>
              </li>
            ))}
          </ul>
          <button className="pt-viewer-close" onClick={onClose}>
            閉じる
          </button>
        </aside>
      </div>
    </div>
  );
}

/* ---------- 栄養 ---------- */

export function NutrientsPart({ nutrients, columns = 1 }: { nutrients: Nutrient[]; columns?: number }) {
  const rows = Math.ceil(nutrients.length / columns);
  return (
    <section className="pt-box pt-nutrients">
      <div className="pt-title">
        栄養素
        <span className="pt-legend">
          <i className="is-deficient" />
          不足
          <i className="is-adequate" />
          適正
          <i className="is-excess" />
          過剰
        </span>
      </div>
      <div
        className="pt-nut-list"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {nutrients.map((n) => (
          <NutrientRow key={n.key} n={n} />
        ))}
      </div>
    </section>
  );
}

function NutrientRow({ n }: { n: Nutrient }) {
  const j = judgeNutrient(n);
  const { fill, marks, over } = nutrientBar(n);
  const range = rangeLabel(n);
  return (
    <div className="pt-nut">
      <div className="pt-nut-top">
        <span className="pt-nut-label">
          <span className="pt-nut-name">{n.name}</span>
          {range && <span className="pt-nut-range">基準 {range}</span>}
        </span>
        <span className="pt-nut-amount">
          {fmtNutrient(n.amount, n.unit)}
          <small>{n.amount != null ? n.unit : ''}</small>
        </span>
        <span className={`pt-judge is-${j}`}>{JUDGEMENT_LABELS[j]}</span>
      </div>
      {/* どの栄養素も同じ長さのバー。真ん中の線が基準 */}
      <span className={`pt-nut-track${over ? ' is-over' : ''}`}>
        {fill != null && <span className={`pt-nut-fill is-${j}`} style={{ width: `${fill}%` }} />}
        {marks.map((m) => (
          <span key={m} className="pt-nut-mark" style={{ left: `${m}%` }} />
        ))}
      </span>
    </div>
  );
}

export function PfcPart({ nutrients }: { nutrients: Nutrient[] }) {
  const b = pfcBalance(nutrients);
  const parts =
    b.p == null
      ? []
      : [
          { k: 'p', label: 'たんぱく質', short: 'P', v: b.p, t: PFC_TARGETS.p },
          { k: 'f', label: '脂質', short: 'F', v: b.f as number, t: PFC_TARGETS.f },
          { k: 'c', label: '炭水化物', short: 'C', v: b.c as number, t: PFC_TARGETS.c },
        ];
  return (
    <section className="pt-box pt-pfc">
      <div className="pt-title">PFCバランス</div>
      {parts.length === 0 ? (
        <div className="pt-empty">未取得</div>
      ) : (
        <>
          <div className="pt-pfc-bar">
            {parts.map((p) => (
              <span key={p.k} className={`is-${p.k}`} style={{ width: `${p.v}%` }} />
            ))}
          </div>
          <ul className="pt-pfc-legend">
            {parts.map((p) => {
              const off = p.v < p.t.min || p.v > p.t.max;
              return (
                <li key={p.k} className={off ? 'is-off' : ''} title={`目標 ${p.t.min}〜${p.t.max}%`}>
                  <i className={`is-${p.k}`} />
                  <span className="pt-pfc-long">{p.label}</span>
                  <span className="pt-pfc-short">{p.short}</span>
                  <b>{fmt(p.v)}%</b>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/* ---------- 補足 ---------- */

export function NotesPart({ report }: { report: DailyReport }) {
  const ex = report.exercises.map((e) => `${e.name}${e.minutes != null ? ` ${e.minutes}分` : ''}`).join('、');
  const items: [string, string | null][] = [
    ['睡眠', report.notes.sleep],
    ['体調', report.notes.condition],
    ['運動', ex || null],
    ['メモ', report.notes.freeText],
  ];
  const shown = items.filter(([, v]) => v);
  return (
    <section className="pt-box pt-notes">
      {shown.length === 0 && <span className="pt-empty">記録なし</span>}
      {shown.map(([k, v]) => (
        <div key={k} className="pt-note">
          <span className="pt-note-label">{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </section>
  );
}
