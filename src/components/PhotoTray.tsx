import { useState } from 'react';
import { assignPhoto } from '../lib/assignPhoto';
import { readPhotoInfo } from '../lib/exif';
import { resizeImage } from '../lib/image';
import { MEAL_LABELS, MEAL_ORDER, type Meal, type MealType } from '../types/report';
import { Card } from './Layout';

export interface TrayPhoto {
  /** 読み込んだときの写真（向きを変えても同じ写真と分かるように残す） */
  base: string;
  /** 今の写真 */
  src: string;
  note: string;
}

export type NewTrayPhoto = TrayPhoto & { meal: MealType | null };

/**
 * 写真を読み込み、撮影時刻から食事に仮に振り分ける。すでにある写真（known）は除き、撮影順に並べる。
 * iPhone のメモリを使いすぎないよう、1枚ずつ処理する。
 */
export async function readTrayPhotos(
  files: File[],
  ctx: { date: string; meals: Meal[]; boundary: number; known: string[] },
  onProgress?: (text: string) => void,
): Promise<{ fresh: NewTrayPhoto[]; dup: number; failed: number }> {
  const list: (NewTrayPhoto & { takenAt: string | null })[] = [];
  let failed = 0;
  for (const [i, f] of files.entries()) {
    onProgress?.(`写真を読み込んでいます（${i + 1} / ${files.length}）`);
    try {
      const { takenAt } = readPhotoInfo(await f.arrayBuffer());
      const src = await resizeImage(f);
      list.push({ base: src, src, takenAt, ...assignPhoto(takenAt, ctx.date, ctx.meals, ctx.boundary) });
    } catch {
      failed++;
    }
  }
  const known = new Set(ctx.known);
  const fresh = list.filter((p) => !known.has(p.base) && known.add(p.base));
  fresh.sort((a, b) => (a.takenAt ?? '9').localeCompare(b.takenAt ?? '9'));
  return { fresh: fresh.map(({ base, src, note, meal }) => ({ base, src, note, meal })), dup: list.length - fresh.length, failed };
}

/** 食事写真をまとめて選び、撮影時刻から食事に仮に振り分ける。処理は端末の中だけで行う */
export function PhotoTray({
  photos,
  meals,
  date,
  boundary,
  onAdd,
  onPlace,
  onRemove,
  onRotate,
  onFlip,
}: {
  photos: TrayPhoto[];
  meals: Meal[];
  date: string;
  boundary: number;
  onAdd: (list: NewTrayPhoto[]) => Promise<void>;
  onPlace: (src: string, meal: MealType | null) => void;
  onRemove: (src: string) => void;
  onRotate: (src: string) => void;
  /** 自動で横にした写真があるときだけ渡す：全部を逆向きにする */
  onFlip?: () => void;
}) {
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const pick = async (files: File[]) => {
    const known = [...photos.map((p) => p.base), ...meals.flatMap((m) => m.photos)];
    const { fresh, dup, failed } = await readTrayPhotos(files, { date, meals, boundary, known }, setProgress);
    await onAdd(fresh);
    setProgress(null);
    setMessage([dup > 0 && `同じ写真${dup}枚は追加しませんでした。`, failed > 0 && `読み込めない写真が${failed}枚ありました。`].filter(Boolean).join(' ') || null);
  };

  const placeOf = (src: string) => meals.find((m) => m.photos.includes(src))?.type ?? null;
  const waiting = photos.filter((p) => !placeOf(p.src)).length;

  return (
    <Card title="食事写真をまとめて追加">
      <label
        className={`grid cursor-pointer place-items-center gap-1 rounded-2xl border-2 border-dashed border-gray-300 px-4 py-5 text-center hover:bg-gray-50 ${
          progress ? 'pointer-events-none opacity-50' : ''
        }`}
      >
        <span className="font-bold text-brand-700">{progress ?? '食事写真を選ぶ'}</span>
        <span className="text-xs text-gray-500">撮影時刻から朝・昼・夕・間食に仮に振り分けます。間食のほかは、縦の写真を横にします。写真は外に送りません。</span>
        <input
          type="file"
          accept="image/*"
          multiple
          hidden
          disabled={!!progress}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) void pick(files);
            e.target.value = '';
          }}
        />
      </label>
      {message && <p className="mt-2 text-sm text-amber-700">{message}</p>}
      {waiting > 0 && <p className="mt-2 text-sm text-amber-700">食事を選んでいない写真が{waiting}枚あります。</p>}
      {onFlip && (
        <button className="mt-2 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700" onClick={onFlip}>
          横にした写真が逆さまのとき：全部を逆向きにする（次からも）
        </button>
      )}
      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {photos.map((p) => {
            const place = placeOf(p.src);
            return (
              <li key={p.base} className="grid content-start gap-1.5">
                <div className="relative">
                  <img src={p.src} alt="" className="aspect-[4/3] w-full rounded-lg bg-gray-100 object-contain" />
                  <button
                    aria-label="写真を回す"
                    onClick={() => onRotate(p.src)}
                    className="absolute left-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-sm text-white"
                  >
                    ↻
                  </button>
                  <button
                    aria-label="写真を外す"
                    onClick={() => onRemove(p.src)}
                    className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-sm text-white"
                  >
                    ×
                  </button>
                </div>
                <select
                  aria-label="どの食事の写真か"
                  value={place ?? ''}
                  onChange={(e) => onPlace(p.src, (e.target.value || null) as MealType | null)}
                  className={`w-full rounded-lg border px-2 py-1.5 text-base ${place ? 'border-gray-300 bg-white' : 'border-amber-400 bg-amber-50'}`}
                >
                  <option value="">選んでください</option>
                  {MEAL_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {MEAL_LABELS[t]}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-gray-500">{p.note}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
