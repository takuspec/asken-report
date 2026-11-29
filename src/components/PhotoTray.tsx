import { useState } from 'react';
import { assignPhoto } from '../lib/assignPhoto';
import { readPhotoInfo } from '../lib/exif';
import { resizeImage } from '../lib/image';
import { MEAL_LABELS, MEAL_ORDER, type Meal, type MealType } from '../types/report';
import { Card } from './Layout';

export interface TrayPhoto {
  src: string;
  note: string;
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
}: {
  photos: TrayPhoto[];
  meals: Meal[];
  date: string;
  boundary: number;
  onAdd: (list: (TrayPhoto & { meal: MealType | null })[]) => void;
  onPlace: (src: string, meal: MealType | null) => void;
  onRemove: (src: string) => void;
}) {
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const pick = async (files: File[]) => {
    const list: (TrayPhoto & { meal: MealType | null; takenAt: string | null })[] = [];
    let failed = 0;
    // iPhone のメモリを使いすぎないよう、1枚ずつ処理する
    for (const [i, f] of files.entries()) {
      setProgress(`写真を読み込んでいます（${i + 1} / ${files.length}）`);
      try {
        const { takenAt } = readPhotoInfo(await f.arrayBuffer());
        const src = await resizeImage(f);
        list.push({ src, takenAt, ...assignPhoto(takenAt, date, meals, boundary) });
      } catch {
        failed++;
      }
    }
    const known = new Set([...photos.map((p) => p.src), ...meals.flatMap((m) => m.photos)]);
    const fresh = list.filter((p) => !known.has(p.src) && known.add(p.src));
    fresh.sort((a, b) => (a.takenAt ?? '9').localeCompare(b.takenAt ?? '9'));
    onAdd(fresh.map(({ src, note, meal }) => ({ src, note, meal })));
    setProgress(null);
    setMessage(
      [list.length > fresh.length && `同じ写真${list.length - fresh.length}枚は追加しませんでした。`, failed > 0 && `読み込めない写真が${failed}枚ありました。`]
        .filter(Boolean)
        .join(' ') || null,
    );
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
        <span className="text-xs text-gray-500">撮影時刻から朝・昼・夕・間食に仮に振り分けます。写真は外に送りません。</span>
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
      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {photos.map((p) => {
            const place = placeOf(p.src);
            return (
              <li key={p.src} className="grid content-start gap-1.5">
                <div className="relative">
                  <img src={p.src} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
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
