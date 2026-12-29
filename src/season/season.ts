// Seasonal look of the app. Dates decide which season is on; the rest of the
// app only knows `season` (null = the usual Telegram-coloured design).

export type Season = 'newyear';
export type Scheme = 'light' | 'dark';

/** New Year: 15 December – 14 January inclusive, in the user's local time. */
export function seasonOn(date: Date): Season | null {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return (month === 12 && day >= 15) || (month === 1 && day <= 14) ? 'newyear' : null;
}

/** `?season=newyear` / `?season=off` override the date (to preview the design). */
export function resolveSeason(search: string, date: Date): Season | null {
  const forced = new URLSearchParams(search).get('season');
  if (forced === 'newyear') return 'newyear';
  if (forced === 'off') return null;
  return seasonOn(date);
}

/**
 * Colours shared by CSS (set as `--sky`, `--bg`, …) and Telegram's own
 * header, bottom bar and MainButton. The other colours are in season.css.
 */
export interface SeasonChrome {
  /** Top of the page and Telegram's header. */
  sky: string;
  bg: string;
  button: string;
  buttonText: string;
}

export const SEASON_CHROME: Record<Season, Record<Scheme, SeasonChrome>> = {
  newyear: {
    light: { sky: '#cbdff1', bg: '#e8f0f8', button: '#c2313a', buttonText: '#ffffff' },
    dark: { sky: '#15304f', bg: '#0c1828', button: '#c2313a', buttonText: '#ffffff' },
  },
};
