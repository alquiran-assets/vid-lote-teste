/* Tela Minha marca: logo, abertura, encerramento e cores da marca. */
(function () {
  const POS = [
    { key: 'top-left', label: 'Topo esquerdo', align: 'items-start justify-start' },
    { key: 'top-right', label: 'Topo direito', align: 'items-start justify-end' },
    { key: 'bottom-left', label: 'Base esquerda', align: 'items-end justify-start' },
    { key: 'bottom-right', label: 'Base direita', align: 'items-end justify-end' },
  ];
  const CLIPS = {
    intro: { title: 'Abertura', dot: 'bg-primary', hint: 'Entra antes do vídeo', icon: 'login' },
    outro: { title: 'Encerramento', dot: 'bg-secondary', hint: 'Entra depois do vídeo', icon: 'logout' },
  };
  const COLOR_LABELS = ['Cor principal', 'Cor secundária', 'Cor de apoio'];
  const IMG_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
  const VIDEO_EXT = ['.mp4', '.mov', '.mkv', '.m4v', '.webm', '.avi'];
  const COLOR_CSS = '<style>.ca-color{-webkit-appearance:none;appearance:none;border:none;padding:0;background:transparent;cursor:pointer}.ca-color::-webkit-color-swatch-wrapper{padding:0}.ca-color::-webkit-color-swatch{border:none;border-radius:8px}</style>';
  const SPIN = '<span class="material-symbols-outlined ca-spin text-[18px]">progress_activity</span>';
  const extOf = (n) => (String(n).match(/\.[^.]+$/) || [''])[0].toLowerCase();

  CA.view('marca', {
    menu: 'marca',
    async render(ctx) {
      const [brand, ups] = await Promise.all([CA.api('/api/brand'), CA.api('/api/uploads').catch(() => [])]);
      if (ctx.gone) return;
      const b = {
        logo: !!brand.logo, intro: !!brand.intro, outro: !!brand.outro,
        logo_position: brand.logo_position || 'top-right',
        logo_opacity: Number(brand.logo_opacity ?? 0.85),
        logo_size: Number(brand.logo_size ?? 0.14),
        colors: (brand.colors && brand.colors.length ? brand.colors : ['#7C5CFF', '#FF5CA8', '#FFFFFF']).slice(0, 3),
      };
      while (b.colors.length < 3) b.colors.push('#FFFFFF');
      const ver = { logo: Date.now(), intro: Date.now(), outro: Date.now() };
      let dirty = false, aspect = '9:16';
      const latest = (ups || [])[0];

      ctx.main.innerHTML = `${COLOR_CSS}
      <div id="mk-root" class="px-space-lg py-space-md pb-16">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-space-md mb-space-lg">
          <div class="flex flex-col gap-1 max-w-2xl">
            <div class="flex items-center gap-space-xs">
              <span class="px-2 py-0.5 rounded-full bg-surface-container-high text-primary font-label-xs text-label-xs uppercase tracking-widest">Identidade visual</span>
            </div>
            <h1 class="font-display-lg text-display-lg text-on-surface tracking-tight">Minha marca</h1>
            <p class="font-body-md text-body-md text-on-surface-variant">Sua logo, abertura, encerramento e cores. Entram nos vídeos em que você ligar "Minha marca".</p>
          </div>
          <div class="flex items-center gap-space-sm shrink-0">
            <span data-dirty class="hidden sm:flex items-center gap-1.5 px-space-sm py-1.5 rounded-xl bg-surface-container-low text-on-surface-variant font-label-md text-label-md"></span>
            <button type="button" data-save class="px-space-md py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm flex items-center gap-space-xs shadow-[0_4px_20px_rgba(148,125,255,0.35)] hover:brightness-110 active:scale-95 transition-all"><span class="material-symbols-outlined icon-fill text-[20px]">check_circle</span><span>Salvar marca</span></button>
          </div>
        </div>

        <div class="flex items-center gap-space-sm p-space-md mb-space-lg rounded-xl bg-primary-container/10 text-on-surface-variant">
          <span class="material-symbols-outlined text-primary">info</span>
          <p class="font-body-md text-body-md">Para usar no vídeo, ligue <b class="text-on-surface">"Minha marca"</b> na tela de edição.</p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <div class="lg:col-span-7 flex flex-col gap-space-lg">

            <section class="p-space-lg rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-space-md relative overflow-hidden">
              <div class="absolute -top-16 -right-16 w-36 h-36 rounded-full bg-primary/5 blur-2xl pointer-events-none"></div>
              <div class="flex items-center justify-between gap-space-sm">
                <div class="flex items-center gap-space-sm">
                  <div class="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary"><span class="material-symbols-outlined text-[20px]">branding_watermark</span></div>
                  <div>
                    <h2 class="font-headline-md text-headline-md text-on-surface">Logo</h2>
                    <p class="font-body-sm text-body-sm text-on-surface-variant">PNG com fundo transparente fica melhor</p>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-lg bg-surface-container-highest text-on-surface font-code-sm text-code-sm">PNG, JPG ou WEBP</span>
              </div>
              <div id="mk-logo"></div>
              <input id="mk-logo-file" type="file" class="hidden" accept="${IMG_EXT.join(',')}">

              <div class="flex flex-col gap-space-xs">
                <div class="flex items-center justify-between font-label-md text-label-md">
                  <span class="text-on-surface font-semibold">Posição da logo</span>
                  <span id="mk-pos-label" class="text-primary"></span>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-space-xs p-1.5 rounded-xl bg-surface-container">
                  ${POS.map((p) => `<button type="button" data-pos="${p.key}" class="group py-2.5 px-3 rounded-lg flex flex-col items-center justify-center gap-1 transition-all">
                      <div data-pos-box class="w-5 h-5 rounded-sm flex ${p.align} p-0.5"><span data-pos-dot class="w-1.5 h-1.5 rounded-full"></span></div>
                      <span class="font-label-xs text-label-xs">${p.label}</span>
                    </button>`).join('')}
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                <div class="flex flex-col gap-space-xs p-space-sm rounded-xl bg-surface-container">
                  <div class="flex items-center justify-between">
                    <span class="font-label-md text-label-md text-on-surface font-semibold">Transparência</span>
                    <span id="mk-op-val" class="font-code-sm text-code-sm text-primary px-1.5 py-0.5 rounded bg-surface-container-low"></span>
                  </div>
                  <input id="mk-op" type="range" min="10" max="100" step="1" class="ca-range">
                  <div class="flex items-center justify-between font-label-xs text-label-xs text-on-surface-variant"><span>Bem sutil</span><span>Sólida</span></div>
                </div>
                <div class="flex flex-col gap-space-xs p-space-sm rounded-xl bg-surface-container">
                  <div class="flex items-center justify-between">
                    <span class="font-label-md text-label-md text-on-surface font-semibold">Tamanho</span>
                    <span id="mk-size-val" class="font-code-sm text-code-sm text-primary px-1.5 py-0.5 rounded bg-surface-container-low"></span>
                  </div>
                  <input id="mk-size" type="range" min="6" max="30" step="1" class="ca-range">
                  <div class="flex items-center justify-between font-label-xs text-label-xs text-on-surface-variant"><span>6% da largura</span><span>30%</span></div>
                </div>
              </div>
            </section>

            <section class="p-space-lg rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-space-md">
              <div class="flex items-center justify-between gap-space-sm">
                <div class="flex items-center gap-space-sm">
                  <div class="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-secondary"><span class="material-symbols-outlined text-[20px]">movie_filter</span></div>
                  <div>
                    <h2 class="font-headline-md text-headline-md text-on-surface">Abertura e encerramento</h2>
                    <p class="font-body-sm text-body-sm text-on-surface-variant">Vinhetas curtas coladas no começo e no fim do vídeo</p>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-lg bg-surface-container-highest text-secondary font-code-sm text-code-sm">Até 30s cada</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                <div id="mk-clip-intro"></div>
                <div id="mk-clip-outro"></div>
              </div>
              <input id="mk-clip-file" type="file" class="hidden" accept="${VIDEO_EXT.join(',')},video/*">
            </section>

            <section class="p-space-lg rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-space-md">
              <div class="flex items-center gap-space-sm">
                <div class="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-tertiary"><span class="material-symbols-outlined text-[20px]">palette</span></div>
                <div>
                  <h2 class="font-headline-md text-headline-md text-on-surface">Cores da marca</h2>
                  <p class="font-body-sm text-body-sm text-on-surface-variant">Sua paleta guardada para consulta rápida</p>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
                ${COLOR_LABELS.map((l, i) => `<label class="p-space-sm rounded-xl bg-surface-container flex flex-col gap-space-xs cursor-pointer hover:bg-surface-container-high transition-colors">
                    <span class="font-label-xs text-label-xs text-on-surface-variant">${l}</span>
                    <div class="flex items-center gap-space-sm">
                      <input type="color" data-color="${i}" class="ca-color w-9 h-9 rounded-lg shrink-0 shadow-sm">
                      <span data-color-hex="${i}" class="font-code-sm text-code-sm text-on-surface uppercase"></span>
                    </div>
                  </label>`).join('')}
              </div>
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm pt-space-xs">
                <div class="flex flex-col">
                  <span class="font-label-md text-label-md text-on-surface font-semibold">Fonte e cores da legenda</span>
                  <span class="font-body-sm text-body-sm text-on-surface-variant">Ajuste em Estilo de legenda</span>
                </div>
                <a href="#/legenda" class="px-space-md py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-label-md text-label-md flex items-center gap-1.5 w-fit"><span class="material-symbols-outlined text-[18px]">subtitles</span>Abrir estilo de legenda</a>
              </div>
            </section>
          </div>

          <div class="lg:col-span-5 flex flex-col gap-space-md lg:sticky lg:top-20">
            <div class="p-space-lg rounded-xl bg-surface-container-low shadow-xl flex flex-col items-center gap-space-md">
              <div class="w-full flex items-center justify-between">
                <div class="flex items-center gap-space-xs">
                  <span class="w-2.5 h-2.5 rounded-full bg-tertiary animate-pulse"></span>
                  <span class="font-title-sm text-title-sm text-on-surface">Prévia</span>
                </div>
                <span class="font-label-xs text-label-xs text-outline">${latest ? 'Fundo: seu último vídeo' : 'Sem vídeo enviado ainda'}</span>
              </div>
              <div class="w-full p-1 rounded-xl bg-surface-container flex items-center gap-1">
                <button type="button" data-aspect="9:16" class="flex-1 py-1.5 rounded-lg font-label-md text-label-md flex items-center justify-center gap-1.5 transition-all"><span class="material-symbols-outlined text-[16px]">stay_current_portrait</span>Vertical 9:16</button>
                <button type="button" data-aspect="16:9" class="flex-1 py-1.5 rounded-lg font-label-md text-label-md flex items-center justify-center gap-1.5 transition-all"><span class="material-symbols-outlined text-[16px]">tv</span>Horizontal 16:9</button>
              </div>
              <div id="mk-phone" class="relative w-full bg-surface-container-lowest shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.06)] transition-all duration-300">
                <div id="mk-screen" class="relative w-full h-full overflow-hidden" style="background:linear-gradient(160deg,#2a1f5c 0%,#14121f 45%,#3a0f2c 100%)">
                  ${latest ? `<img alt="" class="absolute inset-0 w-full h-full object-cover" src="/api/uploads/${encodeURIComponent(latest.id)}/thumb" onerror="this.remove()">` : ''}
                  <div class="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/30 pointer-events-none"></div>
                  <div id="mk-wm" class="absolute z-20 transition-all duration-200"></div>
                </div>
              </div>
              <div class="flex items-center gap-space-xs text-on-surface-variant font-body-sm text-body-sm text-center">
                <span class="material-symbols-outlined text-[18px] text-primary">auto_fix_high</span>
                <span>Posição, tamanho e transparência iguais aos do vídeo final</span>
              </div>
            </div>
          </div>
        </div>

        <div class="mt-space-lg p-space-md rounded-xl bg-surface-container-low shadow-lg flex flex-col sm:flex-row items-center justify-between gap-space-md">
          <div class="flex items-center gap-space-sm">
            <div class="w-9 h-9 rounded-xl bg-surface-container-high flex items-center justify-center text-tertiary"><span class="material-symbols-outlined text-[20px]">verified</span></div>
            <div class="flex flex-col">
              <span class="font-title-sm text-title-sm text-on-surface">Para usar no vídeo, ligue "Minha marca" na edição</span>
              <span class="font-body-sm text-body-sm text-on-surface-variant">Logo, abertura e encerramento entram nos próximos vídeos editados com essa opção.</span>
            </div>
          </div>
          <div class="flex items-center gap-space-sm w-full sm:w-auto justify-end">
            <span data-dirty class="flex items-center gap-1.5 text-on-surface-variant font-label-md text-label-md mr-space-xs"></span>
            <button type="button" data-save class="px-space-lg py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm shadow-md hover:brightness-110 active:scale-95 transition-all flex items-center gap-2"><span>Salvar alterações da marca</span></button>
          </div>
        </div>
      </div>`;

      const root = CA.$('#mk-root', ctx.main);
      const $ = (s) => CA.$(s, root);
      const $$ = (s) => CA.$$(s, root);
      const busyUp = {}; // envios em andamento por tipo

      function cls(el, on, onCls, offCls) {
        onCls.split(' ').forEach((c) => c && el.classList.toggle(c, on));
        offCls.split(' ').forEach((c) => c && el.classList.toggle(c, !on));
      }

      // ------------------------------------------------ cartão da logo
      function paintLogoCard(progress) {
        const box = $('#mk-logo');
        if (progress != null) {
          box.innerHTML = `<div class="p-space-md rounded-xl bg-surface-container flex items-center gap-space-md">
              ${SPIN.replace('text-[18px]', 'text-[22px] text-primary')}
              <div class="flex-1"><div class="flex justify-between mb-1.5 font-label-md text-label-md"><span class="text-on-surface">Enviando logo</span><span class="text-primary">${Math.round(progress * 100)}%</span></div>
              <div class="h-1.5 rounded-full bg-surface-container-highest overflow-hidden"><div class="h-full ca-gradient" style="width:${Math.round(progress * 100)}%"></div></div></div>
            </div>`;
          return;
        }
        if (!b.logo) {
          box.innerHTML = `<button type="button" data-logo-pick class="w-full p-space-lg rounded-xl border-2 border-dashed border-outline-variant hover:border-primary bg-surface-container/50 hover:bg-surface-container flex flex-col items-center gap-space-xs transition-colors">
              <span class="material-symbols-outlined text-[32px] text-primary">add_photo_alternate</span>
              <span class="font-title-sm text-title-sm text-on-surface">Enviar logo</span>
              <span class="font-body-sm text-body-sm text-on-surface-variant">PNG recomendado, com fundo transparente</span>
            </button>`;
          return;
        }
        box.innerHTML = `<div class="p-space-sm rounded-xl bg-surface-container flex flex-col sm:flex-row items-center justify-between gap-space-sm">
            <div class="flex items-center gap-space-sm w-full sm:w-auto min-w-0">
              <div class="w-16 h-16 rounded-xl flex items-center justify-center shrink-0 p-2 shadow-inner" style="background:repeating-conic-gradient(#282a2e 0% 25%,#1a1c20 0% 50%) 50%/12px 12px">
                <img alt="Logo" class="max-w-full max-h-full object-contain" src="/api/brand/file/logo?t=${ver.logo}">
              </div>
              <div class="flex flex-col min-w-0">
                <span class="font-title-sm text-title-sm text-on-surface">Logo enviada</span>
                <span class="font-label-xs text-label-xs text-tertiary">Pronta para entrar no vídeo</span>
              </div>
            </div>
            <div class="flex items-center gap-space-xs w-full sm:w-auto justify-end">
              <button type="button" data-logo-pick class="px-space-sm py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-label-md text-label-md flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">file_upload</span>Trocar arquivo</button>
              <button type="button" data-logo-del title="Remover logo" class="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-error flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">delete</span></button>
            </div>
          </div>`;
      }

      // ------------------------------------------------ cartões de abertura e encerramento
      function paintClip(kind, state) {
        const c = CLIPS[kind];
        const box = $('#mk-clip-' + kind);
        let body;
        if (state && state.progress != null) {
          const done = state.progress >= 1;
          body = `<div class="relative rounded-lg h-36 bg-surface-container-lowest flex flex-col items-center justify-center gap-2 px-4 text-center">
              ${SPIN.replace('text-[18px]', 'text-[28px] text-primary')}
              <span class="font-label-md text-label-md text-on-surface">${done ? 'Convertendo o vídeo...' : `Enviando ${Math.round(state.progress * 100)}%`}</span>
              ${done ? '<span class="font-label-xs text-label-xs text-on-surface-variant">Pode levar alguns segundos</span>' : `<div class="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden"><div class="h-full ca-gradient" style="width:${Math.round(state.progress * 100)}%"></div></div>`}
            </div>`;
        } else if (b[kind]) {
          body = `<div class="relative rounded-lg overflow-hidden h-36 bg-black">
              <video class="w-full h-full object-contain" controls preload="metadata" src="/api/brand/file/${kind}?t=${ver[kind]}"></video>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="font-label-xs text-label-xs text-tertiary flex items-center gap-1"><span class="material-symbols-outlined text-[14px]">check_circle</span>Vídeo enviado</span>
              <div class="flex items-center gap-1">
                <button type="button" data-clip-pick="${kind}" class="px-space-sm py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-label-md text-label-md flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">file_upload</span>Trocar</button>
                <button type="button" data-clip-del="${kind}" title="Remover" class="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-error flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">delete</span></button>
              </div>
            </div>`;
        } else {
          body = `<button type="button" data-clip-pick="${kind}" class="w-full h-36 rounded-lg border-2 border-dashed border-outline-variant hover:border-primary bg-surface-container-lowest/60 flex flex-col items-center justify-center gap-1 transition-colors">
              <span class="material-symbols-outlined text-[28px] text-on-surface-variant">video_call</span>
              <span class="font-title-sm text-title-sm text-on-surface">Enviar vídeo</span>
              <span class="font-label-xs text-label-xs text-on-surface-variant">Até 30 segundos</span>
            </button>
            <span class="font-label-xs text-label-xs text-on-surface-variant">Nenhum vídeo enviado</span>`;
        }
        box.innerHTML = `<div class="p-space-md rounded-xl bg-surface-container flex flex-col gap-space-sm h-full">
            <div class="flex items-start justify-between gap-space-xs">
              <div class="flex items-center gap-space-xs"><span class="w-2 h-2 rounded-full ${c.dot}"></span><span class="font-title-sm text-title-sm text-on-surface">${c.title}</span></div>
              <span class="font-label-xs text-label-xs text-on-surface-variant flex items-center gap-1"><span class="material-symbols-outlined text-[14px]">${c.icon}</span>${c.hint}</span>
            </div>
            ${body}
          </div>`;
      }

      // ------------------------------------------------ prévia
      function placeLogo() {
        const screen = $('#mk-screen');
        const W = screen.clientWidth, H = screen.clientHeight;
        if (!W || !H) return;
        const m = Math.round(Math.min(W, H) * 0.04);
        const wm = $('#mk-wm');
        const pos = b.logo_position;
        wm.style.left = pos.endsWith('left') ? `${m}px` : '';
        wm.style.right = pos.endsWith('right') ? `${m}px` : '';
        wm.style.top = pos.startsWith('top') ? `${m}px` : '';
        wm.style.bottom = pos.startsWith('bottom') ? `${m}px` : '';
        wm.style.width = `${Math.round(W * b.logo_size)}px`;
        wm.style.opacity = String(b.logo_opacity);
      }
      function paintPreview() {
        const phone = $('#mk-phone'), screen = $('#mk-screen');
        if (aspect === '9:16') {
          phone.className = 'relative w-full max-w-[300px] aspect-[9/16] rounded-[36px] p-2.5 bg-surface-container-lowest shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.06)] transition-all duration-300';
          screen.className = 'relative w-full h-full overflow-hidden rounded-[28px]';
        } else {
          phone.className = 'relative w-full max-w-[460px] aspect-[16/9] rounded-[20px] p-2 bg-surface-container-lowest shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.06)] transition-all duration-300';
          screen.className = 'relative w-full h-full overflow-hidden rounded-[14px]';
        }
        $$('[data-aspect]').forEach((x) => cls(x, x.dataset.aspect === aspect, 'bg-surface-container-high text-on-surface font-semibold shadow-sm', 'text-on-surface-variant hover:text-on-surface'));
        const wm = $('#mk-wm');
        wm.innerHTML = b.logo
          ? `<img alt="Logo" class="w-full h-auto block" src="/api/brand/file/logo?t=${ver.logo}">`
          : '<div class="w-full aspect-square rounded-md border-2 border-dashed border-white/60 flex items-center justify-center font-label-xs text-label-xs text-white/80">Logo</div>';
        const img = CA.$('img', wm);
        if (img) img.addEventListener('load', placeLogo, { once: true });
        placeLogo();
      }

      function paint() {
        $$('[data-pos]').forEach((x) => {
          const on = x.dataset.pos === b.logo_position;
          cls(x, on, 'bg-surface-container-high text-on-surface shadow-[inset_0_0_0_2px_#cabeff]', 'bg-surface-container-low text-on-surface-variant hover:text-on-surface');
          cls(CA.$('[data-pos-box]', x), on, 'bg-primary/20', 'bg-surface-container-highest');
          cls(CA.$('[data-pos-dot]', x), on, 'bg-primary', 'bg-on-surface-variant');
        });
        $('#mk-pos-label').textContent = (POS.find((p) => p.key === b.logo_position) || POS[1]).label;
        $('#mk-op').value = Math.round(b.logo_opacity * 100);
        $('#mk-op-val').textContent = `${Math.round(b.logo_opacity * 100)}%`;
        $('#mk-size').value = Math.round(b.logo_size * 100);
        $('#mk-size-val').textContent = `${Math.round(b.logo_size * 100)}%`;
        $$('[data-color]').forEach((x) => { x.value = b.colors[x.dataset.color]; });
        $$('[data-color-hex]').forEach((x) => { x.textContent = b.colors[x.dataset.colorHex]; });
        $$('[data-dirty]').forEach((x) => {
          x.innerHTML = dirty
            ? '<span class="w-2 h-2 rounded-full bg-tertiary animate-pulse"></span>Alterações não salvas'
            : '<span class="material-symbols-outlined text-[16px] text-tertiary">cloud_done</span>Tudo salvo';
        });
        placeLogo();
      }
      const change = () => { dirty = true; paint(); };

      // ------------------------------------------------ envios
      async function sendFile(kind, file) {
        const ext = extOf(file.name);
        if (kind === 'logo' && !IMG_EXT.includes(ext)) { CA.toast('Envie a logo em PNG, JPG ou WEBP.', 'error'); return; }
        if (kind !== 'logo' && !VIDEO_EXT.includes(ext)) { CA.toast('Envie um vídeo MP4, MOV, MKV, M4V, WEBM ou AVI.', 'error'); return; }
        busyUp[kind] = true;
        const show = (p) => { if (!ctx.gone) (kind === 'logo' ? paintLogoCard(p) : paintClip(kind, { progress: p })); };
        show(0);
        try {
          const res = await CA.upload(`/api/brand/${kind}?name=${encodeURIComponent(file.name)}`, file, show);
          if (ctx.gone) return;
          if (res) { b.logo = !!res.logo; b.intro = !!res.intro; b.outro = !!res.outro; } else b[kind] = true;
          ver[kind] = Date.now();
          CA.toast(kind === 'logo' ? 'Logo enviada.' : `${CLIPS[kind].title} enviada.`, 'ok');
        } catch (e) {
          CA.toast(e.message, 'error');
        } finally {
          busyUp[kind] = false;
          if (!ctx.gone) {
            if (kind === 'logo') { paintLogoCard(); paintPreview(); } else paintClip(kind);
          }
        }
      }

      async function removeFile(kind, btn) {
        const what = kind === 'logo' ? 'a logo' : (kind === 'intro' ? 'a abertura' : 'o encerramento');
        const yes = await CA.confirm(`Remover ${what}?`, 'O arquivo sai da sua marca. Vídeos já editados não mudam.', { ok: 'Remover', danger: true });
        if (!yes || ctx.gone) return;
        btn.disabled = true;
        btn.innerHTML = SPIN;
        try {
          const res = await CA.api(`/api/brand/${kind}`, { method: 'DELETE' });
          if (ctx.gone) return;
          b.logo = !!res.logo; b.intro = !!res.intro; b.outro = !!res.outro;
          CA.toast('Removido.', 'ok');
        } catch (e) {
          CA.toast(e.message, 'error');
        }
        if (ctx.gone) return;
        if (kind === 'logo') { paintLogoCard(); paintPreview(); } else paintClip(kind);
      }

      let clipKind = null;
      root.addEventListener('click', (e) => {
        const t = e.target.closest('button');
        if (!t) return;
        const d = t.dataset;
        if (d.pos) { b.logo_position = d.pos; change(); }
        else if (d.aspect) { aspect = d.aspect; paintPreview(); }
        else if (d.logoPick != null) { if (!busyUp.logo) $('#mk-logo-file').click(); }
        else if (d.logoDel != null) removeFile('logo', t);
        else if (d.clipPick) { if (!busyUp[d.clipPick]) { clipKind = d.clipPick; $('#mk-clip-file').click(); } }
        else if (d.clipDel) removeFile(d.clipDel, t);
        else if (d.save != null) save();
      });
      $('#mk-logo-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) sendFile('logo', f); });
      $('#mk-clip-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && clipKind) sendFile(clipKind, f); });
      $('#mk-op').addEventListener('input', (e) => { b.logo_opacity = Number(e.target.value) / 100; change(); });
      $('#mk-size').addEventListener('input', (e) => { b.logo_size = Number(e.target.value) / 100; change(); });
      $$('[data-color]').forEach((x) => x.addEventListener('input', () => { b.colors[x.dataset.color] = x.value.toUpperCase(); change(); }));

      async function save() {
        const btns = $$('[data-save]');
        const htmls = btns.map((x) => x.innerHTML);
        btns.forEach((x) => { x.disabled = true; x.innerHTML = `${SPIN}<span>Salvando...</span>`; });
        try {
          const res = await CA.api('/api/brand', { method: 'PUT', body: { logo_position: b.logo_position, logo_opacity: b.logo_opacity, logo_size: b.logo_size, colors: b.colors } });
          if (ctx.gone) return;
          b.logo_position = res.logo_position; b.logo_opacity = Number(res.logo_opacity); b.logo_size = Number(res.logo_size); b.colors = res.colors.slice(0, 3);
          dirty = false;
          paint();
          CA.toast('Marca salva.', 'ok');
        } catch (e) {
          CA.toast(e.message, 'error');
        } finally {
          if (!ctx.gone) btns.forEach((x, i) => { x.disabled = false; x.innerHTML = htmls[i]; });
        }
      }

      const onResize = () => placeLogo();
      window.addEventListener('resize', onResize);
      ctx.onLeave(() => window.removeEventListener('resize', onResize));

      paintLogoCard();
      paintClip('intro');
      paintClip('outro');
      paintPreview();
      paint();
      // o tamanho da tela da prévia muda com a animação de troca de formato
      $('#mk-phone').addEventListener('transitionend', placeLogo);
    },
  });
})();
