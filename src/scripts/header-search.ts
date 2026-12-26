const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileHeader = window.matchMedia('(max-width: 48rem)');

for (const disclosure of document.querySelectorAll<HTMLDetailsElement>('[data-header-search]')) {
  const input = disclosure.querySelector<HTMLInputElement>('input[type="search"]');
  const summary = disclosure.querySelector<HTMLElement>('summary');
  const header = disclosure.closest<HTMLElement>('.site-header__inner--search');
  let heightAnimation: Animation | undefined;

  const setOpen = async (open: boolean): Promise<void> => {
    const previousFocus = document.activeElement;
    const startHeight = header?.getBoundingClientRect().height;

    heightAnimation?.cancel();
    heightAnimation = undefined;
    disclosure.open = open;

    if (
      header?.animate &&
      startHeight !== undefined &&
      mobileHeader.matches &&
      !reduceMotion.matches
    ) {
      const endHeight = header.getBoundingClientRect().height;

      if (Math.abs(endHeight - startHeight) > 1) {
        // Keep clipping on the animation itself so even a cancelled reveal cleans up.
        const animation = header.animate(
          [
            { height: `${startHeight}px`, overflow: 'clip' },
            { height: `${endHeight}px`, overflow: 'clip' },
          ],
          { duration: 180, easing: 'ease-out', fill: 'backwards' },
        );
        heightAnimation = animation;
        await animation.finished.catch(() => undefined);
        if (heightAnimation !== animation) return;
        heightAnimation = undefined;
      }
    }

    if (disclosure.open && mobileHeader.matches && document.activeElement === previousFocus) {
      input?.focus();
    }
  };

  summary?.addEventListener('click', (event) => {
    event.preventDefault();
    void setOpen(!disclosure.open);
  });

  disclosure.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || !disclosure.open) return;
    event.preventDefault();
    void setOpen(false);
    summary?.focus();
  });
}
