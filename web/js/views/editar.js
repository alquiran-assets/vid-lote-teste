/* Tela: Escolher edição (#/editar/:uploadId, aceita ?from=JOBID e ?preset=ID).
   1ª parte: formato (cartões com prévia no vídeo do dono + predefinições juntas) e legenda embaixo.
   2ª parte (estilo CapCut): vídeo grande no meio; clicar nele abre a barra lateral de ajustes; a prévia
   refaz a cada mudança e no fim tem "Gerar e baixar". Motion influencer fica em "Efeitos especiais". */
(function () {
  const esc = CA.esc;
  const SPIN = '<span class="material-symbols-outlined ca-spin text-[20px]">progress_activity</span>';
  const DEFAULTS = { cut_silence: true, silence_level: 'media', captions: true, aspect: 'original', music: false, music_id: null, denoise: false, auto_zoom: false, brand: false, color: null, cut_engine: 'vidlote', cut_motion: false, legenda_precisa: false, motion: false, foco_falante: false, movimento: false, apoio: false, apoio_pb: false, sem_efeitos: false };
  const OPT_KEYS = Object.keys(DEFAULTS);
  const NEED_AUDIO = ['cut_silence', 'captions'];
  // ajustes que vão para a prévia grande (o resto vem do formato)
  const EXTRAS = ['cut_silence', 'silence_level', 'captions', 'music', 'music_id', 'denoise', 'movimento', 'foco_falante', 'brand', 'color', 'apoio', 'apoio_pb', 'sem_efeitos'];
  const APOIO_EXT = ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi'];
  // O plugin de formulários do Tailwind sobrescreve .ca-toggle: estas classes devolvem o visual do toggle.
  const TOGGLE_FIX = 'w-10 h-[22px] rounded-full border-0 bg-surface-container-highest text-[#7C5CFF] checked:bg-none focus:ring-0 focus:ring-offset-0 focus:outline-none';
  // cor discreta: só os 4 controles mais usados (o resto continua no painel completo do CapCut, em Predefinições)
  const COR_RAPIDA = [['brilho', 'Brilho'], ['contraste', 'Contraste'], ['saturacao', 'Saturação'], ['temperatura', 'Temperatura']];

  const clean = (o) => { const r = {}; OPT_KEYS.forEach((k) => { r[k] = (o && o[k] !== undefined) ? o[k] : DEFAULTS[k]; }); return r; };
  const same = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
  const semRef = (n) => String(n || '').replace(/^Ref\.\s*/, '');

  function storeKey(id) { return 'ca-editar-' + id; }
  function loadDraft(id) { try { const s = sessionStorage.getItem(storeKey(id)); return s ? JSON.parse(s) : null; } catch (_) { return null; } }
  function saveDraft(id, data) { try { sessionStorage.setItem(storeKey(id), JSON.stringify(data)); } catch (_) { /* sem armazenamento */ } }
  function dropDraft(id) { try { sessionStorage.removeItem(storeKey(id)); } catch (_) { /* nada */ } }

  CA.view('editar', {
    menu: 'novo',
    async render(ctx) {
      const id = ctx.params[0];
      if (!id) { location.replace('#/novo'); return; }
      ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16"><div class="h-8 w-80 rounded-lg ca-shimmer mb-space-lg"></div>
        <div class="flex flex-wrap gap-space-sm">${'<div class="w-[150px] h-[270px] rounded-xl ca-shimmer"></div>'.repeat(5)}</div></div>`;

      const [up, presets, cap, music, brand, fromJob, tools, formatosTodos] = await Promise.all([
        CA.api(`/api/uploads/${encodeURIComponent(id)}`),
        CA.api('/api/presets').catch(() => []),
        CA.api('/api/caption-style').catch(() => null),
        CA.api('/api/music').catch(() => ({ items: [] })),
        CA.api('/api/brand').catch(() => null),
        ctx.query.from ? CA.api(`/api/jobs/${encodeURIComponent(ctx.query.from)}`).catch(() => null) : Promise.resolve(null),
        CA.api('/api/ferramentas').catch(() => null),
        CA.api('/api/formatos').catch(() => []),
      ]);
      if (ctx.gone) return;
      let apoioItens = await CA.api(`/api/uploads/${encodeURIComponent(id)}/apoio`).catch(() => []);
      if (ctx.gone) return;
      const hasAE = !!(tools && tools.auto_editor && tools.auto_editor.instalado);
      const hasWX = !!(tools && tools.whisperx && tools.whisperx.instalado);
      const formatos = formatosTodos.filter((f) => !(f.options && f.options.motion));
      const especiais = formatosTodos.filter((f) => f.options && f.options.motion);
      const todosFormatos = formatosTodos;
      function fixTools() {
        if (!hasAE) { opts.cut_engine = 'vidlote'; opts.cut_motion = false; }
        if (!hasWX) opts.legenda_precisa = false;
        if (opts.cut_engine !== 'auto-editor') opts.cut_motion = false;
      }

      const musicItems = (music && music.items) || [];
      const baseStyles = (cap && cap.base_styles) || [];
      const capStyle = cap && cap.style;
      const hasAudio = up.has_audio !== false;
      const b = brand || {};
      const temMarca = !!(b.logo || b.intro || b.outro);

      // Estado: ?from > ?preset > rascunho desta sessão (voltar de outra tela) > padrão
      let opts = clean(DEFAULTS);
      let activePreset = null;
      let activeFormato = null;
      let saida = up.width > up.height ? 'horizontal' : 'vertical';
      let legendaSel = null;          // null = a do formato, '' = sem legenda, nome = estilo escolhido
      let fase = 'formato';           // 'formato' ou 'editor'
      let barraAberta = false;
      const draft = loadDraft(id);
      if (fromJob && fromJob.options) {
        opts = clean(fromJob.options); fase = 'editor';
      } else if (ctx.query.preset && presets.find((p) => p.id === ctx.query.preset)) {
        const p = presets.find((x) => x.id === ctx.query.preset);
        opts = clean(p.options); activePreset = p.id; fase = 'editor';
      } else if (draft && draft.opts) {
        opts = clean(draft.opts); activePreset = draft.preset || null; activeFormato = draft.formato || null;
        saida = draft.saida || saida; legendaSel = draft.legenda === undefined ? null : draft.legenda;
        fase = draft.fase === 'editor' ? 'editor' : 'formato';
      }
      if (!hasAudio) NEED_AUDIO.forEach((k) => { opts[k] = false; });
      fixTools();
      if (opts.music && !opts.music_id && musicItems.length) opts.music_id = musicItems[0].id;
      if (opts.music_id && !musicItems.find((m) => m.id === opts.music_id)) opts.music_id = musicItems.length ? musicItems[0].id : null;
      if (fase === 'editor' && !opts.motion) opts.aspect = aspectoDaSaida(activeFormato && todosFormatos.find((x) => x.id === activeFormato));

      const stem = (up.name || 'video').replace(/\.[^.]+$/, '');

      ctx.main.innerHTML = `<div id="ed-root" class="px-space-lg py-space-md pb-16 flex flex-col gap-space-md"></div>`;
      const root = CA.$('#ed-root', ctx.main);
      const $ = (s) => CA.$(s, root);

      function persist() { saveDraft(id, { opts, preset: activePreset, formato: activeFormato, saida, legenda: legendaSel, fase }); }

      function aspectoDaSaida(f) {
        const a = f && f.options && f.options.aspect;
        if (saida === 'fundo') return up.width > up.height ? 'fundo' : '9:16';   // deitado inteiro no 9:16, fundo desfocado
        if (a === 'cinema' && saida === 'vertical') return 'cinema';
        if (saida === 'vertical') return '9:16';
        return up.width >= up.height ? 'original' : '16:9';
      }
      const formatoAtual = () => (activeFormato && todosFormatos.find((x) => x.id === activeFormato)) || null;

      // ---------------------------------------------------------------- prévias (cache por combinação)
      const previas = {};
      let seqCartoes = 0;
      let pedidoPrevia = 0;
      const chaveCartao = (f) => `c|${f.id}|${saida}|${legendaSel === null ? '*' : legendaSel}`;
      const extrasAtuais = () => { const o = {}; EXTRAS.forEach((k) => { o[k] = opts[k]; }); return o; };
      const chaveGrande = () => `g|${activeFormato || ''}|${saida}|${legendaSel === null ? '*' : legendaSel}|${JSON.stringify(extrasAtuais())}`;

      async function pedir(k, body) {
        if (previas[k]) return previas[k];
        const r = await CA.api(`/api/uploads/${encodeURIComponent(id)}/previa`, { method: 'POST', body });
        previas[k] = r.url;
        return r.url;
      }
      const pedirCartao = (f) => pedir(chaveCartao(f), { formato: f.id, saida, ...(legendaSel !== null ? { legenda: legendaSel } : {}) });

      // ---------------------------------------------------------------- topo (comum às duas partes)
      function topoHTML() {
        const passo = (n, nome, on) => `<span class="flex items-center gap-1.5 ${on ? 'text-primary font-semibold' : 'text-on-surface-variant/70'}">
          <span class="w-5 h-5 rounded-full ${on ? 'bg-primary/20' : 'bg-surface-container-high'} flex items-center justify-center font-code-sm text-[10px]">${n}</span><span>${nome}</span></span>`;
        const sep = '<span class="material-symbols-outlined text-[16px] text-outline">chevron_right</span>';
        return `<nav aria-label="Etapas" class="flex flex-wrap items-center gap-space-sm font-label-md text-label-md">
            <a href="#/novo">${passo('01', 'Enviar vídeo', false)}</a>${sep}
            ${fase === 'editor' ? `<button type="button" data-fase="formato">${passo('02', 'Formato', false)}</button>` : passo('02', 'Formato', true)}${sep}
            ${passo('03', 'Ajustar e gerar', fase === 'editor')}
          </nav>`;
      }
      function saidaHTML() {
        return `<div class="flex w-fit rounded-full bg-surface-container p-0.5">${[['vertical', 'Vertical (Shorts)', 'stay_current_portrait'], ['fundo', 'Shorts com fundo', 'picture_in_picture'], ['horizontal', 'Horizontal', 'stay_current_landscape']]
          .map(([v, nome, ic]) => `<button type="button" data-saida="${v}" class="flex items-center gap-1 px-3 py-1 rounded-full font-label-md text-label-md transition-colors ${saida === v
            ? 'bg-primary text-white' : 'text-on-surface-variant hover:text-on-surface'}"><span class="material-symbols-outlined text-[16px]">${ic}</span>${nome}</button>`).join('')}</div>`;
      }
      function legendasHTML() {
        const refs = baseStyles.filter((s) => s.formato).map((s) => s.name);
        const outras = baseStyles.filter((s) => !s.formato).map((s) => s.name);
        const chip = (k, nome) => `<button type="button" data-legenda="${k === null ? '*' : esc(k)}" ${!hasAudio && k !== '' ? 'disabled' : ''} class="px-space-sm py-1.5 rounded-full font-label-md text-label-md transition-colors disabled:opacity-40 ${legendaSel === k
          ? 'bg-primary text-white' : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'}">${esc(nome)}</button>`;
        const outraSel = legendaSel && outras.includes(legendaSel);
        return `<div class="flex flex-wrap items-center gap-space-xs">
            ${chip(null, activeFormato || fase === 'formato' ? 'Do formato' : 'Padrão')}${refs.map((n) => chip(n, semRef(n))).join('')}
            ${outras.length ? `<div class="relative">
              <select id="ed-outra-legenda" ${hasAudio ? '' : 'disabled'} class="bg-none h-[34px] pl-3 pr-8 rounded-full font-label-md text-label-md border-none appearance-none cursor-pointer focus:ring-1 focus:ring-primary ${outraSel ? 'bg-primary text-white' : 'bg-surface-container text-on-surface-variant'}">
                <option value="">Outras…</option>
                ${outras.map((n) => `<option value="${esc(n)}" ${n === legendaSel ? 'selected' : ''}>${esc(n)}</option>`).join('')}
              </select><span class="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[16px]">expand_more</span></div>` : ''}
            ${chip('', 'Sem legenda')}
            <a href="#/legenda?back=${encodeURIComponent('editar/' + id)}" class="font-label-md text-label-md text-primary hover:text-primary-fixed-dim flex items-center gap-1 px-1"><span class="material-symbols-outlined text-[16px]">tune</span>Personalizar</a>
          </div>`;
      }

      // ---------------------------------------------------------------- 1ª parte: formato
      function cartaoVideo(f) {
        const url = previas[chaveCartao(f)];
        if (url) return `<video src="${esc(url)}" muted loop autoplay playsinline class="absolute inset-0 w-full h-full object-cover bg-black"></video>`;
        const gen = f.previa ? `<video src="${esc(f.previa)}" muted loop autoplay playsinline preload="metadata" class="absolute inset-0 w-full h-full object-contain bg-black opacity-40"></video>` : '';
        return gen + '<span class="absolute inset-0 flex flex-col items-center justify-center gap-1 text-on-surface"><span class="material-symbols-outlined text-[22px] animate-spin text-primary">progress_activity</span><span class="font-label-xs text-[10px]">no seu vídeo…</span></span>';
      }
      function cartaoHTML(attr, on, midia, nome, desc) {
        const larg = saida !== 'horizontal' ? 'w-[150px]' : 'w-[230px]';
        return `<button type="button" ${attr} title="${esc(desc || '')}" class="${larg} text-left flex flex-col gap-1 p-1.5 rounded-xl transition-all ${on
          ? 'bg-primary-container/20 ring-2 ring-primary' : 'bg-surface-container hover:bg-surface-container-high'}">
          ${midia}<span class="px-1 font-title-sm text-[13px] text-on-surface font-semibold leading-tight">${esc(nome)}</span></button>`;
      }
      function renderFormato() {
        const asp = saida !== 'horizontal' ? 'aspect-[9/16]' : 'aspect-video';
        const cards = formatos.map((f) => cartaoHTML(`data-formato="${esc(f.id)}"`, f.id === activeFormato,
          `<span data-cartao="${esc(f.id)}" class="relative w-full ${asp} rounded-lg overflow-hidden bg-black">${cartaoVideo(f)}</span>`, f.nome, f.desc));
        const pres = presets.map((p) => `<button type="button" data-preset="${esc(p.id)}" title="${esc(CA.optSummary(p.options || {}).map((o) => o.label).join(', '))}" class="flex items-center gap-1.5 px-space-sm py-1.5 rounded-full font-label-md text-label-md transition-colors ${p.id === activePreset
          ? 'bg-primary text-white' : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'}"><span class="material-symbols-outlined text-[16px]">${esc(p.icon || 'tune')}</span>${esc(p.name)}</button>`);
        root.innerHTML = `${topoHTML()}
          <div class="flex flex-wrap items-center justify-between gap-space-sm max-w-[1100px]">
            <h1 class="font-headline-md text-headline-md text-on-surface">Escolha o formato</h1>${saidaHTML()}
          </div>
          <div id="ed-formatos" class="flex flex-wrap gap-space-sm">${cards.join('')}</div>
          ${pres.length ? `<div class="flex flex-wrap items-center gap-space-xs"><span class="font-label-md text-label-md text-on-surface-variant pr-1">Suas predefinições</span>${pres.join('')}</div>` : ''}
          <div class="flex flex-col gap-space-xs">
            <span class="font-label-md text-label-md text-on-surface font-semibold">Legenda ${hasAudio ? '' : '<span class="font-normal text-on-surface-variant">(vídeo sem áudio)</span>'}</span>
            ${legendasHTML()}
          </div>
          ${especiais.length ? `<div class="flex flex-col gap-space-xs">
            <span class="font-label-md text-label-md text-on-surface font-semibold">Efeitos especiais</span>
            <div class="flex flex-wrap gap-space-xs">${especiais.map((f) => `<button type="button" data-formato="${esc(f.id)}" title="${esc(f.desc)}" class="flex items-center gap-1.5 px-space-sm py-1.5 rounded-full font-label-md text-label-md transition-colors ${f.id === activeFormato
              ? 'bg-primary text-white' : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'}"><span class="material-symbols-outlined text-[16px]">animation</span>${esc(f.nome)}</button>`).join('')}</div>
          </div>` : ''}
          ${up.duration >= 45 ? `<a href="#/shorts/${encodeURIComponent(up.id)}" class="w-fit font-label-md text-label-md text-primary hover:text-primary-fixed-dim flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">smart_display</span>Vídeo longo: fazer cortes para Shorts</a>` : ''}`;
        gerarCartoes();
      }
      // uma prévia de cartão por vez (PC nunca a 100%), começando pelo escolhido
      async function gerarCartoes() {
        const n = ++seqCartoes;
        const ordem = [...formatos].sort((a, c) => (c.id === activeFormato) - (a.id === activeFormato));
        for (const f of ordem) {
          if (ctx.gone || n !== seqCartoes || fase !== 'formato') return;
          if (previas[chaveCartao(f)]) continue;
          try { await pedirCartao(f); } catch (_) { continue; }
          if (ctx.gone || n !== seqCartoes || fase !== 'formato') return;
          const el = root.querySelector(`[data-cartao="${CSS.escape(f.id)}"]`);
          if (el) el.innerHTML = cartaoVideo(f);
        }
      }

      // ---------------------------------------------------------------- 2ª parte: editor estilo CapCut
      function toggleHTML(key, on, dis) {
        return `<input type="checkbox" class="ca-toggle ${TOGGLE_FIX} flex-shrink-0" data-opt="${key}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}>`;
      }
      function itemHTML(key, icon, nome, extra, dis, aviso) {
        const on = !!opts[key] && !dis;
        return `<div class="flex flex-col gap-2 py-space-sm border-b border-surface-variant/40 ${dis ? 'opacity-50' : ''}">
          <label class="flex items-center justify-between gap-2 ${dis ? 'cursor-not-allowed' : 'cursor-pointer'}">
            <span class="flex items-center gap-2 font-label-md text-label-md text-on-surface"><span class="material-symbols-outlined text-[18px] ${on ? 'text-primary' : 'text-outline'}">${icon}</span>${nome}</span>
            ${toggleHTML(key, on, dis)}
          </label>
          ${aviso ? `<span class="font-body-sm text-[12px] text-on-surface-variant">${aviso}</span>` : ''}
          ${on && extra ? extra : ''}
        </div>`;
      }
      // biblioteca de apoio: imagens e vídeos do dono que entram quando a fala cita a etiqueta
      function apoioAvisoHTML() {
        return `<span>${apoioItens.length ? `${apoioItens.length} ${apoioItens.length === 1 ? 'item' : 'itens'}. ` : 'Vazia. '}Entra quando a fala cita a etiqueta (por padrão, o nome do arquivo).</span>
          <label class="w-fit px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md flex items-center gap-1 cursor-pointer"><span class="material-symbols-outlined text-[16px]">add_photo_alternate</span>Adicionar imagens e vídeos
            <input id="ed-apoio-file" type="file" multiple class="hidden" accept="${APOIO_EXT.map((e) => '.' + e).join(',')},image/*,video/*"></label>`;
      }
      function apoioExtraHTML() {
        if (!apoioItens.length) return '';
        const lista = apoioItens.map((a) => `<div class="flex items-center gap-2">
            <img src="${esc(a.thumb)}" alt="" class="w-9 h-9 rounded object-cover bg-black flex-shrink-0">
            <input type="text" data-apoio-et="${esc(a.id)}" value="${esc(a.etiqueta || '')}" placeholder="etiqueta (sem etiqueta não entra)" title="${esc(a.nome)}" class="min-w-0 flex-1 h-8 px-2 rounded-lg bg-surface-container text-on-surface font-body-sm text-[12px] border-none focus:ring-1 focus:ring-primary">
            <button type="button" data-apoio-del="${esc(a.id)}" title="Tirar da biblioteca" class="w-6 h-6 rounded hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant flex-shrink-0"><span class="material-symbols-outlined text-[16px]">close</span></button></div>`).join('');
        return `<div class="flex flex-col gap-1.5">${lista}
          <label class="flex items-center justify-between gap-2 cursor-pointer pt-1"><span class="font-body-sm text-[12px] text-on-surface-variant">Apoio em preto e branco</span>${toggleHTML('apoio_pb', !!opts.apoio_pb, false)}</label></div>`;
      }
      async function adicionarApoio(files) {
        const lista = Array.from(files || []).filter((f) => APOIO_EXT.includes((f.name.split('.').pop() || '').toLowerCase()));
        if (!lista.length) { CA.toast('Solte imagens (PNG, JPG, WEBP) ou vídeos (MP4, MOV...).', 'error'); return; }
        let n = 0;
        for (const f of lista) {
          try {
            const a = await CA.upload(`/api/uploads/${encodeURIComponent(id)}/apoio?name=${encodeURIComponent(f.name)}`, f, () => {});
            if (ctx.gone) return;
            apoioItens.push(a); n++;
          } catch (e) { if (!ctx.gone) CA.toast(`${f.name}: ${e.message}`, 'error'); }
        }
        if (n && !ctx.gone) { opts.apoio = true; barraAberta = true; if (fase === 'editor') { renderEditor(); } CA.toast(`${n} ${n === 1 ? 'item entrou' : 'itens entraram'} na biblioteca de apoio.`, 'ok'); persist(); }
      }
      function barraHTML() {
        const niveis = `<div class="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-surface-container-lowest">${CA.SILENCE_LEVELS.map((l) => `<button type="button" data-level="${l.key}" class="py-1 rounded-md font-label-xs text-label-xs ${opts.silence_level === l.key
          ? 'bg-[#8874e4] text-white font-semibold' : 'text-on-surface-variant hover:text-on-surface'}">${esc(l.label)}</button>`).join('')}</div>`;
        const musica = musicItems.length ? `<div class="relative"><select id="ed-music" class="bg-none w-full h-9 px-2 pr-8 rounded-lg bg-surface-container text-on-surface font-body-sm text-body-sm appearance-none border-none focus:ring-1 focus:ring-primary cursor-pointer">
            ${musicItems.map((m) => `<option value="${esc(m.id)}" ${m.id === opts.music_id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
            <span class="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[18px] text-on-surface-variant">expand_more</span></div>` : '';
        const c = CA.colorNormalize(opts.color);
        const cor = `<div class="flex flex-col gap-1.5">${COR_RAPIDA.map(([k, nome]) => `<label class="grid grid-cols-[84px_1fr_28px] items-center gap-2">
            <span class="font-body-sm text-[12px] text-on-surface-variant">${nome}</span>
            <input type="range" class="ca-range" data-cor="${k}" min="-50" max="50" step="1" value="${c[k]}">
            <span data-cor-num="${k}" class="font-code-sm text-[11px] text-on-surface text-right">${c[k]}</span></label>`).join('')}
            <button type="button" data-cor-zerar class="w-fit font-label-xs text-label-xs text-primary hover:text-primary-fixed-dim">Zerar cor</button></div>`;
        const corOn = !!(opts.color && opts.color.ativo);
        return `<aside id="ed-barra" class="w-[300px] flex-shrink-0 bg-surface-container-low rounded-xl p-space-md flex flex-col shadow-xl self-start">
          <div class="flex items-center justify-between pb-space-xs">
            <span class="font-title-sm text-title-sm text-on-surface font-semibold">Ajustes</span>
            <button type="button" data-fechar-barra class="w-7 h-7 rounded-lg hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant" title="Fechar"><span class="material-symbols-outlined text-[18px]">close</span></button>
          </div>
          ${itemHTML('cut_silence', 'content_cut', 'Cortar silêncios', niveis, !hasAudio, !hasAudio ? 'Precisa de áudio com fala.' : '')}
          ${itemHTML('music', 'music_note', 'Música de fundo', musica, !musicItems.length, !musicItems.length ? 'Biblioteca vazia. <a href="#/musicas" class="text-primary">Adicionar músicas</a>' : '')}
          ${itemHTML('denoise', 'graphic_eq', 'Remover ruído', '', !hasAudio)}
          ${itemHTML('movimento', 'motion_photos_on', 'Zoom e movimento', '', false)}
          ${itemHTML('foco_falante', 'record_voice_over', 'Câmera em quem fala', '', false)}
          ${itemHTML('sem_efeitos', 'volume_off', 'Sem efeitos sonoros', '', false, 'Só a voz: você põe os sons no CapCut.')}
          ${itemHTML('apoio', 'perm_media', 'Biblioteca de apoio', apoioExtraHTML(), !hasAudio, apoioAvisoHTML())}
          ${itemHTML('brand', 'verified', 'Minha marca', '', !temMarca, !temMarca ? 'Nada configurado. <a href="#/marca" class="text-primary">Configurar</a>' : '')}
          <div class="flex flex-col gap-2 py-space-sm">
            <label class="flex items-center justify-between gap-2 cursor-pointer">
              <span class="flex items-center gap-2 font-label-md text-label-md text-on-surface"><span class="material-symbols-outlined text-[18px] ${corOn ? 'text-primary' : 'text-outline'}">palette</span>Ajustes de cor</span>
              <input type="checkbox" class="ca-toggle ${TOGGLE_FIX} flex-shrink-0" data-cor-ativo ${corOn ? 'checked' : ''}>
            </label>
            ${corOn ? cor : ''}
          </div>
          <div class="flex flex-col gap-space-xs pt-space-sm">
            <button id="ed-go" type="button" class="w-full px-space-md py-3 rounded-xl ca-gradient text-white hover:brightness-110 active:scale-95 shadow-[0_4px_20px_rgba(124,92,255,0.4)] transition-all font-title-sm text-title-sm font-bold flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-wait">
              <span class="material-symbols-outlined text-[20px]">download</span><span>Gerar e baixar</span></button>
            <button id="ed-save" type="button" class="w-fit self-center font-label-md text-label-md text-on-surface-variant hover:text-on-surface flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">bookmark_border</span>Salvar como predefinição</button>
          </div>
        </aside>`;
      }
      function rotuloEditor() {
        const f = formatoAtual();
        const p = activePreset && presets.find((x) => x.id === activePreset);
        const nome = f ? f.nome : (p ? p.name : 'Sem formato');
        const leg = !opts.captions ? 'sem legenda' : (legendaSel ? semRef(legendaSel)
          : (f ? (f.caption_style ? semRef(f.caption_style.name) : 'sem legenda') : semRef(capStyle && capStyle.name)));
        return `${nome} · legenda ${leg}`;
      }
      function renderEditor() {
        seqCartoes++;   // para as prévias dos cartões: a fila fica livre para a prévia grande
        const vert = saida !== 'horizontal';
        const player = vert ? 'h-[min(64vh,640px)] aspect-[9/16]' : 'w-full max-w-[860px] aspect-video';
        const f = formatoAtual();
        const semPrevia = !!(f && f.options && f.options.motion) || opts.motion;
        root.innerHTML = `${topoHTML()}
          <div class="flex flex-wrap items-center gap-space-sm">
            <button type="button" data-fase="formato" class="flex items-center gap-1 px-space-sm py-1.5 rounded-full bg-surface-container hover:bg-surface-container-high font-label-md text-label-md text-on-surface"><span class="material-symbols-outlined text-[16px]">arrow_back</span>Trocar formato</button>
            ${saidaHTML()}
          </div>
          <div class="flex flex-col gap-space-xs">${legendasHTML()}</div>
          <div class="flex flex-col lg:flex-row gap-space-lg items-start justify-center">
            <div class="flex flex-col items-center gap-space-xs min-w-0">
              <div id="ed-player" class="relative ${player} rounded-xl overflow-hidden bg-black shadow-2xl cursor-pointer" title="Clique para ajustar">
                <video id="ed-video" class="w-full h-full object-contain" playsinline loop preload="metadata" poster="/api/uploads/${esc(up.id)}/thumb" src="/api/uploads/${esc(up.id)}/video"></video>
                <div id="ed-carregando" style="display:none" class="absolute inset-0 bg-black/60 flex-col items-center justify-center gap-2 text-white pointer-events-none">
                  <span class="material-symbols-outlined text-[32px] animate-spin">progress_activity</span>
                  <span class="font-label-md text-label-md">Atualizando a prévia…</span>
                </div>
                ${barraAberta ? '' : '<span class="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 text-white font-label-xs text-label-xs backdrop-blur pointer-events-none whitespace-nowrap">Clique no vídeo para ajustar</span>'}
              </div>
              <span id="ed-rotulo" class="font-label-xs text-label-xs text-on-surface-variant">${esc(rotuloEditor())}${semPrevia ? ' · sem prévia rápida (mostrando o original)' : ''}${hasAudio ? '' : ' · vídeo sem áudio'}</span>
            </div>
            ${barraAberta ? barraHTML() : ''}
          </div>`;
        const v = $('#ed-video');
        $('#ed-player').addEventListener('click', () => {
          if (v.paused) v.play().catch(() => {}); else v.pause();
          if (!barraAberta) { barraAberta = true; renderEditor(); }
        });
        if (!semPrevia) atualizarPrevia();
      }

      let tPrevia = null;
      function atualizarPrevia(espera = 0) {
        clearTimeout(tPrevia);
        tPrevia = setTimeout(verPrevia, espera);
      }
      async function verPrevia() {
        if (fase !== 'editor' || ctx.gone) return;
        const f = formatoAtual();
        if ((f && f.options && f.options.motion) || opts.motion) return;
        const n = ++pedidoPrevia;
        const carregando = $('#ed-carregando');
        if (carregando) carregando.style.display = 'flex';
        try {
          const body = { formato: activeFormato || '', saida, opcoes: extrasAtuais() };
          if (legendaSel !== null) body.legenda = legendaSel;
          const url = await pedir(chaveGrande(), body);
          if (ctx.gone || n !== pedidoPrevia || fase !== 'editor') return;
          const v = $('#ed-video');
          if (!v) return;
          v.removeAttribute('poster');
          v.src = url;
          v.play().catch(() => {});
        } catch (e) {
          if (n === pedidoPrevia && !ctx.gone) CA.toast(e.message || 'Não foi possível gerar a prévia.', 'error');
        } finally {
          const c = $('#ed-carregando');
          if (n === pedidoPrevia && c) c.style.display = 'none';
        }
      }
      // troca só a barra (sem recarregar o vídeo) e pede a prévia nova
      function mudou(espera = 350) {
        if (activePreset) {
          const p = presets.find((x) => x.id === activePreset);
          if (!p || !same(p.options, opts)) activePreset = null;
        }
        persist();
        const barra = $('#ed-barra');
        if (barra) barra.outerHTML = barraHTML();
        const rot = $('#ed-rotulo');
        if (rot) rot.textContent = rotuloEditor();
        atualizarPrevia(espera);
      }

      function render() { if (fase === 'editor') renderEditor(); else renderFormato(); }

      function abrirEditor() {
        fase = 'editor';
        persist();
        render();
      }
      function aplicarFormato(f) {
        opts = clean({ ...DEFAULTS, ...JSON.parse(JSON.stringify(f.options)) });
        if (!f.options.motion) opts.aspect = aspectoDaSaida(f);
        if (apoioItens.length && !f.options.motion) opts.apoio = true;   // biblioteca com itens: já entra ligada
        if (legendaSel === '') opts.captions = false;
        if (!hasAudio) NEED_AUDIO.forEach((k) => { opts[k] = false; });
        fixTools();
        activePreset = null;
        activeFormato = f.id;
        abrirEditor();
      }
      function aplicarPreset(p) {
        opts = clean(JSON.parse(JSON.stringify(p.options)));
        if (!opts.motion) opts.aspect = aspectoDaSaida(null);
        if (apoioItens.length && !opts.motion) opts.apoio = true;
        if (!hasAudio) NEED_AUDIO.forEach((k) => { opts[k] = false; });
        if (legendaSel === '') opts.captions = false;
        fixTools();
        if (opts.music && !opts.music_id && musicItems.length) opts.music_id = musicItems[0].id;
        activePreset = p.id;
        activeFormato = null;
        abrirEditor();
      }
      function escolherLegenda(k) {
        legendaSel = k;
        opts.captions = legendaSel !== '' && hasAudio;
        persist();
        if (fase === 'editor') {
          const box = root.querySelector('[data-legenda]');
          if (box) box.parentElement.outerHTML = legendasHTML();
          const rot = $('#ed-rotulo');
          if (rot) rot.textContent = rotuloEditor();
          atualizarPrevia();
        } else {
          renderFormato();
        }
      }

      render();

      // ---------------------------------------------------------------- eventos
      // arrastar imagens/vídeos para qualquer lugar da tela de edição = entram na biblioteca de apoio
      const temArquivo = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
      root.addEventListener('dragover', (e) => { if (temArquivo(e)) e.preventDefault(); });
      root.addEventListener('drop', (e) => {
        if (!temArquivo(e) || ctx.gone) return;
        e.preventDefault();
        adicionarApoio(e.dataTransfer.files);
      });

      root.addEventListener('change', async (e) => {
        if (ctx.gone) return;
        const t = e.target;
        if (t.matches && t.matches('input[data-opt]')) {
          opts[t.dataset.opt] = t.checked;
          if (t.dataset.opt === 'music' && t.checked && !opts.music_id && musicItems.length) opts.music_id = musicItems[0].id;
          mudou();
        } else if (t.id === 'ed-apoio-file') {
          const fs = Array.from(t.files || []);
          t.value = '';
          adicionarApoio(fs);
        } else if (t.matches && t.matches('[data-apoio-et]')) {
          const a = apoioItens.find((x) => x.id === t.dataset.apoioEt);
          if (!a) return;
          try {
            const novo = await CA.api(`/api/uploads/${encodeURIComponent(id)}/apoio/${encodeURIComponent(a.id)}`, { method: 'PATCH', body: { etiqueta: t.value } });
            a.etiqueta = novo.etiqueta;
            mudou(250);
          } catch (err) { if (!ctx.gone) CA.toast(err.message, 'error'); }
        } else if (t.id === 'ed-music') {
          opts.music_id = t.value || null;
          mudou();
        } else if (t.id === 'ed-outra-legenda') {
          escolherLegenda(t.value ? t.value : null);
        } else if (t.matches && t.matches('[data-cor-ativo]')) {
          const c = CA.colorNormalize(opts.color);
          c.ativo = t.checked;
          opts.color = c;
          mudou();
        } else if (t.matches && t.matches('[data-cor]')) {
          mudou(150);   // soltou o controle: refaz a prévia
        }
      });
      root.addEventListener('input', (e) => {
        const t = e.target;
        if (!(t.matches && t.matches('[data-cor]'))) return;
        const c = CA.colorNormalize(opts.color);
        c[t.dataset.cor] = Number(t.value) || 0;
        c.ativo = true;
        opts.color = c;
        const num = root.querySelector(`[data-cor-num="${t.dataset.cor}"]`);
        if (num) num.textContent = t.value;
      });

      root.addEventListener('click', async (e) => {
        if (ctx.gone) return;
        const faseBtn = e.target.closest('[data-fase]');
        if (faseBtn) { fase = 'formato'; persist(); render(); return; }
        const fBtn = e.target.closest('[data-formato]');
        if (fBtn) { const f = todosFormatos.find((x) => x.id === fBtn.dataset.formato); if (f) aplicarFormato(f); return; }
        const pBtn = e.target.closest('[data-preset]');
        if (pBtn) { const p = presets.find((x) => x.id === pBtn.dataset.preset); if (p) aplicarPreset(p); return; }
        const saBtn = e.target.closest('[data-saida]');
        if (saBtn) {
          if (saida === saBtn.dataset.saida) return;
          saida = saBtn.dataset.saida;
          if (!opts.motion) opts.aspect = aspectoDaSaida(formatoAtual());
          persist();
          render();
          return;
        }
        const leBtn = e.target.closest('[data-legenda]');
        if (leBtn) { const k = leBtn.dataset.legenda; escolherLegenda(k === '*' ? null : k); return; }
        if (e.target.closest('[data-fechar-barra]')) { barraAberta = false; renderEditor(); return; }
        const apDel = e.target.closest('[data-apoio-del]');
        if (apDel) {
          const aid = apDel.dataset.apoioDel;
          try {
            await CA.api(`/api/uploads/${encodeURIComponent(id)}/apoio/${encodeURIComponent(aid)}`, { method: 'DELETE' });
            apoioItens = apoioItens.filter((x) => x.id !== aid);
            mudou(250);
          } catch (err) { if (!ctx.gone) CA.toast(err.message, 'error'); }
          return;
        }
        const lBtn = e.target.closest('[data-level]');
        if (lBtn) { opts.silence_level = lBtn.dataset.level; mudou(); return; }
        if (e.target.closest('[data-cor-zerar]')) {
          const c = CA.colorDefault();
          opts.color = c;
          mudou();
          return;
        }
        if (e.target.closest('#ed-save')) { salvarPreset(e.target.closest('#ed-save')); return; }
        if (e.target.closest('#ed-go')) gerar(e.target.closest('#ed-go'));
      });

      async function salvarPreset(btn) {
        const name = await CA.prompt('Salvar como predefinição', { label: 'Nome da predefinição', value: '', ok: 'Salvar' });
        if (!name || ctx.gone) return;
        btn.disabled = true;
        try {
          const p = await CA.api('/api/presets', { method: 'POST', body: { name, options: opts } });
          if (ctx.gone) return;
          presets.push(p);
          activePreset = p.id;
          persist();
          CA.toast(`Predefinição "${p.name}" salva.`, 'ok');
        } catch (err) {
          if (!ctx.gone) CA.toast(err.message, 'error');
        } finally {
          if (!ctx.gone) btn.disabled = false;
        }
      }

      async function gerar(btn) {
        if (opts.music && !opts.music_id) {
          CA.toast('Escolha uma música da biblioteca ou desligue a música de fundo.', 'error');
          return;
        }
        const old = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `${SPIN}<span>Enviando…</span>`;
        try {
          const body = { upload_id: up.id, options: opts, name: stem };
          const p = activePreset && presets.find((x) => x.id === activePreset);
          if (p && same(p.options, opts)) body.preset_id = p.id;
          const fmt = formatoAtual();
          if (fmt) {
            body.formato_nome = fmt.nome;
            if (fmt.caption_style) body.caption_style = fmt.caption_style;
          }
          if (legendaSel) {   // legenda escolhida vale mais que a do formato
            const st = baseStyles.find((s) => s.name === legendaSel);
            if (st) body.caption_style = st;
          }
          const job = await CA.api('/api/jobs', { method: 'POST', body });
          dropDraft(id);
          if (ctx.gone) return;
          CA.go(`#/processando/${encodeURIComponent(job.id)}?baixar=1`);
        } catch (err) {
          if (ctx.gone) return;
          CA.toast(err.message, 'error');
          btn.disabled = false;
          btn.innerHTML = old;
        }
      }
    },
  });
})();
