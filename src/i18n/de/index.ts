import type { en } from '../en';
import { common } from './common';
import { log, txForm, csv } from './log';
import { shell } from './shell';
import { sync } from './sync';

export const de: typeof en = {
  common,
  log,
  txForm,
  csv,
  shell,
  sync,
};
