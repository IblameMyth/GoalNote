(() => {
  const CARDS = '.daily-budget-pane,.category-manager,.clear-month-panel,.auth-card,.monthly-total-card,.about-feature-card,.about-highlight,.contact-method-card,.welcome-auth-panel,.welcome-account,.panel,.stat-card,.about-values article,.contact-option-card,.duel-card,.about-story';
  const BUTTONS = '.btn,.button,.log-goal-button,.welcome-button,.welcome-auth-button,.welcome-dashboard-button';
  const make = cls => document.body.appendChild(Object.assign(document.createElement('div'), { className: cls, ariaHidden: 'true' }));
  const color = el => getComputedStyle(el).getPropertyValue('--accent').trim() || '#3b82f6';
  const card = make('fx-layer fx-card'), button = make('fx-layer fx-button'), bar = make('fx-bar');

  const place = (layer, el, e) => {
    if (!el) return layer.classList.remove('on');
    const r = el.getBoundingClientRect();
    Object.assign(layer.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(el).borderRadius });
    layer.style.setProperty('--x', e.clientX - r.left + 'px');
    layer.style.setProperty('--y', e.clientY - r.top + 'px');
    layer.style.setProperty('--fx', color(el));
    layer.classList.add('on');
  };
  const hide = () => [card, button].forEach(l => l.classList.remove('on'));

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    place(card, e.target.closest?.(CARDS), e);
    place(button, e.target.closest?.(BUTTONS + ':not(:disabled)'), e);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', hide);
  addEventListener('click', hide, true);

  addEventListener('pointerdown', e => {
    const el = e.target.closest?.('button,.button,.welcome-button');
    if (!el || el.disabled) return;
    const dot = make('fx-ripple');
    Object.assign(dot.style, { left: e.clientX + 'px', top: e.clientY + 'px' });
    dot.style.setProperty('--fx', color(el));
    setTimeout(() => dot.remove(), 600);
  });

  addEventListener('scroll', () => {
    hide();
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--fx', color(document.getElementById('app') || document.body));
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
  }, { passive: true });

  // Round 2
  make('fx-aurora');
  document.querySelectorAll('h1').forEach(h => h.classList.add('fx-title'));
  document.querySelectorAll('.monthly-total-card,.welcome-auth-panel,.welcome-account,.about-highlight,.contact-support-note').forEach(el => {
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.appendChild(Object.assign(document.createElement('span'), { className: 'fx-beam', ariaHidden: 'true' }));
  });
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') place(card, e.target.closest?.(CARDS), e);
  }, { passive: true });
  addEventListener('pointercancel', hide);
})();
