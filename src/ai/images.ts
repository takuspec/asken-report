import { toBase64 } from '../lib/binary';

/**
 * 解析に送る画像の準備。文字が読める範囲で縮小・圧縮し、同じ画像を見分けるためのハッシュを付ける。
 */

/** API に送る画像の長辺（px）。Claude の推奨上限に合わせる */
export const API_MAX_EDGE = 1568;
const JPEG_QUALITY = 0.86;

export interface PreparedImage {
  media_type: 'image/jpeg';
  /** base64（data: 接頭辞なし） */
  data: string;
  width: number;
  height: number;
  bytes: number;
}

/** 縮小・圧縮した JPEG にする（API に送るもの・元画像として残すもの） */
export async function compress(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, API_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像を処理できませんでした');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を圧縮できませんでした'))), 'image/jpeg', JPEG_QUALITY),
  );
  return { blob, width: w, height: h };
}

export async function prepareForApi(file: Blob): Promise<PreparedImage> {
  const { blob, width, height } = await compress(file);
  return { media_type: 'image/jpeg', data: toBase64(await blob.arrayBuffer()), width, height, bytes: blob.size };
}

/** 画像の中身から SHA-256 を計算する（同じ画像の再解析を防ぐため） */
export async function hashBuffer(data: ArrayBuffer): Promise<string> {
  // HTTPS でない環境では crypto.subtle が使えないため、簡易的な値で代用する
  if (!globalThis.crypto?.subtle) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (const b of new Uint8Array(data)) {
      h1 = Math.imul(h1 ^ b, 2654435761);
      h2 = Math.imul(h2 ^ b, 1597334677);
    }
    return `x${data.byteLength.toString(16)}${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
  }
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
