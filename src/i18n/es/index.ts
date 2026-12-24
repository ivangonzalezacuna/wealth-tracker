import type { en } from '../en';
import { common } from './common';
import { log, txForm, csv } from './log';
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
  common,
  log,
  txForm,
  csv,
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
