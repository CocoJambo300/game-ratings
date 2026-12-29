import type { GameStatus, ItemKind, Member } from '../domain/types';

/** Fake members for local development. Real ids/names live in the server config. */
export const MOCK_MEMBERS: Member[] = [
  { id: 1, name: 'Игрок 1' },
  { id: 2, name: 'Игрок 2' },
  { id: 3, name: '@very_long_username' },
  { id: 4, name: '@ira' },
  { id: 5, name: '@pavel' },
];

interface SeedGame {
  /** 'game' when omitted. */
  kind?: ItemKind;
  title: string;
  platform: string;
  finishedAt: string | null;
  status: GameStatus;
  hours: number | null;
  scores: [number | null, number | null];
  /** Episodes in each season of a series. */
  seasons?: number[];
  comments?: [string | null, string | null];
}

export const SEED_GAMES: SeedGame[] = [
  {
    title: 'The Legend of Zelda: Tears of the Kingdom',
    platform: 'Switch',
    finishedAt: '2024-02-18',
    status: 'completed',
    hours: 132,
    scores: [10, 9],
    comments: ['Строить мосты из брёвен — лучшее, что было в играх', null],
  },
  {
    title: 'Hollow Knight',
    platform: 'Switch',
    finishedAt: '2024-07-03',
    status: 'playing',
    hours: 61,
    scores: [9, 6],
    comments: [null, 'Слишком сложно в конце, но красиво'],
  },
  {
    title: "Baldur's Gate 3",
    platform: 'PC',
    finishedAt: '2024-11-20',
    status: 'completed',
    hours: 118.5,
    scores: [9, 10],
  },
  {
    title: 'It Takes Two',
    platform: 'PS5',
    finishedAt: '2025-01-12',
    status: 'completed',
    hours: 14,
    scores: [8, 9],
    comments: ['Играли вместе — слон!', 'Слон 🐘'],
  },
  {
    title: 'Hades II',
    platform: 'Steam Deck',
    finishedAt: '2025-10-05',
    status: 'completed',
    hours: 47,
    scores: [9, null],
  },
  {
    title: 'Starfield',
    platform: 'Xbox Series',
    finishedAt: '2025-03-01',
    status: 'dropped',
    hours: 9,
    scores: [4, 7],
  },
  {
    title: 'Stardew Valley',
    platform: 'Mobile',
    finishedAt: null,
    status: 'completed',
    hours: null,
    scores: [null, 8],
  },
  {
    title: 'Mario Kart World',
    platform: 'Switch 2',
    finishedAt: '2026-06-10',
    status: 'completed',
    hours: 20,
    scores: [7, 8],
  },
  { title: 'Okami HD', platform: 'PC', finishedAt: null, status: 'planned', hours: null, scores: [null, null] },
  { title: 'Tunic', platform: 'Switch', finishedAt: null, status: 'planned', hours: null, scores: [null, null] },
  {
    kind: 'movie',
    title: 'Интерстеллар',
    platform: 'Кинотеатр',
    finishedAt: '2026-11-08',
    status: 'completed',
    hours: 2.8,
    scores: [10, 8],
    comments: [null, 'Плакала в конце'],
  },
  {
    kind: 'series',
    title: 'Аркейн',
    platform: 'Дома',
    finishedAt: '2026-03-15',
    status: 'completed',
    hours: 12,
    scores: [9, 9],
    seasons: [9, 9],
  },
  { kind: 'movie', title: 'Дюна', platform: '', finishedAt: null, status: 'planned', hours: null, scores: [null, null] },
  { kind: 'series', title: 'Разделение', platform: '', finishedAt: null, status: 'planned', hours: null, scores: [null, null] },
];
