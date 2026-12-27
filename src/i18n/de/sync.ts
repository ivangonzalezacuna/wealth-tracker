import type { sync as en } from '../en/sync';

export const sync: typeof en = {
  time: {
    justNow: 'gerade eben',
    minutes: (n: number) => `vor ${n} Min.`,
    hours: (n: number) => `vor ${n} Std.`,
    yesterday: 'gestern',
  },
  unreachable: 'Google Drive ist nicht erreichbar',
  unknownError: 'Unbekannter Fehler',
  changesSafe: ' Deine Änderungen sind auf diesem Gerät gesichert.',
  hangOn: 'Einen Moment bitte.',
  cardConflict: {
    heading: 'Daten auf einem anderen Gerät geändert',
    detail: 'Die Synchronisierung pausiert, bis du wählst, welche Version bleibt.',
    button: 'Prüfen und lösen',
  },
  synced: 'Mit Google Drive synchronisiert',
  upToDate: 'Alles ist auf dem neuesten Stand.',
  lastSynced: (ago: string) => `Zuletzt synchronisiert: ${ago}.`,
  syncNow: 'Jetzt synchronisieren',
  notSynced: 'Nicht synchronisiert',
  signInToSend:
    'Auf diesem Gerät gespeichert. Melde dich mit Google an, um die Änderungen an Drive zu senden.',
  notInDrive: 'Auf diesem Gerät gespeichert. Noch nicht in Google Drive.',
  signInAndSync: 'Anmelden und synchronisieren',
  updateFailed: 'Gerät konnte nicht aktualisiert werden',
  syncFailedHeading: 'Synchronisierung mit Google Drive fehlgeschlagen',
  errorDetail: (reason: string, safe: string) => `${reason}.${safe}`,
  tryAgain: 'Erneut versuchen',
  offlineHeading: 'Du bist offline',
  offlinePending:
    'Die Änderungen sind auf diesem Gerät gespeichert und werden synchronisiert, sobald du wieder online bist.',
  offlineCached:
    'Du siehst die auf diesem Gerät gespeicherten Daten. Änderungen werden synchronisiert, sobald du wieder online bist.',
  signedOut: 'Abgemeldet',
  signedOutDetail:
    'Gespeicherte Daten, nur lesbar. Melde dich an, um zu synchronisieren und zu bearbeiten.',
  signIn: 'Anmelden',
  notConnected: 'Nicht verbunden',
  notConnectedDetail:
    'Du bearbeitest auf diesem Gerät. Verbinde Google Drive, um zu synchronisieren.',
  connect: 'Verbinden',
  loading: 'Lädt…',
  loadingTitle: 'App-Daten werden geladen und der Synchronisierungsstatus geprüft',
  checking: 'Prüft…',
  checkingTitle: 'Google Drive wird auf Änderungen geprüft',
  uploading: 'Lädt hoch…',
  uploadingTitle: 'Lokale Daten werden zu Google Drive hochgeladen',
  downloading: 'Lädt herunter…',
  downloadingTitle: 'Die Kopie aus Google Drive wird heruntergeladen',
  updating: 'Aktualisiert…',
  updatingTitle: 'Ansichten und Zwischenspeicher werden aktualisiert',
  syncing: 'Synchronisiert…',
  syncingTitle: 'Lokale Daten werden mit Google Drive synchronisiert',
  okLabel: (ago: string) => (ago ? `Synchron · ${ago}` : 'Synchron'),
  okTitle: (ago: string) =>
    `Mit Google Drive synchronisiert${ago ? ` (${ago})` : ''}. Auswählen, um jetzt zu synchronisieren.`,
  failed: 'Sync-Fehler',
  refreshFailedTitle: (reason: string) =>
    `Der Drive-Vorgang ist abgeschlossen, aber die lokalen Daten konnten nicht aktualisiert werden: ${reason}. Auswählen, um es erneut zu versuchen.`,
  failedTitle: (reason: string, pending: boolean, conflict: boolean) =>
    `Synchronisierung fehlgeschlagen: ${reason}.${pending ? ' Deine Änderungen sind auf diesem Gerät gespeichert, aber noch nicht in Google Drive.' : ''} Auswählen, um ${conflict ? 'den offenen Konflikt zu lösen' : 'es erneut zu versuchen'}.`,
  offline: 'Offline',
  offlineUnsynced: 'Offline, nicht synchronisiert',
  offlinePendingTitle:
    'Offline: Auf diesem Gerät gespeicherte Änderungen sind noch nicht in Google Drive. Sie werden synchronisiert, sobald du wieder online bist.',
  offlineTitle:
    'Offline: Du siehst die auf diesem Gerät gespeicherten Daten. Änderungen werden synchronisiert, sobald du wieder online bist.',
  readOnly: 'Nur lesen',
  cachedTitle:
    'Du siehst die auf diesem Gerät gespeicherten Daten. Auswählen, um dich anzumelden, zu synchronisieren und zu bearbeiten.',
  localTitle:
    'Du bearbeitest auf diesem Gerät. Auswählen, um Google Drive zu verbinden und zu synchronisieren.',
  pendingTitle:
    'Die Änderungen sind auf diesem Gerät gespeichert und warten auf den Upload zu Google Drive. Auswählen, um jetzt zu synchronisieren.',
  paused: 'Version wählen',
  pausedTitle:
    'Synchronisierung pausiert: Dieses Gerät und Google Drive haben sich geändert. Auswählen, um den Konflikt zu lösen.',
  toast: {
    recoveryFailed: (message: string) =>
      `Wiederherstellung der Synchronisierung fehlgeschlagen: ${message}`,
    noConnection: 'Keine Verbindung. Die Synchronisierung wird in Kürze erneut versucht.',
    failed: (message: string) => `Synchronisierung fehlgeschlagen: ${message}`,
  },
  didNotComplete: 'Die Synchronisierung wurde nicht abgeschlossen.',
};
