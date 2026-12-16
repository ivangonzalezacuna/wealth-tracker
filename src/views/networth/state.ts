import type { DecumulationStrategy } from '../../model/forecast';
import type { Snapshot, Account } from '../../types';
import type { ForecastScenario } from '../networth';

/** Mutable state shared by the modules split out of networth.ts. */
export const nw = {
  _fcMonths: 60, // visible forecast horizon (follows the chart zoom)
  _inflationRate: 0, // annual inflation % for real-return forecast overlay
  _lastSnaps: [] as Snapshot[],
  _lastAccounts: [] as Account[],
  _activeGoalIdx: 0, // which goal tab is selected in the consolidated goals card
  _scenarios: [] as ForecastScenario[] as ForecastScenario[],
  _ddManualWithdrawal: {} as Partial<Record<DecumulationStrategy, number>>,
  _ddRetiredWithdrawal: {} as Partial<Record<DecumulationStrategy, number>>,
  _stateLoaded: false, // tracks whether persisted settings have been loaded into module state
  _planningTab: 'forecast' as 'forecast' | 'drawdown', // active tab in the combined planning card
  _showScenarioComparison: false, // forecast comparison panel + scenario lines visibility
};
