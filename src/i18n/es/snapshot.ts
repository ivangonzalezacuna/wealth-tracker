import type * as En from '../en/snapshot';
import { num, plural } from '../plural';

export const accountTypes: typeof En.accountTypes = {
  investment: 'Inversión',
  savings: 'Ahorro',
  pension: 'Pensiones',
  avd: 'AVD (Altersvorsorgedepot)',
  cash: 'Efectivo',
};

export const snapshot: typeof En.snapshot = {
  selectMonth: 'Elige un mes.',
  futureMonth: 'No se puede registrar un mes futuro.',
  saving: 'Guardando...',
  savingNext: (month) => `A continuación se guardará ${month}.`,
  saved: (month) => `Registro de ${month} guardado.`,
  mappingNext: 'A continuación se guardará la asignación de importación.',
  mappingBlocked:
    'Resuelve los conflictos de sincronización pendientes, inicia sesión y espera a que termine la sincronización o el guardado antes de guardar la asignación.',
  deletingNext: (month) => `A continuación se eliminará ${month}.`,
  deleteTitle: (month) => `¿Eliminar el registro de ${month}?`,
  keptFirst: 'Antes se guarda un punto de restauración.',
  cannotUndo: 'Esta acción no se puede deshacer.',
  removing: 'Eliminando...',
  deleteFailed: 'No se ha podido eliminar: ',
  deleted: (month) => `Registro de ${month} eliminado.`,
  deletingManyNext: 'A continuación se eliminarán tus registros.',
  andMore: (count) => `y ${num(count)} más`,
  deleteManyTitle: (count) =>
    `¿Eliminar ${num(count)} ${plural(count, 'registro mensual', 'registros mensuales')}?`,
  deletedMany: (count) =>
    `${num(count)} ${plural(count, 'registro eliminado', 'registros eliminados')}.`,
};

export const txActions: typeof En.txActions = {
  addingNext: 'A continuación se añadirá una transacción.',
  updatingNext: 'A continuación se guardará la transacción.',
  added: 'Transacción añadida.',
  notFound: 'No se ha encontrado la transacción.',
  updated: 'Transacción actualizada.',
  deletingNext: 'A continuación se eliminará la transacción.',
  deleteTitle: {
    BUY: '¿Eliminar la compra?',
    SELL: '¿Eliminar la venta?',
    DIVIDEND: '¿Eliminar el dividendo?',
    INTEREST: '¿Eliminar los intereses?',
    FEE: '¿Eliminar la comisión?',
    TAX: '¿Eliminar el impuesto?',
    DEPOSIT: '¿Eliminar el ingreso?',
    WITHDRAWAL: '¿Eliminar la retirada?',
    TRANSFER: '¿Eliminar la transferencia?',
    SPLIT: '¿Eliminar el split?',
  },
  notDeleted: (problem) => `No se ha eliminado. ${problem}`,
  deleting: 'Eliminando...',
  deleted: 'Transacción eliminada.',
  deletingManyNext: 'A continuación se eliminarán tus transacciones.',
  nothingDeleted: (problem) => `No se ha eliminado nada. ${problem}`,
  deleteManyTitle: (count) =>
    `¿Eliminar ${num(count)} ${plural(count, 'transacción', 'transacciones')}?`,
  deletedMany: (count) =>
    `${num(count)} ${plural(count, 'transacción eliminada', 'transacciones eliminadas')}.`,
};

export const editor: typeof En.editor = {
  addTitle: 'Añadir registro mensual',
  editTitle: 'Editar registro mensual',
  previousMonth: 'Mes anterior',
  nextMonth: 'Mes siguiente',
  previousMissing: 'Mes anterior, falta un mes en esta dirección',
  nextMissing: 'Mes siguiente, falta un mes en esta dirección',
  monthMissing: 'Mes, aún sin registro',
  month: 'Mes',
  summaryLabel: 'Resumen de este registro',
  notesOptional: 'Notas (opcional)',
  notesPlaceholder: 'p. ej. meses atrasados al día, subida de sueldo...',
  backToEdit: 'Volver a editar',
  review: 'Revisar',
  alsoIn: (accounts) => `También registrada en: ${accounts}`,
  holdingCount: (count) => `${num(count)} ${plural(count, 'posición', 'posiciones')}`,
  closedNonzero:
    'Cerrada este mes · el saldo y las posiciones deben ser cero. Borra o mueve tú los valores que queden.',
  closedSavedZero: (month) => `Cerrada desde ${month} · se guarda como 0`,
  fixToSeeTotal: (count) =>
    `Corrige ${count} ${plural(count, 'campo', 'campos')} para ver el total`,
  netWorth: 'Patrimonio neto',
  convertedInReview: 'Se convierte a EUR al revisar.',
  versus: (delta, month) => `${delta} frente a ${month}`,
  reviewed: (filled, total) => `${filled} de ${total} revisados`,
  copiedToCheck: (count) =>
    `${count} ${plural(count, 'valor copiado', 'valores copiados')} por comprobar`,
  savedUntil: (month, current, nextShort) =>
    `${month} está guardado. ${current} se puede añadir desde el 1 de ${nextShort}.`,
  balancesAsOf: (day) => `Saldos a fin de mes, a ${day}.`,
  replacesNote: ' Este mes ya está guardado; al guardar se sustituye.',
  saveOrClose: 'Guarda o cierra este mes antes de elegir otro.',
  monthChanged:
    'Mes cambiado. El borrador se ha convertido a EUR con los cambios del mes anterior. Comprueba los saldos o vuelve a la divisa de la cuenta cuando carguen los cambios del nuevo mes.',
  completedMonth: 'Elige un mes ya terminado.',
  fxUnavailable:
    'No hay tipos de cambio. Borra los valores en divisa para introducir importes ya convertidos a EUR, o vuelve a revisar o cambia de mes para obtenerlos.',
  pickHolding: 'Elige una posición de la lista o escribe un ISIN completo.',
  mappingUnavailable: 'No se puede guardar la asignación. Introduce los valores a mano.',
  accountCurrency: 'Divisa de la cuenta',
  entryCurrency: 'Divisa de entrada',
  currencyTip:
    'La divisa de la cuenta usa la de cada cuenta. Los valores se guardan en EUR. Al cambiar, el borrador solo se convierte si hay tipos de cambio.',
  noAccounts: 'Aún no hay cuentas. Puedes guardar igualmente el mes y la nota.',
  totalValue: 'valor total',
  other: 'Otras',
  notOpened: 'Aún sin abrir',
  closedAccounts: 'Cuentas cerradas',
  holdingValueLabel: (context) => `${context} valor de la posición`,
  value: 'Valor',
  removeHoldingIsin: (isin) => `Quitar la posición ${isin}`,
  removeHolding: 'Quitar posición',
  removeOther: 'Quitar otra posición',
  otherHoldings: 'Otras posiciones',
  addHolding: 'Añadir posición',
  searchHolding: 'Busca por nombre o escribe el ISIN',
  snapshotOnly:
    'Solo para este registro · vacío se omite; 0 registra cero. Anota los traspasos en Notas.',
  allocated: 'Asignado',
  cashOrOther: 'Efectivo u otros',
  otherIsin: (account) => `${account}ISIN de otra posición`,
  otherValue: (account) => `${account}Valor de otra posición`,
  saving: 'Guardando…',
  saveCancelled:
    'El registro no se ha guardado porque se canceló la conexión. Tu borrador se conserva.',
  saveNotDone:
    'El registro no se ha guardado. Tu borrador se conserva. Revisa el aviso, espera a que termine la sincronización y vuelve a intentarlo.',
  saveError: (reason) => `El registro no se ha guardado. Tu borrador se conserva. ${reason}`,
  retrySaving: 'Vuelve a guardar.',
  saveSnapshot: 'Guardar registro',
  monthRequired: 'Obligatorio, formato AAAA-MM.',
  finiteBalance: 'Introduce un saldo válido (se admite 0).',
  closedBalance: 'Esta cuenta está cerrada este mes. Borra o mueve tú el saldo.',
  closedHoldings: 'Esta cuenta está cerrada este mes. Borra o mueve tú las posiciones.',
  invalidHoldings:
    'Los valores de las posiciones deben ser números no negativos; usa ISIN válidos y sin duplicados.',
  overshoot: (account, allocated, total) =>
    `${account}: las posiciones (${allocated}) no pueden superar el total de la cuenta (${total}). Reduce las posiciones o aumenta el total.`,
  preparing: 'Preparando la revisión…',
  prepareFailed: 'No se ha podido preparar la revisión. Vuelve a intentarlo.',
  holdingName: (isin) => `Posición ${isin}`,
  retained: 'Conservado · no verificado por este extracto',
  previously: (before) => `Antes ${before} → `,
  added: 'Añadido · ',
  importedEur: 'Importado en EUR',
  editedAfterImport: 'Editado tras importar',
  reviewTitle: (month) => `Revisar registro: ${month}`,
  outlier: (label, value, higher, previous, month) =>
    `${label}: ${value} es más de 10 veces ${higher ? 'mayor' : 'menor'} que ${previous} en ${month}. Comprueba si hay una errata.`,
  copiedUnchanged: (month) =>
    `Copiado de ${month}. Los valores no han cambiado; compruébalos antes de guardar.`,
  stillCopied: (month, names) => `Todavía copiado de ${month}: ${names}.`,
  staleHoldings: (accounts) =>
    `${accounts}: el total de la cuenta ha cambiado pero sus posiciones no. Actualízalas o la ganancia saldrá mal.`,
  missingValues: (count) =>
    `${count} ${plural(count, 'campo de posición no tiene valor y se omitirá', 'campos de posiciones no tienen valor y se omitirán')}, no se registrará como cero. Vuelve a editar para completarlos.`,
  notes: 'Notas:',
  reviewFailed: 'La revisión ha fallado. Tu borrador se conserva. Vuelve a intentarlo.',
  closedMustBeZero: (account) => `${account} está cerrada este mes; el saldo debe ser cero.`,
  closedInStatement: (account) =>
    `${account} está cerrada en el mes del extracto. Deshaz la importación y elige una cuenta válida.`,
  account: 'Cuenta',
  belowZero: 'Menor que cero. Comprueba el signo.',
  mixedCurrencies: 'Varias divisas',
  comparedInEur: 'Se compara en EUR al revisar',
  fetchingRates: 'Obteniendo cambios…',
  fxDisabled: 'Cambio de divisa: integración desactivada.',
  fxFailed: 'No se han podido obtener los tipos de cambio.',
  fxFailedHint: 'Introduce los valores ya convertidos a EUR antes de guardar.',
  fxReady: 'Tipos de cambio de fin de mes listos.',
  monthEndRates: (day) => `Cambios a fin de mes · ${day}`,
};

export const fields: typeof En.fields = {
  missing: 'Falta',
  missingText: 'Sin valor actual. Las posiciones vacías se omiten, no cuentan como cero.',
  check: 'Revisar valor',
  checkText: 'Introduce un número válido antes de guardar.',
  updated: 'Actualizado',
  updatedText:
    'Tomado de un extracto o editado tras importar. Este campo sigue en EUR. Consulta los detalles al revisar.',
  new: 'Nuevo',
  newText: 'El registro de partida no tiene valor para este campo.',
  copied: 'Copiado',
  copiedText: (month) =>
    `Igual que en el registro de ${month}; comprueba la valoración de este mes.`,
  unchanged: 'Sin cambios',
  unchangedText: (month) =>
    month ? `Igual que en el registro de ${month}.` : 'Igual que en el registro guardado.',
  modified: 'Modificado',
  modifiedText: (month) =>
    month
      ? `Distinto del registro de ${month} (valor o divisa).`
      : 'Distinto del registro guardado (valor o divisa).',
};

export const review: typeof En.review = {
  new: 'nuevo',
  noChange: 'sin cambios',
  holdingCount: (count) => `${count} ${plural(count, 'posición', 'posiciones')}`,
  cashOrOther: 'Efectivo u otros',
  versus: (month) => `frente a ${month}`,
  netWorthAfter: 'Patrimonio neto al guardar',
  replaces: (month) => `Sustituye ${month} guardado`,
  closedAccounts: (count) => `Cuentas cerradas · ${count}`,
  savedAsZero: 'se guarda como 0',
};

export const statement: typeof En.statement = {
  parsers: { 'trade-republic:valuation': 'Valoración de Trade Republic' },
  importPdf: 'Importar PDF',
  fileLabel: 'Extracto en PDF',
  cancelImport: 'Cancelar importación',
  undoImport: 'Deshacer importación',
  changeMapping: 'Cambiar asignación',
  intro: 'Importación local de PDF · Extractos compatibles · Revisa antes de guardar.',
  selectDocumentMonth: 'Elegir el mes del documento',
  whereBalances: '¿Dónde van estos saldos?',
  remembered:
    'Se recuerda en Ajustes → Integraciones, también en copias de seguridad y sincronización. Solo se guarda la asignación de cuentas, no este registro ni el documento.',
  saveAndFill: 'Guardar asignación y rellenar',
  filled: (investment, count) =>
    investment
      ? `${count} valores de posiciones rellenados automáticamente.`
      : `${count} saldos de cuentas rellenados automáticamente.`,
  incomplete:
    'Extracto incompleto: los saldos se han conservado sin verificar. Complétalos a mano.',
  balancesKept: 'Saldos conservados; complétalos a mano.',
  balancesFilled: 'Saldos asignados rellenados.',
  nothingSaved: 'No se ha guardado nada; continúa con Revisar.',
  needsRepair: 'Hay que corregir la asignación.',
  notFilled: 'No se ha podido rellenar el borrador.',
  noValues: 'No se ha rellenado nada. Revisa la asignación o introduce los valores a mano.',
  cancelled: 'Importación cancelada. Los valores del formulario no han cambiado.',
  reading: 'Leyendo el PDF en tu dispositivo...',
  securities: (value) => `valores ${value}`,
  cash: (value) => `efectivo ${value}`,
  unverified: 'sin verificar',
  positionsRecognized: (count) => `${count} posiciones reconocidas.`,
  balancesRecognized: (count) => `${count} saldos de cuentas reconocidos.`,
  manualAvailable: 'No se ha rellenado nada. Puedes introducir los valores a mano.',
  unreadable: 'Extracto desconocido o ilegible.',
  invalidMapping: 'Asignación no válida.',
  mappingSavedNotFilled: (reason) =>
    `Asignación guardada, pero no se ha podido rellenar el borrador: ${reason}`,
  mappingNotSaved: (reason) => `No se ha guardado la asignación: ${reason}`,
  retryInSettings: 'vuelve a intentarlo en Ajustes',
  accountUnavailable: 'La cuenta asignada ya no está disponible.',
  fieldUnavailable: 'El campo asignado no está disponible.',
  balancesRetained:
    'Los saldos se han conservado sin verificar con este extracto. Compruébalos o complétalos a mano.',
  holdingsRetained:
    'Otras posiciones se han conservado sin verificar con este extracto. Coteja el desglose con tus documentos.',
  importedValue: (date) => `Valor en EUR importado a ${date}. Este campo se mantiene en EUR.`,
  undone: (kept) =>
    `Importación deshecha.${kept ? ` Se han conservado ${kept} campos editados o eliminados después.` : ''} No se ha guardado nada.`,
  summary: (destination, total, added, retained) =>
    `${destination} · ${total} campos importados (${added} añadidos, ${total - added} sustituidos) · ${retained} campos conservados (sin verificar con este extracto).`,
  slotAccount: (slot) => `Cuenta para ${slot}`,
  chooseAccount: 'Elegir cuenta',
  securitiesAccount: 'Cuenta de valores',
  chooseInvestment: 'Elegir cuenta de inversión',
  balanceMapping: 'Asignación de saldos',
  combined: 'Juntos: valores + efectivo',
  split: 'Cuentas separadas de valores y efectivo',
  positionsOnly: 'Solo posiciones',
  cashAccount: 'Cuenta de efectivo',
  chooseCash: 'Elegir cuenta de efectivo',
  securitiesAndCash: (account) => `${account}: valores + efectivo`,
  securitiesOnly: (account) => `${account}: solo valores`,
  cashOnly: (account) => `${account}: solo efectivo`,
};

export const statementError: typeof En.statementError = {
  needDate: 'Se necesita una fecha de valoración verificada.',
  monthEndOnly: 'Solo se pueden importar valoraciones a fin de mes.',
  completedMonth: 'Elige un mes ya terminado.',
  monthMismatch:
    'La fecha del extracto no coincide con el mes del registro. Elige el mes del documento.',
  selectInvestment: 'Elige una cuenta de inversión para las posiciones.',
  securitiesClosed: 'La cuenta de valores está cerrada en el mes del extracto.',
  noCombined: 'No hay un total conjunto verificado. Elige solo posiciones.',
  selectCash: 'Elige una cuenta de efectivo o de ahorro distinta.',
  noTotals: 'No hay totales verificados de valores y efectivo. Elige solo posiciones.',
  needsInvestmentMapping: 'Este informe necesita una asignación de inversión.',
  noSlotBalance: (slot) => `No hay un saldo verificado para ${slot}. No se ha rellenado nada.`,
  invalidPreferences:
    'Las preferencias de importación no son válidas o son de una versión no compatible. Restablece esta asignación en Ajustes.',
  setUpMapping: 'Configura la asignación de cuentas del extracto.',
  distinctAccount: (slot) => `Elige una cuenta válida y distinta para ${slot}.`,
  notInvestment: 'La cuenta de valores guardada ya no es de inversión. Actualiza la asignación.',
  securitiesClosedUpdate:
    'La cuenta de valores está cerrada en el mes del extracto. Actualiza la asignación.',
  separateCash: 'Elige una cuenta de efectivo o de ahorro distinta para el saldo en efectivo.',
  unreadablePreferences:
    'No se han podido leer las preferencias de importación. Restablece o sustituye la asignación en Ajustes.',
  choosePdf: 'Elige un archivo PDF.',
  tooLarge: 'El PDF supera el límite de 10 MiB.',
  timedOut: 'Importación del PDF cancelada o agotada. Reintenta o introduce los valores a mano.',
  notPdf: 'Este archivo no es un PDF válido.',
  tooManyPages: 'El PDF supera el límite de 20 páginas.',
  tooMuchText: 'El texto del PDF supera el límite de procesamiento.',
  noText:
    'No se ha encontrado texto legible. Los PDF escaneados hay que introducirlos a mano; no se admite OCR.',
  password: 'No se admiten PDF protegidos con contraseña. Introduce los valores a mano.',
  cannotRead: 'No se ha podido leer el PDF. Introduce los valores a mano.',
  noParser: 'Tipo de extracto no compatible. No hay ningún lector para él.',
  ambiguous: 'Extracto ambiguo: varios lectores reconocen este informe.',
  unsupported: 'Extracto no compatible. Ningún lector reconoce este informe.',
  inconsistent: 'El lector ha devuelto un tipo o una divisa incoherentes.',
  invalidValue: 'El lector ha devuelto un valor no válido.',
  noAllocations: 'Los informes de saldos no pueden incluir posiciones.',
  invalidAmount: 'Importe no válido en el extracto.',
  amountTooLarge: 'El importe del extracto es demasiado grande.',
  invalidDate: 'Fecha de valoración no válida en el extracto.',
  germanOnly:
    'Extracto no compatible. Solo se admiten valoraciones de Trade Republic en alemán ya verificadas; las etiquetas en inglés aún no lo están.',
  noColumns: 'No se han identificado las columnas de valor de mercado.',
  missingDate: 'Falta la fecha de valoración o es incoherente.',
  pageNumbers: 'Faltan los números de página o son ambiguos.',
  duplicatePage: 'Página no válida o duplicada en el extracto.',
  pageCounts: 'El número de páginas del extracto no es coherente.',
  incompletePages: 'Extracto incompleto: faltan páginas. No se proponen totales de cuenta.',
  columnsOnPage: (page) => `Columnas de posiciones no reconocidas en la página ${page}.`,
  isinOnPage: (page) => `Falta el ISIN de una posición o no es válido en la página ${page}.`,
  duplicateIsin:
    'ISIN duplicado. Resuelve las filas duplicadas a mano; los valores no se han sumado.',
  noPositions: 'No se han encontrado posiciones compatibles. Introduce este extracto a mano.',
  positionCount:
    'El número de posiciones falta o no coincide. Las que faltan quedan sin conocer; no se proponen totales de cuenta.',
  conflictingTotals: 'Totales contradictorios en el extracto. No se ha aplicado nada.',
  cashMismatch: 'El detalle de efectivo no coincide con el resumen del extracto.',
  holdingsMismatch:
    'Los valores de mercado de las posiciones no cuadran con el subtotal de valores.',
  totalMismatch: 'Valores más efectivo no cuadran con el total del extracto.',
  unverifiedTotals:
    'No se han podido verificar algunos totales de cuenta. Solo se proponen posiciones.',
};

export const validation: typeof En.validation = {
  positionKey: 'Los valores de posiciones necesitan un ID de cuenta y un ISIN válidos.',
  legacy: (date) =>
    `${date}: las valoraciones antiguas de posiciones ya no se admiten. Usa una copia vinculada a cuentas, exportada tras la migración en la versión anterior.`,
  invalidKey: (date, key) => `${date}: clave de valoración de posición no válida «${key}».`,
  unknownAccount: (date, account) =>
    `${date}: una valoración apunta a una cuenta de inversión desconocida «${account}».`,
  negative: (date, account, isin) =>
    `${date}: los valores de las posiciones deben ser números no negativos (${account}, ${isin}).`,
  closed: (date, account) => `${date}: ${account} está cerrada; sus posiciones deben ser cero.`,
  exceeds: (date, account) =>
    `${date}: las posiciones de ${account} superan su saldo registrado o falta el saldo.`,
  finiteBalance: 'Todos los saldos introducidos deben ser números válidos.',
  fxUnavailable: (currency) =>
    `No hay tipo de cambio para ${currency}. Vuelve a revisar o elige introducir en EUR los valores ya convertidos.`,
  tooLarge: 'El importe convertido es demasiado grande.',
  fxFetchFailed:
    'No se han podido obtener los tipos de cambio. Vuelve a revisar o elige introducir en EUR.',
};
