import { useRegisterSW } from 'virtual:pwa-register/react';

/** 新しい版があるときに知らせる。入力中に勝手に切り替わらないよう、押したときだけ更新する */
export function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // ホーム画面のアプリは開きっぱなしになりやすいので、戻ってきたときに更新を確認する
      if (reg) document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg.update().catch(() => undefined));
    },
    onRegisterError: console.error,
  });
  if (!needRefresh) return null;
  return (
    <div className="safe-bottom fixed inset-x-0 bottom-3 z-40 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-2xl bg-gray-800 px-4 py-3 text-sm text-white shadow-lg">
      新しい版があります
      <button className="rounded-lg bg-brand-500 px-3 py-1.5 font-bold" onClick={() => void updateServiceWorker(true)}>
        更新
      </button>
      <button className="text-gray-300" onClick={() => setNeedRefresh(false)}>
        あとで
      </button>
    </div>
  );
}
