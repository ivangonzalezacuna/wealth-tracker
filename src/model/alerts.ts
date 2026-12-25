import type { AlertSettings } from '../types';

const DEFAULT_DRIFT_THRESHOLD = 5;

export function parseAlertSettings(raw: string): Required<AlertSettings> {
  let value: unknown;
  try {
    value = JSON.parse(raw)?.driftThresholdPct;
  } catch {}
  return { driftThresholdPct: typeof value === 'number' ? value : DEFAULT_DRIFT_THRESHOLD };
}
