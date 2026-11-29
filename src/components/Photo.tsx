import { useEffect, useState } from 'react';
import { getOne } from '../store/db';

/** 食事写真。"photo:<id>" は端末内の保存先から読み、それ以外（見本・保存前の写真）はそのまま表示する */
export function Photo({ src, className, alt = '' }: { src: string; className?: string; alt?: string }) {
  const stored = src.startsWith('photo:');
  const [loaded, setLoaded] = useState<{ src: string; url: string } | null>(null);
  useEffect(() => {
    if (!stored) return;
    let url: string | null = null;
    let alive = true;
    getOne('photos', src.slice(6))
      .then((rec) => {
        if (!alive || !rec) return;
        url = URL.createObjectURL(new Blob([rec.data], { type: rec.type }));
        setLoaded({ src, url });
      })
      .catch(console.error);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, stored]);
  const url = stored ? (loaded?.src === src ? loaded.url : undefined) : src;
  return <img src={url} className={className} alt={alt} />;
}
