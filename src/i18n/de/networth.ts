import type * as En from '../en/networth';
import { num, plural } from '../plural';

export const networth: typeof En.networth = {
  emptyTitle: 'Erfasse deinen ersten Monat',
  emptyBody:
    'Mit einem Monatsstand deiner Salden beginnt dein Vermögensverlauf. Etwa 2 Minuten pro Monat.',
  addFirst: 'Ersten Monatsstand erfassen',
  restore: 'Sicherung wiederherstellen',
  addSnapshot: '+ Monatsstand erfassen',
  byAccount: 'Vermögen nach Konto',
  overTimeChart: 'Diagramm: Vermögen im Zeitverlauf',
  accounts: 'Konten',
  optimistic: 'Optimistisch',
  pessimistic: 'Pessimistisch',
  onTheMonth: 'im selben Monat',
  years: (n) => `${n} J.`,
  months: (n) => `${n} Mon.`,
  early: (duration) => `${duration} früher`,
  late: (duration) => `${duration} später`,
  eta: (month, duration) => `Voraussichtlich ${month} · in ${duration}`,
  noEta: 'Keine Schätzung',
  reached: 'Erreicht',
  milestones: 'Etappenziele',
  goal: 'Ziel',
  numberedGoal: (n) => `Ziel ${n}`,
  goals: 'Ziele',
  cashOnly: 'Nur Bargeld und Sparkonten',
  goalReached: (target, met, now) =>
    `Ziel ${target}${met ? ` · erstmals erreicht ${met}` : ' · beim Anlegen schon erreicht'} · aktuell ${now}`,
  onTrack: (month) => `Auf Kurs für ${month}`,
  etaBoth: (duration, month) => `(voraussichtlich in ${duration}, ${month})`,
  behind: 'Hinter dem Plan',
  behindDetail: (duration, month, target, past) =>
    `(voraussichtlich in ${duration}, ${month}; Ziel ${past ? 'war ' : ''}${target})`,
  etaText: (duration, month) => `Voraussichtlich in ${duration} (${month})`,
  unreachable:
    'Ziel im Prognosezeitraum von 100 Jahren nicht erreichbar. Erhöhe die Einzahlungen oder die Rendite.',
  unableToEstimate: 'Keine Schätzung möglich (Einzahlungen oder Rendite festlegen)',
  complete: 'erreicht',
  progress: (now, target, remaining) => `${now} von ${target} · noch ${remaining}`,
  assumePlanned: (monthly) =>
    `Die Schätzung rechnet mit deinen geplanten ${monthly} pro Monat und den erwarteten Renditen.`,
  assumeNone: 'Die Schätzung rechnet mit den erwarteten Renditen ohne monatliche Einzahlungen.',
  ignoreInflation: 'Die Termine berücksichtigen keine Inflation.',
  lockedNotCounted: (amount) => `Gebundene Konten (${amount}) zählen erst ab ihrem Freigabejahr.`,
  netWorth: 'Vermögen',
  versus: (change, month) => `${change} ggü. ${month}`,
  unlocks: (years) => `frei ab ${years}`,
  ofTotal: (pct) => `${pct} vom Gesamtvermögen`,
  liquid: 'Verfügbar',
  liquidTip:
    'Konten, die unter Einstellungen → Konten nicht als gebunden markiert sind. Der Verkauf von Anlagen kann dauern und ihr Wert schwankt, das ist also nicht dasselbe wie Bargeld.',
  locked: 'Gebunden',
  lockedTip:
    'Konten, die unter Einstellungen → Konten als gebunden markiert sind, etwa Altersvorsorge. Für Ziele zählen sie erst ab dem eingestellten Freigabejahr.',
  lockedUntil: (year) => `Gebunden bis ${year}`,
  breakdownTitle: (month) =>
    `Aufteilung nach Konto: ${month} (für den Verlauf weitere Monatsstände erfassen)`,
  overTime: 'Vermögen im Zeitverlauf',
  inCurrency: (currency) => `in ${currency}`,
  change12: (change) => `${change} in 12 Mon.`,
  detailTitle: (month) => `Konten · Monatsstand ${month}`,
  detailTip:
    'Veränderung jedes Saldos seit demselben Monat des Vorjahres. Ein- und Auszahlungen sind enthalten, es ist also nicht deine Anlagerendite.',
  monthSpan: (from, to) => `${from} bis ${to}`,
  gapNote: (count, names) =>
    `Für ${num(count)} ${plural(count, 'Monat fehlt der Monatsstand', 'Monate fehlen Monatsstände')}${names}, die Linie lässt ${plural(count, 'ihn', 'sie')} aus. Erfasse ${plural(count, 'ihn', 'sie')} unter „Erfassen“ bei den Monatsständen.`,
  value: 'Wert',
  total: 'Gesamtvermögen',
  openSnapshot: 'diesen Monatsstand öffnen',
  closedThisMonth: (names) => `In diesem Monat geschlossen: ${names}`,
  atZeroNamed: (names) => `${names} bei 0 €`,
  atZeroCount: (count) => `${count} Konten bei 0 €`,
};

export const planning: typeof En.planning = {
  title: 'Prognose',
  tabsLabel: 'Prognosen',
  forecast: 'Prognose',
  retirement: 'Ruhestand',
  inflation: 'Inflationsbereinigung',
  inflationLabel: 'Jährliche Inflationsrate für die reale Prognose',
  perYear: '% p. a.',
  perMonth: '€/Mon.',
  pointsPerYear: 'PP p. a.',
  amountPerMonth: (amount) => `${amount}/Mon.`,
  inflationShown: 'Die inflationsbereinigte Prognose erscheint als gestrichelte Linie.',
  inflationHint:
    'Ein Wert über 0 blendet in allen Diagrammen eine inflationsbereinigte Prognose ein.',
  appliesTo: 'Gilt für die Vermögensprognose und die Entnahmen im Ruhestand.',
  groupSummary: (horizon) => `Prognose nach Gruppen (heute → ${horizon})`,
  group: 'Gruppe',
  now: 'Heute',
  projected: 'Prognose',
  configure:
    'Lege unter Einstellungen → Konten Renditen oder Einzahlungen fest, um eine Prognose zu sehen.',
  closedPaused: 'geschlossen, keine Einzahlungen',
  fromHoldings: (amount, interval) => `${amount} ${interval} (aus Positionen)`,
  noneConfigured: 'keine Einzahlungen festgelegt',
  none: 'keine Einzahlungen',
  extra: (amount) => `${amount} zusätzlich`,
  yearlyReturn: (pct) => `${pct}% p. a.`,
  account: 'Konto',
  scenarioDelta: (pp, amount) => `${pp} PP p. a., ${amount}/Mon.`,
  by: (amount, month) => `${amount} bis ${month}`,
  todaysEuros: (amount) => `${amount} in heutiger Kaufkraft`,
  compare: 'Szenarien vergleichen',
  whatIf: 'Was wäre wenn',
  whatIfTip:
    'Änderbare Annahmen, keine Wahrscheinlichkeiten und keine garantierten Best- oder Worst-Case-Werte. Die Renditeänderung wird bei jedem Konto zur Jahresrendite addiert (Prozentpunkte). Die Änderung der Einzahlung gilt für dein Hauptdepot.',
  returnChange: 'Rendite ±',
  monthlyChange: 'Monatlich ±',
  returnChangeLabel: (name) => `${name}: Renditeänderung in Prozentpunkten pro Jahr`,
  contribChangeLabel: (name) => `${name}: Änderung der monatlichen Einzahlung in Euro`,
  forecastChartLabel: 'Diagramm zur Vermögensprognose',
  caveat:
    'Nur zur Veranschaulichung: feste Jahresrenditen, vor Steuern, Gebühren und Wechselkursen.',
  howItWorks: 'So funktioniert die Prognose',
  perAccount: 'Je Konto (Einstellungen → Konten)',
  return: 'Rendite',
  contributions: 'Einzahlungen',
  limits: [
    'Jedes Konto wächst mit einer festen Jahresrendite. Echte Märkte können weit unter dieser Linie landen, probiere also auch eine niedrigere Rendite.',
    'Einzahlungen werden so oft gezählt, wie du sie festlegst, monatsweise.',
    'Handelskosten und Steuern sind nicht berücksichtigt.',
  ],
  goalTarget: (name, amount) => `${name}: Ziel ${amount}`,
  goalBy: (name, amount, month) => `${name}: ${amount} bis ${month}`,
  retirementStarts: 'Beginn des Ruhestands',
  actual: 'Ist',
  today: 'Heute',
  baseline: 'Basis (nominal)',
  real: (rate) => `Real (${rate}% Inflation)`,
  duration: (years, months) =>
    years === 0 ? `${months} Mon.` : months === 0 ? `${years} J.` : `${years} J. ${months} Mon.`,
};

export const retirement: typeof En.retirement = {
  strategies: {
    fixed: 'Fester Betrag',
    'four-pct': 'Mit Inflation',
    pct: '% vom Bestand',
  },
  balance: 'Portfoliowert',
  worthToday: (amount) => `heute ${amount} wert`,
  depleted: 'Aufgebraucht',
  startingBalance: (amount) => `Startkapital ${amount}`,
  monthlyWithdrawal: 'Monatliche Entnahme',
  lastsTip:
    'Zeitpunkt, an dem das verfügbare Kapital laut Prognose aufgebraucht ist. „Über 40 Jahre“ heißt, dass es im 40-Jahres-Modell reicht, nicht dass es nie ausgeht.',
  runsOut: (month) => `Aufgebraucht ${month}`,
  afterRetiringIn: (years, months, month) =>
    `${years} J. ${months} Mon. nach Rentenbeginn ${month}`,
  afterRetiring: (years, months) => `${years} J. ${months} Mon. nach Rentenbeginn`,
  moreUnlocks: (month) => `Im ${month}, nach dieser Lücke, wird weiteres Geld frei.`,
  lasts: 'Reicht über 40 Jahre',
  retiredSinceMonth: (month) => `im Ruhestand seit ${month}`,
  afterRetiringMonth: (month) => `bei Rentenbeginn ${month}`,
  pctCaptionRetired: 'nächste 12 Monate; sinkt mit dem Bestand',
  pctCaption: 'erstes Jahr; sinkt mit dem Bestand',
  rises: (rate) => `steigt jedes Jahr um ${rate}%`,
  setInflation: 'oben eine Inflationsrate eintragen, damit sie angepasst wird',
  sameAmount: 'jeden Monat derselbe Betrag',
  lockedTip:
    'Bei Rentenbeginn noch gebundenes Geld (z. B. Altersvorsorge) kommt im Januar seines Freigabejahres in die Simulation, mit eigener Rendite gewachsen und ohne weitere Einzahlungen.',
  lockedUntil: (amount, year) => `${amount} gebunden bis ${year}`,
  lockedExcluded: 'Gleichgewicht und Vorschlag rechnen ohne gebundenes Geld.',
  availableToday: (month) => `heute verfügbar (${month})`,
  availableIn: (month) => `verfügbar ab ${month}`,
  rate: 'Entnahmerate',
  status: 'Status',
  working: 'Noch berufstätig',
  retired: 'Schon im Ruhestand',
  plannedReached: (month) =>
    `Dein geplanter Start, ${month}, ist erreicht. Bist du im Ruhestand, wechsle zu „Schon im Ruhestand“. Sonst wähle einen späteren Start.`,
  next: 'Nächste Entnahme',
  first: 'Erste Entnahme',
  breakEven: 'Gleichgewicht',
  breakEvenTip:
    'Geschätzter Monatsbetrag, bei dem das Wachstum die Entnahmen genau ausgleicht. Darüber sinkt der Bestand, darunter wächst er. Bei Inflationsausgleich ist es der Startbetrag, den das Wachstum auch jährlich erhöhen kann. Keine Garantie für sichere Ausgaben; nahe dieser Schwelle reagieren die Ergebnisse sehr empfindlich.',
  none: 'Keines',
  belowInflation: 'Rendite schlägt die Inflation nicht',
  more: 'du entnimmst mehr',
  less: 'du entnimmst weniger',
  retiredSince: 'Im Ruhestand seit',
  start: 'Start',
  startDate: 'Beginn des Ruhestands',
  strategy: 'Strategie',
  strategyTip:
    'Fester Betrag: jeden Monat gleich viel. Mit Inflation: ein Startbetrag, der jedes Jahr um die Inflationsrate steigt (die klassische „4-Prozent-Regel“). % vom Bestand: ein fester Anteil vom Rest, das Einkommen sinkt also mit dem Bestand, geht aber nie aus.',
  resetPlan: 'Auf die Rate deines Plans zurücksetzen',
  resetSuggested: 'Auf den Vorschlag zurücksetzen (4% vom Bestand)',
  returnLabel: 'Rendite',
  returnAria: 'Erwartete Jahresrendite im Ruhestand (% p. a.)',
  resetReturn: 'Auf die wertgewichtete Rendite deiner Konten zurücksetzen',
  useValue: (value) => `${value} nutzen`,
  amountTip: 'Vorschlag: 4 % pro Jahr des beim Start verfügbaren Geldes, geteilt durch 12.',
  rateTip: 'Vorschlag: 4 % des Bestands pro Jahr, eine gängige Faustregel.',
  rateTipRetired: 'Vorschlag: deine Rate unter „Noch berufstätig“, sonst 4 %.',
  returnTip:
    'Vorschlag: die erwarteten Renditen deiner Konten, gewichtet nach den letzten Ständen. Gesperrte Konten zählen mit. 4 %, wenn keine gesetzt ist.',
  nearBreakEven: 'Nahe am Gleichgewicht: kleine Änderungen wirken über 40 Jahre stark.',
  chartLabel: 'Diagramm zur Entnahme im Ruhestand',
  noMoney: 'Noch ist kein Geld für Entnahmen verfügbar.',
  laterDate:
    'Wähle einen Rentenbeginn nach deinem neuesten Monatsstand, um das Startkapital zu berechnen.',
  enterAmount: 'Gib einen Entnahmebetrag ein, um die Prognose zu sehen.',
  preTax: 'Beträge vor Steuern bei fester Jahresrendite.',
  preTaxReal: (rate) =>
    `Beträge vor Steuern bei fester jährlicher Rendite. Tippe auf das Diagramm, um den heutigen Wert eines Betrags zu sehen (${rate} % Inflation).`,
  limitsTitle: 'Grenzen des Modells',
  limitPreTax:
    'Entnahmen sind vor Steuern; je nach Steuersituation bleibt dir weniger zum Ausgeben.',
  limitSequence:
    'Jedes Jahr dieselbe Rendite: kein Renditereihenfolgerisiko. Ein Kurseinbruch früh im Ruhestand würde den Bestand schneller aufzehren als gezeigt.',
  limitRetired:
    'Die monatliche Entnahme ist, was du jetzt entnimmst. Passe sie an, wenn sich deine Ausgaben ändern.',
  limitLocked:
    'Gebundene Konten kommen im Januar ihres Freigabejahres dazu; ohne Freigabejahr nie. Als Rendite gilt zunächst der wertgewichtete Durchschnitt deiner Kontorenditen.',
};

export const property: typeof En.property = {
  uses: {
    Home: 'Eigenheim',
    'Inherited property': 'Geerbte Immobilie',
    'Under construction': 'Im Bau',
    'Rented property': 'Vermietete Immobilie',
    Other: 'Sonstige',
  },
  owned: (pct) => `${pct}% Anteil`,
  shareValue: 'Wert deines Anteils',
  mortgage: 'Deine Restschuld',
  notKnown: 'Noch unbekannt',
  equity: 'Dein Eigenkapital',
  notCalculated: 'Noch nicht berechnet',
  exceeds: 'Deine Schulden übersteigen den Wert deines Anteils.',
  whole: (value, date) => `Gesamte Immobilie: ${value} · Geschätzt am ${date}`,
  mortgageAsOf: (date) => `Restschuld Stand ${date}`,
  payoff: (month) => `Voraussichtlich abbezahlt: ${month}, bei gleichem Zins und gleicher Rate.`,
  noPayoff: 'Kein Tilgungsende berechenbar. Prüfe Zins und Monatsrate.',
  overview: 'Immobilienübersicht',
  overviewCount: (count) => `Immobilienübersicht (${count})`,
  missing: 'Angaben zum Darlehen fehlen',
  equityAmount: (amount) => `${amount} Eigenkapital`,
  informational:
    'Nur zur Information. Eigenkapital ist der Wert deines Anteils minus Restschuld, vor Verkaufskosten und Steuern. Die Finanzsummen ändern sich nicht.',
  unchanged: 'Konten und Berechnungen bleiben unverändert.',
  unreadable:
    'Das Immobilienverzeichnis ist nicht lesbar. Stelle eine gültige Sicherung wieder her, bevor du Immobilien bearbeitest.',
  invalid:
    'Das Immobilienverzeichnis ist ungültig oder hat eine nicht unterstützte Version. Aktualisiere die App oder stelle eine gültige Sicherung wieder her.',
};

export const goalError: typeof En.goalError = {
  duplicate: (name) => `Der Zielname „${name}“ ist doppelt. Namen müssen eindeutig sein.`,
  milestone: (n, message) => `Etappenziel ${n}: ${message}`,
  positive: (n) => `Etappenziel ${n}: Der Betrag muss eine positive Zahl sein.`,
  belowTarget: (n, target) =>
    `Etappenziel ${n}: Der Betrag muss unter dem Zielbetrag (${target}) liegen.`,
  duplicateAmount: (n) =>
    `Etappenziel ${n}: Betrag doppelt. Jedes Etappenziel braucht einen eigenen Betrag.`,
  dateWithoutGoalDate: (n) => `Etappenziel ${n}: Ohne Zieldatum beim Ziel ist kein Datum möglich.`,
  dateTooLate: (n, date) =>
    `Etappenziel ${n}: Das Datum darf nicht nach dem Zieldatum (${date}) liegen.`,
};
