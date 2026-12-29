import { RootPager } from './app/RootPager';
import { RouterProvider, useRouter } from './app/router';
import { StoreProvider, useSections, useStore } from './app/store';
import { ErrorView, Spinner } from './components/common';
import type { DataProvider } from './data/DataProvider';
import { Admin } from './screens/Admin';
import { GameDetails } from './screens/GameDetails';
import { GameForm } from './screens/GameForm';
import { GamesList } from './screens/GamesList';
import { NoAccess } from './screens/NoAccess';
import { Pick } from './screens/Pick';
import { Settings } from './screens/Settings';
import { Stats } from './screens/Stats';
import { Welcome } from './screens/Welcome';
import { YearReview } from './screens/YearReview';
import { SeasonDecor } from './season/SeasonDecor';
import { tg } from './telegram/webapp';

function CurrentScreen() {
  const { route } = useRouter();
  switch (route.name) {
    case 'list':
      return <GamesList key={route.section} section={route.section} />;
    case 'stats':
      return <Stats section={route.section} />;
    case 'pick':
      return <Pick section={route.section} />;
    case 'year':
      return <YearReview year={route.year} />;
    case 'settings':
      return <Settings />;
    case 'admin':
      return <Admin />;
    case 'game':
      return <GameDetails key={route.id} id={route.id} />;
    case 'form':
      return <GameForm key={route.id ?? 'new'} id={route.id} section={route.section} />;
  }
}

function Gate() {
  const { load, reload } = useStore();
  switch (load.status) {
    case 'loading':
      return <Spinner label="Загружаем список…" />;
    case 'denied':
      return <NoAccess />;
    case 'waiting':
      return (
        <Welcome
          key={load.access.status === 'none' ? 'none' : `${load.access.status}:${load.access.groupId}`}
          access={load.access}
        />
      );
    case 'error': {
      // Handy for finding out what went wrong for a particular person.
      const userId = tg?.initDataUnsafe.user?.id;
      return (
        <>
          <ErrorView message={load.message} onRetry={reload} />
          {userId !== undefined && (
            <p className="hint footnote">
              Ваш Telegram ID: <code>{userId}</code>
            </p>
          )}
        </>
      );
    }
    case 'ready':
      return <Main />;
  }
}

function Main() {
  const sections = useSections();
  return (
    <RouterProvider start={sections[0]}>
      <RootPager>
        <CurrentScreen />
      </RootPager>
    </RouterProvider>
  );
}

export function App({ provider }: { provider: DataProvider }) {
  return (
    <StoreProvider provider={provider}>
      <SeasonDecor />
      <Gate />
    </StoreProvider>
  );
}
