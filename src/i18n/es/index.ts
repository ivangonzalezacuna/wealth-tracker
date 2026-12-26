import type { en } from '../en';
import { analytics, charts } from './analytics';
import { annualReport } from './annualReport';
import { changes } from './changes';
import { common } from './common';
import { compare } from './compare';
import { dialogs } from './dialogs';
import { intervals, holdingKinds, autofill } from './holdingKinds';
import { log, txForm, csv } from './log';
import { misc } from './misc';
import { networth, planning, retirement, property, goalError } from './networth';
import { portfolio, drift, contributions, dividends, returns } from './portfolio';
import { settings } from './settings';
import { shell } from './shell';
import {
  accountTypes,
  snapshot,
  txActions,
  editor,
  fields,
  review,
  statement,
  statementError,
  validation,
} from './snapshot';
import { sync } from './sync';

export const es: typeof en = {
  analytics,
  charts,
  annualReport,
  changes,
  common,
  compare,
  dialogs,
  intervals,
  holdingKinds,
  autofill,
  log,
  txForm,
  csv,
  misc,
  networth,
  planning,
  retirement,
  property,
  goalError,
  portfolio,
  drift,
  contributions,
  dividends,
  returns,
  settings,
  shell,
  accountTypes,
  snapshot,
  txActions,
  editor,
  fields,
  review,
  statement,
  statementError,
  validation,
  sync,
};
