/**
 * Holds a list's or chart's opening animation until it's scrolled to; otherwise it plays below the fold where nobody
 * sees it (Matt 2026-12-31). Use as a ref. Without IntersectionObserver it simply plays right away.
 */
export const onScreen = (el: HTMLElement | null) => {
  if (!el || typeof IntersectionObserver === 'undefined') return;
  el.setAttribute('data-wait', '');
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    el.removeAttribute('data-wait');
    io.disconnect();
  }, { rootMargin: '0px 0px -8% 0px' });
  io.observe(el);
};
