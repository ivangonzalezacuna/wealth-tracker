const TOGGLES = '.nav[role="tablist"], .range-toggle:is(.subnav, .segmented)';
const VARS = ['--tab-x', '--tab-y', '--tab-w', '--tab-h'];

/** Slides one highlight per tablist or segmented toggle instead of swapping button backgrounds. */
export function initTabIndicators(root: HTMLElement = document.body): void {
  let frame = 0;
  const observed = new WeakSet<Element>();
  const resize = new ResizeObserver(() => schedule());
  // Some views rebuild their toggle on a pick; the new one slides on from the old position.
  const lastPlaced = new Map<string, string[]>();
  const lastActive = new WeakMap<Element, Element>();

  function schedule(): void {
    if (!frame) frame = requestAnimationFrame(syncAll);
  }
  function place(list: HTMLElement, values: string[]): void {
    VARS.forEach((name, i) => list.style.setProperty(name, values[i]));
  }
  function sync(list: HTMLElement): void {
    const isNew = !observed.has(list);
    if (isNew) {
      observed.add(list);
      resize.observe(list);
    }
    const active = list.querySelector<HTMLElement>(':scope > .active');
    if (!active || list.getClientRects().length === 0) {
      list.classList.remove('tab-indicator', 'tab-indicator-animate');
      return;
    }
    const first = !list.classList.contains('tab-indicator');
    list.classList.add('tab-indicator'); // positions the list, so the offsets are relative to it
    const key = list.id || list.getAttribute('aria-label') || '';
    const next = [active.offsetLeft, active.offsetTop, active.offsetWidth, active.offsetHeight].map(
      (px) => `${px}px`,
    );
    const previous = isNew ? lastPlaced.get(key) : undefined;
    if (previous) {
      place(list, previous);
      void getComputedStyle(list, '::before').transform; // commit the start position
      list.classList.add('tab-indicator-animate');
    }
    // Only a new pick slides. When labels or counts resize the same tab, it follows at once.
    const resized =
      lastActive.get(list) === active &&
      next.some((value, i) => list.style.getPropertyValue(VARS[i]) !== value);
    const animated = resized && list.classList.contains('tab-indicator-animate');
    if (animated) list.classList.remove('tab-indicator-animate');
    place(list, next);
    if (animated) {
      void getComputedStyle(list, '::before').transform;
      list.classList.add('tab-indicator-animate');
    }
    lastActive.set(list, active);
    if (key) lastPlaced.set(key, next);
    if (first && !previous) {
      // Enable the transition after the first placement has painted.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (list.classList.contains('tab-indicator')) list.classList.add('tab-indicator-animate');
        }),
      );
    }
  }
  function syncAll(): void {
    frame = 0;
    root.querySelectorAll<HTMLElement>(TOGGLES).forEach(sync);
  }

  new MutationObserver((records) => {
    const relevant = records.some(
      (record) =>
        (record.target instanceof Element && !!record.target.closest(TOGGLES)) ||
        [...record.addedNodes].some(
          (node) =>
            node instanceof Element && (node.matches(TOGGLES) || !!node.querySelector(TOGGLES)),
        ),
    );
    if (relevant) schedule();
  }).observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'hidden'],
  });
  window.addEventListener('resize', schedule, { passive: true });
  void document.fonts?.ready.then(schedule);
  schedule();
}
