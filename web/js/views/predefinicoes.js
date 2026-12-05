/* Predefinições: atalhos com as opções de edição salvas. */
(function () {
  const ICONS = ['tune', 'smart_display', 'photo_camera', 'movie', 'podcasts', 'school', 'mic', 'bolt'];
  const ASPECTS = [
    { key: 'original', label: 'Original', icon: 'crop_original' },
    { key: '9:16', label: 'Vertical 9:16', icon: 'stay_current_portrait' },
    { key: '1:1', label: 'Quadrado 1:1', icon: 'crop_square' },
    { key: '16:9', label: 'Horizontal 16:9', icon: 'crop_16_9' },
  ];
  const FILTERS = [
    { key: 'all', label: 'Todos' },
    { key: '9:16', label: 'Vertical' },
    { key: '16:9', label: 'Horizontal' },
    { key: '1:1', label: 'Quadrado' },
    { key: 'original', label: 'Original' },
  ];
  const DEFAULT_OPTS = { cut_silence: true, silence_level: 'media', captions: true, aspect: 'original', music: false, music_id: null, denoise: false, auto_zoom: false, brand: false, cut_engine: 'vidlote', cut_motion: false, legenda_precisa: false };
  // aviso: fundo amarelo com texto escuro (nunca texto vermelho)
  const NOT_INSTALLED = '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-[#ffd54a] text-[#1a1a1a] font-label-xs text-[10px] font-semibold">não instalado</span>';
  const spin = (s = 18) => `<span class="material-symbols-outlined ca-spin text-[${s}px]">progress_activity</span>`;
  const levelLabel = (k) => (CA.SILENCE_LEVELS.find((l) => l.key === k) || CA.SILENCE_LEVELS[1]).label;
  const aspectInfo = (k) => ASPECTS.find((a) => a.key === k) || ASPECTS[0];

  CA.view('predefinicoes', {
    menu: 'predefinicoes',
    async render(ctx) {
      const state = { presets: [], music: { items: [] }, style: null, q: '', filter: 'all' };
      const [presets, music, cap, tools] = await Promise.all([
        CA.api('/api/presets'),
        CA.api('/api/music').catch(() => ({ items: [] })),
        CA.api('/api/caption-style').catch(() => null),
        CA.api('/api/ferramentas').catch(() => null),
      ]);
      if (ctx.gone) return;
      const hasAE = !!(tools && tools.auto_editor && tools.auto_editor.instalado);
      const hasWX = !!(tools && tools.whisperx && tools.whisperx.instalado);
      const subToggle = (key, label, enabled, on) => `<label class="mt-space-xs flex items-center gap-space-sm px-2 py-1.5 rounded-lg bg-surface-container ${enabled ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}">
          <span class="flex-1 min-w-0 flex items-center gap-2 font-body-sm text-body-sm text-on-surface">${label}${enabled ? '' : NOT_INSTALLED}</span>
          <input type="checkbox" class="ca-toggle" data-opt="${key}" ${on && enabled ? 'checked' : ''} ${enabled ? '' : 'disabled'}></label>`;
      state.presets = presets || [];
      state.music = music || { items: [] };
      state.style = cap && cap.style;

      const musicName = (id) => { const m = (state.music.items || []).find((x) => x.id === id); return m ? (m.title || m.name) : null; };

      function flagsHTML(o) {
        const tile = (on, icon, offIcon, label, sub, color = 'text-primary', span = '') => `
          <div class="p-2 rounded-lg flex items-center gap-2 min-w-0 ${span} ${on ? 'bg-surface-container-lowest/80' : 'bg-surface-container-lowest/40 opacity-60'}">
            <span class="material-symbols-outlined text-[16px] ${on ? color : 'text-outline'}">${on ? icon : offIcon}</span>
            <div class="flex flex-col min-w-0"><span class="font-label-md text-label-md truncate ${on ? 'text-on-surface' : 'text-outline'}">${CA.esc(label)}</span><span class="font-label-xs text-[10px] ${on ? color : 'text-outline'}">${CA.esc(sub)}</span></div>
          </div>`;
        const asp = aspectInfo(o.aspect);
        const mName = o.music && o.music_id ? musicName(o.music_id) : null;
        return `<div class="grid grid-cols-2 gap-space-xs pt-space-sm">
          ${tile(o.cut_silence, 'content_cut', 'content_cut', o.cut_silence ? `Silêncio: ${levelLabel(o.silence_level)}` : 'Cortar silêncios', o.cut_silence ? 'Ativo' : 'Desativado', 'text-tertiary')}
          ${tile(o.captions, 'subtitles', 'subtitles_off', 'Legenda automática', o.captions ? 'Ativo' : 'Desativado')}
          ${tile(o.aspect !== 'original', asp.icon, 'crop_original', asp.label, o.aspect !== 'original' ? 'Ativo' : 'Padrão')}
          ${tile(o.music, 'music_note', 'music_off', o.music ? (mName ? `Música: ${mName}` : 'Música de fundo') : 'Música', o.music ? (mName ? 'Ativo' : 'Escolher na edição') : 'Desativado', 'text-secondary')}
          ${tile(o.denoise, 'graphic_eq', 'graphic_eq', 'Remover ruído', o.denoise ? 'Ativo' : 'Desativado')}
          ${tile(o.auto_zoom, 'zoom_in', 'crop_free', 'Zoom automático', o.auto_zoom ? 'Ativo' : 'Desativado')}
          ${tile(o.brand, 'verified', 'verified', 'Minha marca', o.brand ? 'Ativo' : 'Desativado', 'text-primary')}
          ${(() => { const cor = !!(o.color && o.color.ativo && CA.colorChanged(o.color)); return tile(cor, 'palette', 'palette', 'Ajustes de cor', cor ? 'Ativo' : 'Desativado', 'text-tertiary'); })()}
        </div>`;
      }

      function describe(o) {
        const on = CA.optSummary(o).filter((x) => x.key !== 'vertical').map((x) => x.label.toLowerCase());
        const parts = [];
        if (o.aspect !== 'original') parts.push(`formato ${CA.fmt.aspect(o.aspect).toLowerCase()}`);
        parts.push(...on);
        if (!parts.length) return 'Nenhum ajuste ligado. O vídeo sai como foi gravado.';
        const txt = parts.join(', ');
        return txt.charAt(0).toUpperCase() + txt.slice(1) + '.';
      }

      function cardHTML(p) {
        const o = { ...DEFAULT_OPTS, ...(p.options || {}) };
        const asp = aspectInfo(o.aspect);
        const n = CA.optSummary(o).length;
        return `
        <article class="group relative bg-surface-container-low hover:bg-surface-container p-space-md rounded-xl shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between">
          <div class="flex flex-col gap-space-sm">
            <div class="flex items-center justify-between gap-space-xs">
              <div class="flex items-center gap-space-xs flex-wrap">
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label-xs text-label-xs bg-tertiary-container/30 text-tertiary-fixed font-semibold"><span class="w-1.5 h-1.5 rounded-full bg-tertiary"></span>${n} ${n === 1 ? 'ajuste' : 'ajustes'}</span>
                <span class="inline-flex items-center px-2 py-0.5 rounded-full font-label-xs text-label-xs bg-surface-container-highest text-on-surface-variant">${CA.esc(asp.label)}</span>
              </div>
              <button type="button" data-del="${CA.esc(p.id)}" title="Excluir predefinição" aria-label="Excluir predefinição" class="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error-container/40 transition-colors"><span class="material-symbols-outlined text-[18px]">delete</span></button>
            </div>
            <div class="flex items-start justify-between gap-space-sm pt-space-xs">
              <div class="min-w-0">
                <h2 class="font-headline-md text-headline-md text-on-surface group-hover:text-primary transition-colors truncate">${CA.esc(p.name)}</h2>
                <p class="font-body-sm text-body-sm text-on-surface-variant mt-1 line-clamp-2">${CA.esc(describe(o))}</p>
              </div>
              <div class="w-10 h-10 rounded-xl bg-primary-container/20 text-primary flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[22px]">${CA.esc(p.icon || 'tune')}</span></div>
            </div>
            ${flagsHTML(o)}
          </div>
          <div class="flex items-center justify-between gap-space-sm pt-space-md mt-space-sm">
            <button type="button" data-edit="${CA.esc(p.id)}" class="px-space-md py-2 rounded-lg font-label-md text-label-md text-on-surface bg-surface-container-high hover:bg-surface-container-highest transition-colors flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">edit</span>Editar</button>
            <a href="#/novo?preset=${encodeURIComponent(p.id)}" class="flex items-center gap-1.5 px-space-lg py-2 rounded-lg font-label-md text-label-md text-white shadow-md hover:shadow-lg hover:brightness-110 transition-all ca-gradient"><span class="material-symbols-outlined text-[16px]">play_arrow</span><span>Usar</span></a>
          </div>
        </article>`;
      }

      const newCardHTML = `
        <button type="button" data-new class="group relative bg-surface-container-lowest/60 hover:bg-surface-container-low border-2 border-dashed border-primary/30 hover:border-primary p-space-md rounded-xl transition-all duration-300 flex flex-col items-center justify-center text-center cursor-pointer min-h-[380px]">
          <div class="w-16 h-16 rounded-2xl bg-surface-container flex items-center justify-center text-primary group-hover:scale-110 group-hover:bg-primary-container group-hover:text-on-primary-container transition-all shadow-md"><span class="material-symbols-outlined text-[32px]">add</span></div>
          <h3 class="font-headline-md text-headline-md text-on-surface mt-space-md group-hover:text-primary transition-colors">Criar predefinição personalizada</h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant max-w-xs mt-1">Escolha o corte de silêncio, a legenda, o formato, a música e os outros ajustes do seu jeito.</p>
          <span class="mt-space-lg inline-flex items-center gap-1 font-label-md text-label-md text-primary"><span>Configurar nova predefinição</span><span class="material-symbols-outlined text-[16px] group-hover:translate-x-1 transition-transform">arrow_forward</span></span>
        </button>`;

      ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16"><div class="flex flex-col gap-space-lg w-full">
        <section class="flex flex-col md:flex-row md:items-end justify-between gap-space-md bg-surface-container-low/70 p-space-lg rounded-xl shadow-md">
          <div class="flex flex-col gap-space-xs min-w-0">
            <div class="flex items-center gap-space-xs"><span class="material-symbols-outlined text-primary text-[20px]">tune</span><span class="font-label-md text-label-md text-primary tracking-wide uppercase">Atalhos de edição</span></div>
            <h1 class="font-headline-xl text-headline-xl text-on-surface tracking-tight">Predefinições salvas</h1>
            <p class="font-body-md text-body-md text-on-surface-variant max-w-2xl">Guarde as opções de edição que você mais usa. Escolha uma na hora de editar e o vídeo já sai do jeito certo, sempre igual.</p>
          </div>
          <div class="flex items-center gap-space-sm shrink-0">
            <button type="button" data-new class="flex items-center gap-space-xs px-space-lg py-2.5 rounded-xl font-title-sm text-title-sm text-white ca-gradient shadow-xl hover:shadow-[0_6px_28px_rgba(255,92,168,0.45)] transition-all transform hover:-translate-y-0.5 active:translate-y-0"><span class="material-symbols-outlined text-[20px]">add</span><span>Nova predefinição</span></button>
          </div>
        </section>
        <section class="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-space-md">
          <div class="relative w-full lg:w-96">
            <span class="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none">search</span>
            <input id="p-search" type="text" placeholder="Buscar pelo nome..." class="w-full bg-surface-container-lowest text-on-surface placeholder:text-outline/70 pl-10 pr-4 py-2.5 rounded-xl text-body-md font-body-md border-none outline-none focus:ring-2 focus:ring-primary-container transition-all shadow-sm">
          </div>
          <div id="p-filters" class="flex items-center gap-space-xs overflow-x-auto pb-1 lg:pb-0"></div>
        </section>
        <div id="p-grid"></div>
        <section class="flex flex-col gap-space-md mt-space-sm">
          <div class="flex flex-col gap-space-xs">
            <h2 class="font-headline-lg text-headline-lg text-on-surface tracking-tight">Ajustes que valem para todos os vídeos</h2>
            <p class="font-body-md text-body-md text-on-surface-variant">Esses ajustes não ficam na predefinição: valem para qualquer edição.</p>
          </div>
          <div id="p-links" class="grid grid-cols-1 md:grid-cols-2 gap-gutter"></div>
        </section>
        <section class="p-space-md rounded-xl bg-surface-container-low flex flex-col lg:flex-row items-center justify-between gap-space-md shadow-sm">
          <div class="flex items-center gap-space-md">
            <div class="w-12 h-12 rounded-xl bg-tertiary-container/20 text-tertiary flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[24px]">layers</span></div>
            <div>
              <h4 class="font-title-sm text-title-sm text-on-surface">Dica</h4>
              <p class="font-body-sm text-body-sm text-on-surface-variant">Para usar uma predefinição em vários vídeos de uma vez, envie todos pelo <span class="text-on-surface font-semibold">Lote</span> e escolha a predefinição de cada um.</p>
            </div>
          </div>
          <a href="#/lote" class="shrink-0 inline-flex items-center gap-1 px-space-md py-2 rounded-lg bg-surface-container-high hover:bg-surface-container-highest font-label-md text-label-md text-on-surface transition-colors">Abrir o Lote<span class="material-symbols-outlined text-[16px]">arrow_forward</span></a>
        </section>
      </div></div>`;

      const grid = CA.$('#p-grid', ctx.main);

      function drawLinks() {
        const nMusic = (state.music.items || []).length;
        const st = state.style;
        const link = (href, icon, title, text, extra) => `
          <a href="${href}" class="group bg-surface-container-low hover:bg-surface-container p-space-md rounded-xl shadow-md hover:shadow-xl transition-all duration-300 flex items-center gap-space-md">
            <div class="w-12 h-12 rounded-xl bg-primary-container/20 text-primary flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[24px]">${icon}</span></div>
            <div class="flex-1 min-w-0">
              <h3 class="font-title-sm text-title-sm text-on-surface group-hover:text-primary transition-colors">${title}</h3>
              <p class="font-body-sm text-body-sm text-on-surface-variant">${text}</p>
              ${extra ? `<span class="inline-flex mt-1 px-2 py-0.5 rounded-full bg-surface-container-highest font-label-xs text-label-xs text-on-surface-variant">${extra}</span>` : ''}
            </div>
            <span class="material-symbols-outlined text-outline group-hover:text-primary group-hover:translate-x-1 transition-all">arrow_forward</span>
          </a>`;
        CA.$('#p-links', ctx.main).innerHTML =
          link('#/legenda', 'subtitles', 'Estilo de legenda', 'Fonte, cores, tamanho e posição da legenda automática.', st && st.name ? `Estilo atual: ${CA.esc(st.name)}` : '')
          + link('#/musicas', 'library_music', 'Biblioteca de músicas', 'Suas músicas de fundo. A música abaixa sozinha quando alguém fala.', `${nMusic} ${nMusic === 1 ? 'música' : 'músicas'} na biblioteca`);
      }

      function draw() {
        const q = state.q.trim().toLowerCase();
        const aspectOf = (p) => (p.options && p.options.aspect) || 'original';
        CA.$('#p-filters', ctx.main).innerHTML = FILTERS.map((f) => {
          const n = f.key === 'all' ? state.presets.length : state.presets.filter((p) => aspectOf(p) === f.key).length;
          if (f.key !== 'all' && !n) return '';
          const on = state.filter === f.key;
          return `<button type="button" data-filter="${f.key}" class="px-space-md py-1.5 rounded-xl font-label-md text-label-md transition-all whitespace-nowrap ${on ? 'bg-primary-container text-on-primary-container shadow-sm' : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'}">${f.label} (${n})</button>`;
        }).join('');
        const list = state.presets.filter((p) => (state.filter === 'all' || aspectOf(p) === state.filter) && (!q || String(p.name).toLowerCase().includes(q)));
        if (!state.presets.length) {
          grid.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter">${newCardHTML}<div class="md:col-span-1 xl:col-span-2 flex items-center">${CA.emptyState({ icon: 'tune', title: 'Nenhuma predefinição ainda', text: 'Crie a primeira com as opções que você mais usa. Depois é só escolher na hora de editar.' })}</div></div>`;
          return;
        }
        if (!list.length) {
          grid.innerHTML = CA.emptyState({ icon: 'search_off', title: 'Nada encontrado', text: 'Nenhuma predefinição com esse nome ou formato.' });
          return;
        }
        grid.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter">${list.map(cardHTML).join('')}${!q && state.filter === 'all' ? newCardHTML : ''}</div>`;
      }

      async function reload() {
        const [presets2, music2] = await Promise.all([CA.api('/api/presets'), CA.api('/api/music').catch(() => state.music)]);
        if (ctx.gone) return;
        state.presets = presets2 || [];
        state.music = music2 || { items: [] };
        draw();
        drawLinks();
      }

      // ------------------------------------------------------------ modal criar/editar
      function openEditor(preset) {
        const isNew = !preset;
        const opts = { ...DEFAULT_OPTS, ...((preset && preset.options) || {}) };
        let icon = (preset && preset.icon) || 'tune';
        const musics = state.music.items || [];
        CA.modal(`
          <div class="flex items-center justify-between gap-space-md mb-space-md">
            <div class="flex items-center gap-space-sm">
              <div class="w-10 h-10 rounded-xl bg-primary-container/20 text-primary flex items-center justify-center"><span data-ic class="material-symbols-outlined text-[22px]">${CA.esc(icon)}</span></div>
              <h3 class="font-headline-lg text-headline-lg text-on-surface">${isNew ? 'Nova predefinição' : 'Editar predefinição'}</h3>
            </div>
            <button type="button" data-close aria-label="Fechar" class="w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"><span class="material-symbols-outlined">close</span></button>
          </div>
          <div class="flex flex-col gap-space-md max-h-[68vh] overflow-y-auto pr-1 -mr-1">
            <div class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-space-md">
              <label class="flex flex-col gap-1">
                <span class="font-label-md text-label-md text-on-surface-variant">Nome</span>
                <input data-name maxlength="60" value="${CA.esc(preset ? preset.name : '')}" placeholder="Ex.: Cortes do podcast" class="w-full bg-surface-container-highest rounded-lg px-3 py-2 text-on-surface border-none focus:ring-2 focus:ring-primary-container outline-none">
              </label>
              <div class="flex flex-col gap-1">
                <span class="font-label-md text-label-md text-on-surface-variant">Ícone</span>
                <div data-icons class="flex flex-wrap gap-1">${ICONS.map((i) => `<button type="button" data-icon="${i}" title="${i}" class="w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${i === icon ? 'bg-primary-container text-white' : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'}"><span class="material-symbols-outlined text-[20px]">${i}</span></button>`).join('')}</div>
              </div>
            </div>
            <div class="flex flex-col gap-1">
              <span class="font-label-md text-label-md text-on-surface-variant">Formato</span>
              <div data-aspects class="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-surface-container-lowest"></div>
            </div>
            <div class="flex flex-col gap-1">
              <span class="font-label-md text-label-md text-on-surface-variant">Ajustes</span>
              <div data-opts class="flex flex-col rounded-xl bg-surface-container-lowest/60 divide-y divide-surface-container"></div>
            </div>
            <div class="flex flex-col gap-1">
              <span class="font-label-md text-label-md text-on-surface-variant">Ajustes de cor</span>
              <div data-color class="rounded-xl bg-surface-container-lowest/60 p-space-md"></div>
            </div>
          </div>
          <div class="flex justify-end gap-2 mt-space-lg">
            <button type="button" data-close class="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-title-sm text-title-sm">Cancelar</button>
            <button type="button" data-save class="px-4 py-2 rounded-lg ca-gradient text-white font-title-sm text-title-sm hover:brightness-110 flex items-center gap-2 disabled:opacity-60"><span class="material-symbols-outlined text-[18px]">save</span><span>${isNew ? 'Criar predefinição' : 'Salvar alterações'}</span></button>
          </div>`, {
          wide: true,
          onMount(box, close) {
            const nameIn = CA.$('[data-name]', box);
            const drawAspects = () => {
              CA.$('[data-aspects]', box).innerHTML = ASPECTS.map((a) => `<button type="button" data-aspect="${a.key}" class="flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg font-label-md text-label-md transition-colors ${opts.aspect === a.key ? 'bg-primary-container text-white font-semibold' : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'}"><span class="material-symbols-outlined text-[18px]">${a.icon}</span>${a.label}</button>`).join('');
            };
            const drawOpts = () => {
              CA.$('[data-opts]', box).innerHTML = CA.OPTIONS.filter((o) => o.key !== 'vertical').map((o) => {
                const on = !!opts[o.key];
                let extra = '';
                if (o.key === 'cut_silence' && on) {
                  extra = `<div class="grid grid-cols-3 gap-1 mt-space-sm p-1 rounded-lg bg-surface-container">${CA.SILENCE_LEVELS.map((l) => `<button type="button" data-level="${l.key}" class="flex flex-col items-center px-2 py-1.5 rounded-md transition-colors ${opts.silence_level === l.key ? 'bg-primary-container text-white' : 'text-on-surface-variant hover:bg-surface-container-high'}"><span class="font-label-md text-label-md font-semibold">${l.label}</span><span class="font-label-xs text-[10px] opacity-80">${l.desc}</span></button>`).join('')}</div>`;
                  extra += `<div class="mt-space-xs flex items-center gap-space-sm"><span class="font-label-md text-label-md text-on-surface-variant">Motor de corte</span>
                    <div class="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-container flex-1">${[['vidlote', 'Vid Lote', true], ['auto-editor', 'Auto-Editor', hasAE]].map(([k, label, ok]) => `<button type="button" data-engine="${k}" ${ok ? '' : 'disabled'} class="flex items-center justify-center gap-1.5 px-2 py-1 rounded-md font-label-md text-label-md transition-colors ${opts.cut_engine === k ? 'bg-[#8874e4] text-white font-semibold' : 'text-on-surface-variant hover:bg-surface-container-high'} ${ok ? '' : 'opacity-60 cursor-not-allowed'}">${label}${ok ? '' : NOT_INSTALLED}</button>`).join('')}</div></div>`;
                  if (opts.cut_engine === 'auto-editor' && hasAE) extra += subToggle('cut_motion', 'Cortar também trecho parado', true, opts.cut_motion);
                }
                if (o.key === 'captions' && on) extra = subToggle('legenda_precisa', 'Legenda precisa (WhisperX)', hasWX, opts.legenda_precisa);
                if (o.key === 'music' && on) {
                  extra = musics.length
                    ? `<select data-music class="mt-space-sm w-full bg-surface-container rounded-lg px-3 py-2 text-on-surface border-none focus:ring-2 focus:ring-primary-container outline-none font-body-md text-body-md">
                        <option value="">Escolher na hora de editar</option>
                        ${musics.map((m) => `<option value="${CA.esc(m.id)}" ${m.id === opts.music_id ? 'selected' : ''}>${CA.esc(m.title || m.name)}${m.mood ? ` (${CA.esc(m.mood)})` : ''}</option>`).join('')}
                      </select>`
                    : '<div class="mt-space-sm flex items-start gap-2 p-2 rounded-lg bg-surface-container font-body-sm text-body-sm text-on-surface-variant"><span class="material-symbols-outlined text-[18px] text-tertiary">info</span><span>Sua biblioteca está vazia. <a href="#/musicas" class="text-primary hover:underline">Adicione músicas</a> para escolher uma aqui.</span></div>';
                }
                return `<div class="p-space-sm">
                  <label class="flex items-center gap-space-sm cursor-pointer">
                    <span class="material-symbols-outlined text-[20px] ${on ? 'text-primary' : 'text-outline'}">${o.icon}</span>
                    <span class="flex-1 min-w-0"><span class="block font-title-sm text-title-sm text-on-surface">${o.label}</span><span class="block font-body-sm text-body-sm text-on-surface-variant">${o.desc}</span></span>
                    <input type="checkbox" class="ca-toggle" data-opt="${o.key}" ${on ? 'checked' : ''}>
                  </label>${extra}</div>`;
              }).join('');
            };
            drawAspects();
            drawOpts();
            CA.colorPanel(CA.$('[data-color]', box), opts.color, { onChange(c) { opts.color = c; } });
            setTimeout(() => nameIn.focus(), 30);

            box.addEventListener('change', (e) => {
              const t = e.target;
              if (t.matches('[data-opt]')) {
                opts[t.dataset.opt] = t.checked;
                if (t.dataset.opt === 'music' && !t.checked) opts.music_id = null;
                drawOpts();
              } else if (t.matches('[data-music]')) {
                opts.music_id = t.value || null;
              }
            });
            box.addEventListener('click', async (e) => {
              if (e.target.closest('[data-close]')) { close(); return; }
              const ic = e.target.closest('[data-icon]');
              if (ic) {
                icon = ic.dataset.icon;
                CA.$('[data-ic]', box).textContent = icon;
                CA.$$('[data-icon]', box).forEach((b) => {
                  const on = b.dataset.icon === icon;
                  b.className = `w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${on ? 'bg-primary-container text-white' : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'}`;
                });
                return;
              }
              const as = e.target.closest('[data-aspect]');
              if (as) { opts.aspect = as.dataset.aspect; drawAspects(); return; }
              const lv = e.target.closest('[data-level]');
              if (lv) { opts.silence_level = lv.dataset.level; drawOpts(); return; }
              const en = e.target.closest('[data-engine]');
              if (en && !en.disabled) { opts.cut_engine = en.dataset.engine; if (opts.cut_engine !== 'auto-editor') opts.cut_motion = false; drawOpts(); return; }
              const save = e.target.closest('[data-save]');
              if (!save) return;
              const name = nameIn.value.trim();
              if (!name) { CA.toast('Dê um nome para a predefinição.', 'error'); nameIn.focus(); return; }
              const old = save.innerHTML;
              save.disabled = true;
              save.innerHTML = `${spin()}<span>Salvando...</span>`;
              try {
                const body = { name, icon, options: { ...opts, music_id: opts.music ? opts.music_id : null } };
                if (isNew) await CA.api('/api/presets', { method: 'POST', body });
                else await CA.api(`/api/presets/${encodeURIComponent(preset.id)}`, { method: 'PUT', body });
                close();
                CA.toast(isNew ? 'Predefinição criada.' : 'Predefinição salva.', 'ok');
                await reload();
              } catch (err) {
                CA.toast(err.message, 'error');
                if (save.isConnected) { save.disabled = false; save.innerHTML = old; }
              }
            });
            nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') CA.$('[data-save]', box).click(); });
          },
        });
      }

      // ouvintes no container da tela (o <main> é reaproveitado por outras telas)
      const pageEl = ctx.main.firstElementChild;
      pageEl.addEventListener('input', (e) => { if (e.target.id === 'p-search') { state.q = e.target.value; draw(); } });
      pageEl.addEventListener('click', async (e) => {
        if (e.target.closest('[data-new]')) { openEditor(null); return; }
        const f = e.target.closest('[data-filter]');
        if (f) { state.filter = f.dataset.filter; draw(); return; }
        const ed = e.target.closest('[data-edit]');
        if (ed) { const p = state.presets.find((x) => x.id === ed.dataset.edit); if (p) openEditor(p); return; }
        const del = e.target.closest('[data-del]');
        if (del) {
          const p = state.presets.find((x) => x.id === del.dataset.del);
          if (!p) return;
          const ok = await CA.confirm('Excluir predefinição?', `"${p.name}" será removida. Os vídeos já editados com ela não mudam.`, { ok: 'Excluir', danger: true });
          if (!ok) return;
          const old = del.innerHTML;
          del.disabled = true;
          del.innerHTML = spin();
          try {
            await CA.api(`/api/presets/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
            CA.toast('Predefinição excluída.', 'ok');
            await reload();
          } catch (err) {
            CA.toast(err.message, 'error');
            if (del.isConnected) { del.disabled = false; del.innerHTML = old; }
          }
        }
      });

      draw();
      drawLinks();
    },
  });
})();
