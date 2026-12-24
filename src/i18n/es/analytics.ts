import type * as En from '../en/analytics';
import { num, plural } from '../plural';

const months = (n: number) => `${num(n)} ${plural(n, 'mes', 'meses')}`;

export const analytics: typeof En.analytics = {
  unspecified: 'Sin especificar',
  gapAccuracy: (count) =>
    `${plural(count, 'Falta el registro de', 'Faltan los registros de')} ${months(count)}, así que la rentabilidad y el riesgo pueden no ser exactos. ${plural(count, 'Añádelo', 'Añádelos')} en Registrar, en Registros mensuales.`,
  noSnapshots: 'Aún no hay registros mensuales',
  emptyBody:
    'Añade al menos un registro mensual para ver el análisis. Primero aparecen las tarjetas de evolución del saldo; las métricas de riesgo necesitan 24 meses registrados y el historial de ingresos y retiradas.',
  addFirst: 'Añadir el primer registro',
  viewLabel: 'Vista del análisis',
  tabs: { returns: 'Rentabilidad', allocation: 'Distribución', risk: 'Riesgo', income: 'Ingresos' },
  depositsNote:
    'No hay ingresos ni retiradas registrados, y las compras solo cuentan cuando cada posición tiene un valor a fin de mes, así que algunas pueden aparecer como rentabilidad. Añade valores por posición o ingresos en Registrar.',
  balanceTitle: 'Cómo ha cambiado mi saldo total',
  balanceScope:
    'Incluye el dinero que has aportado o retirado, así que no es la rentabilidad de tus inversiones.',
  contribTitle: 'Aportaciones vs. mercado',
  contribGroupBy: 'Agrupar aportaciones y movimiento del mercado por',
  contribTip:
    'El movimiento del mercado es el cambio en el valor de las inversiones que no explican los flujos registrados.',
  contribChartLabel: 'Gráfico de composición del saldo invertido',
  returnsTitle: 'Rentabilidad de las inversiones',
  legendLabel:
    'Escala de colores: meses en rojo con pérdidas, en verde con ganancias; cuanto más intenso, mayor porcentaje',
  loss: 'Pérdida',
  gain: 'Ganancia',
  returnsTip:
    'Rentabilidades mensuales ajustadas por flujos de dinero. El total anual encadena los meses disponibles. Toca un año para ver detalles.',
  accounts: 'Cuentas',
  latestBalances: 'Saldos del último registro mensual',
  accountsTip:
    'Las cuentas usan los saldos del último registro mensual, incluidos ahorro y pensiones. Las posiciones usan el coste de adquisición, no el valor de mercado, así que los totales difieren.',
  noBalances: 'No hay saldos en el último registro mensual.',
  accountChartLabel: 'Gráfico de distribución por cuenta',
  holdings: 'Posiciones',
  purchaseCosts: 'Costes de adquisición',
  noPurchases: 'Aún no hay compras que desglosar.',
  holdingChartLabel: 'Gráfico de distribución por posición',
  riskTitle: '¿Cuánto riesgo tuvo?',
  drawdownTitle: 'Historial de caídas (drawdown)',
  drawdownChartLabel: 'Gráfico de drawdown de la cartera',
  rollingTitle: 'CAGR móvil a 3 años de las inversiones',
  rollingChartLabel: 'Gráfico de CAGR móvil',
  incomeTitle: '¿Qué ingresos he tenido?',
  incomeScope: 'Dividendos e intereses netos, tras retenciones, hasta tu última transacción.',
  income: 'Ingresos',
  incomeGroupBy: 'Agrupar ingresos por',
  incomeChartLabel: 'Gráfico del historial de ingresos',
  netWorthChange: 'Variación del patrimonio',
  netWorthChangeTip:
    'Patrimonio neto del último registro mensual menos el del primero. Incluye todas las cuentas y el dinero aportado o retirado.',
  since: (month) => `desde ${month}`,
  needsTwo: 'faltan 2 registros mensuales',
  twr: 'Rentabilidad de la inversión (TWR)',
  twrTip:
    'Cómo han rendido tus inversiones, sin contar cuándo aportaste o retiraste dinero. Total de todo el periodo, no anual. Cada valor mensual se toma como el de fin de mes.',
  twrSub: (n, early) => `${months(n)}, sin anualizar${early ? ' (pocos datos)' : ''}`,
  noHistory: 'historial de inversión insuficiente',
  irr: 'Tu rentabilidad anual (IRR)',
  irrTip:
    'Tu rentabilidad anual personal. A diferencia de la cifra anterior, tiene en cuenta cuándo aportaste o retiraste dinero.',
  irrSub: (early) => `XIRR, anualizada${early ? ' (pocos datos)' : ''}`,
  irrNeeds: 'faltan flujos de dinero y valor final',
  unrealized: 'Plusvalía latente',
  unrealizedTip:
    'Valor actual de tus posiciones menos su coste de adquisición. No incluye el efectivo de las cuentas.',
  aboveCost: 'Valor de la cuenta sobre el coste',
  aboveCostTip:
    'Cuánto valen tus cuentas de inversión por encima del coste de adquisición de tus posiciones. Puede incluir efectivo, así que no es beneficio puro.',
  purchaseCost: (amount) => `coste de adquisición ${amount}`,
  importToCalculate: 'importa transacciones para calcularlo',
  totalBalance: 'Saldo total',
  balanceChange: 'Variación del saldo',
  balanceChangeTip:
    'Variación porcentual del saldo entre el primer y el último registro mensual. Incluye ingresos y retiradas; no es la rentabilidad ajustada por flujos.',
  changeThisYear: 'Variación este año',
  changeThisYearTip:
    'Crecimiento del patrimonio neto desde el cierre del año anterior, incluido el dinero aportado o retirado.',
  needsPriorYear: 'falta un registro del año anterior',
  cagr: 'Crecimiento anual (CAGR)',
  cagrTip:
    'Crecimiento anual compuesto del patrimonio neto, incluidos ingresos y retiradas. Con historiales cortos pueden salir cifras muy altas.',
  cagrSub: (n, early) => `${months(n)}${early ? ' (pocos datos)' : ''}`,
  monthsRecorded: (n) => `${n}/12 meses registrados`,
  yoy: 'Variación interanual',
  yoyTip:
    'Cambio del patrimonio neto respecto al registro equivalente del año anterior, incluidos los flujos externos.',
  versus: (value, month) => `${value} vs. ${month}`,
  gainInsight: (added, market) =>
    `En tus cuentas de inversión, el dinero aportado menos el retirado fue ${added} y el movimiento del mercado, ${market}.`,
  riskNeeds: (n) => `Las cifras de riesgo necesitan 24 meses registrados. Tienes ${n}.`,
  investmentRisk: 'Riesgo de la inversión',
  volatility: 'Oscilaciones (volatilidad)',
  volatilityTip:
    'Cuánto oscilan tus rentabilidades mensuales, en base anual. Cuanto más alto, más sobresaltos.',
  perYearAll: 'anual, todo el historial',
  needsData: 'faltan datos',
  biggestFall: 'Mayor caída',
  biggestFallTip:
    'La mayor caída desde un máximo de la rentabilidad de tus inversiones. No cuenta ingresos ni retiradas.',
  maxDrawdownAll: 'drawdown máximo, todo el historial',
  ratios: 'Ratios y caídas',
  calmar: 'Ratio de Calmar',
  calmarTip: 'Rentabilidad anual comparada con tu mayor caída. Cuanto más alto, mejor.',
  calmarSub: 'rentabilidad vs. mayor caída',
  sharpe: 'Ratio de Sharpe',
  sharpeTip:
    'Rentabilidad obtenida por el riesgo asumido, frente a una inversión muy segura. Por debajo de 0, la segura fue mejor.',
  safeRate: (rate) => `tipo sin riesgo ${rate}%`,
  sortino: 'Ratio de Sortino',
  sortinoTip: 'Como el ratio de Sharpe, pero solo cuenta las oscilaciones a la baja.',
  sortinoSub: 'solo oscilaciones a la baja',
  typicalDip: 'Caída habitual',
  typicalDipTip:
    'Cuánto por debajo del último máximo solías estar en los meses que pasaste por debajo.',
  belowHigh: 'mientras está bajo un máximo',
  longestWait: 'Recuperación más larga',
  longestWaitTip: 'El periodo más largo de meses por debajo de un máximo anterior.',
  monthsShort: (n) => `${n} m.`,
  monthsBelow: 'meses bajo un máximo',
  noDrawdown: 'sin caídas en el historial',
  fallStill: (fall, below) =>
    `Tu mayor caída fue del ${fall}. Sigues un ${below} por debajo de tu máximo anterior.`,
  fallRecovered: (fall) =>
    `Tu mayor caída fue del ${fall}. Desde entonces has recuperado todas las caídas.`,
  covers: (label, n) => `${label} (abarca ${n} meses)`,
  contributed: 'Aportado',
  marketMovement: 'Movimiento del mercado',
  total: 'Total',
  groupDims: { acct: 'Cuenta', country: 'País', group: 'Grupo', type: 'Tipo' },
  holdDims: { class: 'Clase de activo', region: 'Región', type: 'Tipo', holding: 'Posición' },
  accountsBy: {
    acct: 'Distribución por cuenta',
    country: 'Distribución por país',
    group: 'Distribución por grupo',
    type: 'Distribución por tipo de cuenta',
  },
  holdingsBy: {
    class: 'Posiciones por clase de activo',
    region: 'Posiciones por región',
    type: 'Posiciones por tipo',
    holding: 'Distribución por posición',
  },
  accountTypeNames: {
    investment: 'Inversión',
    savings: 'Ahorro',
    pension: 'Pensión',
    avd: 'AVD',
    cash: 'Efectivo',
  },
  inactiveIncluded: 'Este gráfico incluye las posiciones inactivas',
  activeOnly: 'Solo se muestran las posiciones activas',
  groupAccounts: 'Agrupar cuentas por',
  groupHoldings: 'Agrupar posiciones por',
  addHoldings: 'Añade o activa posiciones en Ajustes para ver este desglose.',
  hideInactive: 'Ocultar inactivas',
  showInactive: 'Mostrar inactivas',
  share: 'Peso',
  drawdown: 'Drawdown',
  deepestDrawdown: 'Mayor drawdown',
  rollingNeeds: (window, have) => `Se necesitan ${window} meses de historial. Tienes ${have}.`,
  rollingSeries: 'CAGR móvil 3 años',
  through: (month) => `hasta ${month}`,
  latestWindow: 'último periodo importado',
  windows: (a, b) => `${a} vs. ${b} (periodos de 12 meses)`,
  vsPrior: (label) => `${label} vs. los 12 meses anteriores`,
  recordedIncome: 'Ingresos registrados',
  trailing: 'Ingresos de los últimos 12 meses',
  trailingTip:
    'Suma de todas las transacciones de dividendos e intereses de los 12 meses hasta el mes de tu última transacción importada.',
  ofAccountValue: (pct) => `${pct} del valor de la cuenta`,
  ofPurchaseCost: (pct) => `${pct} del coste de adquisición`,
  incomeYoy: 'Crecimiento interanual de ingresos',
  incomeYoyTip:
    'Ingresos de los últimos 12 meses frente a los 12 anteriores, hasta el mes de tu última transacción importada.',
  incomeCagr: 'Crecimiento anual de ingresos',
  incomeCagrTip: 'Solo compara años naturales completos. No es una previsión.',
  fullYears: (from, to) => `años completos ${from} a ${to}`,
  transactionsHint: {
    month: 'ver las transacciones de este mes',
    quarter: 'ver las transacciones de este trimestre',
    year: 'ver las transacciones de este año',
  },
  mixedBasisAll:
    'La rentabilidad usa ingresos en lugar de compras, porque a los valores de fin de mes les faltan valores por posición o incluyen efectivo. Puede ser menos precisa.',
  mixedBasis: (month, others) =>
    `La rentabilidad de ${month}${others ? ` y ${num(others)} ${plural(others, 'mes más', 'meses más')}` : ''} usa ingresos en lugar de compras, porque a los valores de fin de mes les faltan valores por posición o incluyen efectivo. Puede ser menos precisa.`,
  jump: (month, others) =>
    `En ${month}${others ? ` (y ${others} más)` : ''} tus inversiones crecieron más de un 20% por encima de las compras o ingresos registrados. Si aportaste dinero entonces, regístralo en Registrar o contará como rentabilidad.`,
};

export const charts: typeof En.charts = {
  periods: { month: 'Mes', quarter: 'Trimestre', year: 'Año' },
  partial: (label, n) => `${label} (${n} ${plural(n, 'mes', 'meses')})`,
  monthlyAverage: (amount) => `Media mensual: ${amount}`,
  years: (n) => `${n} ${plural(n, 'año', 'años')}`,
  series: 'Series del gráfico',
  seriesName: 'Serie',
  clickTo: (action) => `Clic para ${action}`,
  boxZoom: 'Ampliar zona',
  undoZoom: 'Deshacer zoom',
  resetView: 'Restablecer vista',
  dataTable: 'Tabla de datos',
  saveImage: 'Guardar imagen',
  expand: 'Ampliar',
  fullScreen: 'Pantalla completa',
  chart: 'Gráfico',
  actionFor: (action, chart) => `${action}: ${chart}`,
  closeFullScreen: 'Cerrar pantalla completa',
  exitFullScreen: 'Salir de pantalla completa',
  dataFor: (chart) => `Datos: ${chart}`,
  closeTable: 'Cerrar tabla de datos',
  name: 'Nombre',
  value: 'Valor',
  month: 'Mes',
  points: (series, n, from, a, to, b) =>
    `${series}: ${n} puntos desde ${from} (${a}) hasta ${to} (${b}).`,
};
