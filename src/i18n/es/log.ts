import type { csv as enCsv, log as enLog, txForm as enTxForm } from '../en/log';
import { num, plural } from '../plural';

const TX_TYPES = {
  BUY: 'Compra',
  SELL: 'Venta',
  DIVIDEND: 'Dividendo',
  INTEREST: 'Intereses',
  FEE: 'Comisión',
  TAX: 'Impuesto',
  DEPOSIT: 'Ingreso',
  WITHDRAWAL: 'Retirada',
  TRANSFER: 'Transferencia',
  SPLIT: 'Split',
};

export const log: typeof enLog = {
  typeCodes: TX_TYPES,
  typeNames: TX_TYPES,
  subnavLabel: 'Vistas de registro',
  transactions: 'Transacciones',
  snapshots: 'Registros mensuales',
  addSnapshot: 'Añadir registro mensual',
  addSnapshotTitle:
    'Anota los saldos a fin de mes. Guardar de nuevo el mismo mes sustituye la entrada anterior.',
  importCsv: 'Importar CSV',
  addTransaction: 'Añadir transacción',
  searchPlaceholder: 'Nombre, ISIN, fecha, importe…',
  searchTransactions: 'Buscar transacciones',
  select: 'Seleccionar',
  selectAll: 'Seleccionar todo',
  deselectAll: 'Quitar selección',
  filterBySource: 'Filtrar transacciones por origen',
  filterByType: 'Filtrar transacciones por tipo',
  ledgerLabel: 'Historial de transacciones',
  chooseFile: 'Elegir archivo CSV para importar',
  dropFile: 'Suelta aquí el archivo CSV',
  orBrowse: 'o haz clic para elegirlo',
  importNote:
    'Se procesa en tu dispositivo y se sincroniza con tu Google Drive. Revisas cada fila antes de guardar nada; las ya registradas se omiten.',
  snapshotHistory: 'Historial de registros mensuales',
  snapshotSearchPlaceholder: 'Mes, año o notas…',
  snapshotSearchLabel: 'Buscar registros mensuales por mes, año o notas',
  tabCountTitle: (count, tab) =>
    tab === 'transactions'
      ? `${num(count)} ${plural(count, 'transacción', 'transacciones')}`
      : `${num(count)} ${plural(count, 'registro mensual', 'registros mensuales')}`,
  latestMeta: (month, total) => `Último: ${month} · ${total}`,
  deleteCount: (count) => `Eliminar (${num(count)})`,
  monthsMissing: (count) =>
    `${plural(count, 'falta', 'faltan')} ${num(count)} ${plural(count, 'mes', 'meses')} antes`,
  firstSnapshot: 'Primer registro',
  hasNote: 'Nota',
  selectMonth: (month) => `Seleccionar ${month}`,
  columns: {
    month: 'Mes',
    netWorth: 'Patrimonio neto',
    accounts: 'Cuentas',
    change: 'Variación',
    note: 'Nota',
    date: 'Fecha',
    type: 'Tipo',
    source: 'Origen',
    name: 'Nombre',
    amount: 'Importe',
    status: 'Estado',
    include: 'Incluir',
    actions: 'Acciones',
    select: 'Selección',
  },
  accountMix: (mix) => `Reparto por cuenta: ${mix}`,
  noSnapshots: 'Aún no hay registros mensuales. Añade el primero arriba.',
  noMatchingSnapshots: 'Ningún registro mensual coincide.',
  noTransactions: 'Aún no hay transacciones. Importa un CSV de tu bróker o añade una a mano.',
  noMatchingTransactions: 'Ninguna transacción coincide.',
  fromChart: 'Desde el gráfico',
  edit: 'Editar',
  shareOfPositive: 'Peso sobre los saldos positivos',
  changeVs: (month) => `variación frente a ${month}`,
  changeSince: (month) => `Cambio respecto a ${month}`,
  changeVsGap: (month, months) => `variación frente a ${month} (${months} meses de diferencia)`,
  noPrior: 'sin registro anterior',
  noSavedValue: 'No hay valor guardado en el mes de comparación',
  notRecorded: 'Sin dato',
  pctUnavailable: 'Porcentaje no disponible: el valor de comparación era cero',
  notAvailable: 'n/d',
  positions: (count, account, comparison) =>
    `Posiciones${account ? ` · ${account}` : ''} · ${count} · ${comparison}`,
  positionsLabel: (month) => `Valor de las posiciones por cuenta, ${month}`,
  holdingColumn: 'posición',
  value: 'Valor',
  valuationNote:
    'Variación de valoración, no rentabilidad de la inversión. Las operaciones y traspasos también influyen.',
  detail: {
    isin: 'ISIN',
    shares: 'Participaciones',
    sharesAdded: 'Participaciones añadidas',
    price: 'Precio',
    fee: 'Comisión',
    tax: 'Impuesto',
    currency: 'Divisa',
    fxRate: 'Tipo de cambio',
    category: 'Categoría',
    label: (day) => `Detalles de la transacción, ${day}`,
  },
  shares: (shares) => `${shares} ${shares === '1' ? 'participación' : 'participaciones'}`,
  taxAmount: (amount) => `Impuesto ${amount}`,
  selectTransaction: (day) => `Seleccionar la transacción del ${day}`,
  editTransaction: 'Editar transacción',
  deleteTransaction: 'Eliminar transacción',
  previousYear: 'Año anterior',
  nextYear: 'Año siguiente',
  loggedInYear: (year) => `Meses registrados en ${year}`,
  cellLogged: (month) => `${month}, registrado, ver el registro`,
  cellOutside: (month) => `${month}, fuera de tu historial`,
  cellMissing: (month) => `${month}, sin registrar`,
  cellAdd: (month) => `${month}, sin registrar, añadir registro`,
};

export const txForm: typeof enTxForm = {
  addTitle: 'Añadir transacción',
  editTitle: 'Editar transacción',
  date: 'Fecha',
  type: 'Tipo',
  name: 'Nombre',
  nameExample: 'p. ej. iShares Core MSCI World',
  isinExample: 'p. ej. IE00B4L5Y983',
  amount: 'Importe',
  shares: 'Participaciones',
  fee: 'Comisión',
  tax: 'Impuesto',
  taxSign: 'Negativo = pagado, positivo = devolución.',
  currency: 'Divisa',
  fxRate: (currency) => `Tipo de cambio (1 ${currency} → EUR)`,
  noteOptional: 'Nota (opcional)',
  anyComment: 'Comentario…',
  saveChanges: 'Guardar cambios',
  add: 'Añadir transacción',
  dateRequired: 'Obligatorio, formato AAAA-MM-DD.',
  dateRange: 'Usa una fecha entre 1970 y hoy.',
  invalidType: 'Elige un tipo válido.',
  nameRequired: 'El nombre es obligatorio.',
  isinRequired: 'El ISIN es obligatorio para este tipo.',
  isinLength: 'Escribe el ISIN de 12 caracteres. Obligatorio en compras, ventas y splits.',
  currencyCode: 'Código de 3 letras (p. ej. EUR).',
  aboveZero: 'Debe ser mayor que 0.',
  negativeFee: 'La comisión no puede ser negativa.',
  ecbRate: (date, base, rate, target) =>
    `Cambio del BCE del ${date}: 1 ${base} = ${rate} ${target}`,
  notEnoughShares: (sold, name, day, available) =>
    `No hay suficientes participaciones: se venden ${sold} de ${name} el ${day}, pero entonces solo había ${available}.`,
};

export const csv: typeof enCsv = {
  profiles: {
    trade_republic: 'Operaciones, ingresos y transferencias',
    n26: 'Intereses de ahorro e impuestos',
  },
  nothingNew: (file, rows, changed) => {
    const all =
      rows === 1
        ? 'Su única fila ya está registrada'
        : `Las ${num(rows)} filas ya están registradas`;
    const differs = changed
      ? `; ${num(changed)} ${plural(changed, 'fila difiere', 'filas difieren')} de la versión guardada, que se conserva`
      : '';
    return `No hay nada nuevo en ${file}. ${all}${differs}.`;
  },
  previewTitle: 'Vista previa de la importación',
  format: 'Formato',
  formatLabel: 'Formato CSV',
  chooseFormat: 'Elige el formato…',
  searchRows: 'Buscar filas a importar',
  filterRows: 'Filtrar filas por estado',
  rowsToImport: 'Filas a importar',
  import: 'Importar',
  importing: 'Importando…',
  importCount: (count) => `${num(count)} ${plural(count, 'transacción', 'transacciones')}`,
  status: {
    inLedger: 'Registrada',
    inLedgerTitle: 'Ya guardada; se omite',
    differs: 'Registrada · difiere',
    differsTitle: 'Ya guardada con otros valores; se conserva la fila guardada',
    excluded: 'Excluida',
    exceeds: 'Supera la posición',
    exceedsTitle: 'Vende más participaciones de las que tienes; exclúyela para continuar',
    unknown: 'Tipo desconocido',
    unknownTitle: (type) => `Se guarda como «${type}»`,
    counted: 'Quizá ya contada',
    countedTitle:
      'Una importación anterior puede incluirla en un total mensual; márcala solo si falta',
    typed: 'Posible duplicada',
    typedTitle: 'Ya has escrito una con la misma fecha, tipo e importe; desmárcala para omitirla',
    check: 'Revisar valores',
    checkTitle: 'No se ha podido leer un número y se ha puesto a 0',
    new: 'Nueva',
  },
  metaRows: (count) => `${num(count)} ${plural(count, 'fila', 'filas')}`,
  metaNew: (count) => `${num(count)} ${plural(count, 'nueva', 'nuevas')}`,
  metaStored: (count) => `${num(count)} ${plural(count, 'registrada', 'registradas')}`,
  nothingImported: 'No se ha importado nada. Tus datos no han cambiado.',
  missingColumns: (count) => plural(count, 'Falta la columna:', 'Faltan las columnas:'),
  exportChanged: (bank) =>
    `Puede que ${bank} haya cambiado su exportación. Descarga el archivo de nuevo o usa de momento «Añadir transacción».`,
  undetected:
    'No se ha reconocido el formato de este archivo. Elige arriba el formato correspondiente.',
  emptyFile: 'Este archivo está vacío.',
  unknownRows: (count, list) =>
    `${num(count)} ${plural(count, 'fila con tipo desconocido', 'filas con tipos desconocidos')} ${list} ${plural(count, 'empieza excluida. Inclúyela para guardarla', 'empiezan excluidas. Inclúyelas para guardarlas')} con ese tipo.`,
  dateErrors: (count, list) =>
    `${num(count)} ${plural(count, 'fila omitida', 'filas omitidas')}: fecha ilegible o imposible ${list}.`,
  numberErrors: (count, list) =>
    `${num(count)} ${plural(count, 'celda no se ha podido leer como número y se ha puesto', 'celdas no se han podido leer como número y se han puesto')} a 0 ${list}. Las filas nuevas afectadas no se importan salvo que las marques.`,
  changedRows: (count) =>
    `${num(count)} ${plural(count, 'fila ya registrada difiere de este archivo. Se conserva la versión guardada', 'filas ya registradas difieren de este archivo. Se conservan las versiones guardadas')}.`,
  typedRows: (count) =>
    `${num(count)} ${plural(count, 'fila se parece a una transacción que escribiste. Desmárcala', 'filas se parecen a transacciones que escribiste. Desmárcalas')} para no contar dos veces.`,
  oversells: (count) =>
    `${num(count)} ${plural(count, 'venta supera las participaciones que tienes. Exclúyela', 'ventas superan las participaciones que tienes. Exclúyelas')} para continuar.`,
  excludeOversells: (count) => plural(count, 'Excluirla', 'Excluirlas'),
  downloadProblems: 'Descargar filas con problemas (CSV)',
  chips: { all: 'Todas', new: 'Nuevas', review: 'Por revisar', stored: 'Registradas' },
  noMatch: 'Ninguna fila coincide.',
  noTransactionsInFile: 'No se han encontrado transacciones en este archivo.',
  selectAllNew: 'Seleccionar todas las filas nuevas visibles',
  includeRow: (type, day) => `Incluir ${type} del ${day}`,
  selectionCount: (selected, total) =>
    `${num(selected)} de ${num(total)} ${plural(total, 'fila nueva seleccionada', 'filas nuevas seleccionadas')}`,
  selectShown: (count) => `Seleccionar ${num(count)} visibles`,
  clearShown: 'Quitar visibles',
  clear: 'Quitar',
  selected: (count) => `${num(count)} ${plural(count, 'seleccionada', 'seleccionadas')}`,
  hintChoose: 'Elige un formato para ver las filas.',
  hintOversells: 'Excluye las filas que superan la posición para continuar.',
  hintNothing: 'No hay nada que importar.',
  hintNothingNew: 'No hay nada nuevo que importar. Todas las filas ya están registradas.',
  hintAllExcluded: 'Todas las filas nuevas están excluidas.',
  hintStored: (count) =>
    `${num(count)} ${plural(count, 'ya registrada (se omite)', 'ya registradas (se omiten)')}`,
  hintExcluded: (count) => `${num(count)} ${plural(count, 'excluida', 'excluidas')}`,
  dropCsv: 'Suelta un archivo .csv',
  signInFirst: 'Inicia sesión antes de importar.',
  syncRunning: 'Ya hay una sincronización en curso.',
  readFailed: (file, message) => `No se ha podido leer ${file}: ${message}`,
  cancelled: 'Importación cancelada. No se ha guardado nada.',
  importingNext: 'A continuación se importará tu archivo.',
  nothingToImport: 'No hay nada nuevo que importar.',
  notImported: (message) => `No se ha importado: ${message}`,
  imported: (count) =>
    `${num(count)} ${plural(count, 'transacción importada', 'transacciones importadas')}.`,
  alreadyThere: (count) => `${num(count)} ya ${plural(count, 'estaba', 'estaban')}.`,
  leftOut: (count) =>
    `${num(count)} ${plural(count, 'se ha dejado fuera', 'se han dejado fuera')}.`,
};
