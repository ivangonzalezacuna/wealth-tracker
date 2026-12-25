export const plural = (count: number, one: string, other: string): string =>
  count === 1 ? one : other;
export const num = (n: number): string => n.toLocaleString('de-DE');
