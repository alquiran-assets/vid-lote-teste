/* As cinco telas originais do Stitch, isoladas do tema do Vid Lote.
 * Esta integração é visual. Não dispara processamento nem escreve projetos CapCut.
 */
(function () {
  const screens = [
    ['configurar_computador', 'Configurar computador'],
    ['selecionar_v_deo', 'Selecionar vídeo'],
    ['estilo_das_legendas', 'Estilo das legendas'],
    ['ajustes_da_edi_o', 'Ajustes da edição'],
    ['preparar_e_gerar_projeto', 'Preparar e gerar projeto'],
  ];
  const drafts = new Map();
  const pathMap = ['configurar-computador', 'selecionar-video', 'estilo-legendas', 'ajustes-edicao', 'preparar-gerar'];

  CA.view('capcut', {
    menu: 'capcut',
    async render(ctx) {
      let step = Number(ctx.params[0] || 1);
      if (!Number.isInteger(step) || step < 1 || step > screens.length) step = 1;
      const [folder, title] = screens[step - 1];
      ctx.main.innerHTML = `
        <section aria-label="Plugin CapCut" style="background:#08100b;color:#dce5dc;min-height:calc(100vh - 108px)">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 18px;border-bottom:1px solid #29372e;background:#141c17">
            <div style="display:flex;align-items:center;gap:10px"><span class="material-symbols-outlined" style="color:#43e879">content_cut</span><div><strong style="font-size:15px">Plugin CapCut</strong><p style="font-size:12px;color:#a4b2a7;margin:2px 0 0">Interface do Stitch · ${step}/5 · ${CA.esc(title)}</p></div></div>
            <a href="#/novo" style="font-size:12px;color:#a4b2a7;padding:6px 8px">Voltar ao Vid Lote</a>
          </div>
          <div role="note" style="padding:9px 18px;background:#19211c;color:#bbcbb9;font-size:12px;border-bottom:1px solid #29372e;line-height:18px">Prévia visual: as cinco telas e seus controles vieram do Stitch. Vídeos, hardware e resultados exibidos são exemplos. O processamento e a exportação editável ainda não estão conectados.</div>
          <div id="cp-load" role="status" style="padding:32px;color:#a4b2a7">Carregando ${CA.esc(title.toLowerCase())}…</div>
          <iframe id="cp-frame" title="${CA.esc(title)} — Plugin CapCut" style="display:none;width:100%;height:calc(100vh - 190px);min-height:420px;border:0;background:#08100b" sandbox="allow-scripts allow-same-origin"></iframe>
        </section>`;

      const frame = ctx.main.querySelector('#cp-frame');
      let destroyed = false;
      const onMessage = (event) => {
        if (ctx.gone || event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === 'vidlote-capcut-navigate') {
          const next = Number(event.data.step);
          if (Number.isInteger(next) && next >= 1 && next <= screens.length) CA.go(`#/capcut/${next}`);
        }
        if (event.data?.type === 'vidlote-capcut-notice') {
          CA.toast('Esta ação ainda precisa ser conectada ao backend do Plugin CapCut. Nenhum projeto foi gerado.');
        }
      };
      window.addEventListener('message', onMessage);
      ctx.onLeave(() => {
        destroyed = true;
        window.removeEventListener('message', onMessage);
        try {
          const fields = frame.contentDocument?.querySelectorAll('input:not([type=file]),select,textarea');
          if (fields?.length) drafts.set(step, Array.from(fields, el => ({value: el.value, checked: el.checked})));
        } catch (_) { /* iframe ainda não carregou */ }
      });

      const response = await fetch(`/static/capcut-reference/${folder}/code.html`);
      if (!response.ok) throw new Error('A tela do Stitch não foi encontrada.');
      const html = await response.text();
      if (ctx.gone) return;
      const doc = new DOMParser().parseFromString(html, 'text/html');

      // Mantém apenas a configuração de cores do Stitch. Scripts demonstrativos
      // de progresso/sucesso não podem fingir que o backend realizou uma edição.
      doc.querySelectorAll('script').forEach(script => {
        if (script.id !== 'tailwind-config') script.remove();
      });
      doc.querySelectorAll('*').forEach(el => {
        for (const attr of Array.from(el.attributes)) {
          if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
        }
      });
      doc.querySelectorAll('link[rel=stylesheet]').forEach(link => link.remove());
      const base = doc.createElement('base');
      base.href = location.origin + '/';
      doc.head.prepend(base);
      for (const href of ['/static/fonts/inter.css', '/static/fonts/icons.css']) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet'; link.href = href;
        doc.head.appendChild(link);
      }
      const tw = doc.createElement('script');
      tw.src = '/static/vendor/tailwind.js';
      const config = doc.querySelector('#tailwind-config');
      if (config) config.before(tw); else doc.head.appendChild(tw);
      // Remove a moldura de janela fictícia; a navegação geral é a do Vid Lote.
      doc.querySelector('body > header')?.remove();
      const style = doc.createElement('style');
      style.textContent = `html{scrollbar-gutter:stable}body{min-width:880px}body>aside{top:0!important;width:232px!important}body>aside+div{padding-left:232px!important}body>aside+div>main{padding-top:18px!important}body>aside>div:last-child{display:none!important}footer{min-width:880px}.material-symbols-outlined{font-family:'Material Symbols Outlined';font-weight:normal;font-style:normal;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;word-wrap:normal;direction:ltr;font-feature-settings:'liga';-webkit-font-feature-settings:'liga'}[data-cp-current]{background:#23372a!important;border:1px solid #43e879!important;color:#eef4ef!important}*:focus-visible{outline:2px solid #43e879;outline-offset:2px}button:disabled{cursor:not-allowed}`;
      doc.head.appendChild(style);
      pathMap.forEach((path, i) => doc.querySelectorAll(`aside a[data-path="${path}"]`).forEach(a => {
        a.href = `#/capcut/${i + 1}`;
        a.dataset.cpStep = String(i + 1);
        if (i + 1 === step) { a.setAttribute('aria-current', 'step'); a.setAttribute('data-cp-current', ''); }
      }));
      // Disponibiliza as telas mesmo que um botão de exemplo esteja desabilitado.
      const stepLabel = doc.querySelector('body > footer');
      if (stepLabel) {
        stepLabel.innerHTML = `<button data-cp-step="${Math.max(1, step - 1)}" ${step === 1 ? 'disabled' : ''} style="padding:8px 16px;border:1px solid #3c4a3d;border-radius:4px;color:#dce5dc;background:#151d18;opacity:${step === 1 ? '.4' : '1'}">← Voltar</button><span style="font-size:12px;color:#a4b2a7">Etapa ${step} de 5 · Prévia visual</span><button data-cp-step="${step === 5 ? 1 : step + 1}" style="padding:8px 16px;border-radius:4px;background:#43e879;color:#08100b;font-weight:600">${step === 5 ? 'Voltar à configuração' : 'Próxima etapa →'}</button>`;
      }
      doc.body.dataset.cpStep = String(step);
      const bridge = doc.createElement('script');
      bridge.src = '/static/js/capcut-preview.js';
      doc.body.appendChild(bridge);
      frame.addEventListener('load', () => {
        if (destroyed || ctx.gone) return;
        ctx.main.querySelector('#cp-load').remove();
        frame.style.display = 'block';
        const saved = drafts.get(step);
        if (saved) frame.contentDocument.querySelectorAll('input:not([type=file]),select,textarea').forEach((el, i) => {
          if (saved[i]) { el.value = saved[i].value; el.checked = saved[i].checked; }
        });
      }, {once: true});
      frame.srcdoc = '<!doctype html>\n' + doc.documentElement.outerHTML;
    },
  });
})();
