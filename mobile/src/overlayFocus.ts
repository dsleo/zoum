/** Focus management for the existing fullscreen sheet/popover surfaces. */
export function manageOverlayFocus(surfaces: Array<{ element: HTMLElement; close: () => void }>): void {
  const saved = new Map<HTMLElement, HTMLElement | null>();
  const focusable = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], summary, [tabindex="0"]';
  const visible = (el: HTMLElement) => !el.hidden && el.getClientRects().length > 0;
  let current: HTMLElement | null = null;
  const sync = () => {
    const active = [...surfaces].reverse().find(s => visible(s.element) && s.element.dataset.arActive !== 'true')?.element ?? null;
    if (active === current) return;
    if (current) {
      const target = saved.get(current);
      if (target?.isConnected && visible(target)) target.focus({ preventScroll: true });
      saved.delete(current);
    }
    current = active;
    if (active) {
      saved.set(active, document.activeElement instanceof HTMLElement ? document.activeElement : null);
      const target = [...active.querySelectorAll<HTMLElement>('input[type="search"], button, summary, [tabindex="0"]')].find(visible);
      target?.focus({ preventScroll: true });
    }
  };
  surfaces.forEach(s => new MutationObserver(sync).observe(s.element, { attributes: true, attributeFilter: ['hidden', 'data-ar-active'] }));
  document.addEventListener('keydown', event => {
    const surface = [...surfaces].reverse().find(s => visible(s.element) && s.element.dataset.arActive !== 'true');
    if (!surface) return;
    if (event.key === 'Escape') { event.preventDefault(); surface.close(); return; }
    if (event.key !== 'Tab') return;
    const items = [...surface.element.querySelectorAll<HTMLElement>(focusable)].filter(visible);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (idx === -1 || event.shiftKey && idx === 0 || !event.shiftKey && idx === items.length - 1) {
      event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0])?.focus();
    }
  });
}
