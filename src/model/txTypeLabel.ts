import { t } from '../i18n';

export function txTypeLabel(type: string): string {
  const known = (t.log.typeNames as Record<string, string>)[type];
  if (known) return known;
  const s = type.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
