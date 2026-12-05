/* Histórico: todos os vídeos editados, com busca, filtro por status e ações. */
(function () {
  const PAGE = 12;
  const FILTERS = [
    { key: 'all', label: 'Todos', dot: '' },
    { key: 'done', label: 'Prontos', dot: 'bg-tertiary' },
    { key: 'active', label: 'Processando', dot: 'bg-primary animate-pulse' },
    { key: 'error', label: 'Com erro', dot: 'bg-error' },
  ];
  const inFilter = (j, f) => f === 'all'
    || (f === 'done' && j.status === 'done')
    || (f === 'active' && (j.status === 'queued' || j.status === 'processing'))
    || (f === 'error' && (j.status === 'error' || j.status === 'canceled'));
  const isActive = (j) => j.status === 'queued' || j.status === 'processing';
  const spin = '<span class="material-symbols-outlined ca-spin text-[18px]">progress_activity</span>';
  const dismissed = new Set(); // banners de erro fechados nesta sessão

  function emptyHTML() {
    const step = (n, color, title, text) => `
      <div class="flex flex-col items-start text-left p-space-md rounded-xl bg-surface-container-lowest shadow-sm hover:bg-surface-container transition-colors">
        <div class="w-7 h-7 rounded-lg bg-surface-container-high flex items-center justify-center mb-space-sm"><span class="font-code-sm text-code-sm ${color} font-bold">${n}</span></div>
        <span class="font-title-sm text-title-sm font-semibold text-on-surface mb-1">${title}</span>
        <p class="font-body-sm text-body-sm text-on-surface-variant">${text}</p>
      </div>`;
    return `
    <div class="relative w-full">
      <div class="absolute -top-12 left-1/2 -translate-x-1/2 w-3/4 max-w-4xl h-52 bg-gradient-to-r from-primary/10 via-secondary/5 to-transparent blur-3xl pointer-events-none rounded-full"></div>
      <div class="relative w-full rounded-xl bg-surface-container-low shadow-sm flex flex-col items-center justify-center text-center px-space-md py-space-xl md:py-24 overflow-hidden">
        <div class="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
          <div class="w-[520px] h-[520px] rounded-full bg-surface-container-lowest/50"></div>
          <div class="absolute w-[360px] h-[360px] rounded-full bg-surface-container/30"></div>
        </div>
        <div class="relative z-10 flex flex-col items-center max-w-xl mx-auto">
          <a href="#/novo" class="relative mb-space-lg group">
            <div class="w-24 h-24 rounded-full bg-surface-container-high/60 flex items-center justify-center shadow-lg transition-transform duration-300 group-hover:scale-105">
              <svg class="w-12 h-12 text-primary" fill="none" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                <rect class="text-primary/70" height="26" rx="3" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" width="36" x="6" y="14"></rect>
                <path class="text-secondary" d="M6 14L38 8L42 14" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2"></path>
                <path d="M14 12.5L17 7.5" stroke="currentColor" stroke-linecap="round" stroke-width="2"></path>
                <path d="M24 10.5L27 5.5" stroke="currentColor" stroke-linecap="round" stroke-width="2"></path>
                <path d="M34 8.5L37 3.5" stroke="currentColor" stroke-linecap="round" stroke-width="2"></path>
                <circle class="text-outline" cx="16" cy="27" r="4.5" stroke="currentColor" stroke-width="2"></circle>
                <circle class="text-tertiary" cx="16" cy="27" fill="currentColor" r="1.5"></circle>
                <circle class="text-outline" cx="32" cy="27" r="4.5" stroke="currentColor" stroke-width="2"></circle>
                <circle class="text-tertiary" cx="32" cy="27" fill="currentColor" r="1.5"></circle>
                <path class="text-primary" d="M21 27H27" stroke="currentColor" stroke-dasharray="2 2" stroke-width="1.8"></path>
              </svg>
            </div>
            <div class="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-gradient-to-tr from-primary-container to-secondary flex items-center justify-center shadow-md">
              <span class="material-symbols-outlined text-surface-container-lowest text-[18px]">content_cut</span>
            </div>
          </a>
          <h2 class="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight mb-space-xs">Nenhum vídeo editado ainda</h2>
          <p class="font-body-lg text-body-lg text-on-surface-variant mb-space-lg leading-relaxed">Sua biblioteca está vazia. Envie sua primeira gravação e deixe o app cuidar dos cortes, das legendas e do enquadramento.</p>
          <a href="#/novo" class="group inline-flex items-center gap-space-sm px-space-xl py-3.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-bold shadow-lg shadow-primary-container/25 hover:brightness-110 active:scale-[0.98] transition-all">
            <span class="material-symbols-outlined text-[22px] transition-transform duration-200 group-hover:-translate-y-0.5">cloud_upload</span>
            <span>Enviar primeiro vídeo</span>
          </a>
          <span class="font-label-xs text-label-xs text-outline mt-space-sm tracking-wide">Sem precisar montar nada na linha do tempo</span>
        </div>
        <div class="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-space-md w-full max-w-4xl mt-space-xl pt-space-md">
          ${step('01', 'text-primary', 'Envie o vídeo bruto', 'Gravações de aulas, podcasts ou lives em MP4, MOV ou MKV, até 4K.')}
          ${step('02', 'text-secondary', 'O app corta os silêncios', 'Remove pausas e respiros longos e cria legenda palavra por palavra.')}
          ${step('03', 'text-tertiary', 'Exporte para as redes', 'Baixe o vídeo pronto no formato vertical 9:16 ou horizontal 16:9.')}
        </div>
      </div>
    </div>`;
  }

  function errorBannerHTML(j) {
    return `
    <section data-banner="${CA.esc(j.id)}" class="relative w-full rounded-xl bg-surface-container-lowest p-space-md md:p-space-lg shadow-xl mb-space-lg overflow-hidden ca-fade-in">
      <div class="absolute inset-0 bg-gradient-to-r from-error-container/20 via-surface-container-low to-surface-container-low pointer-events-none"></div>
      <div class="absolute -left-12 -bottom-12 w-48 h-48 rounded-full bg-error/10 blur-2xl pointer-events-none"></div>
      <div class="relative z-10 flex flex-col md:flex-row items-start justify-between gap-space-md">
        <div class="flex items-start gap-space-md min-w-0">
          <div class="w-11 h-11 rounded-xl bg-error-container/40 flex items-center justify-center shrink-0 shadow-sm mt-0.5"><span class="material-symbols-outlined text-error text-[24px]">error</span></div>
          <div class="flex flex-col gap-1 max-w-3xl min-w-0">
            <div class="flex flex-wrap items-center gap-space-xs">
              <span class="font-title-sm text-title-sm font-bold text-on-surface tracking-tight">Falha no último processamento</span>
              <span class="px-2 py-0.5 rounded-full bg-error-container text-error font-label-xs text-label-xs uppercase tracking-wider font-semibold">Erro</span>
            </div>
            <p class="font-body-md text-body-md text-on-surface-variant">Não conseguimos editar este vídeo. ${CA.esc(j.error || '')}</p>
            <div class="flex items-center gap-space-sm pt-1 min-w-0">
              <span class="font-label-xs text-label-xs text-outline shrink-0">Arquivo afetado:</span>
              <span class="font-code-sm text-code-sm text-on-surface bg-surface-container px-2 py-0.5 rounded truncate">${CA.esc(j.upload_name || j.name)}</span>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-space-sm self-end md:self-center shrink-0">
          <button data-act="retry" data-id="${CA.esc(j.id)}" class="flex items-center gap-space-xs px-space-md h-10 rounded-xl bg-error text-on-error font-title-sm text-body-sm hover:brightness-110 active:scale-95 transition-all shadow-md shadow-error/20"><span class="material-symbols-outlined text-[18px]">refresh</span><span>Tentar de novo</span></button>
          <a href="#/novo" class="flex items-center gap-space-xs px-space-md h-10 rounded-xl bg-surface-container-high text-on-surface font-title-sm text-body-sm hover:bg-surface-bright active:scale-95 transition-all"><span class="material-symbols-outlined text-[18px]">upload</span><span>Enviar outro arquivo</span></a>
          <button data-act="close-banner" aria-label="Fechar aviso" class="w-9 h-9 rounded-xl flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container transition-colors ml-1"><span class="material-symbols-outlined text-[20px]">close</span></button>
        </div>
      </div>
    </section>`;
  }

  CA.view('historico', {
    menu: 'historico',
    async render(ctx) {
      const state = { jobs: [], uploads: {}, filter: 'all', q: '', page: 1, newest: true, sig: '' };

      const [jobs, uploads] = await Promise.all([CA.api('/api/jobs'), CA.api('/api/uploads').catch(() => [])]);
      if (ctx.gone) return;
      state.jobs = jobs || [];
      (uploads || []).forEach((u) => { state.uploads[u.id] = u; });

      const durOf = (j) => {
        if (j.result && j.result.duration_after != null) return j.result.duration_after;
        if (j.range) return j.range[1] - j.range[0];
        const u = state.uploads[j.upload_id];
        return u ? u.duration : null;
      };
      const totalSize = () => state.jobs.reduce((s, j) => s + ((j.status === 'done' && j.result && j.result.size) || 0), 0);

      ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16"><div id="h-root"></div></div>`;
      const root = CA.$('#h-root', ctx.main);

      function shell() {
        if (!state.jobs.length) { root.innerHTML = headerHTML() + emptyHTML(); return; }
        root.innerHTML = `
          <div id="h-head">${headerHTML()}</div>
          <div id="h-banner"></div>
          <div class="relative z-10 bg-surface-container-low p-space-md rounded-xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-space-md shadow-sm mb-space-lg">
            <div class="relative flex-1 min-w-[240px]">
              <span class="material-symbols-outlined absolute left-space-md top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none">search</span>
              <input id="h-search" class="w-full h-11 pl-11 pr-space-md bg-surface-container-lowest text-on-surface placeholder:text-outline rounded-xl font-body-md text-body-md border-none focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all shadow-inner" placeholder="Buscar pelo nome do vídeo..." type="text" value="${CA.esc(state.q)}">
            </div>
            <div id="h-filters" class="flex items-center gap-space-xs overflow-x-auto pb-1 lg:pb-0"></div>
            <div class="flex items-center gap-space-xs shrink-0">
              <button id="h-sort" class="h-11 px-space-md bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-xl font-label-md text-label-md font-medium flex items-center gap-space-xs transition-colors shadow-sm">
                <span class="material-symbols-outlined text-[18px] text-primary">swap_vert</span><span id="h-sort-label"></span>
              </button>
            </div>
          </div>
          <div id="h-grid"></div>
          <div id="h-foot"></div>`;
        CA.$('#h-search', root).addEventListener('input', (e) => { state.q = e.target.value; state.page = 1; draw(); });
        CA.$('#h-sort', root).addEventListener('click', () => { state.newest = !state.newest; state.page = 1; draw(); });
        draw();
      }

      function headerHTML() {
        const n = state.jobs.length;
        const size = totalSize();
        return `
        <div class="relative w-full pb-space-lg">
          <div class="absolute -top-24 left-1/4 w-96 h-96 bg-primary-container/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="absolute -top-20 right-10 w-80 h-80 bg-secondary/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-space-md">
            <div class="flex flex-col gap-space-xs">
              <div class="flex items-center gap-space-xs">
                <span class="font-label-xs text-label-xs text-primary font-semibold uppercase tracking-widest bg-surface-container-high px-space-sm py-0.5 rounded-full">Seus vídeos</span>
                <span class="text-outline text-label-xs">•</span>
                <span class="font-code-sm text-code-sm text-tertiary">${n} ${n === 1 ? 'edição' : 'edições'}</span>
              </div>
              <h1 class="font-display-lg text-display-lg text-on-surface tracking-tight font-bold">Histórico de vídeos</h1>
              <p class="font-body-md text-body-md text-on-surface-variant max-w-xl">Todos os vídeos que você editou no Corte Automático, prontos para baixar ou editar de novo.</p>
            </div>
            ${n ? `<div class="bg-surface-container-low px-space-md py-space-sm rounded-xl flex items-center gap-space-md shadow-sm self-start md:self-auto">
              <span class="material-symbols-outlined text-primary text-[22px]">hard_drive</span>
              <div class="flex flex-col">
                <span class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">Vídeos prontos ocupam</span>
                <span class="font-title-sm text-title-sm text-on-surface font-semibold">${size ? CA.fmt.bytes(size) : '0 KB'}</span>
              </div>
            </div>` : ''}
          </div>
        </div>`;
      }

      function cardHTML(j) {
        const st = j.status;
        const dur = durOf(j);
        const r = j.result || {};
        const active = j.steps && j.steps.find((s) => s.status === 'active');
        const prog = Math.round(j.progress || 0);
        const thumbCls = st === 'error' || st === 'canceled' ? 'opacity-40 grayscale' : (isActive(j) ? 'opacity-60' : '');
        let overlay = '<div class="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-surface-container-lowest/30 to-transparent"></div>';
        if (st === 'processing') {
          const dash = 88 - 88 * (prog / 100);
          overlay = `<div class="absolute inset-0 bg-surface-container-lowest/60 backdrop-blur-[2px]"></div>
            <div class="absolute inset-0 flex flex-col items-center justify-center gap-space-xs text-on-surface">
              <div class="relative w-14 h-14 flex items-center justify-center">
                <svg class="w-full h-full -rotate-90" viewBox="0 0 36 36"><circle class="text-surface-container-highest" cx="18" cy="18" fill="none" r="14" stroke="currentColor" stroke-width="3"></circle><circle class="text-tertiary" cx="18" cy="18" fill="none" r="14" stroke="currentColor" stroke-dasharray="88" stroke-dashoffset="${dash.toFixed(1)}" stroke-linecap="round" stroke-width="3" style="transition:stroke-dashoffset .4s"></circle></svg>
                <span class="absolute font-code-sm text-code-sm text-tertiary font-bold">${prog}%</span>
              </div>
              <span class="font-label-xs text-label-xs text-on-surface-variant font-medium tracking-wide">${CA.esc(active ? active.label + '...' : 'Processando...')}</span>
            </div>`;
        } else if (st === 'queued') {
          overlay = `<div class="absolute inset-0 bg-surface-container-lowest/60 backdrop-blur-[2px]"></div>
            <div class="absolute inset-0 flex flex-col items-center justify-center gap-space-xs text-on-surface-variant">
              <span class="material-symbols-outlined text-[36px]">hourglass_top</span>
              <span class="font-label-xs text-label-xs font-medium tracking-wide">Aguardando a vez na fila</span>
            </div>`;
        } else if (st === 'error' || st === 'canceled') {
          overlay = `<div class="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-error-container/20 to-transparent"></div>
            <div class="absolute inset-0 flex flex-col items-center justify-center gap-1 ${st === 'error' ? 'text-error' : 'text-outline'} pointer-events-none">
              <span class="material-symbols-outlined text-[36px]">${st === 'error' ? 'error' : 'block'}</span>
              <span class="font-code-sm text-code-sm font-medium">${st === 'error' ? 'Não foi possível editar' : 'Edição cancelada'}</span>
            </div>`;
        }
        let pill = '';
        if (st === 'done' && r.cuts != null) pill = `<span class="font-label-xs text-label-xs bg-primary/20 text-primary backdrop-blur-md px-2.5 py-1 rounded-full font-bold flex items-center gap-1"><span class="material-symbols-outlined text-[14px]">content_cut</span>${r.cuts} ${r.cuts === 1 ? 'corte' : 'cortes'}</span>`;
        else if (st === 'processing' && j.steps) {
          const vis = j.steps.filter((s) => s.status !== 'skipped');
          const idx = vis.findIndex((s) => s.status === 'active');
          if (idx >= 0) pill = `<span class="font-label-xs text-label-xs bg-tertiary/20 text-tertiary backdrop-blur-md px-2.5 py-1 rounded-full font-bold">Etapa ${idx + 1} de ${vis.length}</span>`;
        }
        const durTxt = st === 'processing' && j.eta != null ? `${CA.fmt.eta(j.eta)} restantes` : (dur != null ? CA.fmt.dur(dur) : '--:--');
        let meta2 = '';
        if (st === 'done' && r.width) meta2 = `${r.width}x${r.height}`;
        else if (st === 'error' && j.error) meta2 = `<span class="text-error">${CA.esc(j.error)}</span>`;
        else if (j.preset_name) meta2 = CA.esc(j.preset_name);
        const nameHover = st === 'error' ? 'group-hover:text-error' : (isActive(j) ? 'group-hover:text-tertiary' : 'group-hover:text-primary');
        let main = '';
        if (st === 'done') {
          main = `<a href="/api/jobs/${CA.esc(j.id)}/video?download=1" data-stop class="flex-1 h-10 px-space-md ca-gradient text-white font-label-md text-label-md font-semibold rounded-xl flex items-center justify-center gap-space-xs hover:brightness-110 shadow-sm transition-all"><span class="material-symbols-outlined text-[18px]">download</span><span>Baixar</span></a>`;
        } else if (isActive(j)) {
          main = `<a href="#/processando/${CA.esc(j.id)}" data-stop class="flex-1 h-10 px-space-md bg-surface-container-high hover:bg-surface-bright text-tertiary font-label-md text-label-md font-semibold rounded-xl flex items-center justify-center gap-space-xs transition-colors"><span class="material-symbols-outlined text-[18px]">hourglass_top</span><span>Ver progresso</span></a>
            <button data-act="cancel" data-id="${CA.esc(j.id)}" class="h-10 px-space-md bg-surface-container-high hover:bg-error-container hover:text-error text-outline transition-colors rounded-xl font-label-md text-label-md font-medium">Cancelar</button>`;
        } else {
          main = `<button data-act="retry" data-id="${CA.esc(j.id)}" class="flex-1 h-10 px-space-md bg-surface-container-high hover:bg-surface-bright text-primary font-label-md text-label-md font-semibold rounded-xl flex items-center justify-center gap-space-xs transition-colors"><span class="material-symbols-outlined text-[18px]">replay</span><span>Tentar de novo</span></button>`;
        }
        return `
        <div data-href="${CA.esc(CA.jobHref(j))}" class="video-card group relative bg-surface-container-low hover:bg-surface-container rounded-xl overflow-hidden transition-all duration-300 shadow-md hover:shadow-xl hover:-translate-y-1 flex flex-col justify-between cursor-pointer">
          <div class="flex flex-col">
            <div class="relative w-full h-56 bg-surface-container-lowest overflow-hidden flex items-center justify-center">
              <span class="material-symbols-outlined text-outline-variant text-[48px]">movie</span>
              <img alt="" loading="lazy" class="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ${thumbCls}" src="/api/jobs/${CA.esc(j.id)}/thumb?v=${j.status === 'done' ? 'pronto' : 'original'}" onerror="this.remove()">
              ${overlay}
              <div class="absolute top-space-md left-space-md rounded-full bg-surface-container-lowest/80 backdrop-blur-md">${CA.statusBadge(st, j.progress)}</div>
              <div class="absolute top-space-md right-space-md px-space-xs py-0.5 rounded bg-surface-container-lowest/70 backdrop-blur-md font-code-sm text-code-sm text-on-surface-variant">${CA.esc(CA.fmt.aspect(j.options ? j.options.aspect : 'original'))}</div>
              <div class="absolute bottom-space-md left-space-md right-space-md flex items-center justify-between text-on-surface">
                <span class="font-code-sm text-code-sm bg-surface-container-lowest/90 backdrop-blur-md px-2 py-0.5 rounded font-medium">${durTxt}</span>
                ${pill}
              </div>
            </div>
            <div class="p-space-md flex flex-col gap-space-xs">
              <h2 class="font-title-sm text-title-sm text-on-surface font-semibold truncate ${nameHover} transition-colors" title="${CA.esc(j.name)}">${CA.esc(j.name)}</h2>
              <div class="flex items-center gap-2 text-outline font-body-sm text-body-sm min-w-0">
                <span class="material-symbols-outlined text-[16px] shrink-0">schedule</span>
                <span class="shrink-0">${CA.esc(CA.fmt.datetime(j.created))}</span>
                ${meta2 ? `<span class="shrink-0">•</span><span class="font-code-sm text-code-sm text-on-surface-variant truncate">${meta2}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="px-space-md pb-space-md pt-space-xs flex items-center justify-between gap-space-sm">
            ${main}
            <button data-act="delete" data-id="${CA.esc(j.id)}" aria-label="Excluir vídeo" title="Excluir" class="h-10 w-10 shrink-0 bg-surface-container-high hover:bg-error-container hover:text-error text-outline transition-colors rounded-xl flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">delete</span></button>
          </div>
        </div>`;
      }

      function draw() {
        const q = state.q.trim().toLowerCase();
        const head = CA.$('#h-head', root);
        if (head) head.innerHTML = headerHTML();
        const counts = {};
        FILTERS.forEach((f) => { counts[f.key] = state.jobs.filter((j) => inFilter(j, f.key)).length; });
        CA.$('#h-filters', root).innerHTML = FILTERS.map((f) => {
          const on = state.filter === f.key;
          return `<button data-filter="${f.key}" class="px-space-md py-2 rounded-xl font-label-md text-label-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${on ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'}">
            ${f.dot ? `<span class="w-2 h-2 rounded-full ${f.dot}"></span>` : ''}<span>${f.label}</span>
            <span class="${on ? 'bg-on-primary/20' : 'bg-surface-container-high'} px-1.5 py-0.5 rounded-full text-[11px] font-bold">${counts[f.key]}</span></button>`;
        }).join('');
        CA.$('#h-sort-label', root).textContent = state.newest ? 'Mais recentes primeiro' : 'Mais antigos primeiro';

        let list = state.jobs.filter((j) => inFilter(j, state.filter) && (!q || String(j.name || '').toLowerCase().includes(q) || String(j.upload_name || '').toLowerCase().includes(q)));
        list.sort((a, b) => (state.newest ? b.created - a.created : a.created - b.created));
        const pages = Math.max(1, Math.ceil(list.length / PAGE));
        state.page = Math.min(state.page, pages);
        const shown = list.slice((state.page - 1) * PAGE, state.page * PAGE);

        const grid = CA.$('#h-grid', root);
        grid.innerHTML = shown.length
          ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-lg mb-space-xl">${shown.map(cardHTML).join('')}</div>`
          : `<div class="mb-space-xl">${CA.emptyState({ icon: 'search_off', title: 'Nada encontrado', text: 'Nenhum vídeo combina com essa busca ou filtro. Tente outro nome ou volte para "Todos".' })}</div>`;

        const foot = CA.$('#h-foot', root);
        if (!list.length) { foot.innerHTML = ''; return; }
        const nums = [];
        for (let p = 1; p <= pages; p++) nums.push(`<button data-page="${p}" class="w-9 h-9 rounded-lg font-label-md text-label-md flex items-center justify-center transition-colors ${p === state.page ? 'font-bold bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'}">${p}</button>`);
        const navBtn = (dir, dis) => `<button data-page="${dir === 'prev' ? state.page - 1 : state.page + 1}" ${dis ? 'disabled' : ''} class="h-10 px-space-md rounded-xl font-label-md text-label-md font-medium flex items-center gap-space-xs transition-colors ${dis ? 'bg-surface-container-high text-outline opacity-50 cursor-not-allowed' : 'bg-surface-container-high hover:bg-surface-bright text-on-surface shadow-sm'}">${dir === 'prev' ? '<span class="material-symbols-outlined text-[18px]">chevron_left</span><span>Anterior</span>' : '<span>Próximo</span><span class="material-symbols-outlined text-[18px]">chevron_right</span>'}</button>`;
        foot.innerHTML = `
          <div class="bg-surface-container-low p-space-md rounded-xl flex flex-col sm:flex-row items-center justify-between gap-space-md shadow-sm">
            <div class="flex items-center gap-space-sm">
              <span class="font-body-sm text-body-sm text-on-surface-variant">Mostrando <span class="font-semibold text-on-surface">${shown.length}</span> de <span class="font-semibold text-on-surface">${list.length}</span> ${list.length === 1 ? 'vídeo' : 'vídeos'}</span>
              ${pages > 1 ? `<span class="text-outline text-label-xs">•</span><span class="font-label-xs text-label-xs text-primary font-semibold">Página ${state.page} de ${pages}</span>` : ''}
            </div>
            ${pages > 1 ? `<div class="flex items-center gap-space-xs">${navBtn('prev', state.page <= 1)}<div class="hidden sm:flex items-center gap-1 px-space-xs">${nums.join('')}</div>${navBtn('next', state.page >= pages)}</div>` : ''}
          </div>`;
        drawBanner();
      }

      function drawBanner() {
        const box = CA.$('#h-banner', root);
        if (!box) return;
        const last = state.jobs.slice().sort((a, b) => b.created - a.created)[0];
        box.innerHTML = last && last.status === 'error' && !dismissed.has(last.id) ? errorBannerHTML(last) : '';
      }

      async function reload() {
        try {
          const jobs = await CA.api('/api/jobs');
          if (ctx.gone) return;
          const missing = jobs.some((j) => !state.uploads[j.upload_id]);
          if (missing) {
            const ups = await CA.api('/api/uploads').catch(() => []);
            if (ctx.gone) return;
            ups.forEach((u) => { state.uploads[u.id] = u; });
          }
          const sig = JSON.stringify(jobs.map((j) => [j.id, j.status, j.progress, j.step, j.eta]));
          if (sig === state.sig) return;
          const hadJobs = state.jobs.length > 0;
          state.jobs = jobs;
          state.sig = sig;
          if (!jobs.length || !hadJobs) shell(); else draw();
        } catch (e) { if (!ctx.gone && e.status !== 401) CA.toast(e.message, 'error'); }
      }
      state.sig = JSON.stringify(state.jobs.map((j) => [j.id, j.status, j.progress, j.step, j.eta]));

      root.addEventListener('click', async (e) => {
        const fb = e.target.closest('[data-filter]');
        if (fb) { state.filter = fb.dataset.filter; state.page = 1; draw(); return; }
        const pb = e.target.closest('[data-page]');
        if (pb) { if (!pb.disabled) { state.page = Number(pb.dataset.page); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
        if (e.target.closest('[data-stop]')) return;
        const btn = e.target.closest('button[data-act]');
        if (btn) {
          e.stopPropagation();
          const id = btn.dataset.id;
          const act = btn.dataset.act;
          if (act === 'close-banner') {
            const b = btn.closest('[data-banner]');
            if (b) { dismissed.add(b.dataset.banner); b.style.transition = 'opacity .25s, transform .25s'; b.style.opacity = '0'; b.style.transform = 'translateY(-10px)'; setTimeout(() => b.remove(), 250); }
            return;
          }
          const job = state.jobs.find((j) => j.id === id);
          if (act === 'delete') {
            const ok = await CA.confirm('Excluir este vídeo?', `"${job ? job.name : 'Vídeo'}" sai do histórico e o arquivo editado é apagado. O vídeo original continua no app.`, { ok: 'Excluir', danger: true });
            if (!ok) return;
          }
          if (act === 'cancel') {
            const ok = await CA.confirm('Cancelar a edição?', 'O vídeo para de ser editado agora. Você pode tentar de novo depois.', { ok: 'Cancelar edição', danger: true });
            if (!ok) return;
          }
          const old = btn.innerHTML;
          btn.disabled = true;
          btn.innerHTML = spin;
          try {
            if (act === 'delete') { await CA.api(`/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }); CA.toast('Vídeo excluído.', 'ok'); }
            if (act === 'cancel') { await CA.api(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' }); CA.toast('Edição cancelada.', 'ok'); }
            if (act === 'retry') { await CA.api(`/api/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' }); CA.toast('O vídeo voltou para a fila.', 'ok'); }
            state.sig = '';
            await reload();
          } catch (err) {
            CA.toast(err.message, 'error');
          } finally {
            if (btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
          }
          return;
        }
        const card = e.target.closest('[data-href]');
        if (card && !e.target.closest('a')) location.hash = card.dataset.href;
      });

      shell();
      ctx.every(() => { if (state.jobs.some(isActive)) reload(); }, 3000);
    },
  });
})();
