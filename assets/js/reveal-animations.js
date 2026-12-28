(() => {
  const targets = document.querySelectorAll(
    '.hero-grid > *, .section, .cta, .service, .contact-card'
  );
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver((entries, currentObserver) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      currentObserver.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

  for (const target of targets) {
    target.classList.add('reveal-on-scroll');
    observer.observe(target);
  }
})();
