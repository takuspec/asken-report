import { useEffect, useState } from 'react';
import { getByReport } from '../store/db';
import type { ImportImage } from '../store/importDraft';
import { Card } from './Layout';

/** 元のスクリーンショット（読み取り結果と見比べるため）。下書きなら登録中の画像、保存済みなら端末に残した画像 */
export function SourceImages({ reportId, pending }: { reportId: string | null; pending: ImportImage[] }) {
  const [saved, setSaved] = useState<{ key: string; url: string }[]>([]);
  const [zoom, setZoom] = useState<string | null>(null);

  useEffect(() => {
    if (!reportId) return;
    let urls: string[] = [];
    let alive = true;
    getByReport('originals', reportId)
      .then((recs) => {
        if (!alive) return;
        const list = recs.map((o) => ({ key: o.key, url: URL.createObjectURL(new Blob([o.data], { type: o.type })) }));
        urls = list.map((x) => x.url);
        setSaved(list);
      })
      .catch(console.error);
    return () => {
      alive = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [reportId]);

  const list = reportId ? saved : pending.map((im) => ({ key: im.id, url: im.url }));
  if (list.length === 0) return null;
  return (
    <Card title={`元のスクリーンショット（${list.length}枚）`}>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {list.map((x) => (
          <button key={x.key} onClick={() => setZoom(x.url)} className="shrink-0 overflow-hidden rounded-lg border border-gray-200" aria-label="拡大">
            <img src={x.url} alt="" className="h-40 w-auto" />
          </button>
        ))}
      </div>
      {zoom && (
        <div className="fixed inset-0 z-50 overflow-auto bg-black/80 p-4" onClick={() => setZoom(null)} role="dialog" aria-modal>
          <img src={zoom} alt="" className="mx-auto w-full max-w-2xl" />
        </div>
      )}
    </Card>
  );
}
