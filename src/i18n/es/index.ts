import type { en } from '../en';
import { analytics, charts } from './analytics';
import { common } from './common';
import { intervals, holdingKinds, autofill } from './holdingKinds';
import { log, txForm, csv } from './log';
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
  common,
  intervals,
  holdingKinds,
  autofill,
  log,
  txForm,
  csv,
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
