/** English, German and Spanish all need only a singular and an "everything else" form. */
export const plural = (count: number, one: string, other: string): string =>
  count === 1 ? one : other;
