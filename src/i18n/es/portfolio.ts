import type * as En from '../en/portfolio';
import { num, plural } from '../plural';

export const portfolio: typeof En.portfolio = {
  subnavLabel: 'Vistas de la cartera',
  holdingsTab: 'Posiciones',
  contributionsTab: 'Aportaciones',
  dividendsTab: 'Dividendos',
  noDataTitle: 'No hay transacciones importadas',
  noDataBody:
    'Importa el CSV de tus transacciones para ver costes de adquisición, participaciones y dividendos exactos.',
  importCsv: 'Importar CSV',
  totalReturnCard: 'Cómo se calcula la ganancia total',
  allocation: 'Distribución',
  allocationView: 'Vista de la distribución',
  marketVsTarget: 'Mercado vs. objetivo',
  costVsTarget: 'Coste vs. objetivo',
  purchaseCost: 'Coste de adquisición',
  costChartLabel: 'Gráfico de distribución por coste de adquisición',
  holding: 'Posición',
  shares: 'Participaciones',
  avgPrice: 'Precio medio',
  realizedGain: 'Plusvalía realizada',
  unrealizedGain: 'Plusvalía latente',
  unrealizedGainPositions: 'Plusvalía latente (posiciones)',
  divNet: 'Div. (neto)',
  marketValue: 'Valor de mercado',
  totalReturn: 'Ganancia total',
  costTip:
    'Lo que pagaste por las participaciones que aún tienes, según tus transacciones importadas.',
  realizedTip: 'Ganancia o pérdida de las participaciones ya vendidas, después de comisiones.',
  realizedAria: (amount) => `Plusvalía realizada: ${amount || 'ninguna'}`,
  marketValueTip:
    'Valor de mercado actual según el detalle de posiciones del último registro mensual.',
  addValueTitle:
    'Añade el valor de esta posición a su cuenta en el próximo registro mensual para rellenar este campo.',
  unrealizedColumnTip:
    'Valor de mercado menos coste de adquisición. Si es positivo, la posición está en ganancias.',
  noValuationTitle: 'El último registro mensual no tiene valor guardado para esta posición.',
  accountCount: (count, month) => `${count} cuentas a ${month}`,
  closedAccount: (name) => `${name} (cerrada)`,
  multipleAccounts: 'Varias cuentas',
  unavailableAccount: 'Cuenta no disponible',
  showHoldings: 'Mostrar posiciones',
  all: 'Todas',
  held: 'En cartera',
  closed: 'Cerradas',
  typeFilterLabel:
    'Filtrar posiciones por tipo. Las métricas y totales siguen siendo de toda la cartera.',
  allTypes: 'Todos los tipos',
  accountFilterLabel:
    'Filtrar posiciones por cuenta. Las métricas y totales siguen siendo de toda la cartera.',
  allAccounts: 'Todas las cuentas',
  noMatchSearch: (query) => `Ninguna posición coincide con “${query}”.`,
  noMatchFilters: 'Ninguna posición coincide con estos filtros.',
  searchPlaceholder: 'Buscar ISIN o nombre',
  searchLabel: 'Buscar posiciones por ISIN o nombre',
  noValuesNote:
    'Para ver el valor de mercado y la plusvalía de cada posición, añade sus valores en el próximo registro mensual.',
  detail: {
    active: 'Activa',
    inactive: 'Inactiva',
    accumulating: 'Acumulación',
    distributing: 'Distribución',
    name: 'Nombre',
    position: 'Estado',
    valuationOnlyTitle: 'No hay transacciones; solo hay valoraciones guardadas.',
    valuationOnly: 'Solo valoración',
    allocation: 'Plan de inversión',
    type: 'Tipo',
    accountValues: (month) => `Valores por cuenta · ${month}`,
    accountValuesNote:
      'Solo valores; el coste de adquisición y las plusvalías son de toda la cartera.',
    selected: (name) => `${name} (seleccionada)`,
    accountClosed: 'cerrada',
    subtotal: 'Subtotal registrado',
  },
  valuedOnly: 'solo posiciones valoradas',
  fromBalance: 'según el saldo de la cuenta, puede incluir efectivo',
  unrealizedTipHoldings:
    'Valor actual de tus posiciones menos su coste de adquisición. Solo se materializa al vender.',
  unrealizedTipBalance:
    'Valor de la cuenta menos el coste de adquisición. Puede incluir efectivo. Solo se materializa al vender.',
  hiddenNote: (month, names) =>
    `La plusvalía latente y la ganancia total están ocultas. No hay ninguna compra registrada ${month ? `hasta ${month}` : 'todavía'} de: ${names}. Añade la compra en Registrar o quita el valor del registro mensual.`,
  balanceNote:
    'El último registro mensual no tiene valores por posición y el saldo es más del doble de tus compras registradas. La ganancia puede incluir efectivo o compras nunca registradas.',
  positionValueNote: (month) =>
    `Valor de mercado de las posiciones según el último registro mensual (${month ?? 'aún ninguno'}).`,
  accountValueNote: (month) =>
    `Valor de mercado según el saldo de la cuenta en el último registro mensual (${month ?? 'aún ninguno'}).`,
  snapshotOf: (month) => `registro de ${month}`,
  noPrimaryAccount: 'no hay cuenta de inversión principal',
  addSnapshot: 'añade un registro mensual',
  costKpiTip:
    'Lo que pagaste por las participaciones que aún tienes, también llamado coste de compra. No incluye las vendidas.',
  stillOwned: 'participaciones en cartera',
  totalReturnTip:
    'Plusvalía latente + plusvalía realizada + dividendos tras retenciones − otros impuestos − comisiones de cuenta. Los intereses de ahorro no se incluyen; consulta Dividendos.',
  totalReturnLongTip:
    'Plusvalía latente + plusvalía realizada + dividendos tras retenciones − otros impuestos − comisiones de cuenta. Los intereses de ahorro no se incluyen. Es un importe de todo el historial, no una rentabilidad anual.',
  inclIncome: 'incl. ingresos y costes',
  feeDrag: 'Coste anual de fondos',
  feeDragTip:
    'Lo que cobran tus fondos al año (TER, por ejemplo 0,20%). Ya está incluido en su precio. No cuenta las posiciones sin TER.',
  feeDragEmptyTip:
    'Lo que cobran tus fondos al año (TER, por ejemplo 0,20%). Añade el TER a tus posiciones en Ajustes para verlo.',
  feeDragSub: (pct, partial) =>
    `${pct} al año · en el precio del fondo${partial ? ' (parcial)' : ''}`,
  addTer: 'añade el TER en Ajustes',
  accountValueRow: 'Valor de la cuenta (registro)',
  notInHoldings: 'Fuera de las posiciones registradas',
  notInHoldingsTip:
    'Total de la cuenta menos los valores de posiciones registrados. Puede ser efectivo, una liquidación pendiente, redondeo o valores que faltan; no es efectivo confirmado.',
  dividendsGross: 'Dividendos (brutos)',
  feesAndTaxes: 'Comisiones e impuestos',
  feesAndTaxesTip:
    'Impuestos sobre operaciones, dividendos y apuntes de impuestos aparte, más comisiones de cuenta. Las comisiones de compraventa ya están en el coste de adquisición y en la plusvalía realizada. Una devolución de impuestos suma a tu ganancia, por eso puede ser positivo. Las devoluciones de impuestos sobre intereses cuentan como intereses.',
  noOpenPositions: 'Aún no hay posiciones abiertas con coste de adquisición.',
  amount: 'Importe',
  share: 'Peso',
  showInHoldings: 'verla en Posiciones',
};

export const drift: typeof En.drift = {
  status: { ok: 'En objetivo', moderate: 'Desviación moderada', high: 'Desviación alta' },
  intervalSuffix: { weekly: '/sem.', biweekly: '/2 sem.', monthly: '/mes', quarterly: '/trim.' },
  sourceMarket: (month) =>
    `Peso real según valores de mercado (registro de ${month}). Antiguas = posiciones inactivas aún en cartera.`,
  sourcePartial:
    'Peso real según coste de adquisición (el registro mensual solo valora parte de las posiciones). Antiguas = posiciones inactivas aún en cartera.',
  sourceCost:
    'Peso real según coste de adquisición (el último registro mensual no tiene valores por posición). Antiguas = posiciones inactivas aún en cartera.',
  leftOut: (names) => `No se cuentan por no tener valor en este registro mensual: ${names}.`,
  scaled: (sum) =>
    `Tus objetivos suman ${sum.replace('.', ',')}%, así que cada uno se ajusta para llegar al 100%.`,
  costMode:
    'La distribución se basa en el coste de adquisición, no en el valor de mercado actual. Añade los valores por posición en el próximo registro mensual para medir la desviación a precios de mercado.',
  oneYear: '1 año',
  months: (n) => `${num(n)} ${plural(n, 'mes', 'meses')}`,
  shortHorizon: (months) => (months === 12 ? '1 año' : `${months} m.`),
  legacyScope: 'La proyección solo cubre posiciones con objetivo activo; las antiguas no cambian.',
  state: {
    overweight: 'Sobreponderada',
    'on-target': 'En objetivo',
    underweight: 'Infraponderada',
  },
  usual: (amount) => `habitual ${amount}`,
  zeroRows: (n, zero) =>
    `${num(n)} ${plural(n, 'posición recibe', 'posiciones reciben')} ${zero} en este periodo`,
  disclaimer: (period, budget) =>
    `Simulación solo para nuevas aportaciones: repartir los importes sugeridos durante ${period} con un presupuesto de ${budget}/mes. Supone que no vendes y que el mercado no se mueve, así que el resultado real variará. No es una recomendación de compra ni de venta.`,
  stayAbove: 'Algunas posiciones siguen por encima del objetivo tras 12 meses con este',
  stayAboveLastWord: 'presupuesto.',
  sellTip:
    'Una venta parcial reequilibraría antes. Ten en cuenta impuestos y comisiones antes de actuar; no es una recomendación de compra ni de venta.',
  rebalance: 'Reequilibrar con aportaciones',
  suggestedHigh: 'Recomendado · desviación alta',
  notNeeded: 'Desviación moderada o baja',
  over: 'En',
  timeline: 'Plazo del reequilibrio',
  monthsAfterPicker: 'meses',
  cadence: 'Frecuencia de aportación',
  maxDriftLabel: 'Desviación máx.',
  after: (n) => `tras ${num(n)} ${plural(n, 'mes', 'meses')}`,
  budget: (amount) => `presupuesto de ${amount}/mes`,
  planLabel: 'Plan de reequilibrio con aportaciones',
  suggested: 'Sugerido',
  afterColumn: (horizon) => `En ${horizon}`,
  estimateNote: 'Estimación solo para nuevas aportaciones: sin ventas ni movimientos del mercado.',
  setContribution:
    'Define el importe y la frecuencia de tus aportaciones en Ajustes para ver el plan de reequilibrio.',
  tip: (source, threshold) =>
    `${source} Desviación = peso real menos peso objetivo, en puntos porcentuales. Tu umbral de aviso es ±${threshold}, fijado en Ajustes. Pasa el cursor o toca una barra para ver objetivo, real y la diferencia en euros; haz clic para abrir la posición.`,
  max: (pct) => `máx. ${pct}`,
  legendMarket: 'Barra = peso de mercado, marca = objetivo',
  legendCost: 'Barra = peso por coste, marca = objetivo',
  chartLabel: (status, pct) => `Desviación de cada posición: ${status}, máximo ${pct}`,
  target: 'Objetivo',
  legacyTarget: 'Antigua (0%)',
  actual: 'Real',
  atCost: '(coste)',
  drift: 'Desviación',
  aboveTarget: 'Por encima del objetivo',
  belowTarget: 'Por debajo del objetivo',
  legacy: 'antigua',
  of: (actual, target) => `${actual} de ${target}`,
};

export const contributions: typeof En.contributions = {
  includesAfter: (month: string) => `incluye compras posteriores a ${month}`,
  costTip:
    'Lo que pagaste por las participaciones que aún tienes, también llamado coste de compra.',
  latestMonth: 'Último mes',
  purchasesIn: (month) => `compras de ${month}`,
  monthlyPlan: 'Plan mensual',
  perMonth: (amount) => `${amount} al mes`,
  fromSettings: 'según Ajustes',
  perMonthFromSettings: (amount) => `${amount}/mes (de Ajustes → Aportaciones)`,
  noBudget: 'sin presupuesto mensual definido',
  extra: (amount) => `${amount} extra`,
  none: 'sin aportaciones',
  account: 'Cuenta',
  cumulative: 'Aportaciones acumuladas:',
  forecastLabel: 'Gráfico de previsión de aportaciones acumuladas',
  projectedHeading: 'Aportaciones mensuales previstas (Ajustes → Cuentas):',
  footnote:
    'Muestra el dinero que entra en inversiones y pensiones. La rentabilidad se refleja en la previsión de patrimonio neto.',
  actual: 'Real',
  projected: 'Previsión',
  total: 'Total',
  drillHint: {
    month: 'ver las compras de este mes',
    quarter: 'ver las compras de este trimestre',
    year: 'ver las compras de este año',
  },
  purchases: 'Compras',
  groupBy: 'Agrupar compras por',
  barChartLabel: 'Gráfico de barras de compras',
};

export const dividends: typeof En.dividends = {
  emptyNoIncomeTitle: 'Aún no hay dividendos ni intereses registrados',
  emptyNoIncomeBody:
    'Los ingresos aparecen al importar transacciones con filas de dividendos o intereses.',
  emptyNoDataBody: 'Importa el CSV de tu bróker para seguir tus dividendos e intereses.',
  netReceived: 'Ingresos netos cobrados',
  allTime: 'desde el principio',
  dividendsNet: 'Dividendos netos',
  dividendsNetTip:
    'Dividendos brutos menos la retención de las filas de dividendos importadas. Indica el dinero cobrado, no es un informe fiscal.',
  grossAndTax: (gross, tax, refunded) =>
    `${gross} brutos · ${tax} ${refunded ? 'de impuestos devueltos' : 'de impuestos'}`,
  interestNet: 'Intereses netos',
  interestNetTip:
    'Intereses del efectivo ahorrado, tras las retenciones y devoluciones importadas.',
  grossThenTax: (gross, tax, refunded) =>
    `${gross} brutos · ${refunded ? 'impuestos devueltos' : 'impuestos'} ${tax}`,
  noYearly: 'Aún no hay datos anuales de ingresos.',
  salesLoss: 'Pérdida por ventas',
  salesGain: 'Ganancia por ventas',
  dividends: 'Dividendos',
  savings: 'Ahorro',
  taxWithheld: 'Retención',
  annualLabel: 'Resumen anual de ingresos',
  year: 'Año',
  yearTip:
    'La retención es el impuesto sobre dividendos e intereses importado durante el año; una devolución aparece en negativo. Es para tu control personal, no una guía para la declaración.',
  netIncome: 'Ingresos netos',
  netIncomeTip:
    'Dividendos netos + intereses de ahorro netos del año. Las ganancias y pérdidas por ventas, junto al año, no se cuentan. Es un total para tu control, no un cálculo fiscal.',
  net: 'Neto',
  dividend: 'Dividendo',
  interest: 'Interés',
  sourceDate: 'Origen / fecha',
  grossShort: (amount) => `bruto ${amount}`,
  taxShort: (amount) => `retención ${amount}`,
  type: 'Tipo',
  gross: 'Bruto',
  tax: 'Retención',
  taxAria: (amount) => `Retención ${amount}`,
  noPayments:
    'Aún no hay cobros de dividendos ni intereses. Importa transacciones con esas filas para rellenar la tabla.',
  payments: 'Cobros',
  paymentType: 'Tipo de cobro',
  all: 'Todos',
  interestFilter: 'Intereses',
  historyLabel: 'Historial de cobros',
  disclaimer:
    'Los impuestos proceden de las transacciones importadas. Solo para tu control personal, no es una guía para la declaración.',
  byYear: 'Por año',
  byYearLabel: 'Ingresos netos por año',
};

export const returns: typeof En.returns = {
  months: 'Ene Feb Mar Abr May Jun Jul Ago Sept Oct Nov Dic',
  partialAria: (count) => `${count} de 12 meses`,
  soFar: 'hasta hoy',
  monthsShort: (count) => `${count} m.`,
  year: 'Año',
  noData: 'Sin datos',
  return: 'Rentabilidad',
  marketGain: 'Ganancia de mercado',
  marketGainTip:
    'Cambio en el valor de las inversiones que no se debe a dinero aportado o retirado: precios, dividendos e intereses.',
  netAdded: 'Aportación neta',
  netAddedTip:
    'Dinero aportado menos retirado durante el año: compras, ventas y dividendos, o ingresos y retiradas.',
  partialNote: (count) => `${count} de 12 meses, no es un año completo.`,
  unlocks: (count) => `El mapa de calor aparece a partir de 24 meses registrados. Tienes ${count}.`,
  addMore:
    'Añade más registros mensuales de tus inversiones para ver el mapa de calor de rentabilidad.',
};
