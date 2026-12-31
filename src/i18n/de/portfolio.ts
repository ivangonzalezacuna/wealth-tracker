import type * as En from '../en/portfolio';
import { num, plural } from '../plural';

export const portfolio: typeof En.portfolio = {
  subnavLabel: 'Portfolio-Ansichten',
  holdingsTab: 'Positionen',
  contributionsTab: 'Einzahlungen',
  dividendsTab: 'Dividenden',
  noDataTitle: 'Keine Transaktionen importiert',
  noDataBody:
    'Importiere deinen Transaktionsexport als CSV, um Einstandswerte, Anteile und Dividenden genau zu sehen.',
  importCsv: 'CSV importieren',
  totalReturnCard: 'So setzt sich der Gesamtertrag zusammen',
  allocation: 'Aufteilung',
  allocationView: 'Ansicht der Aufteilung',
  marketVsTarget: 'Marktwert vs. Ziel',
  costVsTarget: 'Einstand vs. Ziel',
  purchaseCost: 'Einstandswert',
  costChartLabel: 'Diagramm: Aufteilung nach Einstandswert',
  holding: 'Position',
  shares: 'Anteile',
  avgPrice: 'Ø Kaufkurs',
  realizedGain: 'Realisierter Gewinn',
  unrealizedGain: 'Buchgewinn',
  unrealizedGainPositions: 'Buchgewinn (Positionen)',
  divNet: 'Div. (netto)',
  marketValue: 'Marktwert',
  totalReturn: 'Gesamtertrag',
  costTip:
    'Was du für die Anteile bezahlt hast, die du noch besitzt, laut importierten Transaktionen.',
  realizedTip: 'Gewinn oder Verlust aus bereits verkauften Anteilen, nach Gebühren.',
  realizedAria: (amount) => `Realisierter Gewinn ${amount || 'keiner'}`,
  marketValueTip: 'Aktueller Marktwert laut den Positionswerten im neuesten Monatsstand.',
  addValueTitle:
    'Trage den Wert dieser Position im nächsten Monatsstand beim Depot ein, um dieses Feld zu füllen.',
  unrealizedColumnTip: 'Marktwert minus Einstandswert. Positiv heißt, die Position liegt im Plus.',
  noValuationTitle: 'Im neuesten Monatsstand ist kein Positionswert gespeichert.',
  accountCount: (count, month) => `${count} Konten, Stand ${month}`,
  closedAccount: (name) => `${name} (geschlossen)`,
  multipleAccounts: 'Mehrere Konten',
  unavailableAccount: 'Konto nicht verfügbar',
  showHoldings: 'Positionen anzeigen',
  all: 'Alle',
  held: 'Im Bestand',
  closed: 'Geschlossen',
  typeFilterLabel:
    'Positionen nach Art filtern. Kennzahlen und Summen gelten weiter für das ganze Portfolio.',
  allTypes: 'Alle Arten',
  accountFilterLabel:
    'Positionen nach Konto filtern. Kennzahlen und Summen gelten weiter für das ganze Portfolio.',
  allAccounts: 'Alle Konten',
  noMatchSearch: (query) => `Keine Position passt zu „${query}“.`,
  noMatchFilters: 'Keine Position passt zu diesen Filtern.',
  searchPlaceholder: 'ISIN oder Name suchen',
  searchLabel: 'Positionen nach ISIN oder Name suchen',
  noValuesNote:
    'Trage im nächsten Monatsstand die Positionswerte ein, um Marktwert und Gewinn je Position zu sehen.',
  detail: {
    active: 'Aktiv',
    inactive: 'Inaktiv',
    accumulating: 'Thesaurierend',
    distributing: 'Ausschüttend',
    name: 'Name',
    position: 'Status',
    valuationOnlyTitle: 'Keine Transaktionen; es gibt nur gespeicherte Werte.',
    valuationOnly: 'Nur Bewertung',
    allocation: 'Zielaufteilung',
    type: 'Art',
    accountValues: (month) => `Werte je Konto · ${month}`,
    accountValuesNote: 'Nur Werte; Einstandswert und Gewinne gelten für das ganze Portfolio.',
    selected: (name) => `${name} (ausgewählt)`,
    accountClosed: 'geschlossen',
    subtotal: 'Erfasste Zwischensumme',
  },
  valuedOnly: 'nur bewertete Positionen',
  fromBalance: 'aus dem Kontostand, evtl. mit Bargeld',
  unrealizedTipHoldings:
    'Aktueller Wert deiner Positionen minus Einstandswert. Real wird er erst beim Verkauf.',
  unrealizedTipBalance:
    'Kontowert minus Einstandswert. Kann Bargeld enthalten. Real wird er erst beim Verkauf.',
  hiddenNote: (month, names) =>
    `Buchgewinn und Gesamtertrag sind ausgeblendet. ${month ? `Bis ${month}` : 'Bisher'} ist kein Kauf erfasst für: ${names}. Trage den Kauf unter „Erfassen“ ein oder entferne den Wert aus dem Monatsstand.`,
  balanceNote:
    'Der neueste Monatsstand hat keine Positionswerte, und der Kontostand ist mehr als doppelt so hoch wie deine erfassten Käufe. Der Gewinn kann Bargeld oder nie erfasste Käufe enthalten.',
  positionValueNote: (month) =>
    `Marktwert der Positionen laut neuestem Monatsstand (${month ?? 'noch keiner'}).`,
  accountValueNote: (month) =>
    `Marktwert laut neuestem Kontostand im Monatsstand (${month ?? 'noch keiner'}).`,
  snapshotOf: (month) => `Monatsstand ${month}`,
  noPrimaryAccount: 'kein Hauptdepot festgelegt',
  addSnapshot: 'Monatsstand erfassen',
  costKpiTip:
    'Was du für die Anteile bezahlt hast, die du noch besitzt, auch Anschaffungskosten genannt. Verkaufte Anteile zählen nicht.',
  stillOwned: 'Anteile im Bestand',
  totalReturnTip:
    'Buchgewinn + realisierter Gewinn + Dividenden nach Steuerabzug − sonstige Steuern − Kontogebühren. Sparzinsen sind nicht enthalten; siehe Dividenden.',
  totalReturnLongTip:
    'Buchgewinn + realisierter Gewinn + Dividenden nach Steuerabzug − sonstige Steuern − Kontogebühren. Sparzinsen sind nicht enthalten. Ein Betrag über den gesamten Zeitraum, keine Jahresrendite.',
  inclIncome: 'inkl. Erträge und Kosten',
  feeDrag: 'Fondskosten pro Jahr',
  feeDragTip:
    'Was deine Fonds pro Jahr kosten (TER, zum Beispiel 0,20%). Bereits im Kurs enthalten. Positionen ohne TER fehlen.',
  feeDragEmptyTip:
    'Was deine Fonds pro Jahr kosten (TER, zum Beispiel 0,20%). Trage in den Einstellungen die TER deiner Positionen ein, um das zu sehen.',
  feeDragSub: (pct, partial) => `${pct} p. a. · im Fondskurs${partial ? ' (unvollständig)' : ''}`,
  addTer: 'TER in den Einstellungen eintragen',
  accountValueRow: 'Kontowert (Monatsstand)',
  notInHoldings: 'Nicht in erfassten Positionen',
  notInHoldingsTip:
    'Kontowert minus erfasste Positionswerte. Das kann Bargeld, eine offene Abrechnung, Rundung oder ein fehlender Positionswert sein; es ist nicht bestätigtes Bargeld.',
  dividendsGross: 'Dividenden (brutto)',
  feesAndTaxes: 'Gebühren und Steuern',
  feesAndTaxesTip:
    'Steuern auf Trades, Dividenden und separate Steuerbuchungen sowie Kontogebühren. Ordergebühren stecken schon im Einstandswert und im realisierten Gewinn. Eine Steuererstattung erhöht den Ertrag, daher kann der Wert positiv sein. Steuererstattungen auf Zinsen zählen zu den Zinsen.',
  noOpenPositions: 'Noch keine offenen Positionen mit Einstandswert.',
  amount: 'Betrag',
  share: 'Anteil',
  showInHoldings: 'in den Positionen anzeigen',
};

export const drift: typeof En.drift = {
  status: { ok: 'Im Ziel', moderate: 'Mittlere Abweichung', high: 'Hohe Abweichung' },
  intervalSuffix: { weekly: '/Wo.', biweekly: '/2 Wo.', monthly: '/Mon.', quarterly: '/Quart.' },
  sourceMarket: (month) =>
    `Ist aus Marktwerten (Monatsstand ${month}). Altbestand = inaktive Positionen im Bestand.`,
  sourcePartial:
    'Ist aus Einstandswerten (Monatsstand mit unvollständigen Positionswerten). Altbestand = inaktive Positionen im Bestand.',
  sourceCost:
    'Ist aus Einstandswerten (neuester Monatsstand ohne Positionswerte). Altbestand = inaktive Positionen im Bestand.',
  leftOut: (names) => `Nicht mitgezählt, da ohne Wert in diesem Monatsstand: ${names}.`,
  scaled: (sum) =>
    `Deine Ziele ergeben zusammen ${sum.replace('.', ',')}%, deshalb wird jedes auf insgesamt 100% skaliert.`,
  costMode:
    'Die Aufteilung beruht auf Einstandswerten, nicht auf aktuellen Marktwerten. Trage im nächsten Monatsstand Positionswerte ein, um die Abweichung nach Marktwert zu sehen.',
  oneYear: '1 Jahr',
  months: (n) => `${num(n)} ${plural(n, 'Monat', 'Monate')}`,
  shortHorizon: (months) => (months === 12 ? '1 J.' : `${months} Mon.`),
  legacyScope:
    'Die Prognose umfasst nur Positionen mit aktivem Ziel; der Altbestand bleibt unverändert.',
  state: { overweight: 'Übergewichtet', 'on-target': 'Im Ziel', underweight: 'Untergewichtet' },
  usual: (amount) => `üblich ${amount}`,
  zeroRows: (n, zero) =>
    `${num(n)} ${plural(n, 'Position erhält', 'Positionen erhalten')} in diesem Zeitraum ${zero}`,
  disclaimer: (period, budget) =>
    `Modellrechnung nur für neue Einzahlungen: die vorgeschlagenen Beträge über ${period} bei ${budget} Budget pro Monat. Ohne Verkäufe und Kursbewegungen gerechnet, die tatsächlichen Ergebnisse weichen daher ab. Keine Kauf- oder Verkaufsempfehlung.`,
  stayAbove: 'Einige Positionen liegen auch nach 12 Monaten über dem Ziel, bei diesem',
  stayAboveLastWord: 'Budget.',
  sellTip:
    'Ein Teilverkauf könnte schneller ausgleichen. Berücksichtige vorher Steuern und Ordergebühren; dies ist keine Kauf- oder Verkaufsempfehlung.',
  rebalance: 'Rebalancing über Einzahlungen',
  suggestedHigh: 'Empfohlen · hohe Abweichung',
  notNeeded: 'Abweichung mittel oder gering',
  over: 'Über',
  timeline: 'Zeitraum für das Rebalancing',
  monthsAfterPicker: 'Monate',
  cadence: 'Einzahlungsrhythmus',
  maxDriftLabel: 'Max. Abweichung',
  after: (n) => `nach ${num(n)} ${plural(n, 'Monat', 'Monaten')}`,
  budget: (amount) => `Budget ${amount}/Mon.`,
  planLabel: 'Rebalancing-Plan für Einzahlungen',
  suggested: 'Vorschlag',
  afterColumn: (horizon) => `Nach ${horizon}`,
  estimateNote: 'Schätzung nur für neue Einzahlungen: ohne Verkäufe und Kursbewegungen.',
  setContribution:
    'Lege in den Einstellungen Betrag und Rhythmus deiner Einzahlungen fest, um den Rebalancing-Plan zu sehen.',
  tip: (source, threshold) =>
    `${source} Abweichung = Ist-Anteil minus Zielanteil, in Prozentpunkten. Deine Warnschwelle ist ±${threshold}, festgelegt in den Einstellungen. Fahre über einen Balken oder tippe ihn an, um Ziel, Ist und den Eurobetrag zu sehen; ein Klick öffnet die Position.`,
  max: (pct) => `max. ${pct}`,
  legendMarket: 'Balken = Anteil am Marktwert, Strich = Ziel',
  legendCost: 'Balken = Anteil am Einstandswert, Strich = Ziel',
  chartLabel: (status, pct) => `Abweichung vom Ziel je Position: ${status}, maximal ${pct}`,
  target: 'Ziel',
  legacyTarget: 'Altbestand (0%)',
  actual: 'Ist',
  atCost: '(Einstand)',
  drift: 'Abweichung',
  aboveTarget: 'Über Ziel',
  belowTarget: 'Unter Ziel',
  legacy: 'Altbestand',
  of: (actual, target) => `${actual} von ${target}`,
};

export const contributions: typeof En.contributions = {
  includesAfter: (month: string) => `mit Käufen nach ${month}`,
  costTip:
    'Was du für die Anteile bezahlt hast, die du noch besitzt, auch Anschaffungskosten genannt.',
  latestMonth: 'Letzter Monat',
  purchasesIn: (month) => `Käufe im ${month}`,
  monthlyPlan: 'Monatlicher Plan',
  perMonth: (amount) => `${amount} / Monat`,
  fromSettings: 'aus den Einstellungen',
  perMonthFromSettings: (amount) => `${amount}/Mon. (aus Einstellungen → Einzahlungen)`,
  noBudget: 'kein monatliches Budget festgelegt',
  extra: (amount) => `${amount} zusätzlich`,
  none: 'keine Einzahlungen',
  account: 'Konto',
  cumulative: 'Kumulierte Einzahlungen:',
  forecastLabel: 'Prognosediagramm der kumulierten Einzahlungen',
  projectedHeading: 'Prognostizierte monatliche Einzahlungen (Einstellungen → Konten):',
  footnote:
    'Zeigt Geld, das in Depots und Altersvorsorge fließt. Renditen sind in der Vermögensprognose enthalten.',
  actual: 'Ist',
  projected: 'Prognose',
  total: 'Gesamt',
  drillHint: {
    month: 'Käufe dieses Monats ansehen',
    quarter: 'Käufe dieses Quartals ansehen',
    year: 'Käufe dieses Jahres ansehen',
  },
  purchases: 'Käufe',
  groupBy: 'Käufe gruppieren nach',
  barChartLabel: 'Balkendiagramm der Käufe',
};

export const dividends: typeof En.dividends = {
  emptyNoIncomeTitle: 'Noch keine Dividenden oder Zinsen erfasst',
  emptyNoIncomeBody:
    'Erträge erscheinen, sobald du Transaktionen mit Dividenden- oder Zinszeilen importierst.',
  emptyNoDataBody: 'Importiere die CSV deines Brokers, um Dividenden und Zinsen zu verfolgen.',
  netReceived: 'Erhaltene Nettoerträge',
  allTime: 'gesamter Zeitraum',
  dividendsNet: 'Dividenden, netto',
  dividendsNetTip:
    'Bruttodividenden minus Quellen- und Abzugsteuer aus den importierten Dividendenzeilen. Zeigt den Geldzufluss, ist keine Steuerbescheinigung.',
  grossAndTax: (gross, tax, refunded) =>
    `${gross} brutto · ${tax} ${refunded ? 'Steuer erstattet' : 'Steuer'}`,
  interestNet: 'Zinsen, netto',
  interestNetTip: 'Zinsen auf Guthaben nach importiertem Steuerabzug und Erstattungen.',
  grossThenTax: (gross, tax, refunded) =>
    `${gross} brutto · ${refunded ? 'Steuer erstattet' : 'Steuer'} ${tax}`,
  noYearly: 'Noch keine Jahreswerte zu Erträgen vorhanden.',
  salesLoss: 'Verkaufsverlust',
  salesGain: 'Verkaufsgewinn',
  dividends: 'Dividenden',
  savings: 'Sparzinsen',
  taxWithheld: 'Steuerabzug',
  annualLabel: 'Erträge je Jahr',
  year: 'Jahr',
  yearTip:
    'Der Steuerabzug ist die im Jahr importierte Steuer auf Dividenden und Sparzinsen, eine Erstattung erscheint als negativer Betrag. Zur eigenen Übersicht, keine Hilfe für die Steuererklärung.',
  netIncome: 'Nettoertrag',
  netIncomeTip:
    'Nettodividenden + Nettosparzinsen des Jahres. Verkaufsgewinne und -verluste neben der Jahreszahl zählen nicht mit. Eine Summe zur eigenen Übersicht, keine Steuerberechnung.',
  net: 'Netto',
  dividend: 'Dividende',
  interest: 'Zinsen',
  sourceDate: 'Quelle / Datum',
  grossShort: (amount) => `brutto ${amount}`,
  taxShort: (amount) => `Steuer ${amount}`,
  type: 'Art',
  gross: 'Brutto',
  tax: 'Steuer',
  taxAria: (amount) => `Steuer ${amount}`,
  noPayments:
    'Noch keine Dividenden- oder Zinszahlungen erfasst. Importiere Transaktionen mit solchen Zeilen, um die Tabelle zu füllen.',
  payments: 'Zahlungen',
  paymentType: 'Art der Zahlung',
  all: 'Alle',
  interestFilter: 'Zinsen',
  historyLabel: 'Zahlungsverlauf',
  disclaimer:
    'Die Steuerbeträge stammen aus importierten Transaktionen. Nur zur eigenen Übersicht, keine Hilfe für die Steuererklärung.',
  byYear: 'Nach Jahr',
  byYearLabel: 'Nettoertrag je Jahr',
};

export const returns: typeof En.returns = {
  months: 'Jan Feb Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez',
  partialAria: (count) => `${count} von 12 Monaten`,
  soFar: 'bisher',
  monthsShort: (count) => `${count} Mon.`,
  year: 'Jahr',
  noData: 'Keine Daten',
  return: 'Rendite',
  marketGain: 'Wertzuwachs',
  marketGainTip:
    'Wertveränderung der Anlagen, die nicht durch Ein- oder Auszahlungen erklärt wird: Kursbewegungen, Dividenden und Zinsen.',
  netAdded: 'Netto investiert',
  netAddedTip:
    'Eingezahltes minus entnommenes Geld im Jahr: Käufe, Verkäufe und Dividenden oder Ein- und Auszahlungen.',
  partialNote: (count) => `${count} von 12 Monaten, kein volles Jahr.`,
  unlocks: (count) => `Die Heatmap erscheint ab 24 erfassten Monaten. Du hast ${count}.`,
  addMore: 'Erfasse weitere Monatsstände deiner Anlagen, um die Rendite-Heatmap zu sehen.',
};
