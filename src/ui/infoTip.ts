import { closeOnScroll, stackAboveLayer } from './popoverLayer';

type InfoTipVariant = 'warn' | 'alert';

const _VARIANT_ICON: Record<InfoTipVariant, string> = {
  warn: '\u25cf',
  alert: '\u203c',
};

export function infoTip(text: string, variant?: InfoTipVariant): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const variantClass = variant ? ` info-tip--${variant}` : '';
  const icon = variant ? _VARIANT_ICON[variant] : '?';
  return `<span class="info-tip${variantClass}" data-tip="${escaped}" data-tip-variant="${variant ?? ''}" aria-label="${escaped}" tabindex="0">${icon}</span>`;
}

export function attachInfoTips(root: HTMLElement | Document = document): void {
  root.querySelectorAll(TRIGGER_UNBOUND).forEach((el) => {
    (el as HTMLElement).dataset.tipBound = '1';
    if (_boundTips.has(el)) return;
    _boundTips.add(el);
    _keepWithLastWord(el as HTMLElement);
    if ((el as HTMLElement).dataset.tipHover === 'parent' && el.parentElement) {
      _bindParentHover(el.parentElement);
    }

    el.addEventListener('click', (e) => {
      if ((el as HTMLElement).dataset.tipClick === 'navigate') {
        _hidePopover(el as HTMLElement);
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      _togglePopover(el as HTMLElement);
    });

    const ownHover = (el as HTMLElement).dataset.tipHover !== 'parent';
    el.addEventListener('mouseenter', () => {
      if (!ownHover || _isTouchEvent()) return;
      _showPopover(el as HTMLElement, 'hover');
    });
    el.addEventListener('mouseleave', () => {
      if (!ownHover || _isTouchEvent()) return;
      _hidePopover(el as HTMLElement);
    });
    el.addEventListener('focus', () => _showPopover(el as HTMLElement, 'focus'));
    el.addEventListener('blur', () => _hidePopover(el as HTMLElement));
  });
}

function _keepWithLastWord(tip: HTMLElement): void {
  const text = tip.previousSibling;
  const parent = tip.parentElement;
  if (!parent || !(text instanceof Text) || tip.dataset.tipHover === 'parent') return;
  if (/flex|grid/.test(getComputedStyle(parent).display)) return;
  const word = /\S+\s*$/.exec(text.data);
  if (!word) return;
  const group = document.createElement('span');
  group.style.whiteSpace = 'nowrap';
  tip.before(group);
  group.append(text.splitText(word.index), tip);
}

export function hideInfoTip(trigger: HTMLElement): void {
  _hidePopover(trigger);
}

const TRIGGER_UNBOUND = '.info-tip:not([data-tip-bound]), [data-tip-trigger]:not([data-tip-bound])';
const PARENT_HOVER_CHILD = ':scope > [data-tip-hover="parent"][data-tip-bound]';

const _boundTips = new WeakSet<Element>();
const _hoverParents = new WeakSet<Element>();

function _bindParentHover(parent: HTMLElement): void {
  if (_hoverParents.has(parent)) return;
  _hoverParents.add(parent);
  const trigger = () => parent.querySelector<HTMLElement>(PARENT_HOVER_CHILD);
  parent.addEventListener('mouseenter', () => {
    const el = trigger();
    if (el && !_isTouchEvent()) _showPopover(el, 'hover');
  });
  parent.addEventListener('mouseleave', () => {
    const el = trigger() as _TipEl | null;
    if (el && !_isTouchEvent() && el._tipSource === 'hover') _hidePopover(el);
  });
}

interface _TipEl extends HTMLElement {
  _tipPop?: HTMLElement;
  _tipScrollCleanup?: () => void;
  _tipSource?: 'click' | 'hover' | 'focus';
}

let _hasTouch = false;
if (typeof window !== 'undefined') {
  window.addEventListener(
    'touchstart',
    () => {
      _hasTouch = true;
    },
    { once: true, passive: true },
  );
}

function _isTouchEvent(): boolean {
  return _hasTouch;
}

function _showPopover(trigger: HTMLElement, source: 'click' | 'hover' | 'focus'): void {
  const tipEl = trigger as _TipEl;
  if (tipEl._tipPop) {
    if (source === 'click') tipEl._tipSource = 'click';
    return;
  }
  _dismissAll();
  tipEl._tipSource = source;
  const text = trigger.dataset.tip || '';
  const pop = document.createElement('span');
  const variant = trigger.dataset.tipVariant;
  pop.className = variant ? `info-tip-pop info-tip-pop--${variant}` : 'info-tip-pop';
  pop.textContent = text;
  // On body so ancestor transforms can't break position:fixed.
  document.body.appendChild(pop);
  (trigger as _TipEl)._tipPop = pop;
  _positionPopover(trigger, pop);
  stackAboveLayer(trigger, pop);
  tipEl._tipScrollCleanup = closeOnScroll(() => _hidePopover(trigger));
}

function _hidePopover(trigger: HTMLElement): void {
  const tipEl = trigger as _TipEl;
  const pop = tipEl._tipPop;
  if (pop) {
    pop.remove();
    delete tipEl._tipPop;
  }
  delete tipEl._tipSource;
  if (tipEl._tipScrollCleanup) {
    tipEl._tipScrollCleanup();
    delete tipEl._tipScrollCleanup;
  }
}

// Focus fires before click, so only click-opened popovers toggle closed.
function _togglePopover(trigger: HTMLElement): void {
  const tipEl = trigger as _TipEl;
  if (tipEl._tipPop && tipEl._tipSource === 'click') {
    _hidePopover(trigger);
  } else {
    _showPopover(trigger, 'click');
  }
}

function _positionPopover(trigger: HTMLElement, pop: HTMLElement): void {
  const rect = trigger.getBoundingClientRect();
  const left = rect.left + rect.width / 2;

  pop.style.visibility = 'hidden';
  pop.style.left = `${left}px`;
  pop.style.top = `${rect.top - 6}px`;
  pop.style.transform = 'translate(-50%, -100%)';

  requestAnimationFrame(() => {
    const popRect = pop.getBoundingClientRect();
    const fitsAbove = rect.top - 6 - popRect.height >= 4;
    let top: number;
    let transform: string;

    if (fitsAbove) {
      top = rect.top - 6;
      transform = 'translate(-50%, -100%)';
    } else {
      top = rect.bottom + 6;
      transform = 'translate(-50%, 0)';
    }

    pop.style.top = `${top}px`;
    pop.style.transform = transform;

    const reRect = pop.getBoundingClientRect();
    let nextLeft = left;
    if (reRect.left < 4) {
      nextLeft = 4 + popRect.width / 2;
    } else if (reRect.right > window.innerWidth - 4) {
      nextLeft = window.innerWidth - 4 - popRect.width / 2;
    }
    pop.style.left = `${nextLeft}px`;
    pop.style.visibility = '';
  });
}

function _dismissAll(): void {
  document.querySelectorAll('.info-tip-pop').forEach((p) => p.remove());
  document.querySelectorAll<HTMLElement>('[data-tip-bound]').forEach((el) => {
    const tipEl = el as _TipEl;
    delete tipEl._tipPop;
    delete tipEl._tipSource;
    if (tipEl._tipScrollCleanup) {
      tipEl._tipScrollCleanup();
      delete tipEl._tipScrollCleanup;
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', _dismissAll);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') _dismissAll();
  });
}
