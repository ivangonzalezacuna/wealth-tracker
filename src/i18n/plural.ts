/** English, German and Spanish all need only a singular and an "everything else" form. */
export const plural = (count: number, one: string, other: string): string =>
  count === 1 ? one : other;
/** Counts in messages use the same de-DE grouping as every other number. */
export const num = (n: number): string => n.toLocaleString('de-DE');
