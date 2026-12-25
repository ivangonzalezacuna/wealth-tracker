import { revealSnapshot, showTransactions } from './log';

function press(selector: string): void {
  document.querySelector<HTMLElement>(selector)?.click();
}

function goToLog(view: 'transactions' | 'snapshots'): void {
  press('.nav button[data-section="log"]');
  press(`#log-tab-${view}`);
}

export function revealElement(el: HTMLElement | null): void {
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  el.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  el.classList.remove('drill-flash');
  void el.offsetWidth;
  el.classList.add('drill-flash');
  el.addEventListener('animationend', () => el.classList.remove('drill-flash'), { once: true });
}

export function drillToSnapshot(month: string): void {
  goToLog('snapshots');
  revealElement(revealSnapshot(month));
}

export function drillToTransactions(month: string, type = ''): void {
  goToLog('transactions');
  revealElement(showTransactions({ search: month, type }));
}
