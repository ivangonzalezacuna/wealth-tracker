import { t } from '../i18n';
import type { ContribInterval } from '../types';

export const INTERVAL_PER_YEAR: Record<ContribInterval, number> = {
  weekly: 52,
  biweekly: 26,
  monthly: 12,
  quarterly: 4,
};

export const INTERVAL_LABELS: Record<ContribInterval, string> = t.intervals;

export function annualizeContrib(amount: number, interval: ContribInterval): number {
  return amount * INTERVAL_PER_YEAR[interval];
}
