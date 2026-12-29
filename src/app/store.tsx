import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Access, ReadyAccess } from '../domain/access';
import type { DataProvider } from '../data/DataProvider';
import { AccessDeniedError, errorMessage } from '../data/errors';
import type { GroupStats } from '../domain/admin';
import { EMPTY_FILTERS, type ListFilters, type SortKey } from '../domain/list';
import type { Section } from '../domain/sections';
import type { Game, GameInput, RatingInput, Reaction, Session, UploadedCover, UserId } from '../domain/types';

type LoadState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'error'; message: string }
  /** No shared list yet: see Welcome. */
  | { status: 'waiting'; access: Exclude<Access, { status: 'ready' }> }
  | { status: 'ready' };

interface StoreValue {
  load: LoadState;
  session: Session | null;
  /** Limits, support and so on; null until the app has loaded. */
  access: ReadyAccess | null;
  /** Asks the server again for the limits, the members and the invitation. */
  refreshAccess(): Promise<ReadyAccess | null>;
  requestAccess(sections: Section[], another?: boolean): Promise<void>;
  /** Invoice for one more own group. */
  createGroupLink(sections: Section[]): Promise<string>;
  openGroup(id: number): Promise<void>;
  setSections(sections: Section[]): Promise<void>;
  renameGroup(name: string): Promise<void>;
  leaveGroup(): Promise<void>;
  removeMember(userId: UserId): Promise<void>;
  createSupportLink(stars: number): Promise<string>;
  getAdminStats(): Promise<GroupStats[]>;
  games: Game[];
  reload(): void;
  createGame(input: GameInput, myRating: RatingInput | null): Promise<Game>;
  updateGame(id: number, input: GameInput): Promise<Game>;
  deleteGame(id: number): Promise<void>;
  setMyRating(gameId: number, rating: RatingInput): Promise<Game>;
  setReaction(gameId: number, userId: UserId, reaction: Reaction | null): Promise<Game>;
  setSeasons(gameId: number, seasons: number[]): Promise<Game>;
  rateEpisode(gameId: number, season: number, episode: number, score: number | null): Promise<Game>;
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

const NO_FILTERS: Record<Section, ListFilters> = { games: EMPTY_FILTERS, cinema: EMPTY_FILTERS };

/** The list screen ignores a value that is not among its options (e.g. the member has left). */
function readSort(): SortKey {
  return (localStorage.getItem(SORT_KEY) as SortKey | null) ?? 'finished';
}

export function StoreProvider({ provider, children }: { provider: DataProvider; children: ReactNode }) {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [access, setAccess] = useState<ReadyAccess | null>(null);
  const session = access?.session ?? null;
  const [games, setGames] = useState<Game[]>([]);
  const [sort, setSortState] = useState<SortKey>(readSort);
  const [filters, setAllFilters] = useState(NO_FILTERS);
  const openedGroup = useRef<number | null>(null);
  openedGroup.current = access?.groupId ?? null;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    // Asked together to open faster; the list is refused while there is no group.
    const list = provider.listGames();
    list.catch(() => {});
    provider
      .getAccess()
      .then(async (access) => {
        if (access.status !== 'ready') {
          if (!cancelled) setLoad({ status: 'waiting', access });
          return;
        }
        // The list was refused if the person has been removed from the group they had open:
        // by now the provider knows the group the server has chosen instead.
        const loaded = await list.catch(() => provider.listGames());
        if (cancelled) return;
        setAccess(access);
        setGames(loaded);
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

  const getAdminStats = useCallback(() => provider.getAdminStats(), [provider]);

  /** After switching groups, creating or leaving one: either a waiting step or a fresh load. */
  const applyAccess = useCallback((access: Access) => {
    setAllFilters(NO_FILTERS);
    if (access.status === 'ready') setAttempt((n) => n + 1);
    else setLoad({ status: 'waiting', access });
  }, []);

  const refreshAccess = useCallback(async () => {
    const fresh = await provider.getAccess();
    const sameGroup = fresh.status !== 'none' && fresh.groupId === openedGroup.current;
    if (!sameGroup) applyAccess(fresh); // removed from the group in the meantime
    if (!sameGroup || fresh.status !== 'ready') return null;
    setAccess(fresh);
    return fresh;
  }, [provider, applyAccess]);

  const value = useMemo<StoreValue>(
    () => ({
      load,
      session,
      access,
      refreshAccess,
      requestAccess: (sections, another) => provider.requestAccess(sections, another).then(applyAccess),
      setSections: async (sections) => {
        const fresh = await provider.setSections(sections);
        if (fresh.status === 'ready') setAccess(fresh);
      },
      renameGroup: async (name) => {
        const fresh = await provider.renameGroup(name);
        if (fresh.status === 'ready') setAccess(fresh);
        else applyAccess(fresh);
      },
      createGroupLink: (sections) => provider.createGroupLink(sections),
      openGroup: (id) => provider.openGroup(id).then(applyAccess),
      leaveGroup: () => provider.leaveGroup().then(applyAccess),
      removeMember: async (userId) => {
        const fresh = await provider.removeMember(userId);
        if (fresh.status !== 'ready') return applyAccess(fresh);
        setAccess(fresh);
        // Their ratings are gone from the records.
        setGames(await provider.listGames());
      },
      createSupportLink: (stars) => provider.createSupportLink(stars),
      getAdminStats,
      games,
      reload: () => setAttempt((n) => n + 1),
      createGame: (input, rating) => provider.createGame(input, rating).then(upsert),
      updateGame: (id, input) => provider.updateGame(id, input).then(upsert),
      deleteGame: (id) =>
        provider.deleteGame(id).then(() => setGames((list) => list.filter((g) => g.id !== id))),
      setMyRating: (gameId, rating) => provider.setMyRating(gameId, rating).then(upsert),
      setReaction: (gameId, userId, reaction) => provider.setReaction(gameId, userId, reaction).then(upsert),
      setSeasons: (gameId, seasons) => provider.setSeasons(gameId, seasons).then(upsert),
      rateEpisode: (gameId, season, episode, score) =>
        provider.rateEpisode(gameId, season, episode, score).then(upsert),
      uploadCover: (image) => provider.uploadCover(image),
      getCoverImage: (fileId) => provider.getCoverImage(fileId),
      sort,
      setSort,
      filters,
      setFilters,
    }),
    [load, session, access, games, provider, applyAccess, refreshAccess, getAdminStats, upsert, sort, setSort, filters, setFilters],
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

/** Categories the group keeps track of, in the usual order. */
export function useSections(): Section[] {
  const { access } = useStore();
  if (!access) throw new Error('Access is not loaded');
  return access.sections;
}
