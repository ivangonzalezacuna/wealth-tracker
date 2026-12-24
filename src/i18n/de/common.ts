import type { common as en } from '../en/common';

export const common: typeof en = {
  language: 'Sprache',
  discardToSwitch: {
    title: 'Ungespeicherte Änderungen verwerfen?',
    body: 'Beim Sprachwechsel wird die App neu geladen.',
    confirm: 'Verwerfen und wechseln',
  },
  cancel: 'Abbrechen',
  confirm: 'Bestätigen',
  close: 'Schließen',
  delete: 'Löschen',
  save: 'Speichern',
  discard: 'Verwerfen',
  dismiss: 'Ausblenden',
  done: 'Erledigt',
  somethingWrong: 'Etwas ist schiefgelaufen',
  closeNotification: 'Benachrichtigung schließen',
  clearSearch: 'Suche löschen',
  discardChanges: {
    title: 'Änderungen verwerfen?',
    body: 'Deine Eingaben wurden nicht gespeichert.',
    confirm: 'Verwerfen',
    keep: 'Weiter bearbeiten',
  },
  errorWith: (message: string) => `Fehler: ${message}`,
};
