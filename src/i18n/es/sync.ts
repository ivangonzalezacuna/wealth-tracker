import type { sync as en } from '../en/sync';

export const sync: typeof en = {
  time: {
    justNow: 'ahora mismo',
    minutes: (n: number) => `hace ${n} min`,
    hours: (n: number) => `hace ${n} h`,
    yesterday: 'ayer',
  },
  unreachable: 'No se ha podido acceder a Google Drive',
  unknownError: 'Error desconocido',
  changesSafe: ' Tus cambios están a salvo en este dispositivo.',
  hangOn: 'Espera un momento.',
  cardConflict: {
    heading: 'Los datos han cambiado en otro dispositivo',
    detail: 'La sincronización está en pausa hasta que elijas qué versión conservar.',
    button: 'Revisar y resolver',
  },
  synced: 'Sincronizado con Google Drive',
  upToDate: 'Todo está al día.',
  lastSynced: (ago: string) => `Última sincronización: ${ago}.`,
  syncNow: 'Sincronizar ahora',
  notSynced: 'Sin sincronizar',
  signInToSend:
    'Guardado en este dispositivo. Inicia sesión con Google para enviar los cambios a Drive.',
  notInDrive: 'Guardado en este dispositivo. Aún no está en Google Drive.',
  signInAndSync: 'Iniciar sesión y sincronizar',
  updateFailed: 'No se ha podido actualizar este dispositivo',
  syncFailedHeading: 'No se ha podido sincronizar con Google Drive',
  errorDetail: (reason: string, safe: string) => `${reason}.${safe}`,
  tryAgain: 'Reintentar',
  offlineHeading: 'No tienes conexión',
  offlinePending:
    'Los cambios se guardan en este dispositivo y se sincronizarán cuando vuelvas a tener conexión.',
  offlineCached:
    'Ves los datos guardados en este dispositivo. Los cambios se sincronizarán cuando vuelvas a tener conexión.',
  signedOut: 'Sesión cerrada',
  signedOutDetail:
    'Datos guardados en modo de solo lectura. Inicia sesión para sincronizar y editar.',
  signIn: 'Iniciar sesión',
  notConnected: 'Sin conectar',
  notConnectedDetail: 'Editas en este dispositivo. Conecta Google Drive para sincronizar.',
  connect: 'Conectar',
  loading: 'Cargando…',
  loadingTitle: 'Cargando los datos y comprobando la sincronización',
  checking: 'Comprobando…',
  checkingTitle: 'Buscando cambios en Google Drive',
  uploading: 'Subiendo…',
  uploadingTitle: 'Subiendo los datos locales a Google Drive',
  downloading: 'Descargando…',
  downloadingTitle: 'Descargando la copia de Google Drive',
  updating: 'Actualizando…',
  updatingTitle: 'Actualizando las vistas y la caché',
  syncing: 'Sincronizando…',
  syncingTitle: 'Sincronizando los datos locales con Google Drive',
  okLabel: (ago: string) => (ago ? `Al día · ${ago}` : 'Al día'),
  okTitle: (ago: string) =>
    `Sincronizado con Google Drive${ago ? ` (${ago})` : ''}. Pulsa para sincronizar ahora.`,
  failed: 'Error de sync',
  refreshFailedTitle: (reason: string) =>
    `La operación en Drive ha terminado, pero no se han podido actualizar los datos locales: ${reason}. Pulsa para reintentarlo.`,
  failedTitle: (reason: string, pending: boolean, conflict: boolean) =>
    `Error de sincronización: ${reason}.${pending ? ' Tus cambios están guardados en este dispositivo, pero aún no en Google Drive.' : ''} Pulsa para ${conflict ? 'resolver el conflicto pendiente' : 'reintentarlo'}.`,
  offline: 'Sin conexión',
  offlineUnsynced: 'Sin conexión, sin sincronizar',
  offlinePendingTitle:
    'Sin conexión: los cambios guardados en este dispositivo aún no están en Google Drive. Se sincronizarán cuando vuelvas a tener conexión.',
  offlineTitle:
    'Sin conexión: ves los datos guardados en este dispositivo. Los cambios se sincronizarán cuando vuelvas a tener conexión.',
  readOnly: 'Solo lectura',
  cachedTitle:
    'Ves los datos guardados en este dispositivo. Pulsa para iniciar sesión, sincronizar y editar.',
  localTitle: 'Editas en este dispositivo. Pulsa para conectar Google Drive y sincronizar.',
  pendingTitle:
    'Los cambios están guardados en este dispositivo y pendientes de subir a Google Drive. Pulsa para sincronizar ahora.',
  paused: 'Elige una versión',
  pausedTitle:
    'Sincronización en pausa: este dispositivo y Google Drive han cambiado. Pulsa para resolverlo.',
  toast: {
    recoveryFailed: (message: string) => `No se ha podido recuperar la sincronización: ${message}`,
    noConnection: 'Sin conexión. Se volverá a sincronizar en breve.',
    failed: (message: string) => `Error de sincronización: ${message}`,
  },
  didNotComplete: 'La sincronización no ha terminado.',
};
