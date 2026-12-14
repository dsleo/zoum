/** Focus management for stacked fullscreen sheet/popover surfaces. */
interface FocusStackEntry {
  el: HTMLElement;
  returnFocus: HTMLElement | null;
}

export function manageOverlayFocus(surfaces: Array<{ element: HTMLElement; close: () => void }>): () => void {
  const stack: FocusStackEntry[] = [];
  const surfaceByEl = new Map(surfaces.map(s => [s.element, s]));
  const focusable = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], summary, [tabindex="0"]';
  const initialFocusSelector = 'input[type="search"], button:not([disabled]), summary, [tabindex="0"]';
  const visible = (el: HTMLElement) => !el.hidden && el.getClientRects().length > 0;
  const isOpen = (el: HTMLElement) => visible(el) && el.dataset.arActive !== 'true';
  const focusFirstIn = (el: HTMLElement) => {
    const target = [...el.querySelectorAll<HTMLElement>(initialFocusSelector)].find(visible);
    target?.focus({ preventScroll: true });
  };

  const sync = () => {
    const prevTop = stack.at(-1) ?? null;

    // Remove any surfaces that are no longer open without disturbing lower modals' returnFocus.
    const closed: FocusStackEntry[] = [];
    for (let i = stack.length - 1; i >= 0; i--) {
      if (!isOpen(stack[i].el)) {
        const [removed] = stack.splice(i, 1);
        closed.push(removed);
        // If an upper open modal's returnFocus lived inside this closed lower modal, inherit its returnFocus.
        for (let j = i; j < stack.length; j++) {
          const upper = stack[j];
          if (upper.returnFocus && removed.el.contains(upper.returnFocus)) {
            upper.returnFocus = removed.returnFocus;
          }
        }
      }
    }

    // Push newly opened surfaces onto the top of the stack.
    let pushedAny = false;
    for (const s of surfaces) {
      if (isOpen(s.element) && !stack.some(entry => entry.el === s.element)) {
        const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        stack.push({ el: s.element, returnFocus: activeEl });
        pushedAny = true;
      }
    }

    const nextTop = stack.at(-1) ?? null;

    if (pushedAny && nextTop && nextTop !== prevTop) {
      focusFirstIn(nextTop.el);
      return;
    }

    const prevTopClosed = prevTop !== null && !stack.includes(prevTop);
    if (prevTopClosed) {
      if (nextTop) {
        const target = prevTop.returnFocus;
        if (target?.isConnected && visible(target) && nextTop.el.contains(target)) {
          target.focus({ preventScroll: true });
        } else {
          focusFirstIn(nextTop.el);
        }
      } else {
        for (const entry of closed) {
          const target = entry.returnFocus;
          if (target?.isConnected && visible(target)) {
            target.focus({ preventScroll: true });
            break;
          }
        }
      }
    }
  };

  surfaces.forEach(s =>
    new MutationObserver(sync).observe(s.element, {
      attributes: true,
      attributeFilter: ['hidden', 'data-ar-active']
    })
  );

  document.addEventListener('keydown', event => {
    sync();
    const top = stack.at(-1);
    const surface = top ? surfaceByEl.get(top.el) : undefined;
    if (!surface) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      surface.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = [...surface.element.querySelectorAll<HTMLElement>(focusable)].filter(visible);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (idx === -1 || (event.shiftKey && idx === 0) || (!event.shiftKey && idx === items.length - 1)) {
      event.preventDefault();
      (event.shiftKey ? items.at(-1) : items[0])?.focus();
    }
  });

  return sync;
}
