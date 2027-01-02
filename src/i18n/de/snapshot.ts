import type * as En from '../en/snapshot';
import { num, plural } from '../plural';

export const accountTypes: typeof En.accountTypes = {
  investment: 'Depot',
  savings: 'Sparkonto',
  pension: 'Altersvorsorge',
  avd: 'AVD (Altersvorsorgedepot)',
  cash: 'Bargeld',
};

export const snapshot: typeof En.snapshot = {
  selectMonth: 'Bitte wähle einen Monat.',
  futureMonth: 'Zukünftige Monate können nicht erfasst werden.',
  saving: 'Wird gespeichert...',
  savingNext: (month) => `Danach wird ${month} gespeichert.`,
  saved: (month) => `Monatsstand für ${month} gespeichert.`,
  mappingNext: 'Danach wird die Importzuordnung gespeichert.',
  mappingBlocked:
    'Löse offene Synchronisierungskonflikte, melde dich an und warte das laufende Synchronisieren oder Speichern ab, bevor du die Zuordnung speicherst.',
  deletingNext: (month) => `Danach wird ${month} gelöscht.`,
  deleteTitle: (month) => `Monatsstand für ${month} löschen?`,
  keptFirst: 'Vorher wird ein Wiederherstellungspunkt gesichert.',
  cannotUndo: 'Das kann nicht rückgängig gemacht werden.',
  removing: 'Wird gelöscht...',
  deleteFailed: 'Löschen fehlgeschlagen: ',
  deleted: (month) => `Monatsstand für ${month} gelöscht.`,
  deletingManyNext: 'Danach werden deine Monatsstände gelöscht.',
  andMore: (count) => `und ${num(count)} weitere`,
  deleteManyTitle: (count) =>
    `${num(count)} ${plural(count, 'Monatsstand', 'Monatsstände')} löschen?`,
  deletedMany: (count) => `${num(count)} ${plural(count, 'Monatsstand', 'Monatsstände')} gelöscht.`,
};

export const txActions: typeof En.txActions = {
  addingNext: 'Danach wird eine Transaktion hinzugefügt.',
  updatingNext: 'Danach wird die Transaktion gespeichert.',
  added: 'Transaktion hinzugefügt.',
  notFound: 'Transaktion nicht gefunden.',
  updated: 'Transaktion aktualisiert.',
  deletingNext: 'Danach wird die Transaktion gelöscht.',
  deleteTitle: {
    BUY: 'Kauf löschen?',
    SELL: 'Verkauf löschen?',
    DIVIDEND: 'Dividende löschen?',
    INTEREST: 'Zinsen löschen?',
    FEE: 'Gebühr löschen?',
    TAX: 'Steuer löschen?',
    DEPOSIT: 'Einzahlung löschen?',
    WITHDRAWAL: 'Auszahlung löschen?',
    TRANSFER: 'Überweisung löschen?',
    SPLIT: 'Aktiensplit löschen?',
  },
  notDeleted: (problem) => `Nicht gelöscht. ${problem}`,
  deleting: 'Wird gelöscht...',
  deleted: 'Transaktion gelöscht.',
  deletingManyNext: 'Danach werden deine Transaktionen gelöscht.',
  nothingDeleted: (problem) => `Nichts gelöscht. ${problem}`,
  deleteManyTitle: (count) =>
    `${num(count)} ${plural(count, 'Transaktion', 'Transaktionen')} löschen?`,
  deletedMany: (count) =>
    `${num(count)} ${plural(count, 'Transaktion', 'Transaktionen')} gelöscht.`,
};

export const editor: typeof En.editor = {
  addTitle: 'Monatsstand hinzufügen',
  editTitle: 'Monatsstand bearbeiten',
  previousMonth: 'Vorheriger Monat',
  nextMonth: 'Nächster Monat',
  previousMissing: 'Vorheriger Monat, in dieser Richtung fehlt ein Monat',
  nextMissing: 'Nächster Monat, in dieser Richtung fehlt ein Monat',
  monthMissing: 'Monat, noch kein Monatsstand',
  month: 'Monat',
  summaryLabel: 'Zusammenfassung dieses Monatsstands',
  notesOptional: 'Notizen (optional)',
  notesPlaceholder: 'z. B. Nachtrag erledigt, Gehaltserhöhung...',
  backToEdit: 'Zurück zur Eingabe',
  review: 'Prüfen',
  alsoIn: (accounts) => `Auch erfasst in: ${accounts}`,
  holdingCount: (count) => `${num(count)} ${plural(count, 'Position', 'Positionen')}`,
  closedNonzero:
    'In diesem Monat geschlossen · Saldo und Positionswerte müssen null sein. Lösche oder verschiebe verbliebene Werte selbst.',
  closedSavedZero: (month) => `Geschlossen seit ${month} · als 0 gespeichert`,
  fixToSeeTotal: (count) =>
    `Korrigiere ${count} ${plural(count, 'Feld', 'Felder')}, um die Summe zu sehen`,
  netWorth: 'Vermögen',
  convertedInReview: 'Wird beim Prüfen in EUR umgerechnet.',
  versus: (delta, month) => `${delta} ggü. ${month}`,
  reviewed: (filled, total) => `${filled} von ${total} geprüft`,
  copiedToCheck: (count) =>
    `${count} ${plural(count, 'übernommener Wert', 'übernommene Werte')} zu prüfen`,
  savedUntil: (month, current, nextShort) =>
    `${month} ist gespeichert. ${current} kann ab dem 1. ${nextShort} erfasst werden.`,
  balancesAsOf: (day) => `Salden zum Monatsende, Stand ${day}.`,
  replacesNote: ' Dieser Monat ist schon gespeichert und wird beim Speichern ersetzt.',
  saveOrClose: 'Speichere oder schließe diesen Monat, bevor du einen anderen wählst.',
  monthChanged:
    'Monat geändert. Der Entwurf wurde mit den Kursen des vorherigen Monats fest in EUR umgerechnet. Prüfe die Salden oder wechsle zurück zur Kontowährung, sobald die neuen Kurse geladen sind.',
  completedMonth: 'Wähle einen abgeschlossenen Monat.',
  fxUnavailable:
    'Keine Wechselkurse verfügbar. Lösche Fremdwährungswerte, um selbst umgerechnete EUR-Beträge einzugeben, oder prüfe erneut bzw. wechsle den Monat, um Kurse zu laden.',
  pickHolding: 'Wähle eine Position aus der Liste oder gib eine vollständige ISIN ein.',
  mappingUnavailable: 'Die Zuordnung kann nicht gespeichert werden. Gib die Werte manuell ein.',
  accountCurrency: 'Kontowährung',
  entryCurrency: 'Eingabewährung',
  currencyTip:
    'Kontowährung nutzt die Währung des jeweiligen Kontos. Gespeichert wird in EUR. Beim Umschalten wird der Entwurf nur umgerechnet, wenn Wechselkurse vorliegen.',
  noAccounts: 'Noch keine Konten angelegt. Monat und Notiz kannst du trotzdem speichern.',
  totalValue: 'Gesamtwert',
  other: 'Sonstige',
  notOpened: 'Noch nicht eröffnet',
  closedAccounts: 'Geschlossene Konten',
  holdingValueLabel: (context) => `${context} Positionswert`,
  value: 'Wert',
  removeHoldingIsin: (isin) => `Position ${isin} entfernen`,
  removeHolding: 'Position entfernen',
  removeOther: 'Weitere Position entfernen',
  otherHoldings: 'Weitere Positionen',
  addHolding: 'Position hinzufügen',
  searchHolding: 'Name suchen oder ISIN eingeben',
  snapshotOnly:
    'Nur für diesen Monatsstand · leer lässt weg; 0 erfasst null. Überträge in den Notizen festhalten.',
  allocated: 'Zugeordnet',
  cashOrOther: 'Cash oder Sonstiges',
  otherIsin: (account) => `${account}ISIN der weiteren Position`,
  otherValue: (account) => `${account}Wert der weiteren Position`,
  saving: 'Wird gespeichert…',
  saveCancelled:
    'Der Monatsstand wurde nicht gespeichert, weil die Verbindung abgebrochen wurde. Dein Entwurf bleibt erhalten.',
  saveNotDone:
    'Der Monatsstand wurde nicht gespeichert. Dein Entwurf bleibt erhalten. Prüfe die Meldung, warte die Synchronisierung ab und versuche es erneut.',
  saveError: (reason) =>
    `Der Monatsstand wurde nicht gespeichert. Dein Entwurf bleibt erhalten. ${reason}`,
  retrySaving: 'Speichere erneut.',
  saveSnapshot: 'Monatsstand speichern',
  monthRequired: 'Pflichtfeld, Format JJJJ-MM.',
  finiteBalance: 'Gib einen gültigen Saldo ein (0 ist erlaubt).',
  closedBalance:
    'Dieses Konto ist in diesem Monat geschlossen. Lösche oder verschiebe den Saldo selbst.',
  closedHoldings:
    'Dieses Konto ist in diesem Monat geschlossen. Lösche oder verschiebe die Positionswerte selbst.',
  invalidHoldings:
    'Positionswerte müssen Zahlen ab 0 sein; verwende gültige, eindeutige ISINs (keine Duplikate).',
  overshoot: (account, allocated, total) =>
    `${account}: Die Positionswerte (${allocated}) dürfen den Kontostand (${total}) nicht übersteigen. Verringere die Positionswerte oder erhöhe den Kontostand.`,
  preparing: 'Prüfung wird vorbereitet…',
  prepareFailed: 'Die Prüfung konnte nicht vorbereitet werden. Versuche es erneut.',
  holdingName: (isin) => `Position ${isin}`,
  retained: 'Beibehalten · durch diesen Auszug nicht bestätigt',
  previously: (before) => `Vorher ${before} → `,
  added: 'Neu hinzugefügt · ',
  importedEur: 'In EUR importiert',
  editedAfterImport: 'Nach dem Import geändert',
  reviewTitle: (month) => `Monatsstand prüfen: ${month}`,
  outlier: (label, value, higher, previous, month) =>
    `${label}: ${value} ist mehr als zehnmal ${higher ? 'höher' : 'niedriger'} als ${previous} im ${month}. Prüfe auf Tippfehler.`,
  copiedUnchanged: (month) =>
    `Aus ${month} übernommen. Die Werte sind unverändert; bitte vor dem Speichern prüfen.`,
  stillCopied: (month, names) => `Noch aus ${month} übernommen: ${names}.`,
  staleHoldings: (accounts) =>
    `${accounts}: Der Kontostand hat sich geändert, die Positionswerte nicht. Aktualisiere sie, sonst stimmt der Gewinn nicht.`,
  missingValues: (count) =>
    `${count} ${plural(count, 'Positionsfeld hat keinen Wert und wird', 'Positionsfelder haben keinen Wert und werden')} weggelassen, nicht als null erfasst. Gehe zurück zur Eingabe, um fehlende Werte zu ergänzen.`,
  notes: 'Notizen:',
  reviewFailed: 'Prüfung fehlgeschlagen. Dein Entwurf bleibt erhalten. Versuche es erneut.',
  closedMustBeZero: (account) =>
    `${account} ist in diesem Monat geschlossen; der Saldo muss null sein.`,
  closedInStatement: (account) =>
    `${account} ist im Monat des Auszugs geschlossen. Mache den Import rückgängig und wähle ein passendes Konto.`,
  account: 'Konto',
  belowZero: 'Kleiner als null. Prüfe das Vorzeichen.',
  mixedCurrencies: 'Verschiedene Währungen',
  comparedInEur: 'Vergleich in EUR beim Prüfen',
  fetchingRates: 'Kurse werden geladen…',
  fxDisabled: 'Wechselkurse: Integration deaktiviert.',
  fxFailed: 'Wechselkurse konnten nicht geladen werden.',
  fxFailedHint: 'Gib die Werte vor dem Speichern bitte schon in EUR umgerechnet ein.',
  fxReady: 'Wechselkurse zum Monatsende geladen.',
  monthEndRates: (day) => `Kurse zum Monatsende · ${day}`,
};

export const fields: typeof En.fields = {
  missing: 'Fehlt',
  missingText:
    'Kein aktueller Wert. Leere Positionswerte werden weggelassen, nicht als null gezählt.',
  check: 'Wert prüfen',
  checkText: 'Gib vor dem Speichern eine gültige Zahl ein.',
  updated: 'Aktualisiert',
  updatedText:
    'Aus einem Auszug übernommen oder danach geändert. Dieses Feld bleibt in EUR. Prüfe die Importdetails beim Prüfen.',
  new: 'Neu',
  newText: 'Im Ausgangsstand gibt es für dieses Feld keinen Wert.',
  copied: 'Übernommen',
  copiedText: (month) =>
    `Unverändert aus dem Monatsstand ${month}; prüfe die Bewertung dieses Monats.`,
  unchanged: 'Unverändert',
  unchangedText: (month) =>
    month
      ? `Unverändert gegenüber dem Monatsstand ${month}.`
      : 'Unverändert gegenüber dem gespeicherten Monatsstand.',
  modified: 'Geändert',
  modifiedText: (month) =>
    month
      ? `Weicht vom Monatsstand ${month} ab (Wert oder Währung).`
      : 'Weicht vom gespeicherten Monatsstand ab (Wert oder Währung).',
};

export const review: typeof En.review = {
  new: 'neu',
  noChange: 'unverändert',
  holdingCount: (count) => `${count} ${plural(count, 'Position', 'Positionen')}`,
  cashOrOther: 'Cash oder Sonstiges',
  versus: (month) => `ggü. ${month}`,
  netWorthAfter: 'Vermögen nach dem Speichern',
  replaces: (month) => `Ersetzt gespeicherten ${month}`,
  closedAccounts: (count) => `Geschlossene Konten · ${count}`,
  savedAsZero: 'als 0 gespeichert',
};

export const statement: typeof En.statement = {
  parsers: { 'trade-republic:valuation': 'Trade Republic Depotauszug' },
  importPdf: 'PDF importieren',
  fileLabel: 'Kontoauszug als PDF',
  cancelImport: 'Import abbrechen',
  undoImport: 'Import rückgängig',
  changeMapping: 'Zuordnung ändern',
  intro: 'Lokaler PDF-Import · Unterstützte Auszüge · Vor dem Speichern prüfen.',
  selectDocumentMonth: 'Monat des Dokuments wählen',
  whereBalances: 'Wohin sollen diese Salden?',
  remembered:
    'Wird unter Einstellungen → Integrationen gemerkt, auch in Backups und Synchronisierung. Gespeichert wird nur die Kontozuordnung, nicht dieser Monatsstand oder das Dokument.',
  saveAndFill: 'Speichern und ausfüllen',
  filled: (investment, count) =>
    investment
      ? `${count} Positionswerte automatisch ausgefüllt.`
      : `${count} Kontosalden automatisch ausgefüllt.`,
  incomplete:
    'Unvollständiger Auszug: Kontosalden wurden beibehalten, nicht bestätigt. Ergänze sie manuell.',
  balancesKept: 'Kontosalden beibehalten; ergänze sie manuell.',
  balancesFilled: 'Zugeordnete Salden ausgefüllt.',
  nothingSaved: 'Noch nichts gespeichert; weiter mit Prüfen.',
  needsRepair: 'Die Zuordnung muss korrigiert werden.',
  notFilled: 'Der Entwurf konnte nicht gefüllt werden.',
  noValues: 'Keine Werte übernommen. Prüfe die Zuordnung oder gib die Werte manuell ein.',
  cancelled: 'Import abgebrochen. Die vorhandenen Werte sind unverändert.',
  reading: 'PDF wird lokal gelesen...',
  securities: (value) => `Wertpapiere ${value}`,
  cash: (value) => `Cash ${value}`,
  unverified: 'nicht bestätigt',
  positionsRecognized: (count) => `${count} Positionen erkannt.`,
  balancesRecognized: (count) => `${count} Kontosalden erkannt.`,
  manualAvailable: 'Keine Werte übernommen. Du kannst sie weiterhin manuell eingeben.',
  unreadable: 'Unbekannter oder unlesbarer Auszug.',
  invalidMapping: 'Ungültige Zuordnung.',
  mappingSavedNotFilled: (reason) =>
    `Zuordnung gespeichert, aber der Entwurf konnte nicht gefüllt werden: ${reason}`,
  mappingNotSaved: (reason) => `Zuordnung nicht gespeichert: ${reason}`,
  retryInSettings: 'versuche es in den Einstellungen erneut',
  accountUnavailable: 'Das zugeordnete Konto ist nicht mehr verfügbar.',
  fieldUnavailable: 'Das zugeordnete Feld ist nicht verfügbar.',
  balancesRetained:
    'Kontosalden wurden beibehalten und durch diesen Auszug nicht bestätigt. Prüfe oder ergänze sie manuell.',
  holdingsRetained:
    'Weitere Positionswerte wurden beibehalten und durch diesen Auszug nicht bestätigt. Gleiche die Aufteilung mit deinen Unterlagen ab.',
  importedValue: (date) => `Importierter EUR-Wert zum ${date}. Dieses Feld bleibt in EUR.`,
  undone: (kept) =>
    `Import rückgängig gemacht.${kept ? ` ${kept} später geänderte oder entfernte Felder wurden beibehalten.` : ''} Nichts gespeichert.`,
  summary: (destination, total, added, retained) =>
    `${destination} · ${total} importierte Felder (${added} neu, ${total - added} ersetzt) · ${retained} beibehaltene Felder (durch diesen Auszug nicht bestätigt).`,
  slotAccount: (slot) => `Konto für ${slot}`,
  chooseAccount: 'Konto wählen',
  securitiesAccount: 'Depot',
  chooseInvestment: 'Depot wählen',
  balanceMapping: 'Zuordnung der Salden',
  combined: 'Zusammen: Wertpapiere + Cash',
  split: 'Getrennte Konten für Wertpapiere und Cash',
  positionsOnly: 'Nur Positionen',
  cashAccount: 'Verrechnungskonto',
  chooseCash: 'Cash-Konto wählen',
  securitiesAndCash: (account) => `${account}: Wertpapiere + Cash`,
  securitiesOnly: (account) => `${account}: nur Wertpapiere`,
  cashOnly: (account) => `${account}: nur Cash`,
};

export const statementError: typeof En.statementError = {
  needDate: 'Ein bestätigter Bewertungsstichtag ist erforderlich.',
  monthEndOnly: 'Nur Bewertungen zum Monatsende können importiert werden.',
  completedMonth: 'Wähle einen abgeschlossenen Monat.',
  monthMismatch:
    'Das Datum des Auszugs passt nicht zum Monat des Monatsstands. Wähle den Monat des Dokuments.',
  selectInvestment: 'Wähle ein Depot für die Positionswerte.',
  securitiesClosed: 'Das Depot ist im Monat des Auszugs geschlossen.',
  noCombined: 'Keine bestätigte Gesamtsumme vorhanden. Wähle „Nur Positionen“.',
  selectCash: 'Wähle ein separates Cash- oder Sparkonto.',
  noTotals: 'Keine bestätigten Summen für Wertpapiere und Cash vorhanden. Wähle „Nur Positionen“.',
  needsInvestmentMapping: 'Dieser Bericht braucht eine Depotzuordnung.',
  noSlotBalance: (slot) => `Kein bestätigter Saldo für ${slot} vorhanden. Keine Werte übernommen.`,
  invalidPreferences:
    'Die Importeinstellungen sind ungültig oder stammen aus einer nicht unterstützten Version. Setze diese Zuordnung in den Einstellungen zurück.',
  setUpMapping: 'Richte die Kontozuordnung für den Auszug ein.',
  distinctAccount: (slot) => `Wähle für ${slot} ein eigenes passendes Konto.`,
  notInvestment: 'Das gespeicherte Depot ist kein Depot mehr. Aktualisiere die Zuordnung.',
  securitiesClosedUpdate:
    'Das Depot ist im Monat des Auszugs geschlossen. Aktualisiere die Zuordnung.',
  separateCash: 'Wähle für den Cash-Saldo ein separates Cash- oder Sparkonto.',
  unreadablePreferences:
    'Die Importeinstellungen konnten nicht gelesen werden. Setze die Zuordnung in den Einstellungen zurück oder ersetze sie.',
  choosePdf: 'Wähle eine PDF-Datei.',
  tooLarge: 'Die PDF-Datei ist größer als 10 MiB.',
  timedOut:
    'PDF-Import abgebrochen oder Zeit überschritten. Versuche es erneut oder gib die Werte manuell ein.',
  notPdf: 'Diese Datei ist keine gültige PDF-Datei.',
  tooManyPages: 'Die PDF-Datei hat mehr als 20 Seiten.',
  tooMuchText: 'Der Text der PDF-Datei überschreitet das Verarbeitungslimit.',
  noText:
    'Kein lesbarer Text gefunden. Gescannte PDFs müssen manuell erfasst werden; Texterkennung (OCR) wird nicht unterstützt.',
  password: 'Passwortgeschützte PDFs werden nicht unterstützt. Gib die Werte manuell ein.',
  cannotRead: 'Die PDF-Datei konnte nicht gelesen werden. Gib die Werte manuell ein.',
  noParser: 'Nicht unterstützte Auszugsart. Kein Parser vorhanden.',
  ambiguous: 'Uneindeutiger Auszug: Mehrere Parser erkennen diesen Bericht.',
  unsupported: 'Nicht unterstützter Auszug. Kein Parser erkennt diesen Bericht.',
  inconsistent: 'Der Parser hat eine widersprüchliche Art oder Währung geliefert.',
  invalidValue: 'Der Parser hat einen ungültigen Wert geliefert.',
  noAllocations: 'Berichte mit Kontosalden dürfen keine Positionen enthalten.',
  invalidAmount: 'Ungültiger Betrag im Auszug.',
  amountTooLarge: 'Der Betrag im Auszug ist zu groß.',
  invalidDate: 'Ungültiger Bewertungsstichtag im Auszug.',
  germanOnly:
    'Nicht unterstützter Auszug. Unterstützt werden nur geprüfte deutsche Depotbewertungen von Trade Republic; englische Bezeichnungen sind noch nicht geprüft.',
  noColumns: 'Die Spalten mit den Kurswerten wurden nicht erkannt.',
  missingDate: 'Bewertungsstichtag fehlt oder ist widersprüchlich.',
  pageNumbers: 'Seitenzahlen fehlen oder sind uneindeutig.',
  duplicatePage: 'Ungültige oder doppelte Seite im Auszug.',
  pageCounts: 'Widersprüchliche Seitenanzahl im Auszug.',
  incompletePages: 'Unvollständiger Auszug: Seiten fehlen. Kontosummen werden nicht vorgeschlagen.',
  columnsOnPage: (page) => `Unbekannte Spalten bei den Positionen auf Seite ${page}.`,
  isinOnPage: (page) => `Fehlende oder ungültige ISIN auf Seite ${page}.`,
  duplicateIsin:
    'Doppelte ISIN. Bereinige die doppelten Zeilen manuell; die Werte wurden nicht addiert.',
  noPositions: 'Keine unterstützten Positionen gefunden. Erfasse diesen Auszug manuell.',
  positionCount:
    'Die Anzahl der Positionen fehlt oder passt nicht. Fehlende Positionen bleiben unbekannt; Kontosummen werden nicht vorgeschlagen.',
  conflictingTotals: 'Widersprüchliche Summen im Auszug. Keine Werte übernommen.',
  cashMismatch: 'Die Cash-Details passen nicht zur Zusammenfassung des Auszugs.',
  holdingsMismatch: 'Die Kurswerte der Positionen ergeben nicht die Wertpapier-Zwischensumme.',
  totalMismatch: 'Wertpapiere plus Cash ergeben nicht die Gesamtsumme des Auszugs.',
  unverifiedTotals:
    'Einige Kontosummen konnten nicht bestätigt werden. Es werden nur Positionen vorgeschlagen.',
};

export const validation: typeof En.validation = {
  positionKey: 'Positionswerte brauchen eine gültige Konto-ID und ISIN.',
  legacy: (date) =>
    `${date}: Alte Positionswerte werden nicht mehr unterstützt. Verwende ein kontobezogenes Backup, das nach der Migration in der vorherigen Version exportiert wurde.`,
  invalidKey: (date, key) => `${date}: Ungültiger Schlüssel für einen Positionswert „${key}“.`,
  unknownAccount: (date, account) =>
    `${date}: Ein Positionswert verweist auf ein unbekanntes Depot „${account}“.`,
  negative: (date, account, isin) =>
    `${date}: Positionswerte müssen Zahlen ab 0 sein (${account}, ${isin}).`,
  closed: (date, account) =>
    `${date}: ${account} ist geschlossen; die Positionswerte müssen null sein.`,
  exceeds: (date, account) =>
    `${date}: Die Positionswerte von ${account} übersteigen den Kontostand oder es ist keiner erfasst.`,
  finiteBalance: 'Jeder eingegebene Saldo muss eine gültige Zahl sein.',
  fxUnavailable: (currency) =>
    `Kein Wechselkurs für ${currency}. Prüfe erneut oder wähle die Eingabe in EUR und gib umgerechnete Werte ein.`,
  tooLarge: 'Der umgerechnete Betrag ist zu groß.',
  fxFetchFailed:
    'Wechselkurse konnten nicht geladen werden. Prüfe erneut oder wähle die Eingabe in EUR.',
};
