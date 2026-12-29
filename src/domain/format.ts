/** 7.5 → "7,5"; null → "—". Always one decimal place. */
export function formatAverage(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  return (Math.round(value * 10) / 10).toFixed(1).replace('.', ',');
}

export function formatScore(value: number | null): string {
  return value === null ? '—' : String(value);
}

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** '2025-03-14' → '14 марта 2025 г.' */
export function formatDate(isoDate: string | null): string {
  if (!isoDate) return 'без даты';
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return dateFormatter.format(d);
}

export function formatHours(hours: number | null): string {
  if (hours === null) return '';
  const rounded = Math.round(hours * 10) / 10;
  return `${String(rounded).replace('.', ',')} ч`;
}

/** Hours as typed in a field: 118.5 → '118,5'; null → ''. */
export function hoursToField(hours: number | null): string {
  return hours === null ? '' : String(hours).replace('.', ',');
}

/** '118,5' → 118.5; '' → null; not a number → NaN. One decimal place, like on the server. */
export function parseHours(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : Number.NaN;
}

export function yearOf(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const year = Number(isoDate.slice(0, 4));
  return Number.isInteger(year) ? year : null;
}

/** Russian plural: plural(5, ['игра', 'игры', 'игр']) → 'игр'. */
export function plural(n: number, forms: [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

/** Today's date as 'YYYY-MM-DD' in the device's local time zone. */
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
