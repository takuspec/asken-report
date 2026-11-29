/** 写真に残っている撮影情報 */
export interface PhotoInfo {
  /** 撮影した時刻（撮った場所の時計）"YYYY-MM-DDTHH:MM"。残っていなければ null */
  takenAt: string | null;
  /** カメラの情報がある（スクリーンショットではなさそう） */
  camera: boolean;
}

const NONE: PhotoInfo = { takenAt: null, camera: false };

/** JPEG / HEIC の Exif から撮影時刻を読む。読めなければ null（ファイルの日付では代用しない） */
export function readPhotoInfo(data: ArrayBuffer): PhotoInfo {
  const b = new Uint8Array(data);
  // "Exif\0\0" の直後に TIFF の見出し（II*\0 か MM\0*）がある場所を探す
  for (let i = 0; i + 14 < b.length; i++) {
    if (b[i] !== 0x45 || b[i + 1] !== 0x78 || b[i + 2] !== 0x69 || b[i + 3] !== 0x66 || b[i + 4] !== 0 || b[i + 5] !== 0) continue;
    const t = i + 6;
    const little = b[t] === 0x49 && b[t + 1] === 0x49 && b[t + 2] === 0x2a && b[t + 3] === 0;
    const big = b[t] === 0x4d && b[t + 1] === 0x4d && b[t + 2] === 0 && b[t + 3] === 0x2a;
    if (!little && !big) continue;
    try {
      return parseTiff(new DataView(data, t), little);
    } catch {
      return NONE;
    }
  }
  return NONE;
}

function parseTiff(v: DataView, le: boolean): PhotoInfo {
  const ifd = (at: number) => {
    const tags = new Map<number, { count: number; value: number; pos: number }>();
    const n = v.getUint16(at, le);
    for (let k = 0; k < n; k++) {
      const p = at + 2 + k * 12;
      tags.set(v.getUint16(p, le), { count: v.getUint32(p + 4, le), value: v.getUint32(p + 8, le), pos: p + 8 });
    }
    return tags;
  };
  const text = (t: { count: number; value: number; pos: number } | undefined) => {
    if (!t || t.count > 256) return '';
    const at = t.count > 4 ? t.value : t.pos;
    let s = '';
    for (let k = 0; k < t.count; k++) s += String.fromCharCode(v.getUint8(at + k));
    return s.replace(/\0.*$/s, '').trim();
  };
  const root = ifd(v.getUint32(4, le));
  const sub = root.get(0x8769);
  const exif = sub ? ifd(sub.value) : new Map();
  // 撮影した時刻、無ければデジタル化した時刻（編集した時刻は使わない）
  const raw = text(exif.get(0x9003)) || text(exif.get(0x9004));
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(raw);
  return { takenAt: m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : null, camera: text(root.get(0x010f)) !== '' };
}
