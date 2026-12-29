import { RouterProvider, useRouter } from './app/router';
import { StoreProvider, useStore } from './app/store';
import { ErrorView, Spinner } from './components/common';
import type { DataProvider } from './data/DataProvider';
import { GameDetails } from './screens/GameDetails';
import { GameForm } from './screens/GameForm';
import { GamesList } from './screens/GamesList';
import { NoAccess } from './screens/NoAccess';
import { Pick } from './screens/Pick';
import { Stats } from './screens/Stats';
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
    case 'error': {
      // Handy while setting up the allow-list: shows who is opening the app.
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
      return (
        <RouterProvider>
          <CurrentScreen />
        </RouterProvider>
      );
  }
}

export function App({ provider }: { provider: DataProvider }) {
  return (
    <StoreProvider provider={provider}>
      <SeasonDecor />
      <Gate />
    </StoreProvider>
  );
}
