import { tradeRepublicProfile } from './trade_republic';
import { n26Profile } from './n26';
import type { ImportProfile } from '../../types';

export const builtInProfiles: ImportProfile[] = [tradeRepublicProfile, n26Profile];

export function sourceLabel(id: string): string {
  const profile = builtInProfiles.find((p) => p.id === id);
  return profile?.label || id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
