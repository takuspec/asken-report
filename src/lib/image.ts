import { getOne } from '../store/db';
import type { MealType } from '../types/report';

/** 画像を長辺 maxSize px に縮小して JPEG の data URL にする（食事写真用） */
export async function resizeImage(file: File, maxSize = 1200, quality = 0.85): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像を処理できませんでした');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/** 縦の写真を横にするときに回す向き（cw: 右 / ccw: 左） */
export type Turn = 'cw' | 'ccw';

async function load(src: string): Promise<HTMLImageElement> {
  let url = src;
  if (src.startsWith('photo:')) {
    const rec = await getOne('photos', src.slice(6));
    if (!rec) throw new Error('写真が見つかりません');
    url = URL.createObjectURL(new Blob([rec.data], { type: rec.type }));
  }
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    if (url !== src) URL.revokeObjectURL(url);
  }
}

/** 90度回した写真を作る */
export async function rotateImage(src: string, turn: Turn, quality = 0.92): Promise<string> {
  const img = await load(src);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight;
  canvas.height = img.naturalWidth;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像を処理できませんでした');
  if (turn === 'cw') {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(0, canvas.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/jpeg', quality);
}

/** 食事に合わせて写真の向きをそろえる：間食は撮ったまま、ほかは縦なら横にする */
export async function orientForMeal(src: string, meal: MealType, turn: Turn): Promise<string> {
  if (meal === 'snack') return src;
  const img = await load(src);
  return img.naturalHeight > img.naturalWidth * 1.05 ? rotateImage(src, turn) : src;
}
