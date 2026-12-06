import { useEffect, useRef, useState, type ReactNode } from 'react';
import { navigate } from '../lib/router';

const NAV = [
  { path: '/', label: 'ホーム' },
  { path: '/history', label: '履歴' },
  { path: '/trends', label: '推移' },
  { path: '/photos', label: '食事' },
  { path: '/settings', label: '設定' },
];

/**
 * 右端の「メニュー」ボタン。押すとホーム・履歴などの一覧が開く。
 * 推移・食事のように画面を広く使う画面で、上にメニューの段を足さずにほかの項目へ移れるようにする。
 */
export function NavMenu({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const active = (p: string) => (p === '/' ? path === '/' : path.startsWith(p));
  return (
    <div ref={box} className="relative">
      <button
        aria-label="メニュー"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid size-9 place-items-center rounded-lg border border-gray-300 text-lg text-gray-700"
      >
        ☰
      </button>
      {open && (
        <nav className="absolute right-0 top-full z-30 mt-1 grid min-w-[9rem] rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
          {NAV.map((n) => (
            <button
              key={n.path}
              aria-current={active(n.path) ? 'page' : undefined}
              onClick={() => {
                setOpen(false);
                if (!active(n.path)) navigate(n.path);
              }}
              className={`rounded-lg px-3 py-2 text-left text-sm ${active(n.path) ? 'bg-brand-50 font-bold text-brand-700' : 'text-gray-700 hover:bg-gray-100'}`}
            >
              {n.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** 上のメニュー。どの画面からでも、ほかの項目へそのまま移れる */
export function AppHeader({ path, sticky = true }: { path: string; sticky?: boolean }) {
  const active = (p: string) => (p === '/' ? path === '/' : path.startsWith(p));
  return (
    <header className={`no-print safe-top ${sticky ? 'sticky top-0' : ''} z-20 shrink-0 border-b border-gray-200 bg-white/95 backdrop-blur`}>
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <button onClick={() => navigate('/')} className="flex items-center gap-2 whitespace-nowrap font-bold text-brand-700">
          <span className="inline-block size-3.5 rounded-full bg-brand-500" />
          <span className="sm:hidden">食事レポート</span>
          <span className="hidden sm:inline">食事・健康管理レポート</span>
        </button>
        <nav className="ml-auto flex sm:gap-1">
          {NAV.map((n) => (
            <button
              key={n.path}
              aria-current={active(n.path) ? 'page' : undefined}
              onClick={() => navigate(n.path)}
              className={`whitespace-nowrap rounded-lg px-1.5 py-1.5 text-sm sm:px-3 ${
                active(n.path) ? 'bg-brand-50 font-bold text-brand-700' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {n.label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function Layout({ path, children }: { path: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh print:min-h-0">
      <AppHeader path={path} />
      <main className="safe-bottom mx-auto max-w-6xl px-4 py-5 print:m-0 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

export function Card({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-gray-200 bg-white p-4 shadow-sm ${className}`}>
      {title && <h2 className="mb-3 font-bold text-brand-700">{title}</h2>}
      {children}
    </section>
  );
}

export function Button({
  children,
  variant = 'secondary',
  className = '',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' }) {
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:opacity-40';
  const v =
    variant === 'primary'
      ? 'bg-brand-500 text-white hover:bg-brand-600'
      : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50';
  return (
    <button className={`${base} ${v} ${className}`} {...rest}>
      {children}
    </button>
  );
}
