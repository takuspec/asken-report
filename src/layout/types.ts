import type { MealType } from '../types/report';

/**
 * 1日分の表示画面のレイアウト。パーツごとの位置と大きさを、表示領域に対する % で持つ。
 * 横向き・縦向きで別々のレイアウトを使う。
 */

export type StatKind = 'weight' | 'steps' | 'burned';

export type PartId =
  | 'kcal'
  | `stat:${StatKind}`
  | `meal:${MealType}`
  | 'pfc'
  | 'nutrients'
  | 'notes';

export interface MealOptions {
  /** 写真の位置 */
  photo: 'top' | 'left' | 'none';
  /** 写真の大きさ（カードの高さ／幅に対する %） */
  photoSize: number;
  /** true: 食品リストに必要な分を除いた残りを全部写真に使う（上配置のとき） */
  photoAuto?: boolean;
  /** cover: 枠いっぱいに切り抜く / contain: 写真全体を見せる */
  photoFit: 'cover' | 'contain';
  /** 食品リストの列数 */
  columns: 1 | 2;
}

export interface NutrientOptions {
  columns: 1 | 2 | 3;
}

export interface PartBox {
  id: PartId;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  meal?: MealOptions;
  nutrients?: NutrientOptions;
}

export type Orientation = 'landscape' | 'portrait';

export interface Layout {
  version: 1;
  /** 配置の改訂。2：昼食と夕食の位置を入れ替えた */
  rev?: number;
  landscape: PartBox[];
  portrait: PartBox[];
}

export const PART_LABELS: Record<PartId, string> = {
  kcal: '摂取カロリー / 目標',
  'stat:weight': '体重',
  'stat:steps': '歩数',
  'stat:burned': '消費カロリー',
  'meal:breakfast': '朝食',
  'meal:lunch': '昼食',
  'meal:dinner': '夕食',
  'meal:snack': '間食',
  pfc: 'PFCバランス',
  nutrients: '栄養素',
  notes: '睡眠・体調・運動・メモ',
};

export const PART_ORDER: PartId[] = [
  'kcal',
  'stat:weight',
  'stat:steps',
  'stat:burned',
  'meal:breakfast',
  'meal:lunch',
  'meal:dinner',
  'meal:snack',
  'pfc',
  'nutrients',
  'notes',
];


const PHOTO_TOP: MealOptions = { photo: 'top', photoSize: 58, photoAuto: true, photoFit: 'contain', columns: 1 };

/** 食事を2×2に並べる（上の段：朝食・昼食、下の段：夕食・間食） */
function mealGrid(x: number, y: number, w: number, h: number): PartBox[] {
  const cw = w / 2;
  const ch = h / 2;
  const at: [MealType, number, number][] = [
    ['breakfast', 0, 0],
    ['lunch', 1, 0],
    ['dinner', 0, 1],
    ['snack', 1, 1],
  ];
  return at.map(([m, c, r]) => ({
    id: `meal:${m}` as PartId,
    x: x + c * cw,
    y: y + r * ch,
    w: cw,
    h: ch,
    visible: true,
    meal: { ...PHOTO_TOP },
  }));
}

/** 上段：カロリー・PFC・体重・歩数・消費 */
function topRow(h: number, kcalW: number, pfcW: number): PartBox[] {
  const rest = (100 - kcalW - pfcW) / 3;
  return [
    { id: 'kcal', x: 0, y: 0, w: kcalW, h, visible: true },
    { id: 'pfc', x: kcalW, y: 0, w: pfcW, h, visible: true },
    ...(['weight', 'steps', 'burned'] as StatKind[]).map(
      (s, i): PartBox => ({ id: `stat:${s}`, x: kcalW + pfcW + i * rest, y: 0, w: rest, h, visible: true }),
    ),
  ];
}

/** 横向きの初期配置：上段にサマリー、左に食事2×2（写真は上）、右端に栄養素 */
function defaultLandscape(): PartBox[] {
  return [
    ...topRow(13, 30, 22),
    ...mealGrid(0, 13, 74, 87),
    { id: 'nutrients', x: 74, y: 13, w: 26, h: 87, visible: true, nutrients: { columns: 1 } },
    { id: 'notes', x: 0, y: 80, w: 74, h: 20, visible: false },
  ];
}

/** 縦向きの初期配置：上段にサマリー、食事2×2（写真は上）、下に栄養素（2列） */
function defaultPortrait(): PartBox[] {
  return [
    ...topRow(9, 31, 27),
    ...mealGrid(0, 9, 100, 64),
    { id: 'nutrients', x: 0, y: 73, w: 100, h: 27, visible: true, nutrients: { columns: 2 } },
    { id: 'notes', x: 0, y: 90, w: 100, h: 10, visible: false },
  ];
}

const LAYOUT_REV = 2;

export function defaultLayout(): Layout {
  return { version: 1, rev: LAYOUT_REV, landscape: defaultLandscape(), portrait: defaultPortrait() };
}

export function defaultBoxes(o: Orientation): PartBox[] {
  return o === 'landscape' ? defaultLandscape() : defaultPortrait();
}

/** 読み込んだレイアウトを検証し、足りないパーツは初期値で補う */
export function normalizeLayout(raw: unknown): Layout {
  const base = defaultLayout();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Layout>;
  const fix = (o: Orientation): PartBox[] => {
    let list = Array.isArray(r[o]) ? (r[o] as PartBox[]) : [];
    // 以前の配置は昼食と夕食の位置を入れ替える（自分で動かした配置でも、その2つの場所を交換する）
    if ((r.rev ?? 1) < 2) {
      const lunch = list.find((x) => x?.id === 'meal:lunch');
      const dinner = list.find((x) => x?.id === 'meal:dinner');
      if (lunch && dinner) {
        const pos = (b: PartBox) => ({ x: b.x, y: b.y, w: b.w, h: b.h });
        list = list.map((x) => (x === lunch ? { ...x, ...pos(dinner) } : x === dinner ? { ...x, ...pos(lunch) } : x));
      }
    }
    return base[o].map((d) => {
      const b = list.find((x) => x && x.id === d.id);
      if (!b) return d;
      const num = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def);
      return {
        ...d,
        x: num(b.x, d.x),
        y: num(b.y, d.y),
        w: Math.max(2, num(b.w, d.w)),
        h: Math.max(2, num(b.h, d.h)),
        visible: typeof b.visible === 'boolean' ? b.visible : d.visible,
        meal: d.meal ? { ...d.meal, ...(b.meal ?? {}) } : undefined,
        nutrients: d.nutrients ? { ...d.nutrients, ...(b.nutrients ?? {}) } : undefined,
      };
    });
  };
  return { version: 1, rev: LAYOUT_REV, landscape: fix('landscape'), portrait: fix('portrait') };
}
