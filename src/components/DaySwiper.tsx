import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';

export interface DaySwiperHandle {
  /** delta 日だけ動かす（前後のボタン・キーボード用） */
  go: (delta: number) => void;
}

type Axis = 'x' | 'y';
/** ページの間のすき間（px） */
const GAP = 12;
/** 指を離したときの勢いを、何ミリ秒ぶん先まで進めるか（大きいほど遠くへ飛ぶ） */
const FLING_MS = 420;

/**
 * 日付のページを指で送る。横（と、axes が 'xy' のときは縦）のスワイプで前後の日へ動く。
 * ページはつながって動き、勢いよくはじくと何日も先まで進む。動いている途中で触れるとそこで止まり、続けて送れる。
 * 位置は小数のページ番号で持ち、動いている間は React を通さずに直接ずらす（写真の多いページでも滑らかにするため）。
 */
export function DaySwiper({
  count,
  index,
  axes,
  fill,
  disabled,
  onLive,
  onSettle,
  children,
  ref,
}: {
  count: number;
  /** 今の日（URL の日） */
  index: number;
  axes: 'x' | 'xy';
  /** 親いっぱいに広げる（iPad）。false なら今のページの高さに合わせる（iPhone：縦はページのスクロール） */
  fill: boolean;
  disabled?: boolean;
  /** 動いている途中で、画面の真ん中にある日が変わった */
  onLive?: (i: number) => void;
  /** 止まった日 */
  onSettle?: (i: number) => void;
  children: (i: number) => ReactNode;
  ref?: Ref<DaySwiperHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const slides = useRef(new Map<number, HTMLDivElement>());
  const pos = useRef(index);
  const axis = useRef<Axis>('x');
  const live = useRef(index);
  const anim = useRef<number | null>(null);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** ホイールで動かし始めた位置 */
  const wheelFrom = useRef<number | null>(null);
  const drag = useRef<{ x0: number; y0: number; p0: number; on: boolean; wasMoving: boolean; samples: { t: number; p: number }[] } | null>(null);
  const moved = useRef(false);
  const [base, setBase] = useState(index);
  const props = useRef({ count, onLive, onSettle, disabled, axes });
  props.current = { count, onLive, onSettle, disabled, axes };

  const last = () => props.current.count - 1;
  const size = () => {
    const el = box.current;
    return (el && (axis.current === 'x' ? el.clientWidth : el.clientHeight)) || 1;
  };
  /** 端より先へは、引っぱった分の3割だけ動かす */
  const rubber = (p: number) => (p < 0 ? p * 0.3 : p > last() ? last() + (p - last()) * 0.3 : p);
  const transformOf = (i: number) => {
    const d = i - pos.current;
    // 止まっている今のページには変形をかけない（文字がにじまないように）
    if (Math.abs(d) < 1e-4) return '';
    const t = `calc(${d * 100}% + ${d * GAP}px)`;
    return axis.current === 'x' ? `translate(${t}, 0)` : `translate(0, ${t})`;
  };
  const apply = () => {
    for (const [i, el] of slides.current) el.style.transform = transformOf(i);
    const r = Math.min(last(), Math.max(0, Math.round(pos.current)));
    if (r !== live.current) {
      live.current = r;
      props.current.onLive?.(r);
    }
    setBase(r);
  };
  const stop = () => {
    if (anim.current != null) cancelAnimationFrame(anim.current);
    anim.current = null;
    clearTimeout(wheelTimer.current);
    wheelFrom.current = null;
  };
  const settle = () => {
    pos.current = Math.min(last(), Math.max(0, Math.round(pos.current)));
    apply();
    props.current.onSettle?.(pos.current);
  };
  const animateTo = (target: number) => {
    stop();
    const from = pos.current;
    const dist = target - from;
    if (Math.abs(dist) < 1e-3) return settle();
    // 遠くへ行くほど少し長く。ただし待たされないよう上限を付ける
    const dur = Math.min(900, 240 + 170 * Math.sqrt(Math.abs(dist)));
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      pos.current = from + dist * (1 - (1 - k) ** 3);
      apply();
      if (k < 1) anim.current = requestAnimationFrame(step);
      else {
        anim.current = null;
        settle();
      }
    };
    anim.current = requestAnimationFrame(step);
  };

  useImperativeHandle(ref, () => ({
    go: (delta) => {
      if (props.current.disabled) return;
      axis.current = 'x';
      animateTo(Math.min(last(), Math.max(0, Math.round(pos.current) + delta)));
    },
  }));

  // URL の日が外から変わったら合わせる（動かしている途中は除く）
  useEffect(() => {
    if (drag.current?.on || anim.current != null) return;
    if (pos.current !== index) {
      pos.current = index;
      live.current = index;
      apply();
    }
  }, [index, count]);

  useLayoutEffect(apply);

  // ホイール・トラックパッド（React の onWheel は止められないので直接付ける）
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { disabled: off, axes: ok } = props.current;
      if (off || e.ctrlKey) return;
      const ax: Axis = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? 'x' : 'y';
      if (ax === 'y' && ok === 'x') return;
      e.preventDefault();
      if (anim.current != null) {
        cancelAnimationFrame(anim.current);
        anim.current = null;
      }
      if (wheelFrom.current == null) wheelFrom.current = pos.current;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size() : 1;
      axis.current = ax;
      pos.current = Math.min(last() + 0.15, Math.max(-0.15, pos.current + ((ax === 'x' ? e.deltaX : e.deltaY) * unit) / size()));
      apply();
      clearTimeout(wheelTimer.current);
      // 少し回しただけでも、回した向きに1日は進める
      wheelTimer.current = setTimeout(() => {
        const diff = pos.current - (wheelFrom.current ?? pos.current);
        const p = pos.current;
        const target = diff > 0.08 ? Math.ceil(p - 1e-6) : diff < -0.08 ? Math.floor(p + 1e-6) : Math.round(p);
        animateTo(Math.min(last(), Math.max(0, target)));
      }, 140);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // キーボードの矢印でも送れる（入力欄では使わない）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (props.current.disabled || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!d || (props.current.axes === 'x' && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))) return;
      e.preventDefault();
      axis.current = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 'y' : 'x';
      animateTo(Math.min(last(), Math.max(0, Math.round(pos.current) + d)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => stop, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const wasMoving = anim.current != null;
    stop();
    moved.current = false;
    drag.current = { x0: e.clientX, y0: e.clientY, p0: pos.current, on: false, wasMoving, samples: [] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.on) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      const ax: Axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (ax === 'y' && axes === 'x') {
        // 縦はページのスクロールにまかせる
        drag.current = null;
        if (d.wasMoving) animateTo(Math.round(pos.current));
        return;
      }
      d.on = true;
      moved.current = true;
      axis.current = ax;
      try {
        box.current?.setPointerCapture(e.pointerId);
      } catch {
        /* 取れなくても動かせる */
      }
    }
    const delta = axis.current === 'x' ? dx : dy;
    pos.current = rubber(d.p0 - delta / size());
    const now = performance.now();
    d.samples.push({ t: now, p: pos.current });
    while (d.samples.length > 2 && now - d.samples[0].t > 100) d.samples.shift();
    apply();
  };
  const onPointerEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.on) {
      if (d.wasMoving) animateTo(Math.min(last(), Math.max(0, Math.round(pos.current))));
      return;
    }
    const s = d.samples;
    const first = s[0];
    const end = s[s.length - 1];
    const v = first && end && end.t > first.t ? (end.p - first.p) / (end.t - first.t) : 0;
    const start = Math.round(d.p0);
    let target = Math.round(pos.current + v * FLING_MS);
    // 少し動かしただけでも、はじいた向きに1日は進める
    if (target === start) {
      const dir = Math.abs(v) > 0.0004 ? Math.sign(v) : Math.abs(pos.current - d.p0) > 0.15 ? Math.sign(pos.current - d.p0) : 0;
      target = start + dir;
    }
    animateTo(Math.min(last(), Math.max(0, target)));
  };

  const lo = Math.max(0, base - 2);
  const hi = Math.min(count - 1, base + 2);
  const items: number[] = [];
  for (let i = lo; i <= hi; i++) items.push(i);

  return (
    <div
      ref={box}
      className={fill ? 'absolute inset-0 overflow-hidden' : 'relative overflow-hidden'}
      style={{ touchAction: disabled ? 'auto' : axes === 'xy' ? 'none' : 'pan-y' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={(e) => {
        // ページを送った指を離したときに、写真などを押したことにしない
        if (moved.current) {
          e.stopPropagation();
          e.preventDefault();
          moved.current = false;
        }
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      {items.map((i) => (
        <div
          key={i}
          ref={(el) => {
            if (el) slides.current.set(i, el);
            else slides.current.delete(i);
          }}
          aria-hidden={i !== base || undefined}
          className={fill ? 'absolute inset-0' : i === base ? 'relative' : 'absolute inset-x-0 top-0'}
          style={{ transform: transformOf(i) }}
        >
          {children(i)}
        </div>
      ))}
    </div>
  );
}
