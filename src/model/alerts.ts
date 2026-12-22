import type { AlertSettings } from '../types';

const DEFAULT_DRIFT_THRESHOLD = 5;

/** The stored alerts setting, with defaults for whatever is missing. */
export function parseAlertSettings(raw: string): Required<AlertSettings> {
  let value: unknown;
  try {
    value = JSON.parse(raw)?.driftThresholdPct;
  } catch {
    // Unset or unreadable: the default applies.
  }
  return { driftThresholdPct: typeof value === 'number' ? value : DEFAULT_DRIFT_THRESHOLD };
}
