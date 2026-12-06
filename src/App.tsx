import { Layout } from './components/Layout';
import { useHashPath } from './lib/router';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { ReportScreen } from './screens/ReportScreen';
import { Settings } from './screens/Settings';
import { LayoutEditor } from './screens/LayoutEditor';
import { ImportScreen } from './screens/ImportScreen';
import { EditScreen } from './screens/EditScreen';
import { MealTimeEditor } from './screens/MealTimeEditor';
import { PhotoList } from './screens/PhotoList';
import { Trends } from './screens/Trends';
import { UpdateToast } from './components/UpdateToast';
import { loadReports, useReportsState } from './store/reports';

export function App() {
  return (
    <>
      <Screen />
      <UpdateToast />
    </>
  );
}

function Screen() {
  const path = useHashPath();
  const { ready, error } = useReportsState();

  // 保存済みのデータを読み終わるまで待つ（空の画面から上書き保存してしまわないように）
  if (!ready) return <p className="p-8 text-center text-gray-500">読み込み中…</p>;
  if (error)
    return (
      <div className="grid justify-items-center gap-3 p-8 text-center">
        <p className="text-red-800">{error}</p>
        <button className="rounded-xl border border-gray-300 bg-white px-4 py-2" onClick={() => void loadReports()}>
          もう一度読み込む
        </button>
      </div>
    );

  const report = path.match(/^\/report\/(.+)$/);

  // 1日分の表示とレイアウト編集は画面いっぱいに使うため、共通ヘッダーを付けない
  if (report) return <ReportScreen id={decodeURIComponent(report[1])} />;
  if (path.startsWith('/layout')) return <LayoutEditor query={new URLSearchParams(path.split('?')[1] ?? '')} />;

  if (path === '/trends') return <Trends />;
  if (path === '/photos') return <PhotoList />;

  const edit = path.match(/^\/edit\/(.+)$/);

  let page;
  if (path.startsWith('/import')) page = <ImportScreen fallbackDate={new URLSearchParams(path.split('?')[1] ?? '').get('date')} />;
  else if (edit) page = <EditScreen key={edit[1]} id={decodeURIComponent(edit[1])} />;
  else if (path.startsWith('/mealtimes')) page = <MealTimeEditor month={new URLSearchParams(path.split('?')[1] ?? '').get('month')} />;
  else if (path === '/history') page = <History />;
  else if (path === '/settings') page = <Settings />;
  else page = <Home />;

  return <Layout path={path}>{page}</Layout>;
}
