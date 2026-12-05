/* Navegação da referência Stitch. Nenhuma simulação de exportação ou escrita. */
(function () {
  const step = Number(document.body.dataset.cpStep);
  const hostOrigin = new URL(document.baseURI).origin;
  const send = (type, extra = {}) => window.parent.postMessage({type, ...extra}, hostOrigin);
  const normal = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  document.addEventListener('click', event => {
    const el = event.target.closest('button,a,[role=button]');
    if (!el || el.disabled) return;
    const to = el.closest('[data-cp-step]');
    const text = normal(el.textContent || '');
    const stateTab = /^tab-btn-([123])$/.exec(el.id);
    if (stateTab) {
      event.preventDefault();
      document.querySelectorAll('[id^="state-panel-"]').forEach(panel => {
        const visible = panel.id === `state-panel-${stateTab[1]}`;
        panel.classList.toggle('hidden', !visible);
        panel.style.display = visible ? '' : 'none';
      });
      document.querySelectorAll('[id^="tab-btn-"]').forEach(tab => {
        tab.style.color = tab === el ? '#8874e4' : '#c3c6d1';
        tab.setAttribute('aria-pressed', String(tab === el));
      });
      return;
    }
    if (to) {
      event.preventDefault();
      send('vidlote-capcut-navigate', {step: Number(to.dataset.cpStep)});
      return;
    }
    if (/voltar|anterior/.test(text) && step > 1) {
      event.preventDefault();
      send('vidlote-capcut-navigate', {step: step - 1});
    } else if (/continuar|proxim|preparar projeto|preparar e gerar/.test(text) && step < 5) {
      event.preventDefault();
      send('vidlote-capcut-navigate', {step: step + 1});
    } else if (el.matches('a') && el.getAttribute('href') === '#') {
      event.preventDefault();
    } else if (!el.matches('a') && !el.closest('label')) {
      send('vidlote-capcut-notice');
    }
  });
})();
