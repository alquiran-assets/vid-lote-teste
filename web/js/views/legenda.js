/* Tela Estilo de legenda: personaliza o estilo global da legenda automática. */
(function () {
  const WORDS = ['Esse', 'é', 'o', 'jeito', 'mais', 'rápido', 'de', 'editar', 'seus', 'vídeos'];
  const TEXT_SWATCHES = ['#FFFFFF', '#E2E2E8', '#7BD0FF', '#4ADE80'];
  const HI_SWATCHES = ['#FFE600', '#FF5CA8', '#4ADE80', '#FB923C', '#B49CFF'];
  const POSITIONS = [
    { key: 'top', icon: 'vertical_align_top', label: 'Topo' },
    { key: 'middle', icon: 'vertical_align_center', label: 'Meio' },
    { key: 'bottom', icon: 'vertical_align_bottom', label: 'Baixo (recomendado)' },
    { key: 'custom', icon: 'open_with', label: 'Livre (arrastada)' },
  ];
  const ANIMS = [
    { key: 'pop', icon: 'open_in_full', label: 'Pop', desc: 'Entra com impacto' },
    { key: 'fade', icon: 'blur_on', label: 'Suave', desc: 'Aparece aos poucos' },
    { key: 'none', icon: 'block', label: 'Nenhuma', desc: 'Corte seco' },
  ];
  const ON = 'bg-primary-container text-on-primary-container font-semibold shadow-sm';
  const OFF = 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high';
  const COLOR_CSS = '<style>.ca-color{-webkit-appearance:none;appearance:none;border:none;padding:0;background:transparent;cursor:pointer}.ca-color::-webkit-color-swatch-wrapper{padding:0}.ca-color::-webkit-color-swatch{border:none;border-radius:8px}</style>';

  const wplHint = (n) => (n === 1 ? 'Uma palavra por vez, ritmo bem rápido.' : n <= 3 ? 'Dinâmico, bom para Shorts e Reels.' : 'Frases mais longas, estilo tradicional.');

  function swatches(list, attr) {
    return list.map((c) => `<button type="button" data-${attr}="${c}" title="${c}" class="w-7 h-7 rounded-full hover:scale-110 transition-transform border border-outline-variant" style="background:${c}"></button>`).join('');
  }

  CA.view('legenda', {
    menu: 'legenda',
    async render(ctx) {
      const [data, ups] = await Promise.all([
        CA.api('/api/caption-style'),
        CA.api('/api/uploads').catch(() => []),
      ]);
      if (ctx.gone) return;
      const base = data.base_styles || [];
      const fonts = data.fonts || [];
      let st = { ...data.style };
      let dirty = false;
      const latest = (ups || [])[0];
      const back = ctx.query.back ? '#/' + ctx.query.back.replace(/^#?\/?/, '') : null;

      const bg = latest
        ? `<img alt="" class="absolute inset-0 w-full h-full object-cover" src="/api/uploads/${encodeURIComponent(latest.id)}/thumb" onerror="this.remove()">`
        : '';

      ctx.main.innerHTML = `${COLOR_CSS}
      <div id="lg-root" class="px-space-lg py-space-md pb-16">
        <div class="flex flex-wrap items-center justify-between gap-space-md mb-space-lg">
          <div class="flex flex-col gap-space-xs">
            <div class="flex items-center gap-space-xs font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">
              <a href="#/predefinicoes" class="hover:text-on-surface">Predefinições</a>
              <span class="material-symbols-outlined text-[14px]">chevron_right</span>
              <span class="text-primary">Estilo de legenda</span>
            </div>
            <h1 class="font-display-lg text-display-lg text-on-surface tracking-tight">Estilo de legenda</h1>
            <p class="font-body-md text-body-md text-on-surface-variant">Vale para todos os vídeos que saírem com legenda automática.</p>
          </div>
          <div class="flex items-center gap-space-sm flex-wrap">
            ${back ? `<a href="${CA.esc(back)}" class="px-space-md py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-title-sm text-title-sm flex items-center gap-1.5"><span class="material-symbols-outlined text-[18px]">arrow_back</span>Voltar</a>` : ''}
            <div id="lg-bases" class="flex items-center gap-space-xs bg-surface-container-low p-1 rounded-xl shadow-inner">
              ${base.map((b, i) => `<button type="button" data-base="${i}" class="px-space-md py-1.5 rounded-lg font-label-md text-label-md transition-all flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px] hidden">magic_button</span><span>${CA.esc(b.name)}</span></button>`).join('')}
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <section class="lg:col-span-5 flex flex-col gap-space-md bg-surface-container-low rounded-xl p-space-md shadow-lg lg:sticky lg:top-20">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-space-sm">
                <span class="font-headline-md text-headline-md text-on-surface">Prévia ao vivo</span>
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary/15 text-tertiary font-label-xs text-label-xs"><span class="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse"></span>Tempo real</span>
              </div>
              <span class="font-label-xs text-label-xs text-outline">${latest ? 'Fundo: seu último vídeo' : 'Formato 9:16'}</span>
            </div>
            <div id="lg-box" class="relative w-full max-w-[300px] aspect-[9/16] mx-auto rounded-xl overflow-hidden shadow-2xl" style="background:linear-gradient(160deg,#2a1f5c 0%,#14121f 45%,#3a0f2c 100%)">
              <div id="lg-bg" class="absolute inset-0 transition-all duration-300">${bg}</div>
              <div class="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/40 pointer-events-none"></div>
              <div class="absolute inset-x-4 top-10 bottom-24 border border-dashed border-white/20 pointer-events-none rounded-lg p-2 flex flex-col justify-between">
                <span class="font-label-xs text-label-xs text-white/50 self-start">Área segura Reels e Shorts</span>
              </div>
              <button type="button" id="lg-contrast" title="Alternar fundo claro ou escuro" class="absolute top-3 right-3 z-20 p-1 rounded-md bg-black/40 hover:bg-black/70 backdrop-blur-md text-white/90 flex"><span class="material-symbols-outlined text-[16px]">contrast</span></button>
              <div id="lg-cap" class="absolute inset-x-0 z-10 px-4 text-center select-none flex justify-center"></div>
            </div>
            <div class="grid grid-cols-3 gap-space-sm">
              <div class="bg-surface-container rounded-lg p-2.5 flex flex-col min-w-0"><span class="font-label-xs text-label-xs text-on-surface-variant">Fonte</span><span id="i-font" class="font-title-sm text-title-sm text-on-surface truncate"></span></div>
              <div class="bg-surface-container rounded-lg p-2.5 flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Tamanho</span><span id="i-size" class="font-title-sm text-title-sm text-primary"></span></div>
              <div class="bg-surface-container rounded-lg p-2.5 flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Palavras por vez</span><span id="i-wpl" class="font-title-sm text-title-sm text-on-surface"></span></div>
            </div>
          </section>

          <div class="lg:col-span-7 flex flex-col gap-space-md">
            <div>
              <div class="flex items-center justify-between bg-surface-container-low px-space-md rounded-t-xl border-b border-surface-container-highest">
                <div class="flex gap-space-md">
                  <button type="button" data-tab="sec-tipo" class="py-space-md font-title-sm text-title-sm flex items-center gap-1.5 border-b-2 transition-colors"><span class="material-symbols-outlined text-[18px]">title</span>Fonte e cores</button>
                  <button type="button" data-tab="sec-pos" class="py-space-md font-title-sm text-title-sm flex items-center gap-1.5 border-b-2 transition-colors"><span class="material-symbols-outlined text-[18px]">vertical_align_center</span>Posição</button>
                  <button type="button" data-tab="sec-anim" class="py-space-md font-title-sm text-title-sm flex items-center gap-1.5 border-b-2 transition-colors"><span class="material-symbols-outlined text-[18px]">motion_photos_on</span>Animação e quebra</button>
                </div>
              </div>
              <div class="bg-surface-container-low rounded-b-xl p-space-lg flex flex-col gap-space-lg shadow-md">

                <div id="sec-tipo" class="flex flex-col gap-space-sm scroll-mt-24">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <label class="font-title-sm text-title-sm text-on-surface flex items-center gap-2"><span class="material-symbols-outlined text-primary text-[18px]">font_download</span>Fonte <span class="font-label-xs text-label-xs text-on-surface-variant">${fonts.length} instaladas no seu PC</span></label>
                    <label class="relative"><span class="material-symbols-outlined text-[17px] text-outline absolute left-2 top-1/2 -translate-y-1/2">search</span>
                      <input id="f-busca" type="search" placeholder="Buscar fonte" class="h-8 w-56 pl-8 pr-2 rounded bg-surface-container-lowest border border-surface-container-highest focus:border-[#8874e4] focus:ring-0 text-[12px] text-white placeholder:text-outline"></label>
                  </div>
                  <div id="f-lista" class="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-space-xs max-h-[300px] overflow-y-auto pr-1">
                    ${fonts.map((f) => `<button type="button" data-font="${CA.esc(f)}" class="flex flex-col items-start p-2.5 rounded-xl transition-all text-left shadow-sm border-2 min-w-0"><span class="font-label-xs text-label-xs truncate w-full">${CA.esc(f)}</span><span class="text-[17px] leading-tight text-on-surface mt-1 truncate w-full" style="font-family:'${CA.esc(f)}',sans-serif">LEGENDA</span></button>`).join('')}
                  </div>
                </div>

                <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                  <div class="flex items-center justify-between">
                    <span class="font-label-md text-label-md text-on-surface">Tamanho da letra</span>
                    <div class="flex items-center gap-2">
                      <button type="button" data-step="-2" class="w-7 h-7 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center"><span class="material-symbols-outlined text-[16px]">remove</span></button>
                      <span id="v-size" class="font-code-sm text-code-sm text-primary min-w-[56px] text-center bg-surface-container-lowest px-2 py-1 rounded-md"></span>
                      <button type="button" data-step="2" class="w-7 h-7 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center"><span class="material-symbols-outlined text-[16px]">add</span></button>
                    </div>
                  </div>
                  <input id="r-size" type="range" min="24" max="700" step="1" class="ca-range">
                  <div class="flex justify-between font-label-xs text-label-xs text-on-surface-variant"><span>Pequena</span><span>Padrão (78)</span><span>Gigante (700)</span></div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                    <div class="flex items-center justify-between">
                      <span class="font-label-md text-label-md text-on-surface">Cor do texto</span>
                      <span id="h-text" class="font-code-sm text-code-sm text-on-surface-variant bg-surface-container-lowest px-2 py-0.5 rounded uppercase"></span>
                    </div>
                    <div class="flex items-center gap-space-sm pt-1">
                      <input id="c-text" type="color" title="Escolher outra cor" class="ca-color w-9 h-9 rounded-lg ring-2 ring-primary ring-offset-2 ring-offset-surface-container">
                      <div class="flex items-center gap-2">${swatches(TEXT_SWATCHES, 'swtext')}</div>
                    </div>
                  </div>
                  <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                    <div class="flex items-center justify-between">
                      <span class="font-label-md text-label-md text-on-surface flex items-center gap-1.5"><span id="dot-hi" class="w-2 h-2 rounded-full"></span>Destaque da palavra falada</span>
                      <span id="h-hi" class="font-code-sm text-code-sm bg-surface-container-lowest px-2 py-0.5 rounded uppercase"></span>
                    </div>
                    <div class="flex items-center gap-space-sm pt-1 flex-wrap">
                      <button type="button" data-nohi="1" title="Sem destaque: todas as palavras na cor do texto" class="h-7 px-2 rounded-full border border-outline-variant text-[11px] font-semibold flex items-center gap-1"><span class="material-symbols-outlined text-[15px]">format_color_reset</span>Sem destaque</button>
                      <div class="flex items-center gap-2">${swatches(HI_SWATCHES, 'swhi')}</div>
                    </div>
                    <label class="flex items-center gap-2 pt-1 cursor-pointer">
                      <span class="relative w-9 h-9 rounded-lg overflow-hidden ring-1 ring-outline-variant shrink-0"><input id="c-hi" type="color" title="Escolher qualquer cor" class="ca-color absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)] cursor-pointer"></span>
                      <span class="flex flex-col"><span class="font-label-md text-label-md text-on-surface flex items-center gap-1"><span class="material-symbols-outlined text-[16px] text-primary">palette</span>Escolher qualquer cor</span><span class="font-label-xs text-label-xs text-on-surface-variant">Clique no quadrado para abrir o seletor</span></span>
                      <input id="x-hi" type="text" maxlength="7" spellcheck="false" placeholder="#FFE600" class="ml-auto w-24 h-8 px-2 rounded bg-surface-container-lowest border border-surface-container-highest focus:border-[#8874e4] focus:ring-0 text-[12px] font-code-sm text-white uppercase">
                    </label>
                  </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                    <div class="flex items-center justify-between">
                      <span class="font-label-md text-label-md text-on-surface">Contorno</span>
                      <span id="v-outline" class="font-code-sm text-code-sm text-on-surface-variant"></span>
                    </div>
                    <input id="r-outline" type="range" min="0" max="10" step="1" class="ca-range">
                    <div class="flex items-center justify-between pt-1">
                      <span class="font-label-md text-label-md text-on-surface-variant">Cor do contorno</span>
                      <div class="flex items-center gap-2">
                        <span id="h-outline" class="font-code-sm text-code-sm text-on-surface uppercase"></span>
                        <input id="c-outline" type="color" title="Cor do contorno" class="ca-color w-7 h-7 rounded-full border border-outline-variant">
                      </div>
                    </div>
                  </div>
                  <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                    <div class="flex items-center justify-between">
                      <span class="font-label-md text-label-md text-on-surface">Sombra</span>
                      <span id="v-shadow" class="font-code-sm text-code-sm text-primary"></span>
                    </div>
                    <input id="r-shadow" type="range" min="0" max="6" step="1" class="ca-range">
                    <div class="flex justify-between font-label-xs text-label-xs text-on-surface-variant"><span>Sem sombra</span><span>Forte</span></div>
                  </div>
                </div>

                <div id="sec-pos" class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm scroll-mt-24">
                  <div class="flex items-center justify-between flex-wrap gap-2">
                    <span class="font-label-md text-label-md text-on-surface flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px] text-primary">align_vertical_bottom</span>Posição na tela</span>
                    <span class="font-label-xs text-label-xs text-tertiary">Clique na legenda da prévia e arraste para onde quiser</span>
                  </div>
                  <div class="grid grid-cols-2 md:grid-cols-4 gap-2 bg-surface-container-lowest p-1.5 rounded-xl">
                    ${POSITIONS.map((p) => `<button type="button" data-pos="${p.key}" class="py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 font-label-md text-label-md transition-all"><span class="material-symbols-outlined text-[18px]">${p.icon}</span>${p.label}</button>`).join('')}
                  </div>
                </div>

                <div id="sec-anim" class="grid grid-cols-1 md:grid-cols-2 gap-space-md scroll-mt-24">
                  <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                    <span class="font-label-md text-label-md text-on-surface">Palavras por vez</span>
                    <div class="grid grid-cols-6 gap-1 bg-surface-container-lowest p-1 rounded-lg">
                      ${[1, 2, 3, 4, 5, 6].map((n) => `<button type="button" data-wpl="${n}" class="py-1.5 rounded-md font-title-sm text-title-sm text-center transition-all">${n}</button>`).join('')}
                    </div>
                    <span id="wpl-hint" class="font-label-xs text-label-xs text-on-surface-variant"></span>
                    <div class="flex items-center justify-between pt-space-sm mt-auto">
                      <div class="flex flex-col"><span class="font-label-md text-label-md text-on-surface">Caixa alta</span><span class="font-label-xs text-label-xs text-on-surface-variant">Tudo em letra maiúscula</span></div>
                      <input id="t-upper" type="checkbox" class="ca-toggle">
                    </div>
                    <div class="flex items-center justify-between pt-space-sm">
                      <div class="flex flex-col"><span class="font-label-md text-label-md text-on-surface">Negrito</span><span class="font-label-xs text-label-xs text-on-surface-variant">Desligue para letra fina</span></div>
                      <input id="t-bold" type="checkbox" class="ca-toggle">
                    </div>
                    <div class="flex items-center justify-between pt-space-sm">
                      <div class="flex flex-col"><span class="font-label-md text-label-md text-on-surface">Palavra-chave em destaque</span><span class="font-label-xs text-label-xs text-on-surface-variant">1 palavra por bloco, em cor e itálico</span></div>
                      <div class="flex items-center gap-2"><input id="c-emph" type="color" title="Cor da palavra-chave" class="w-7 h-7 rounded cursor-pointer bg-transparent"><input id="t-emph" type="checkbox" class="ca-toggle"></div>
                    </div>
                  </div>
                  <div class="bg-surface-container p-space-md rounded-xl flex flex-col gap-space-sm">
                    <span class="font-label-md text-label-md text-on-surface">Animação de entrada</span>
                    <div class="grid grid-cols-1 gap-2">
                      ${ANIMS.map((a) => `<button type="button" data-anim="${a.key}" class="p-2.5 rounded-lg flex items-center gap-3 text-left transition-colors"><span class="material-symbols-outlined text-[20px]">${a.icon}</span><span class="flex flex-col"><span class="font-label-md text-label-md font-semibold">${a.label}</span><span class="font-label-xs text-label-xs opacity-70">${a.desc}</span></span></button>`).join('')}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-space-sm p-space-md bg-surface-container-low rounded-xl shadow-lg">
              <button type="button" id="lg-reset" class="px-space-md py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-title-sm text-title-sm flex items-center gap-1.5"><span class="material-symbols-outlined text-[18px]">restart_alt</span>Restaurar padrão</button>
              <div class="flex items-center gap-space-md">
                <span id="lg-dirty" class="font-label-md text-label-md text-on-surface-variant flex items-center gap-1.5"></span>
                <button type="button" id="lg-save" class="px-space-lg py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm hover:brightness-110 shadow-[0_4px_24px_rgba(148,125,255,0.45)] flex items-center gap-2 active:scale-95 transition-all"><span class="material-symbols-outlined text-[20px]">check_circle</span><span>Salvar estilo</span></button>
              </div>
            </div>
          </div>
        </div>
      </div>`;

      const $ = (s) => CA.$(s, ctx.main);
      const $$ = (s) => CA.$$(s, ctx.main);
      const box = $('#lg-box');
      const cap = $('#lg-cap');
      let hi = 0, lastGroup = -1;
      let selected = false, drag = null;

      function drawCaption(animate) {
        const per = Math.max(1, st.words_per_line || 3);
        const group = Math.floor(hi / per);
        const scale = (box.clientWidth || 300) / 1080;
        cap.innerHTML = CA.captionPreviewHTML(st, WORDS, hi, scale);
        const sel = selected ? ' outline outline-2 outline-dashed outline-[#ffd54a] outline-offset-4 rounded cursor-move' : ' cursor-pointer';
        if (st.position === 'custom') {
          cap.className = 'absolute z-10 text-center select-none flex justify-center touch-none whitespace-nowrap' + sel;
          cap.style.left = `${(st.pos_x ?? 0.5) * 100}%`;
          cap.style.top = `${(st.pos_y ?? 0.8) * 100}%`;
          cap.style.transform = 'translate(-50%,-50%)';
        } else {
          cap.className = 'absolute inset-x-0 z-10 px-4 text-center select-none flex justify-center touch-none ' +
            (st.position === 'top' ? 'top-[12%]' : st.position === 'middle' ? 'top-1/2 -translate-y-1/2' : 'bottom-[14%]') + sel;
          cap.style.left = cap.style.top = cap.style.transform = '';
        }
        if (animate && group !== lastGroup && cap.firstElementChild && cap.animate) {
          if (st.animation === 'pop') cap.firstElementChild.animate([{ transform: 'scale(.6)', opacity: 0.3 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
          else if (st.animation === 'fade') cap.firstElementChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
        }
        lastGroup = group;
      }
      // 1 clique seleciona a legenda; selecionada, arrasta com o mouse para qualquer lugar
      cap.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!selected) { selected = true; drawCaption(false); return; }
        const b = box.getBoundingClientRect();
        const c = cap.getBoundingClientRect();
        drag = { dx: e.clientX - (c.left + c.width / 2), dy: e.clientY - (c.top + c.height / 2), b };
        try { cap.setPointerCapture(e.pointerId); } catch (_) { /* sem captura o arrasto continua */ }
      });
      cap.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const { b } = drag;
        const x = Math.min(0.95, Math.max(0.05, (e.clientX - drag.dx - b.left) / b.width));
        const y = Math.min(0.95, Math.max(0.05, (e.clientY - drag.dy - b.top) / b.height));
        st.pos_x = Math.round(x * 1000) / 1000;
        st.pos_y = Math.round(y * 1000) / 1000;
        st.position = 'custom';
        st.name = 'Personalizado';
        dirty = true;
        drawCaption(false);
      });
      const endDrag = () => { if (drag) { drag = null; paint(); } };
      cap.addEventListener('pointerup', endDrag);
      cap.addEventListener('pointercancel', endDrag);
      box.addEventListener('pointerdown', () => { if (selected) { selected = false; drawCaption(false); } });

      // a palavra destacada anda sozinha
      ctx.every(() => { hi = (hi + 1) % WORDS.length; drawCaption(true); }, 450);
      const onResize = () => drawCaption(false);
      window.addEventListener('resize', onResize);
      ctx.onLeave(() => window.removeEventListener('resize', onResize));

      function cls(el, on, onCls, offCls) {
        onCls.split(' ').forEach((c) => el.classList.toggle(c, on));
        offCls.split(' ').forEach((c) => el.classList.toggle(c, !on));
      }

      function paint() {
        $$('[data-base]').forEach((b) => {
          const on = base[b.dataset.base] && base[b.dataset.base].name === st.name;
          cls(b, on, ON, OFF);
          b.firstElementChild.classList.toggle('hidden', !on);
        });
        $$('[data-font]').forEach((b) => {
          const on = b.dataset.font === st.font;
          cls(b, on, 'border-primary bg-surface-container-highest/60', 'border-transparent bg-surface-container hover:bg-surface-container-high');
          cls(b.firstElementChild, on, 'text-primary', 'text-on-surface-variant');
        });
        $('#r-size').value = st.size;
        $('#v-size').textContent = `${st.size} px`;
        $('#c-text').value = st.text_color;
        $('#h-text').textContent = st.text_color;
        $('#c-hi').value = st.highlight_color;
        const noHi = String(st.highlight_color).toUpperCase() === String(st.text_color).toUpperCase();
        $('#h-hi').textContent = noHi ? 'Sem destaque' : st.highlight_color;
        cls($('[data-nohi]'), noHi, 'bg-primary-container text-on-primary-container border-transparent', 'text-on-surface-variant hover:text-on-surface');
        if (document.activeElement !== $('#x-hi')) $('#x-hi').value = noHi ? '' : st.highlight_color;
        $('#h-hi').style.color = noHi ? '' : st.highlight_color;
        $('#dot-hi').style.background = st.highlight_color;
        $$('[data-swtext]').forEach((b) => cls(b, b.dataset.swtext.toLowerCase() === String(st.text_color).toLowerCase(), 'ring-2 ring-white/70', 'ring-0'));
        $$('[data-swhi]').forEach((b) => cls(b, b.dataset.swhi.toLowerCase() === String(st.highlight_color).toLowerCase(), 'ring-2 ring-white/70', 'ring-0'));
        $('#r-outline').value = st.outline;
        $('#v-outline').textContent = st.outline > 0 ? `${st.outline}` : 'Sem contorno';
        $('#c-outline').value = st.outline_color;
        $('#h-outline').textContent = st.outline_color;
        $('#r-shadow').value = st.shadow;
        $('#v-shadow').textContent = st.shadow > 0 ? `${st.shadow}` : 'Desligada';
        $$('[data-pos]').forEach((b) => cls(b, b.dataset.pos === st.position, ON, OFF));
        $$('[data-wpl]').forEach((b) => cls(b, Number(b.dataset.wpl) === Number(st.words_per_line), 'bg-primary-container text-on-primary-container', 'text-on-surface-variant hover:text-on-surface'));
        $('#wpl-hint').textContent = wplHint(Number(st.words_per_line));
        $('#t-upper').checked = !!st.uppercase;
        $('#t-bold').checked = st.bold !== false;
        $('#t-emph').checked = !!st.emphasis;
        $('#c-emph').value = st.emphasis_color || '#F0F848';
        $$('[data-anim]').forEach((b) => cls(b, b.dataset.anim === st.animation, 'bg-primary-container text-on-primary-container', 'bg-surface-container-lowest hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface'));
        $('#i-font').textContent = st.font;
        $('#i-size').textContent = `${st.size} px`;
        $('#i-wpl').textContent = String(st.words_per_line);
        $('#lg-dirty').innerHTML = dirty
          ? '<span class="w-2 h-2 rounded-full bg-tertiary animate-pulse"></span>Alterações não salvas'
          : '<span class="material-symbols-outlined text-[16px] text-tertiary">check</span>Estilo salvo';
        drawCaption(false);
      }

      function set(k, v) {
        st[k] = v;
        st.name = 'Personalizado';
        dirty = true;
        paint();
      }

      // abas: rolam até a seção
      $$('[data-tab]').forEach((t, i) => {
        cls(t, i === 0, 'text-primary border-primary', 'text-on-surface-variant border-transparent hover:text-on-surface');
        t.addEventListener('click', () => {
          $$('[data-tab]').forEach((x) => cls(x, x === t, 'text-primary border-primary', 'text-on-surface-variant border-transparent hover:text-on-surface'));
          $('#' + t.dataset.tab).scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });

      // o <main> é reaproveitado entre telas, então os cliques ficam no container desta tela
      $('#lg-root').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if (d.base != null) { st = { ...base[Number(d.base)] }; dirty = true; paint(); }
        else if (d.font) set('font', d.font);
        else if (d.step) set('size', Math.min(700, Math.max(24, Number(st.size) + Number(d.step))));
        else if (d.swtext) setText(d.swtext);
        else if (d.nohi) set('highlight_color', st.text_color);
        else if (d.swhi) set('highlight_color', d.swhi);
        else if (d.pos) set('position', d.pos);
        else if (d.wpl) set('words_per_line', Number(d.wpl));
        else if (d.anim) set('animation', d.anim);
      });
      $('#r-size').addEventListener('input', (e) => set('size', Number(e.target.value)));
      $('#r-outline').addEventListener('input', (e) => set('outline', Number(e.target.value)));
      $('#r-shadow').addEventListener('input', (e) => set('shadow', Number(e.target.value)));
      // sem destaque = destaque igual ao texto; continua assim quando a cor do texto muda
      function setText(c) {
        if (String(st.highlight_color).toUpperCase() === String(st.text_color).toUpperCase()) st.highlight_color = c;
        set('text_color', c);
      }
      $('#c-text').addEventListener('input', (e) => setText(e.target.value.toUpperCase()));
      $('#x-hi').addEventListener('input', (e) => {
        const v = e.target.value.trim().toUpperCase();
        const hex = v.startsWith('#') ? v : '#' + v;
        if (/^#[0-9A-F]{6}$/.test(hex)) set('highlight_color', hex);
      });
      $('#c-hi').addEventListener('input', (e) => set('highlight_color', e.target.value.toUpperCase()));
      $('#c-outline').addEventListener('input', (e) => set('outline_color', e.target.value.toUpperCase()));
      $('#t-upper').addEventListener('change', (e) => set('uppercase', e.target.checked));
      $('#t-bold').addEventListener('change', (e) => set('bold', e.target.checked));
      $('#t-emph').addEventListener('change', (e) => set('emphasis', e.target.checked));
      $('#c-emph').addEventListener('input', (e) => set('emphasis_color', e.target.value.toUpperCase()));
      $('#f-busca').addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        $$('[data-font]').forEach((b) => { b.classList.toggle('hidden', !!q && !b.dataset.font.toLowerCase().includes(q)); });
      });
      // a fonte escolhida aparece no começo da lista
      const fsel = $(`[data-font="${CSS.escape(st.font)}"]`);
      if (fsel) fsel.parentElement.prepend(fsel);

      let light = false;
      $('#lg-contrast').addEventListener('click', () => {
        light = !light;
        $('#lg-bg').style.filter = light ? 'brightness(1.8) contrast(.8)' : '';
        if (!latest) box.style.background = light ? 'linear-gradient(160deg,#d9d2ff 0%,#f4f1ff 50%,#ffd9e8 100%)' : 'linear-gradient(160deg,#2a1f5c 0%,#14121f 45%,#3a0f2c 100%)';
      });

      $('#lg-reset').addEventListener('click', () => {
        if (!base[0]) return;
        st = { ...base[0] };
        dirty = true;
        paint();
      });

      $('#lg-save').addEventListener('click', async () => {
        const btn = $('#lg-save');
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined ca-spin text-[20px]">progress_activity</span><span>Salvando...</span>';
        try {
          const saved = await CA.api('/api/caption-style', { method: 'PUT', body: st });
          if (ctx.gone) return;
          st = { ...saved };
          dirty = false;
          paint();
          CA.toast('Estilo de legenda salvo.', 'ok');
        } catch (e) {
          CA.toast(e.message, 'error');
        } finally {
          if (!ctx.gone) { btn.disabled = false; btn.innerHTML = html; }
        }
      });

      paint();
    },
  });
})();
