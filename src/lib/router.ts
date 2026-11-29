import { useEffect, useState } from 'react';

/** GitHub Pages でも動くハッシュ方式のルーティング（#/report/xxx など） */
export function useHashPath(): string {
  const get = () => window.location.hash.replace(/^#/, '') || '/';
  const [path, setPath] = useState(get);
  useEffect(() => {
    const on = () => setPath(get());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return path;
}

export function navigate(path: string) {
  window.location.hash = path;
  window.scrollTo(0, 0);
}
