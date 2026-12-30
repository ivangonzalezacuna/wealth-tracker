import { plural } from '../plural';
import type * as En from '../en/misc';

export const misc: typeof En.misc = {
  accountFallback: 'Cuenta',
  accountError: (account, error) => `${account}: ${error}`,
  invalidAccountMonth: (month) => `Mes de cuenta no válido: «${month}».`,
  closedPeriodsList: 'Los periodos cerrados deben ser una lista.',
  invalidClosedPeriod: 'Periodo cerrado no válido.',
  closureMonth: 'El cierre necesita un mes válido (AAAA-MM).',
  reopeningMonth: 'La reapertura debe ser un mes válido posterior al cierre.',
  periodsOrdered: 'Los periodos cerrados deben estar ordenados, separados y sin solaparse.',
  zeroBeforeClosing: (account, month) =>
    `${account}: guarda un saldo cero explícito en ${month} antes de cerrar.`,
  invalidSnapshotMonth: (month) => `Mes de registro no válido: «${month}».`,
  balanceInClosed: (account, month) =>
    `${account}: ${month} tiene un saldo distinto de cero o no válido en un periodo cerrado.`,
  holdingInClosed: (account, month, isin) =>
    `${account}: ${month} aún tiene una valoración de posiciones distinta de cero (${isin}).`,
  closedPlanned: (account) =>
    `${account}: las cuentas cerradas no pueden recibir aportaciones previstas ni ser la principal.`,
  emptyId: (account) => `«${account}» tiene un identificador vacío.`,
  invalidId: (account, id) =>
    `«${account}» tiene un identificador no válido: «${id}». Usa minúsculas, números y guiones bajos (máx. 30).`,
  reservedId: (account, id) =>
    `«${account}» tiene un identificador no válido: «${id}». El prefijo «etf_» está reservado para los valores de posiciones de los registros.`,
  duplicateId: (id) => `Identificador de cuenta duplicado: «${id}». Deben ser únicos.`,
  invalidName: (name) =>
    `«${name}» no es un nombre de cuenta válido. Debe tener al menos una letra o un número.`,
  duplicateName: (name) => `Nombre de cuenta duplicado: «${name}». Deben ser únicos.`,
  onePrimary: 'Solo una cuenta puede ser la inversión principal.',
  primaryNotInvestment: (account) =>
    `«${account}» está marcada como inversión principal, pero no es de tipo inversión.`,
  returnTooLow: (account) => `«${account}»: la rentabilidad anual no puede ser inferior al −100 %.`,
  invalidIsin: (isin) => `«${isin}» no es un ISIN ni un ticker válido.`,
  duplicateIsin: (isin) => `ISIN duplicado: «${isin}». Ya lo usa otra posición.`,
  invalidShortName: (name, hint) => `El alias «${name}» no es válido. ${hint}.`,
  brokenHolding: (isin) =>
    `La posición «${isin}» está guardada con datos no válidos. Restaura una copia.`,
  oldValuation:
    'Formato de valoración de posiciones no admitido. Actualiza la aplicación antes de usar estos datos.',
  unknownCsv: 'Formato CSV no admitido: la cabecera no coincide con ningún perfil conocido.',
  newerToOpen:
    'Esta base de datos necesita una versión más nueva de la aplicación. Actualiza antes de abrirla.',
  newerToImport:
    'Esta base de datos necesita una versión más nueva de la aplicación. Actualiza antes de importarla.',
  newerBackup:
    'Esta copia necesita una versión más nueva de la aplicación. Actualiza antes de restaurarla.',
  newerOnDrive:
    'Los datos de Drive necesitan una versión más nueva de la aplicación. Actualiza antes de sincronizar.',
  openElsewhere: 'Wealth Tracker está abierto en otra pestaña o ventana.',
  keptChanging: 'La base de datos no dejaba de cambiar al guardar. Inténtalo de nuevo.',
  duplicateSnapshots: (month) =>
    `Esta copia tiene dos registros de ${month}. Quita uno del archivo e inténtalo de nuevo.`,
  legacyValuations:
    'Las valoraciones antiguas de posiciones ya no se admiten. Restaura una copia vinculada a cuentas exportada tras la migración en la versión anterior.',
  cacheNotSaved:
    'No se ha podido guardar la caché local. Vuelve a intentar actualizar los datos locales.',
  connectFirst:
    'Conéctate primero a Google: selecciona el estado de sincronización en la parte superior.',
  notJson: 'Ese archivo no es un JSON válido.',
  notBackup: 'Ese archivo no es una copia reconocida de Wealth Tracker.',
  cannotRestore: (problem) => `Esta copia no se puede restaurar. ${problem}`,
  googleLoadFailed: 'No se ha podido cargar Google Identity Services',
  driveList: (detail) => `Error al listar en Drive: ${detail}`,
  driveListShape: (detail) => `Falta la lista de archivos en la respuesta de Drive: ${detail}`,
  driveDownload: (detail) => `Error al descargar de Drive: ${detail}`,
  driveUpload: (detail) => `Error al subir a Drive: ${detail}`,
  driveCreate: (detail) => `Error al crear en Drive: ${detail}`,
  driveConflict: 'Drive ha cambiado en otro sitio y este dispositivo también tiene cambios.',
  driveGone: 'La copia de Google Drive desapareció antes de poder descargarla.',
  exportFailedForSync: 'No se ha podido exportar la base de datos local para sincronizar.',
  driveUnavailable:
    'La copia de Google Drive ya no está disponible. Elige otra opción de recuperación.',
  syncBusy: 'Hay una sincronización o un guardado en curso. Inténtalo de nuevo.',
  syncIncomplete: 'La sincronización no se ha completado. Inténtalo de nuevo.',
  networkError: (detail) => `Error de red: ${detail}`,
  networkUnavailable: 'Red no disponible',
  fxHttp: (status, pair, date) => `Frankfurter ha devuelto HTTP ${status} para ${pair} el ${date}`,
  fxNotJson: 'La respuesta de Frankfurter no era un JSON válido',
  fxShape: 'La respuesta de Frankfurter tiene un formato inesperado',
  fxRate: (currency) =>
    `La respuesta de Frankfurter no trae un tipo válido para la divisa de destino «${currency}»`,
  deleteUnconfirmed:
    'No se pudo contactar con Google Drive para confirmar el borrado. Puede que se haya completado.',
  confirm: {
    resetTitle: 'Los datos se eliminaron en otro dispositivo',
    resetBody:
      'Este dispositivo tiene cambios que nunca se sincronizaron. Al eliminar, también se pierden. Si los conservas, los datos de este dispositivo se suben otra vez a Google Drive.',
    resetDelete: 'Eliminar aquí también',
    resetSureBody: 'Se eliminan de este dispositivo los cambios que nunca se sincronizaron.',
    resetKeep: 'Conservar los de este dispositivo',
    overwriteTitle: '¿Sobrescribir la copia de Drive?',
    replaceTitle: '¿Sustituir los datos de este dispositivo?',
    overwriteResetBody: (date) =>
      `Se descartará la copia de Google Drive del ${date}. La sustituyen los datos de este dispositivo.`,
    overwriteBody: (date) =>
      `Los datos de este dispositivo reemplazan la copia de Google Drive del ${date}, que antes se guarda como punto de restauración.`,
    replaceBodySince: (since, date) =>
      `La copia de Google Drive del ${date} reemplaza tus cambios hechos aquí desde ${since}. Antes se guardan los datos de este dispositivo como punto de restauración.`,
    replaceBody: (date) =>
      `La copia de Google Drive del ${date} reemplaza los cambios sin sincronizar de este dispositivo. Antes se guardan como punto de restauración.`,
    noBackup: 'No se ha exportado ninguna copia al resolver este conflicto.',
    overwrite: 'Sobrescribir Drive',
    replace: 'Sustituir datos del dispositivo',
    back: 'Atrás',
  },
  attention: {
    overHigh: (status, drift, limit) =>
      `${status}: la desviación máxima respecto a la asignación objetivo es ${drift}, por encima de ${limit} (umbral alto)`,
    over: (status, drift, limit) =>
      `${status}: la desviación máxima respecto a la asignación objetivo es ${drift}, por encima de ${limit} (umbral)`,
    backupDue: 'Copia pendiente',
    noBackup: 'Sin copia',
    backupOld: 'La última copia tiene más de 30 días',
    noBackupYet: 'Aún no hay copia',
    notLogged: (months, count) =>
      `${plural(count, 'Falta el registro', 'Faltan los registros')} de ${months}`,
    needsAttention: (name, text) => `${name}, requiere atención: ${text}`,
    goToBackup: 'Ir a la copia',
  },
  driftSummary: (threshold) => `Aviso de desviación · ${threshold} pp`,
  storageFull: (pct, used, total) =>
    `El almacenamiento está al ${pct} % (${used} MB de ${total} MB). Exporta una copia para no perder datos.`,
  storageDismiss: 'Cerrar el aviso de almacenamiento',
  forecastEmpty:
    'Configura rentabilidades o aportaciones en Ajustes \u2192 Cuentas para ver una previsión.',
  exportFailed: (error) => `Error al exportar: ${error}`,
  orLater: (min) => `Usa ${min} o posterior.`,
  orEarlier: (max) => `Usa ${max} o anterior.`,
  monthPlaceholder: 'AAAA-MM',
  pickYear: 'Elegir año',
  rowActions: 'Acciones de la fila',
  review: 'Revisar',
  remove: 'Quitar',
  propertyDialog: {
    addTitle: 'Añadir inmueble',
    editTitle: 'Editar inmueble',
    valueTab: 'Valor',
    mortgageTab: 'Hipoteca',
    name: 'Nombre',
    namePlaceholder: 'p. ej. Nuestro piso',
    type: 'Uso del inmueble',
    estimate: 'Valor estimado del inmueble completo',
    estimateTip:
      'Introduce el valor de todo el inmueble, aunque solo sea tuya una parte. Si está en construcción, cuenta solo el suelo y la obra ya hecha, no el valor de la casa terminada.',
    estimatePlaceholder: 'p. ej. 420000',
    ownership: 'Tu parte en propiedad',
    ownershipTip:
      'Pon 100 si es todo tuyo, 50 si es la mitad, o el porcentaje acordado. Tu parte de la deuda hipotecaria puede ser distinta.',
    estimateDate: 'Fecha de la estimación',
    situation: 'Tu situación hipotecaria',
    unknown: 'No sé cuánto me queda por pagar',
    none: 'No tengo hipoteca sobre este inmueble',
    known: 'Sé cuánta hipoteca me queda',
    debt: 'Mi hipoteca pendiente',
    debtTip:
      'Usa tu parte del capital pendiente, sin intereses futuros. Por ejemplo, 140.000 EUR si es la mitad de 280.000 EUR. Este reparto no cambia tu responsabilidad ante el banco.',
    debtDate: 'Fecha del extracto de la hipoteca',
    payoff: 'Estimación de cancelación (opcional)',
    rate: 'Interés anual',
    rateTip: 'Usa el tipo de interés nominal del préstamo (TIN), no la TAE con comisiones.',
    ratePlaceholder: 'p. ej. 3,5',
    rateUnit: '% anual',
    payment: 'Mi cuota mensual',
    paymentTip:
      'Solo capital e intereses, sin impuestos, seguros ni comisiones. Usa la misma parte que en la deuda.',
    paymentPlaceholder: 'p. ej. 900',
    paymentUnit: '€/mes',
    assumes: 'Se supone el mismo tipo y la misma cuota cada mes.',
    apply: 'Aplicar cambios',
    payoffIn: (month) => `Cancelación estimada: ${month}`,
    payoffPast: (month) =>
      `Cancelación estimada: ${month}. Es una fecha pasada: revisa la deuda pendiente y la fecha del extracto.`,
    noReduction: 'Con esta cuota la deuda no se reduce.',
    noPayoff: 'No se cancelaría en 50 años.',
    previewEmpty:
      'Introduce el valor del inmueble y tu parte. Añade la deuda pendiente si la conoces.',
    yourShare: 'Tu parte',
    mortgage: 'Hipoteca',
    notKnown: 'Aún no se sabe',
    equity: 'Capital propio',
    equityTip: 'Tu parte menos la hipoteca pendiente, antes de gastos de venta e impuestos.',
    notCalculated: 'Aún sin calcular',
    underwater: 'La deuda pendiente supera el valor de tu parte.',
    fieldRequired: 'Rellena este campo.',
    fieldInvalid: 'Revisa este valor.',
    nameRequired: 'Escribe un nombre para el inmueble, no solo espacios.',
    applyFailed: (error) => `No se ha podido aplicar el inmueble: ${error}`,
  },
};
