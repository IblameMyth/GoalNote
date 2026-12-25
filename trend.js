(() => {
  const meteors = host => {
    if (!host) return;
    const box = Object.assign(document.createElement('div'), { className: 'tr-meteors', ariaHidden: 'true' });
    for (let n = 0; n < 14; n++) {
      const m = box.appendChild(document.createElement('i'));
      Object.assign(m.style, { left: (n * 8 + 5) + '%', animationDuration: (3 + n % 5) + 's', animationDelay: (n * 7 % 11) / 2 + 's' });
    }
    host.prepend(box);
  };
  meteors(document.querySelector('.pitch'));
})();
