import type { Game, GameStatus, ItemKind } from './types';

/** «Игры» and «Кино» are two views of the same list, split by `kind`. */
export type Section = 'games' | 'cinema';

export const SECTIONS: readonly Section[] = ['games', 'cinema'];

export const CINEMA_KINDS: readonly ItemKind[] = ['movie', 'series'];

export const KIND_LABELS: Record<ItemKind, string> = { game: 'Игра', movie: 'Фильм', series: 'Сериал' };

const GAME_STATUS_LABELS: Record<GameStatus, string> = {
  completed: 'Пройдено',
  playing: 'Проходим',
  planned: 'Собираемся пройти',
  dropped: 'Брошено',
};

const CINEMA_STATUS_LABELS: Record<GameStatus, string> = {
  completed: 'Посмотрели',
  playing: 'Смотрим',
  planned: 'Собираемся посмотреть',
  dropped: 'Брошено',
};

interface SectionText {
  tab: string;
  icon: string;
  addButton: string;
  newTitle: string;
  emptyTitle: string;
  emptyHint: string;
  titlePlaceholder: string;
  /** What `platform` means here. */
  platformLabel: string;
  allPlatforms: string;
  /** Label of the free-text option; null — only the listed options. */
  otherPlatform: string | null;
  platformPlaceholder: string;
  platformStats: string;
  defaultPlatforms: readonly string[];
  finishedLabel: string;
  sortFinished: string;
  pickTitle: string;
  pickStart: string;
  /** null — hours are not tracked in this section. */
  hoursLabel: string | null;
  topTitle: string;
  statsEmpty: string;
  completedLabel: string;
  forms: [string, string, string];
  statusLabels: Record<GameStatus, string>;
}

export const SECTION_TEXT: Record<Section, SectionText> = {
  games: {
    tab: 'Игры',
    icon: '🎮',
    addButton: 'Добавить игру',
    newTitle: 'Новая игра',
    emptyTitle: 'Пока нет ни одной игры',
    emptyHint: 'Нажмите «Добавить игру», чтобы начать список.',
    titlePlaceholder: 'Например, Hollow Knight',
    platformLabel: 'Платформа',
    allPlatforms: 'Все платформы',
    otherPlatform: 'Другая…',
    platformPlaceholder: 'Название платформы',
    platformStats: 'Платформы',
    defaultPlatforms: ['Switch 2', 'Switch', 'PC', 'Steam Deck', 'PS5', 'PS4', 'Xbox Series', 'Mobile'],
    finishedLabel: 'Дата прохождения',
    sortFinished: 'По дате прохождения',
    pickTitle: 'Во что поиграть?',
    pickStart: 'Начинаем играть',
    hoursLabel: 'наиграно',
    topTitle: 'Топ игр',
    statsEmpty: 'Статистика появится, когда добавите пройденные игры',
    completedLabel: 'пройдено',
    forms: ['игра', 'игры', 'игр'],
    statusLabels: GAME_STATUS_LABELS,
  },
  cinema: {
    tab: 'Кино',
    icon: '🎬',
    addButton: 'Добавить фильм или сериал',
    newTitle: 'Новое в «Кино»',
    emptyTitle: 'Пока нет ни фильмов, ни сериалов',
    emptyHint: 'Нажмите «Добавить фильм или сериал», чтобы начать список.',
    titlePlaceholder: 'Например, Интерстеллар',
    platformLabel: 'Где смотрим',
    allPlatforms: 'Дома и в кинотеатре',
    otherPlatform: null,
    platformPlaceholder: '',
    platformStats: 'Где смотрели',
    defaultPlatforms: ['Дома', 'Кинотеатр'],
    finishedLabel: 'Дата просмотра',
    sortFinished: 'По дате просмотра',
    pickTitle: 'Что посмотреть?',
    pickStart: 'Начинаем смотреть',
    hoursLabel: null,
    topTitle: 'Топ кино',
    statsEmpty: 'Статистика появится, когда добавите просмотренное',
    completedLabel: 'посмотрели',
    // Movies and series together have no common word that counts well.
    forms: ['запись', 'записи', 'записей'],
    statusLabels: CINEMA_STATUS_LABELS,
  },
};

export function sectionOf(kind: ItemKind): Section {
  return kind === 'game' ? 'games' : 'cinema';
}

export function itemsOf(items: readonly Game[], section: Section): Game[] {
  return items.filter((g) => sectionOf(g.kind) === section);
}

export function statusLabel(item: Pick<Game, 'kind' | 'status'>): string {
  return SECTION_TEXT[sectionOf(item.kind)].statusLabels[item.status];
}
