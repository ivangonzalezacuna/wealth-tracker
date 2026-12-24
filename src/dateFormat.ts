import { lang, type Lang } from './i18n/lang';

const LOCALES: Record<Lang, string> = { en: 'en-GB', de: 'de-DE', es: 'es-ES' };
const LOCALE = LOCALES[lang];

const MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

// English keeps its own table: Intl writes "Sept".
const SHORT_MONTHS =
  lang === 'en'
    ? MONTHS_EN
    : MONTHS_EN.map((_, i) =>
        new Intl.DateTimeFormat(LOCALE, { month: 'short' }).format(new Date(2000, i, 15)),
      );

export const shortMonths = (): readonly string[] => SHORT_MONTHS;

export function formatMonth(month: string): string {
  if (!month) return '-';
  const [year, mm] = month.split('-');
  const monthIdx = Number(mm) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return month || '-';
  return `${SHORT_MONTHS[monthIdx]} ${year}`;
}

// Built once: lists format a date per row.
const DAY_FORMAT = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function formatDay(day: string): string {
  if (!day) return '-';
  const date = new Date(`${day}T12:00:00`);
  if (isNaN(date.getTime())) return day;
  return DAY_FORMAT.format(date);
}

export function formatDate(
  value: Date,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  if (isNaN(value.getTime())) return '';
  return new Intl.DateTimeFormat(LOCALE, options).format(value);
}

export function formatDateTime(value: Date): string {
  if (isNaN(value.getTime())) return '';
  return new Intl.DateTimeFormat(LOCALE, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value);
}
