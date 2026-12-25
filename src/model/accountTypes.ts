import { t } from '../i18n';

export const ACCOUNT_TYPES: { value: string; label: string }[] = [
  { value: 'investment', label: t.accountTypes.investment },
  { value: 'savings', label: t.accountTypes.savings },
  { value: 'pension', label: t.accountTypes.pension },
  { value: 'avd', label: t.accountTypes.avd },
  { value: 'cash', label: t.accountTypes.cash },
];

export function shortAccountType(type: string): string {
  const label = ACCOUNT_TYPES.find((t) => t.value === type)?.label || type;
  return label.replace(/\s*\(.*\)$/, '');
}
