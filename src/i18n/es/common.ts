import type { common as en } from '../en/common';

export const common: typeof en = {
  language: 'Idioma',
  discardToSwitch: {
    title: '¿Descartar los cambios sin guardar?',
    body: 'Al cambiar de idioma, la app se vuelve a cargar.',
    confirm: 'Descartar y cambiar',
  },
  cancel: 'Cancelar',
  confirm: 'Confirmar',
  close: 'Cerrar',
  delete: 'Eliminar',
  save: 'Guardar',
  discard: 'Descartar',
  dismiss: 'Ocultar',
  done: 'Listo',
  somethingWrong: 'Algo ha fallado',
  closeNotification: 'Cerrar notificación',
  clearSearch: 'Borrar búsqueda',
  discardChanges: {
    title: '¿Descartar los cambios?',
    body: 'Lo que has introducido no se ha guardado.',
    confirm: 'Descartar',
    keep: 'Seguir editando',
  },
  errorWith: (message: string) => `Error: ${message}`,
};
