import type { Account, Holding, NamedGoal, Transaction } from '../../types';
import { type SettingsView } from '../../nav';
import { type Property } from '../../model/properties';

/** Mutable state shared by the modules split out of settings.ts. */
export const ss = {
  _settingsView: 'portfolio' as SettingsView,
  _properties: [] as Property[],
  _propertiesBaseline: undefined as string | null | undefined | undefined,
  _accounts: null as Account[] | null,
  _accountSettingsPatch: {} as Record<string, string>,
  _lifecycleDirty: false,
  _accountsSettingsFilter: 'all', // 'all' or an account type value ('other' for untyped)
  _accountsSettingsSearch: '',
  _accountsLifecycleFilter: 'all',
  _holdings: null as Holding[] | null,
  _holdingsSettingsFilter: 'all', // 'all' | 'active' | 'closed'
  _holdingsTypeFilter: 'all', // 'all' or a holding kind
  _holdingsSettingsSearch: '',
  _allHoldings: null as Holding[] | null, // cached full holdings list for filtered views
  _suggestionTransactions: [] as Transaction[],
  _goals: null as NamedGoal[] | null,
};
