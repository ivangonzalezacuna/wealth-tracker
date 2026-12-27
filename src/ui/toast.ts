import { t } from '../i18n';

export type ToastVariant = 'success' | 'error' | 'info';

const TITLES: Record<ToastVariant, string> = {
  success: t.common.done,
  error: t.common.somethingWrong,
  info: '',
};

let host: HTMLElement | null = null;

export function toastHost(): HTMLElement {
  if (host?.isConnected) return host;
  host = document.createElement('section');
  host.className = 'toast-host';
  document.body.appendChild(host);
  return host;
}

export function notify(
  message: string,
  { variant = 'info', source }: { variant?: ToastVariant; source?: string } = {},
): void {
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
  const title = TITLES[variant];
  if (title) {
    const heading = document.createElement('b');
    heading.className = 'toast-title';
    heading.textContent = title;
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
    toast.remove();
  };
  close.addEventListener('click', dismiss);
  toast.append(body, close);
  toastHost().appendChild(toast);
  timer = setTimeout(dismiss, variant === 'error' ? 8000 : 5000);
}
