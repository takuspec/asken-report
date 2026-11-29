import { useEffect, useState } from 'react';
import type { Orientation } from '../layout/types';

/** iPad 相当（幅 700px 以上。iPad mini 縦は 744px）かどうかと、画面の向き */
export function useViewport(): { tablet: boolean; orientation: Orientation } {
  const get = () => ({
    tablet: window.innerWidth >= 700,
    orientation: (window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait') as Orientation,
  });
  const [v, setV] = useState(get);
  useEffect(() => {
    const on = () => setV(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}
