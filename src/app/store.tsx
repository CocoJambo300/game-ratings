import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { DataProvider } from '../data/DataProvider';
import { AccessDeniedError, errorMessage } from '../data/errors';
import { EMPTY_FILTERS, type ListFilters, type SortKey } from '../domain/list';
import type { Section } from '../domain/sections';
import type { Game, GameInput, RatingInput, Reaction, Session, UploadedCover } from '../domain/types';

type LoadState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error'; message: string }
  | { status: 'ready' };

interface StoreValue {
  load: LoadState;
  session: Session | null;
  games: Game[];
  reload(): void;
  createGame(input: GameInput, myRating: RatingInput | null): Promise<Game>;
  updateGame(id: number, input: GameInput): Promise<Game>;
  deleteGame(id: number): Promise<void>;
  setMyRating(gameId: number, rating: RatingInput): Promise<Game>;
  setReaction(gameId: number, reaction: Reaction | null): Promise<Game>;
  uploadCover(image: Blob): Promise<UploadedCover>;
  getCoverImage(fileId: string): Promise<Blob>;
  /** List screen preferences survive navigation between screens. */
  sort: SortKey;
  setSort(sort: SortKey): void;
  filters: Record<Section, ListFilters>;
  setFilters(section: Section, filters: ListFilters): void;
}

const StoreContext = createContext<StoreValue | null>(null);

const SORT_KEY = 'game-ratings:sort';

function readSort(): SortKey {
  const saved = localStorage.getItem(SORT_KEY);
  const keys: SortKey[] = ['finished', 'average', 'mine', 'partner', 'title'];
  return keys.includes(saved as SortKey) ? (saved as SortKey) : 'finished';
}

export function StoreProvider({ provider, children }: { provider: DataProvider; children: ReactNode }) {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [session, setSession] = useState<Session | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [sort, setSortState] = useState<SortKey>(readSort);
  const [filters, setAllFilters] = useState<Record<Section, ListFilters>>({
    games: EMPTY_FILTERS,
    cinema: EMPTY_FILTERS,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    Promise.all([provider.getSession(), provider.listGames()])
      .then(([s, list]) => {
        if (cancelled) return;
        setSession(s);
        setGames(list);
        setLoad({ status: 'ready' });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setLoad(
          e instanceof AccessDeniedError
            ? { status: 'denied' }
            : { status: 'error', message: errorMessage(e) },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [provider, attempt]);

  const upsert = useCallback((game: Game) => {
    setGames((list) => {
      const i = list.findIndex((g) => g.id === game.id);
      if (i === -1) return [...list, game];
      const copy = list.slice();
      copy[i] = game;
      return copy;
    });
    return game;
  }, []);

  const setSort = useCallback((s: SortKey) => {
    setSortState(s);
    localStorage.setItem(SORT_KEY, s);
  }, []);

  const setFilters = useCallback((section: Section, next: ListFilters) => {
    setAllFilters((all) => ({ ...all, [section]: next }));
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      load,
      session,
      games,
      reload: () => setAttempt((n) => n + 1),
      createGame: (input, rating) => provider.createGame(input, rating).then(upsert),
      updateGame: (id, input) => provider.updateGame(id, input).then(upsert),
      deleteGame: (id) =>
        provider.deleteGame(id).then(() => setGames((list) => list.filter((g) => g.id !== id))),
      setMyRating: (gameId, rating) => provider.setMyRating(gameId, rating).then(upsert),
      setReaction: (gameId, reaction) => provider.setReaction(gameId, reaction).then(upsert),
      uploadCover: (image) => provider.uploadCover(image),
      getCoverImage: (fileId) => provider.getCoverImage(fileId),
      sort,
      setSort,
      filters,
      setFilters,
    }),
    [load, session, games, provider, upsert, sort, setSort, filters, setFilters],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore outside StoreProvider');
  return ctx;
}

/** Session is guaranteed once the app has loaded (screens render only then). */
export function useSession(): Session {
  const { session } = useStore();
  if (!session) throw new Error('Session is not loaded');
  return session;
}
