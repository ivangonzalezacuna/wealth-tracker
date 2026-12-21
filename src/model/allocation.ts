/** Which slice of the Analytics holdings card a holding belongs to, derived from its kind. */

import type { Holding } from '../types';
import {
  ASSET_CLASSES,
  KINDS,
  NO_REGION,
  optionLabel,
  OTHER_ASSET_CLASSES,
  REGIONS,
} from './holdingKinds';

export type AllocationDim = 'class' | 'region' | 'type';

export const NOT_SET = 'Not set';

function assetClass(h: Holding): string {
  switch (h.kind) {
    case 'fund':
      return optionLabel(ASSET_CLASSES, h.assetClass);
    case 'etc':
      return h.underlying === 'crypto' ? 'Crypto' : 'Commodity';
    case 'stock':
      return 'Equity';
    case 'crypto':
      return 'Crypto';
    case 'bond':
      return 'Bond';
    case 'derivative':
      return 'Derivative';
    case 'other':
      return optionLabel(OTHER_ASSET_CLASSES, h.assetClass);
  }
}

function region(h: Holding): string {
  if (h.kind === 'etc' || h.kind === 'crypto' || h.kind === 'derivative') return NO_REGION.label;
  return h.region ? optionLabel([...REGIONS, NO_REGION], h.region) : NOT_SET;
}

export function allocationGroup(h: Holding, dim: AllocationDim): string {
  if (dim === 'class') return assetClass(h);
  if (dim === 'region') return region(h);
  return KINDS[h.kind].label;
}
