const hints = new WeakMap<HTMLElement, () => void>();

export function attachScrollHint(el: HTMLElement): () => void {
  const existing = hints.get(el);
  if (existing) {
    existing();
    return existing;
  }
  const update = (): void => {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('can-scroll-left', max > 1 && el.scrollLeft > 1);
    el.classList.toggle('can-scroll-right', max > 1 && max - el.scrollLeft > 1);
  };
  el.addEventListener('scroll', update, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(update).observe(el);
  else window.addEventListener('resize', update);
  new MutationObserver(update).observe(el, { childList: true, subtree: true, characterData: true });
  hints.set(el, update);
  update();
  return update;
}
