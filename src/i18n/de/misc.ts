import { plural } from '../plural';
import type * as En from '../en/misc';

export const misc: typeof En.misc = {
  accountFallback: 'Konto',
  accountError: (account, error) => `${account}: ${error}`,
  invalidAccountMonth: (month) => `Ungültiger Monat „${month}“ beim Konto.`,
  closedPeriodsList: 'Die Schließungszeiträume müssen eine Liste sein.',
  invalidClosedPeriod: 'Ungültiger Schließungszeitraum.',
  closureMonth: 'Für die Schließung ist ein gültiger Monat (JJJJ-MM) nötig.',
  reopeningMonth: 'Die Wiedereröffnung muss ein gültiger Monat nach der Schließung sein.',
  periodsOrdered:
    'Schließungszeiträume müssen geordnet und getrennt sein und dürfen sich nicht überschneiden.',
  zeroBeforeClosing: (account, month) =>
    `${account}: Speichere vor dem Schließen für ${month} ausdrücklich einen Saldo von null.`,
  invalidSnapshotMonth: (month) => `Ungültiger Monat „${month}“ in einem Monatsstand.`,
  balanceInClosed: (account, month) =>
    `${account}: ${month} hat im geschlossenen Zeitraum einen Saldo ungleich null oder einen ungültigen Saldo.`,
  holdingInClosed: (account, month, isin) =>
    `${account}: ${month} enthält noch einen Positionswert ungleich null (${isin}).`,
  closedPlanned: (account) =>
    `${account}: Geschlossene Konten können keine geplanten Einzahlungen erhalten und nicht Hauptdepot sein.`,
  emptyId: (account) => `„${account}“ hat eine leere ID.`,
  invalidId: (account, id) =>
    `„${account}“ hat die ungültige ID „${id}“. Erlaubt sind Kleinbuchstaben, Ziffern und Unterstriche (max. 30).`,
  reservedId: (account, id) =>
    `„${account}“ hat die ungültige ID „${id}“. Das Präfix „etf_“ ist für Positionswerte in Monatsständen reserviert.`,
  duplicateId: (id) => `Die Konto-ID „${id}“ ist doppelt. Konto-IDs müssen eindeutig sein.`,
  invalidName: (name) =>
    `„${name}“ ist kein gültiger Kontoname. Namen brauchen mindestens einen Buchstaben oder eine Ziffer.`,
  duplicateName: (name) => `Der Kontoname „${name}“ ist doppelt. Kontonamen müssen eindeutig sein.`,
  onePrimary: 'Nur ein Konto kann das Hauptdepot sein.',
  primaryNotInvestment: (account) =>
    `„${account}“ ist als Hauptdepot markiert, hat aber nicht die Kontoart Depot.`,
  returnTooLow: (account) => `„${account}“: Die Jahresrendite kann nicht unter −100 % liegen.`,
  invalidIsin: (isin) => `„${isin}“ ist keine gültige ISIN und kein gültiges Tickersymbol.`,
  duplicateIsin: (isin) =>
    `Die ISIN „${isin}“ ist doppelt. Eine andere Position verwendet sie bereits.`,
  invalidShortName: (name, hint) => `Der Kurzname „${name}“ ist ungültig. ${hint}.`,
  brokenHolding: (isin) =>
    `Die Position „${isin}“ ist mit ungültigen Daten gespeichert. Stelle eine Sicherung wieder her.`,
  oldValuation:
    'Nicht unterstütztes Format für Positionswerte. Aktualisiere die App, bevor du diese Daten verwendest.',
  unknownCsv: 'Nicht unterstütztes CSV-Format: Die Kopfzeile passt zu keinem bekannten Profil.',
  newerToOpen:
    'Diese Datenbank braucht eine neuere App-Version. Aktualisiere, bevor du sie öffnest.',
  newerToImport:
    'Diese Datenbank braucht eine neuere App-Version. Aktualisiere, bevor du sie importierst.',
  newerBackup:
    'Diese Sicherung braucht eine neuere App-Version. Aktualisiere, bevor du sie wiederherstellst.',
  newerOnDrive:
    'Die Daten in Drive brauchen eine neuere App-Version. Aktualisiere, bevor du synchronisierst.',
  openElsewhere: 'Wealth Tracker ist in einem anderen Tab oder Fenster geöffnet.',
  keptChanging: 'Die Datenbank hat sich beim Speichern ständig geändert. Versuche es noch einmal.',
  duplicateSnapshots: (month) =>
    `Diese Sicherung enthält zwei Monatsstände für ${month}. Entferne einen aus der Datei und versuche es erneut.`,
  legacyValuations:
    'Alte Positionswerte werden nicht mehr unterstützt. Stelle eine kontobezogene Sicherung wieder her, die nach der Umstellung in der vorherigen Version exportiert wurde.',
  cacheNotSaved:
    'Der lokale Cache konnte nicht gespeichert werden. Aktualisiere die lokalen Daten erneut.',
  connectFirst: 'Verbinde dich zuerst mit Google: Wähle oben auf der Seite den Sync-Status.',
  notJson: 'Diese Datei ist kein gültiges JSON.',
  notBackup: 'Diese Datei ist keine erkannte Wealth-Tracker-Sicherung.',
  cannotRestore: (problem) => `Diese Sicherung kann nicht wiederhergestellt werden. ${problem}`,
  googleLoadFailed: 'Google Identity Services konnte nicht geladen werden',
  driveList: (detail) => `Fehler beim Auflisten in Drive: ${detail}`,
  driveListShape: (detail) => `In der Drive-Antwort fehlt die Dateiliste: ${detail}`,
  driveDownload: (detail) => `Fehler beim Herunterladen aus Drive: ${detail}`,
  driveUpload: (detail) => `Fehler beim Hochladen zu Drive: ${detail}`,
  driveCreate: (detail) => `Fehler beim Anlegen in Drive: ${detail}`,
  driveConflict:
    'Drive wurde anderswo geändert, und auf diesem Gerät gibt es ebenfalls Änderungen.',
  driveGone: 'Die Kopie in Google Drive verschwand, bevor sie heruntergeladen werden konnte.',
  exportFailedForSync: 'Die lokale Datenbank konnte nicht für den Sync exportiert werden.',
  driveUnavailable:
    'Die Kopie in Google Drive ist nicht mehr verfügbar. Wähle eine andere Reparaturmöglichkeit.',
  syncBusy: 'Es läuft gerade ein Sync oder Speichervorgang. Versuche es noch einmal.',
  syncIncomplete: 'Der Sync wurde nicht abgeschlossen. Versuche es noch einmal.',
  networkError: (detail) => `Netzwerkfehler: ${detail}`,
  networkUnavailable: 'Netzwerk nicht verfügbar',
  fxHttp: (status, pair, date) => `Frankfurter meldet HTTP ${status} für ${pair} am ${date}`,
  fxNotJson: 'Die Antwort von Frankfurter war kein gültiges JSON',
  fxShape: 'Unerwarteter Aufbau der Antwort von Frankfurter',
  fxRate: (currency) =>
    `Die Antwort von Frankfurter enthält keinen gültigen Kurs für die Zielwährung „${currency}“`,
  deleteUnconfirmed:
    'Google Drive war nicht erreichbar, um das Löschen zu bestätigen. Es kann trotzdem erfolgt sein.',
  confirm: {
    resetTitle: 'Daten wurden auf einem anderen Gerät gelöscht',
    resetBody:
      'Dieses Gerät hat Änderungen, die nie synchronisiert wurden. Beim Löschen gehen auch sie verloren. Beim Behalten werden die Daten dieses Geräts wieder in Google Drive hochgeladen.',
    resetDelete: 'Auch hier löschen',
    resetSureBody: 'Damit werden die nie synchronisierten Änderungen von diesem Gerät entfernt.',
    resetKeep: 'Daten dieses Geräts behalten',
    overwriteTitle: 'Kopie in Drive überschreiben?',
    replaceTitle: 'Daten auf diesem Gerät ersetzen?',
    overwriteResetBody: (date) =>
      `Die Kopie in Google Drive vom ${date} wird verworfen. Die Daten dieses Geräts ersetzen sie.`,
    overwriteBody: (date) =>
      `Die Daten dieses Geräts ersetzen die Google-Drive-Kopie vom ${date}. Diese wird vorher als Wiederherstellungspunkt gesichert.`,
    replaceBodySince: (since, date) =>
      `Die Google-Drive-Kopie vom ${date} ersetzt deine Änderungen hier seit ${since}. Die Daten dieses Geräts werden vorher als Wiederherstellungspunkt gesichert.`,
    replaceBody: (date) =>
      `Die Google-Drive-Kopie vom ${date} ersetzt die nicht synchronisierten Änderungen auf diesem Gerät. Sie werden vorher als Wiederherstellungspunkt gesichert.`,
    noBackup: 'Bei diesem Konflikt wurde noch keine Sicherung exportiert.',
    overwrite: 'Drive überschreiben',
    replace: 'Gerätedaten ersetzen',
    back: 'Zurück',
  },
  attention: {
    overHigh: (status, drift, limit) =>
      `${status}: Die größte Abweichung von der Zielallokation beträgt ${drift} und liegt über ${limit} (hohe Schwelle)`,
    over: (status, drift, limit) =>
      `${status}: Die größte Abweichung von der Zielallokation beträgt ${drift} und liegt über ${limit} (Schwelle)`,
    backupDue: 'Sicherung fällig',
    noBackup: 'Keine Sicherung',
    backupOld: 'Die letzte Sicherung ist über 30 Tage alt',
    noBackupYet: 'Noch keine Sicherung',
    notLogged: (months, count) =>
      `${plural(count, 'Monatsstand', 'Monatsstände')} für ${months} noch nicht erfasst`,
    needsAttention: (name, text) => `${name}, braucht Aufmerksamkeit: ${text}`,
    goToBackup: 'Zur Sicherung',
  },
  driftSummary: (threshold) => `Abweichungshinweis · ${threshold} PP`,
  storageFull: (pct, used, total) =>
    `Der Speicher ist zu ${pct} % belegt (${used} MB von ${total} MB). Exportiere eine Sicherung, um Datenverlust zu vermeiden.`,
  storageDismiss: 'Speicherwarnung schließen',
  forecastEmpty:
    'Lege unter Einstellungen \u2192 Konten Renditen oder Einzahlungen fest, um eine Prognose zu sehen.',
  exportFailed: (error) => `Export fehlgeschlagen: ${error}`,
  orLater: (min) => `Frühestens ${min}.`,
  orEarlier: (max) => `Spätestens ${max}.`,
  monthPlaceholder: 'JJJJ-MM',
  pickYear: 'Jahr wählen',
  rowActions: 'Zeilenaktionen',
  review: 'Prüfen',
  remove: 'Entfernen',
  propertyDialog: {
    addTitle: 'Immobilie hinzufügen',
    editTitle: 'Immobilie bearbeiten',
    valueTab: 'Wert',
    mortgageTab: 'Hypothek',
    name: 'Name',
    namePlaceholder: 'z. B. Unsere Wohnung',
    type: 'Nutzung',
    estimate: 'Schätzwert der ganzen Immobilie',
    estimateTip:
      'Gib den Wert der ganzen Immobilie ein, auch wenn dir nur ein Teil gehört. Bei einem Neubau zählen nur Grundstück und bereits ausgeführte Arbeiten, nicht der Wert des fertigen Hauses.',
    estimatePlaceholder: 'z. B. 420000',
    ownership: 'Dein Eigentumsanteil',
    ownershipTip:
      'Gib 100 ein, wenn dir alles gehört, 50 für die Hälfte oder deinen vereinbarten Anteil. Dein Anteil an der Hypothek kann davon abweichen.',
    estimateDate: 'Datum der Schätzung',
    situation: 'Deine Hypothek',
    unknown: 'Ich kenne die Restschuld nicht genau',
    none: 'Für diese Immobilie habe ich keine Hypothek',
    known: 'Ich kenne meine Restschuld',
    debt: 'Meine Restschuld',
    debtTip:
      'Gib deinen Anteil am offenen Darlehensbetrag ohne künftige Zinsen ein, also zum Beispiel 140.000 EUR bei der Hälfte von 280.000 EUR. Diese Aufteilung ändert nichts an deiner Haftung gegenüber der Bank.',
    debtDate: 'Datum des Kontoauszugs zum Darlehen',
    payoff: 'Schätzung der Tilgung (optional)',
    rate: 'Zinssatz pro Jahr',
    rateTip: 'Verwende den Sollzins deines Darlehens, nicht den Effektivzins mit Gebühren.',
    ratePlaceholder: 'z. B. 3,5',
    rateUnit: '% p. a.',
    payment: 'Meine monatliche Rate',
    paymentTip:
      'Nur Zins und Tilgung, ohne Steuern, Versicherungen oder Gebühren. Verwende denselben Anteil wie bei der Restschuld.',
    paymentPlaceholder: 'z. B. 900',
    paymentUnit: '€/Monat',
    assumes: 'Annahme: gleicher Zins und gleiche Rate in jedem Monat.',
    apply: 'Änderungen übernehmen',
    payoffIn: (month) => `Voraussichtlich abbezahlt: ${month}`,
    payoffPast: (month) =>
      `Voraussichtlich abbezahlt: ${month}. Das liegt in der Vergangenheit: Prüfe Restschuld und Auszugsdatum.`,
    noReduction: 'Mit dieser Rate sinkt deine Restschuld nicht.',
    noPayoff: 'Innerhalb von 50 Jahren nicht abbezahlt.',
    previewEmpty:
      'Gib den Immobilienwert und deinen Anteil ein. Ergänze die Restschuld, falls bekannt.',
    yourShare: 'Dein Anteil',
    mortgage: 'Hypothek',
    notKnown: 'Noch nicht bekannt',
    equity: 'Eigenkapital',
    equityTip: 'Dein Anteil abzüglich Restschuld, vor Verkaufskosten und Steuern.',
    notCalculated: 'Noch nicht berechnet',
    underwater: 'Deine Restschuld ist höher als der Wert deines Anteils.',
    fieldRequired: 'Fülle dieses Feld aus.',
    fieldInvalid: 'Prüfe diesen Wert.',
    nameRequired: 'Gib einen Namen für die Immobilie ein, nicht nur Leerzeichen.',
    applyFailed: (error) => `Immobilie konnte nicht übernommen werden: ${error}`,
  },
};
