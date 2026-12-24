import type { en } from '../en';
import { analytics, charts } from './analytics';
import { common } from './common';
import { intervals, holdingKinds, autofill } from './holdingKinds';
import { log, txForm, csv } from './log';
import { portfolio, drift, contributions, dividends, returns } from './portfolio';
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
  portfolio,
  drift,
  contributions,
  dividends,
  returns,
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
