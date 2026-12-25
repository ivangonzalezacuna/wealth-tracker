import type { DecumulationStrategy } from '../../model/forecast';
import type { Snapshot, Account } from '../../types';
import type { ForecastScenario } from '../networth';

export const nw = {
  _fcMonths: 60,
  _inflationRate: 0,
  _lastSnaps: [] as Snapshot[],
  _lastAccounts: [] as Account[],
  _activeGoalIdx: 0,
  _scenarios: [] as ForecastScenario[] as ForecastScenario[],
  _ddManualWithdrawal: {} as Partial<Record<DecumulationStrategy, number>>,
  _ddRetiredWithdrawal: {} as Partial<Record<DecumulationStrategy, number>>,
  _stateLoaded: false,
  _planningTab: 'forecast' as 'forecast' | 'drawdown',
  _showScenarioComparison: false,
};
