import { t } from '../i18n';
import { inputKey } from './numberInput';
import { trackOverlay } from './overlayHistory';
import { bindSheetGesture } from './sheetGesture';

interface ModalShellOptions {
  overlay: HTMLElement;
  onDismiss: () => void;
  onSubmitEnter?: () => void;
  submitWhenActive?: (active: HTMLElement | null) => boolean;
}

interface DialogBootstrapOptions {
  overlay: HTMLElement;
  onDismiss: () => void;
  onCancel?: () => void;
  onSubmit?: () => void;
  cancelSelector?: string;
  submitSelector?: string;
  initialFocusSelector?: string;
  submitWhenActive?: (active: HTMLElement | null) => boolean;
  /** Adds a Remove button to the dialog footer; the dialog closes before it runs. */
  onRemove?: () => void;
  /** Asked before Cancel, Escape, Back or a swipe close a form with changed values. */
  confirmDiscard?: () => Promise<boolean>;
}

/** Fields where Enter submits the dialog. */
const TEXT_FIELDS =
  'input:not([type="checkbox"], [type="radio"], [type="file"], [type="color"], [type="search"], [data-add-existing])';
/** Everything Tab can reach. A partial list traps focus: an unlisted element wraps to the start. */
const FOCUSABLES =
  'a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), summary, [tabindex]';

interface DialogController<Result> {
  begin(resolve: (value: Result) => void): void;
  setCleanup(cleanup: (() => void) | null): void;
  setOverlay(overlay: HTMLElement | null): void;
  overlay(): HTMLElement | null;
  dismiss(result: Result): void;
}

export function activateModalShell(opts: ModalShellOptions): () => void {
  const { overlay, onDismiss } = opts;
  const releaseHistory = trackOverlay(onDismiss);
  const cleanupGesture = bindSheetGesture(overlay, onDismiss);
  const priorOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const onOverlayClick = (e: MouseEvent): void => {
    if (e.target === overlay) onDismiss();
  };

  const onKeydown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented) return;
    const dialogs = document.querySelectorAll('[aria-modal="true"]');
    const topDialog = dialogs[dialogs.length - 1];
    if (topDialog && !overlay.contains(topDialog)) return;
    if (e.key === 'Escape') {
      if (
        typeof CSS !== 'undefined' &&
        CSS.supports?.('selector(select:open)') &&
        overlay.querySelector('select:open')
      )
        return;
      e.preventDefault();
      onDismiss();
      return;
    }
    if (e.key === 'Enter' && !e.defaultPrevented && opts.onSubmitEnter && opts.submitWhenActive) {
      const active = document.activeElement as HTMLElement | null;
      if (opts.submitWhenActive(active)) {
        e.preventDefault();
        opts.onSubmitEnter();
      }
      return;
    }
    if (e.key !== 'Tab') return;
    const focusables = Array.from(overlay.querySelectorAll<HTMLElement>(FOCUSABLES)).filter(
      (el) => {
        if (el.tabIndex < 0 || el.closest('[hidden], [style*="display: none"]')) return false;
        const closedDetails = el.closest('details:not([open])');
        return !closedDetails || el === closedDetails.querySelector('summary');
      },
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (active === first || !active || !focusables.includes(active)) {
        e.preventDefault();
        last.focus();
      }
      return;
    }
    if (active === last || !active || !focusables.includes(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  overlay.addEventListener('click', onOverlayClick);
  document.addEventListener('keydown', onKeydown);

  return () => {
    releaseHistory();
    cleanupGesture();
    overlay.removeEventListener('click', onOverlayClick);
    document.removeEventListener('keydown', onKeydown);
    document.body.style.overflow = priorOverflow;
  };
}

function formValues(root: HTMLElement): string {
  const fields = root.querySelectorAll<HTMLInputElement>(
    'input:not([type="search"], [type="file"]), select, textarea',
  );
  return JSON.stringify(Array.from(fields, (el) => [inputKey(el), el.checked]));
}

/** Wraps a close handler so it asks first once the user has changed a value. */
function guardDiscard(
  overlay: HTMLElement,
  confirmDiscard: () => Promise<boolean>,
): (close: () => void) => () => void {
  // Taken at the first interaction, so values filled in while opening do not count.
  let before: string | null = null;
  const remember = (): void => {
    before ??= formValues(overlay);
  };
  overlay.addEventListener('pointerdown', remember, true);
  overlay.addEventListener('keydown', remember, true);
  return (close) => () => {
    // While saving, close() itself refuses, so there is nothing to ask about.
    const busy = overlay.getAttribute('aria-busy') === 'true';
    if (busy || before === null || before === formValues(overlay)) return close();
    void confirmDiscard().then((discard) => {
      if (discard && overlay.isConnected) close();
    });
  };
}

function bootstrapDialog(opts: DialogBootstrapOptions): () => void {
  const { overlay, confirmDiscard } = opts;
  const guard = confirmDiscard
    ? guardDiscard(overlay, confirmDiscard)
    : (close: () => void) => close;
  const onDismiss = guard(opts.onDismiss);
  const onCancel = opts.onCancel && guard(opts.onCancel);
  const { onSubmit, cancelSelector, submitSelector, initialFocusSelector } = opts;

  const cancelEl = cancelSelector
    ? (overlay.querySelector(cancelSelector) as HTMLElement | null)
    : null;
  const submitEl = submitSelector
    ? (overlay.querySelector(submitSelector) as HTMLElement | null)
    : null;
  const handleCancel = (): void => {
    onCancel?.();
  };
  const handleSubmit = (): void => {
    onSubmit?.();
  };

  cancelEl?.addEventListener('click', handleCancel);
  submitEl?.addEventListener('click', handleSubmit);
  if (opts.onRemove) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-sm btn-danger dialog-remove';
    remove.textContent = t.misc.remove;
    remove.addEventListener('click', () => {
      (opts.onCancel ?? opts.onDismiss)();
      opts.onRemove!();
    });
    overlay.querySelector('.dialog-actions')?.prepend(remove);
  }

  const cleanupShell = activateModalShell({
    overlay,
    onDismiss,
    onSubmitEnter: onSubmit,
    submitWhenActive:
      opts.submitWhenActive ||
      (onSubmit && submitSelector
        ? (active) => !!active?.matches(`${submitSelector}, ${TEXT_FIELDS}`)
        : undefined),
  });

  const initial = initialFocusSelector
    ? (overlay.querySelector(initialFocusSelector) as HTMLElement | null)
    : null;
  // Touch: don't open the keyboard on open; focus the card so Tab/Escape still work.
  const card = overlay.querySelector<HTMLElement>('.dialog-card');
  if (
    initial?.matches('input, textarea, select') &&
    card &&
    window.matchMedia?.('(pointer: coarse)').matches
  ) {
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
  } else {
    initial?.focus({ preventScroll: true });
  }

  return () => {
    cancelEl?.removeEventListener('click', handleCancel);
    submitEl?.removeEventListener('click', handleSubmit);
    cleanupShell();
  };
}

export function openDialogShell<Result>(
  controller: DialogController<Result>,
  opts: DialogBootstrapOptions,
): HTMLElement {
  document.body.appendChild(opts.overlay);
  controller.setOverlay(opts.overlay);
  controller.setCleanup(bootstrapDialog(opts));
  return opts.overlay;
}

function restoreFocus(target: HTMLElement | null): void {
  if (target && document.body.contains(target)) target.focus({ preventScroll: true });
}

/** Returns lightweight field-access helpers scoped to a dialog overlay element. */
export function makeDialogHelpers(overlay: HTMLElement) {
  const get = (id: string): string =>
    (overlay.querySelector('#' + id) as HTMLInputElement | null)?.value.trim() || '';
  const getChecked = (id: string): boolean =>
    !!(overlay.querySelector('#' + id) as HTMLInputElement | null)?.checked;
  const setErr = (id: string, msg: string): void => {
    const el = overlay.querySelector('#' + id + '-err') as HTMLElement | null;
    const field = overlay.querySelector('#' + id) as HTMLElement | null;
    if (el) el.textContent = msg;
    if (!field) return;
    if (msg) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  };
  return { get, getChecked, setErr };
}

export function createDialogController<Result>(
  defaultResult: Result,
  opts: {
    overlaySelector?: string;
    reset?: () => void;
  } = {},
): DialogController<Result> {
  let activeResolve: ((value: Result) => void) | null = null;
  let activeTrigger: HTMLElement | null = null;
  let activeOverlay: HTMLElement | null = null;
  let activeCleanup: (() => void) | null = null;

  const cleanup = (): void => {
    const overlay =
      activeOverlay ||
      (opts.overlaySelector
        ? (document.querySelector(opts.overlaySelector) as HTMLElement | null)
        : null);
    overlay?.remove();
    activeOverlay = null;
    activeCleanup?.();
    activeCleanup = null;
    opts.reset?.();
    restoreFocus(activeTrigger);
    activeTrigger = null;
  };

  return {
    begin(resolve) {
      this.dismiss(defaultResult);
      activeResolve = resolve;
      activeTrigger = document.activeElement as HTMLElement | null;
    },
    setCleanup(cleanupFn) {
      activeCleanup = cleanupFn;
    },
    setOverlay(overlay) {
      activeOverlay = overlay;
    },
    overlay() {
      return activeOverlay;
    },
    dismiss(result) {
      cleanup();
      const resolve = activeResolve;
      activeResolve = null;
      resolve?.(result);
    },
  };
}

export function focusFirstInvalid(overlay: HTMLElement): void {
  const el = overlay.querySelector('[aria-invalid="true"]') as HTMLElement | null;
  if (!el) return;
  const details = el.closest('details');
  if (details) details.open = true;
  const panel = el.closest<HTMLElement>('[data-panel]');
  if (panel?.hidden)
    overlay.querySelector<HTMLElement>(`[data-dtab="${panel.dataset.panel}"]`)?.click();
  el.focus();
}

export function bindColorInputs(
  overlay: HTMLElement,
  colorInputId: string,
  colorHexInputId: string,
): void {
  const colorSwatch = overlay.querySelector('#' + colorInputId) as HTMLInputElement | null;
  const colorHex = overlay.querySelector('#' + colorHexInputId) as HTMLInputElement | null;
  colorSwatch?.addEventListener('input', () => {
    if (colorHex) colorHex.value = colorSwatch.value;
  });
  colorHex?.addEventListener('input', () => {
    if (/^#[0-9a-fA-F]{6}$/.test(colorHex.value) && colorSwatch) {
      colorSwatch.value = colorHex.value;
    }
  });
}
