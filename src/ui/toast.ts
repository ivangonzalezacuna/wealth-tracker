import { t } from '../i18n';
import { bindGesture, isPhone, reducedMotion } from './gesture';

export type ToastVariant = 'success' | 'error' | 'info';

const MAX_VISIBLE = 3;

interface Notice {
  message: string;
  variant: ToastVariant;
  source?: string;
}

const waiting: Notice[] = [];
let successesMuted = false;

let host: HTMLElement | null = null;

export function toastHost(): HTMLElement {
  if (host?.isConnected) return host;
  host = document.createElement('section');
  host.className = 'toast-host';
  document.body.appendChild(host);
  waiting.length = 0;
  return host;
}

/** For a batch of writes that reports its own summary. */
export async function muteSuccessToasts<T>(run: () => Promise<T>): Promise<T> {
  successesMuted = true;
  try {
    return await run();
  } finally {
    successesMuted = false;
  }
}

export function notify(
  message: string,
  { variant = 'info', source }: Omit<Partial<Notice>, 'message'> = {},
): void {
  if (successesMuted && variant === 'success') return;
  const shown = Array.from(toastHost().querySelectorAll<HTMLElement>('.toast'));
  const repeat = shown.find(
    (el) =>
      el.dataset.variant === variant && el.querySelector('.toast-text')!.textContent === message,
  );
  repeat?.remove();
  if (!repeat && shown.length >= MAX_VISIBLE) {
    const spare = shown.find((el) => el.dataset.variant !== 'error');
    if (!spare) {
      // Errors are never dropped, they wait for room.
      if (!waiting.some((w) => w.message === message && w.variant === variant))
        waiting.push({ message, variant, source });
      return;
    }
    spare.remove();
  }
  show({ message, variant, source });
}

function show({ message, variant, source }: Notice): void {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.dataset.variant = variant;
  if (source) toast.dataset.source = source;
  toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', variant === 'error' ? 'assertive' : 'polite');
  toast.setAttribute('aria-atomic', 'true');

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;
  const body = document.createElement('span');
  body.className = 'toast-body';
  if (variant === 'error') {
    const heading = document.createElement('b');
    heading.className = 'toast-title';
    heading.textContent = t.common.somethingWrong;
    body.append(heading);
  }
  body.append(text);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-ghost btn-sm toast-close';
  close.setAttribute('aria-label', t.common.closeNotification);
  close.textContent = t.common.close;

  let timer: ReturnType<typeof setTimeout>;
  const dismiss = () => {
    clearTimeout(timer);
    if (!toast.isConnected) return;
    toast.remove();
    const next = waiting.shift();
    if (next) notify(next.message, next);
  };
  const pause = () => clearTimeout(timer);
  const resume = () => {
    pause();
    timer = setTimeout(dismiss, variant === 'error' ? 8000 : 5000);
  };
  close.addEventListener('click', dismiss);
  toast.addEventListener('pointerdown', pause);
  toast.addEventListener('pointerup', resume);
  toast.addEventListener('pointercancel', resume);
  // A mouse released elsewhere never sends pointerup here.
  toast.addEventListener('pointerleave', resume);
  bindSwipe(toast, dismiss);
  toast.append(body, close);
  toastHost().appendChild(toast);
  resume();
}

function bindSwipe(toast: HTMLElement, dismiss: () => void): void {
  const settle = () => {
    toast.style.transition = reducedMotion() ? 'none' : 'transform 180ms, opacity 180ms';
    toast.style.transform = '';
    toast.style.opacity = '';
  };
  bindGesture(toast, {
    axis: 'x',
    start: (e) => isPhone() && !(e.target as HTMLElement).closest('button'),
    move(dx) {
      toast.style.animation = 'none';
      toast.style.transition = 'none';
      toast.style.transform = `translateX(${dx}px)`;
      toast.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / toast.offsetWidth));
    },
    end(dx, _dy, velocity) {
      const far = Math.abs(dx) > toast.offsetWidth * 0.35;
      if (far || (Math.abs(dx) > 40 && Math.abs(velocity) > 0.6)) dismiss();
      else settle();
    },
    cancel: settle,
  });
}
