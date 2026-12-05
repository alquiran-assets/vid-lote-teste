/* Lote, etapa "Escolha a legenda": cada modelo aparece como vai ficar de verdade NO vídeo do lote
   (prévia renderizada pelo app, no formato escolhido de cada vídeo) e, à direita, a prévia grande com som
   e com os ajustes do dono. Não usa Predefinições: o estilo escolhido vai junto com o lote. */
(function () {
  const esc = CA.esc;
  const TX = ['#FFFFFF', '#FFE600', '#E2E2E8', '#000000'];
  const POS = [['top', 'Topo'], ['middle', 'Meio'], ['bottom', 'Baixo'], ['custom', 'Livre']];

  /**
   * Monta a etapa dentro de `root`.
   * opts: { uploads: [upload + {saida: 'vertical'|'horizontal'}], onBack(), onOk({caption_style|null}) }
   */
  CA.loteLegenda = async function (root, ctx, opts) {
    const data = await CA.api('/api/caption-style');
    if (ctx.gone) return;
    const fonts = data.fonts || [];
    const modelos = [
      { key: 'meu', name: 'Meu estilo salvo', style: { ...data.style } },
      ...(data.base_styles || []).map((b, i) => ({ key: 'b' + i, name: b.name, style: { ...b } })),
      { key: 'sem', name: 'Sem legenda', style: null },
    ];
    let modelo = modelos[0];
    let st = { ...modelo.style };
    let vid = opts.uploads[0];
    let fontesAbertas = false;
    const saidaDe = (u) => u.saida || (u.width > u.height ? 'horizontal' : 'vertical');
    const ehRef = () => !!(st && st.formato);

    const field = (label, inner) => `<div class="flex flex-col gap-1.5"><span class="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wide">${label}</span>${inner}</div>`;
    const sw = (list, attr, cur) => list.map((c) => `<button type="button" data-${attr}="${c}" title="${c}" class="w-6 h-6 rounded-full border ${String(cur).toUpperCase() === c ? 'ring-2 ring-white border-transparent' : 'border-outline-variant'}" style="background:${c}"></button>`).join('');

    root.innerHTML = `
    <div class="flex flex-col xl:flex-row gap-space-md mt-space-md items-start">
      <section class="bg-surface-container-low rounded-lg border border-surface-container-highest flex flex-col min-w-0 flex-1">
        <div class="h-11 px-4 flex items-center justify-between gap-3 border-b border-surface-container-highest">
          <span class="text-[13px] font-semibold text-white flex items-center gap-2"><span class="material-symbols-outlined text-[18px] text-[#c9bdff]">subtitles</span>Escolha a legenda</span>
          <span class="text-[11px] text-on-surface-variant">Clique numa legenda para ver no seu vídeo</span>
        </div>
        <div class="p-4 flex flex-col gap-4">
          <div id="ll-modelos" class="flex flex-wrap gap-2"></div>
          <div id="ll-edit" class="flex flex-col gap-4 border-t border-surface-container-highest pt-4"></div>
        </div>
      </section>
      <section class="bg-surface-container-low rounded-lg border border-surface-container-highest flex flex-col w-fit max-w-full shrink-0 xl:sticky xl:top-4">
        <div class="h-11 px-4 flex items-center justify-between gap-4 border-b border-surface-container-highest">
          <span class="text-[13px] font-semibold text-white flex items-center gap-2"><span class="material-symbols-outlined text-[18px] text-[#c9bdff]">smart_display</span>Como vai ficar</span>
          <span id="ll-dica" class="text-[11px] text-on-surface-variant"></span>
        </div>
        <div class="p-4 flex flex-col gap-3 items-center">
          <div id="ll-box" class="relative rounded-md overflow-hidden bg-black">
            <video id="ll-video" class="absolute inset-0 w-full h-full object-contain" controls loop playsinline></video>
            <div id="ll-clique" class="hidden absolute inset-x-0 top-0 bottom-12 cursor-crosshair"></div>
            <div id="ll-espera" class="absolute inset-0 bg-black/60 hidden flex-col items-center justify-center gap-2 text-white pointer-events-none">
              <span class="material-symbols-outlined text-[30px] animate-spin">progress_activity</span><span class="text-[12px]">Montando no seu vídeo…</span>
            </div>
          </div>
          <div id="ll-vids" class="flex gap-2 overflow-x-auto max-w-full pb-1"></div>
        </div>
      </section>
    </div>
    <div class="sticky bottom-4 mt-space-md p-3 rounded-lg bg-surface-container-lowest/95 border border-surface-container-highest flex items-center justify-between gap-3 z-30">
      <button type="button" id="ll-back" class="px-4 py-2 rounded bg-surface-container-high hover:bg-surface-bright text-white text-[13px] font-semibold flex items-center gap-1"><span class="material-symbols-outlined text-[18px]">arrow_back</span>Voltar aos vídeos</button>
      <span class="text-[12px] text-on-surface-variant hidden md:block">Depois do OK o app corta os silêncios, põe a legenda e gera os vídeos sozinho.</span>
      <button type="button" id="ll-ok" class="px-5 py-2 rounded bg-[#8874e4] hover:brightness-110 text-white text-[13px] font-bold flex items-center gap-1"><span class="material-symbols-outlined text-[18px]">check</span>OK, gerar vídeos</button>
    </div>`;

    const $ = (s) => CA.$(s, root);
    const box = $('#ll-box'), video = $('#ll-video');

    // ------------------------------------------------------------ prévias renderizadas (cache)
    const previas = {};
    let pedidoGrande = 0, tGrande = null;
    const corpo = (u, estilo) => ({ formato: '', saida: saidaDe(u), ...(estilo ? { estilo } : { legenda: '' }) });
    async function pedir(u, estilo, extra) {
      const k = `${u.id}|${saidaDe(u)}|${JSON.stringify(estilo)}|${extra ? 1 : 0}`;
      if (previas[k]) return previas[k];
      const body = corpo(u, estilo);
      if (extra) body.opcoes = { cut_silence: true, captions: !!estilo };
      const r = await CA.api(`/api/uploads/${encodeURIComponent(u.id)}/previa`, { method: 'POST', body });
      previas[k] = r.url;
      return r.url;
    }

    const vistos = {};   // modelo -> prévia já carregada (só carrega a legenda que ele clica)
    function midiaModelo(m) {
      const url = vistos[`${vid.id}|${saidaDe(vid)}|${m.key}`];
      if (url) return `<video src="${esc(url)}" muted loop autoplay playsinline class="absolute inset-0 w-full h-full object-cover"></video>`;
      return `<img alt="" src="/api/uploads/${esc(vid.id)}/thumb" class="absolute inset-0 w-full h-full object-cover opacity-40">
        <span class="absolute inset-0 flex items-center justify-center"><span class="material-symbols-outlined text-[22px] text-white/80">play_circle</span></span>`;
    }
    function drawModelos() {
      const vert = saidaDe(vid) !== 'horizontal';
      $('#ll-modelos').innerHTML = modelos.map((m) => {
        const on = m === modelo;
        return `<button type="button" data-modelo="${m.key}" title="${esc(m.name)}" class="${vert ? 'w-[118px]' : 'w-[190px]'} flex flex-col gap-1 p-1 rounded-md border ${on ? 'border-[#8874e4] ring-1 ring-[#8874e4] bg-[#8874e4]/10' : 'border-surface-container-highest hover:border-outline bg-[#0b0c10]'}">
          <span data-mcard="${m.key}" class="relative w-full ${vert ? 'aspect-[9/16]' : 'aspect-video'} rounded overflow-hidden bg-black">${m.style ? midiaModelo(m) : '<span class="absolute inset-0 flex items-center justify-center material-symbols-outlined text-[22px] text-outline">subtitles_off</span>'}</span>
          <span class="text-[11px] leading-tight ${on ? 'text-white font-semibold' : 'text-on-surface-variant'} truncate">${esc(m.name)}</span></button>`;
      }).join('');
    }
    function tamanhoBox() {
      const vert = saidaDe(vid) !== 'horizontal';
      box.className = `relative rounded-md overflow-hidden bg-black ${vert ? 'w-[300px] aspect-[9/16]' : 'w-[min(560px,90vw)] aspect-video'}`;
    }
    function previaGrande(espera = 0) {
      clearTimeout(tGrande);
      tGrande = setTimeout(async () => {
        const n = ++pedidoGrande;
        $('#ll-espera').classList.replace('hidden', 'flex');
        try {
          const url = await pedir(vid, modelo.style ? { ...st, name: modelo.name } : null, true);
          if (ctx.gone || n !== pedidoGrande) return;
          if (video.getAttribute('src') !== url) { video.setAttribute('src', url); video.play().catch(() => {}); }
          const k = `${vid.id}|${saidaDe(vid)}|${modelo.key}`;
          if (modelo.style && !vistos[k]) {
            vistos[k] = url;
            const el = root.querySelector(`[data-mcard="${modelo.key}"]`);
            if (el) el.innerHTML = midiaModelo(modelo);
          }
        } catch (e) {
          if (n === pedidoGrande && !ctx.gone) CA.toast(e.message || 'Não foi possível montar a prévia.', 'error');
        } finally {
          if (n === pedidoGrande && !ctx.gone) $('#ll-espera').classList.replace('flex', 'hidden');
        }
      }, espera);
    }

    // ------------------------------------------------------------ ajustes
    function fontePicker() {
      return `<div class="relative" id="ll-fonte">
        <button type="button" id="ll-fbtn" class="w-full h-9 px-2 rounded bg-surface-container-lowest border border-surface-container-highest hover:border-outline text-[13px] text-white flex items-center justify-between gap-2">
          <span class="truncate" style="font-family:'${esc(st.font)}',sans-serif">${esc(st.font)}</span><span class="material-symbols-outlined text-[18px] text-on-surface-variant">expand_more</span></button>
        ${fontesAbertas ? `<div class="absolute z-40 left-0 right-0 mt-1 rounded-md bg-surface-container-high border border-surface-container-highest shadow-2xl flex flex-col">
          <input id="ll-fbusca" placeholder="Procurar fonte…" class="m-2 h-8 px-2 rounded bg-surface-container-lowest border border-surface-container-highest focus:border-[#8874e4] focus:ring-0 text-[13px] text-white">
          <div id="ll-flista" class="max-h-64 overflow-y-auto pb-1">${listaFontes('')}</div></div>` : ''}
      </div>`;
    }
    function listaFontes(q) {
      const qq = q.trim().toLowerCase();
      const l = fonts.filter((f) => !qq || f.toLowerCase().includes(qq)).slice(0, 300);
      return l.length ? l.map((f) => `<button type="button" data-fonte="${esc(f)}" class="w-full text-left px-3 py-1.5 text-[14px] hover:bg-surface-bright ${f === st.font ? 'text-[#c9bdff] font-semibold' : 'text-white'}" style="font-family:'${esc(f)}',sans-serif">${esc(f)}</button>`).join('')
        : '<p class="px-3 py-2 text-[12px] text-on-surface-variant">Nenhuma fonte com esse nome.</p>';
    }
    function drawEdit() {
      const ed = $('#ll-edit');
      if (!modelo.style) { ed.innerHTML = '<p class="text-[12px] text-on-surface-variant">Os vídeos saem sem legenda. Os silêncios continuam sendo cortados.</p>'; return; }
      const fonte = field('Fonte', fontePicker());
      const tam = field(`Tamanho <span id="ll-size-v" class="text-white normal-case">${st.size}</span>`, `<input id="ll-size" type="range" min="24" max="700" value="${st.size}" class="ca-range">`);
      const cor = field('Cor do texto', `<div class="flex items-center gap-2">${sw(TX, 'lltx', st.text_color)}<input id="ll-tx" type="color" value="${esc(st.text_color)}" title="Escolher qualquer cor" class="w-8 h-8 rounded cursor-pointer bg-transparent"></div>`);
      if (ehRef()) {   // legenda de referência: só o que muda nela de verdade
        ed.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-[760px]">${fonte}${tam}${cor}
          ${field('Cor da palavra de destaque', `<input id="ll-kc" type="color" value="${esc(st.key_color || '#E6C48F')}" class="w-8 h-8 rounded cursor-pointer bg-transparent">`)}</div>`;
        return;
      }
      ed.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-[760px]">${fonte}${tam}${cor}
          ${field(`Contorno <span class="text-white normal-case">${st.outline}</span>`, `<div class="flex items-center gap-2"><input id="ll-ol" type="range" min="0" max="12" value="${st.outline}" class="ca-range flex-1"><input id="ll-olc" type="color" value="${esc(st.outline_color)}" class="w-8 h-8 rounded cursor-pointer bg-transparent"></div>`)}
          ${field(`Sombra <span class="text-white normal-case">${st.shadow}</span>`, `<input id="ll-sh" type="range" min="0" max="10" value="${st.shadow}" class="ca-range">`)}
          ${field('Palavras por vez', `<div class="grid grid-cols-6 gap-1">${[1, 2, 3, 4, 5, 6].map((n) => `<button type="button" data-llw="${n}" class="py-1 rounded text-[13px] font-semibold ${Number(st.words_per_line) === n ? 'bg-[#8874e4] text-white' : 'bg-surface-container-lowest text-on-surface-variant hover:text-white'}">${n}</button>`).join('')}</div>`)}
          ${field('Posição', `<div class="grid grid-cols-4 gap-1">${POS.map(([k, l]) => `<button type="button" data-llpos="${k}" class="py-1 rounded text-[12px] font-semibold ${st.position === k ? 'bg-[#8874e4] text-white' : 'bg-surface-container-lowest text-on-surface-variant hover:text-white'}">${l}</button>`).join('')}</div>`)}
        </div>
        <div class="flex flex-wrap gap-x-8 gap-y-3">
          <label class="flex items-center gap-3"><span class="text-[13px] text-white">Tudo maiúsculo</span><input id="ll-up" type="checkbox" class="ca-toggle" ${st.uppercase ? 'checked' : ''}></label>
          <label class="flex items-center gap-3"><span class="text-[13px] text-white">Negrito</span><input id="ll-bold" type="checkbox" class="ca-toggle" ${st.bold !== false ? 'checked' : ''}></label>
          <label class="flex items-center gap-3"><span class="text-[13px] text-white flex items-center gap-2">Palavra-chave em destaque<input id="ll-ec" type="color" value="${esc(st.emphasis_color || '#F0F848')}" title="Cor da palavra-chave" class="w-6 h-6 rounded cursor-pointer bg-transparent"></span><input id="ll-em" type="checkbox" class="ca-toggle" ${st.emphasis ? 'checked' : ''}></label>
        </div>`;
    }
    function drawDica() {
      const livre = modelo.style && !ehRef() && st.position === 'custom';
      $('#ll-clique').classList.toggle('hidden', !livre);
      $('#ll-dica').textContent = livre ? 'Clique no vídeo para pôr a legenda' : ({ vertical: 'Vertical', fundo: 'Shorts com fundo', horizontal: 'Horizontal' }[saidaDe(vid)]);
    }
    function drawVids() {
      $('#ll-vids').innerHTML = opts.uploads.length > 1 ? opts.uploads.map((u) => `<button type="button" data-llvid="${esc(u.id)}" title="${esc(u.name)}" class="w-12 h-12 shrink-0 rounded overflow-hidden border ${u === vid ? 'border-[#8874e4] ring-1 ring-[#8874e4]' : 'border-surface-container-highest'}"><img alt="" class="w-full h-full object-cover" src="/api/uploads/${esc(u.id)}/thumb" onerror="this.remove()"></button>`).join('') : '';
    }

    function all() { drawModelos(); drawEdit(); drawDica(); drawVids(); tamanhoBox(); previaGrande(); }
    // mudou um ajuste: redesenha o painel (se preciso) e refaz a prévia grande
    function set(k, v, redrawEdit = true) { st[k] = v; if (redrawEdit) drawEdit(); drawDica(); previaGrande(600); }

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (fontesAbertas && !e.target.closest('#ll-fonte')) { fontesAbertas = false; drawEdit(); }
      if (!b || !root.contains(b)) return;
      const d = b.dataset;
      if (d.modelo) { modelo = modelos.find((m) => m.key === d.modelo); st = modelo.style ? { ...modelo.style } : {}; fontesAbertas = false; drawModelos(); drawEdit(); drawDica(); previaGrande(); }
      else if (b.id === 'll-fbtn') { fontesAbertas = !fontesAbertas; drawEdit(); const i = $('#ll-fbusca'); if (i) i.focus(); }
      else if (d.fonte) { fontesAbertas = false; set('font', d.fonte); }
      else if (d.lltx) { if (String(st.highlight_color).toUpperCase() === String(st.text_color).toUpperCase()) st.highlight_color = d.lltx; set('text_color', d.lltx); }
      else if (d.llw) set('words_per_line', Number(d.llw));
      else if (d.llpos) set('position', d.llpos);
      else if (d.llvid) { vid = opts.uploads.find((u) => u.id === d.llvid) || vid; all(); }
    });
    root.addEventListener('input', (e) => {
      const t = e.target;
      const v = (id) => t.id === id;
      if (v('ll-fbusca')) { $('#ll-flista').innerHTML = listaFontes(t.value); return; }
      if (v('ll-size')) { st.size = Number(t.value); $('#ll-size-v').textContent = t.value; }
      else if (v('ll-ol')) st.outline = Number(t.value);
      else if (v('ll-sh')) st.shadow = Number(t.value);
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      const id = t.id;
      if (id === 'll-size' || id === 'll-ol' || id === 'll-sh') { drawEdit(); previaGrande(300); }
      else if (id === 'll-up') set('uppercase', t.checked, false);
      else if (id === 'll-bold') set('bold', t.checked, false);
      else if (id === 'll-em') set('emphasis', t.checked, false);
      else if (id === 'll-ec') set('emphasis_color', t.value.toUpperCase());
      else if (id === 'll-kc') set('key_color', t.value.toUpperCase());
      else if (id === 'll-olc') set('outline_color', t.value.toUpperCase());
      else if (id === 'll-tx') { if (String(st.highlight_color).toUpperCase() === String(st.text_color).toUpperCase()) st.highlight_color = t.value.toUpperCase(); set('text_color', t.value.toUpperCase()); }
    });
    root.addEventListener('keydown', (e) => {
      if (e.target.id === 'll-fbusca' && e.key === 'Escape') { fontesAbertas = false; drawEdit(); }
    });
    // posição "Livre": clique no vídeo põe a legenda ali
    $('#ll-clique').addEventListener('click', (e) => {
      const r = box.getBoundingClientRect();
      st.pos_x = Math.round(Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width)) * 1000) / 1000;
      st.pos_y = Math.round(Math.min(0.95, Math.max(0.05, (e.clientY - r.top) / r.height)) * 1000) / 1000;
      previaGrande();
    });

    $('#ll-back').addEventListener('click', () => opts.onBack());
    $('#ll-ok').addEventListener('click', (e) => {
      e.currentTarget.disabled = true;
      opts.onOk({ caption_style: modelo.style ? { ...st, name: modelo.name } : null });
    });

    ctx.onLeave(() => { clearTimeout(tGrande); video.pause(); video.removeAttribute('src'); });
    all();
  };
})();
