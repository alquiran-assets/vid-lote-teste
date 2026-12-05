/* Lote: envia vários vídeos, escolhe a predefinição de cada um e acompanha a fila. */
(function () {
  const spin = (size = 18) => `<span class="material-symbols-outlined ca-spin text-[${size}px]">progress_activity</span>`;
  const isActive = (j) => j.status === 'queued' || j.status === 'processing';
  let lastPreset; // última predefinição escolhida (vale para os próximos arquivos)

  function headerHTML(right) {
    return `
    <div class="relative flex flex-col md:flex-row md:items-center justify-between gap-space-md py-space-md">
      <div class="flex flex-col gap-space-xs">
        <div class="flex items-center gap-space-xs flex-wrap">
          <span class="font-headline-xl text-headline-xl text-on-surface font-bold tracking-tight">Edição em lote</span>
          <span class="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-label-xs text-label-xs font-semibold tracking-wider uppercase">Vários vídeos</span>
        </div>
        <p class="font-body-md text-body-md text-on-surface-variant max-w-2xl">Envie várias gravações de uma vez e escolha uma predefinição para cada uma. O app edita tudo em fila, um vídeo depois do outro.</p>
      </div>
      <div class="flex items-center gap-space-sm shrink-0 flex-wrap">${right}</div>
    </div>`;
  }

  function presetIcon(presets, id) {
    const p = presets.find((x) => x.id === id);
    return p ? (p.icon || 'tune') : 'tune';
  }

  function presetSelectHTML(presets, value, attrs = '') {
    const opts = presets.map((p) => `<option value="${CA.esc(p.id)}" ${p.id === value ? 'selected' : ''}>${CA.esc(p.name)}</option>`).join('');
    return `<div class="relative shrink-0 sm:w-56">
      <span class="material-symbols-outlined text-primary text-[18px] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" data-picon>${CA.esc(presetIcon(presets, value))}</span>
      <select ${attrs} class="w-full appearance-none pl-9 pr-8 py-2 rounded-xl bg-surface-container-lowest text-on-surface font-label-md text-label-md font-semibold border-none cursor-pointer hover:bg-surface-container transition-colors focus:ring-2 focus:ring-primary-container outline-none">
        ${opts}<option value="" ${!value ? 'selected' : ''}>Padrão do app</option>
      </select>
      <span class="material-symbols-outlined text-on-surface-variant text-[16px] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">expand_more</span>
    </div>`;
  }

  // ======================================================================== montar o lote
  async function renderNew(ctx, presets) {
    if (lastPreset === undefined) lastPreset = presets.length ? presets[0].id : '';
    if (lastPreset && !presets.some((p) => p.id === lastPreset)) lastPreset = presets.length ? presets[0].id : '';
    const rows = []; // {key, file, status: waiting|uploading|done|error, pct, upload, error, preset}
    let pumping = false;
    let starting = false;
    let seq = 0;

    ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16">
      <div id="l-head"></div>
      <div id="l-steps" class="flex items-center gap-2 text-[12px] mb-space-sm"></div>
      <div id="l-leg" class="hidden"></div>
      <div id="l-step1">
      <div class="relative group my-space-sm">
        <div class="absolute -inset-0.5 bg-gradient-to-r from-primary/20 via-transparent to-secondary/20 rounded-2xl blur-lg opacity-40 group-hover:opacity-80 transition duration-500 pointer-events-none"></div>
        <div id="l-drop" class="relative rounded-2xl bg-surface-container-low p-space-xl flex flex-col items-center justify-center text-center cursor-pointer hover:bg-surface-container transition-all duration-300 outline-2 outline-dashed outline-transparent">
          <div class="w-16 h-16 rounded-2xl bg-surface-container flex items-center justify-center mb-space-md shadow-inner group-hover:scale-110 group-hover:bg-primary-container/20 transition-all duration-300">
            <span class="material-symbols-outlined text-primary text-[32px]">cloud_upload</span>
          </div>
          <h3 class="font-headline-md text-headline-md text-on-surface font-semibold mb-space-xs">Arraste vários vídeos aqui ou clique para selecionar</h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant mb-space-md max-w-lg">MP4, MOV, MKV, M4V, WEBM ou AVI • Até 4 GB por arquivo • Os arquivos são enviados um por vez</p>
          <button type="button" id="l-pick" class="px-space-lg py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-title-sm text-title-sm font-medium flex items-center gap-space-xs transition-colors">
            <span class="material-symbols-outlined text-[18px]">folder_open</span><span>Selecionar arquivos da pasta</span>
          </button>
          <input id="l-file" type="file" multiple accept="video/*,.mkv,.mov,.m4v,.avi,.webm" class="hidden">
        </div>
      </div>
      <div id="l-queue"></div>
      </div>
    </div>`;

    const head = CA.$('#l-head', ctx.main);
    const queue = CA.$('#l-queue', ctx.main);
    const drop = CA.$('#l-drop', ctx.main);
    const input = CA.$('#l-file', ctx.main);
    let etapa = 1;
    function drawSteps() {
      const it = (n, t) => `<span class="flex items-center gap-1.5 ${etapa === n ? 'text-white font-semibold' : etapa > n ? 'text-[#c9bdff]' : 'text-on-surface-variant'}"><span class="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${etapa >= n ? 'bg-[#8874e4] text-white' : 'bg-surface-container-high'}">${etapa > n ? '✓' : n}</span>${t}</span>`;
      CA.$('#l-steps', ctx.main).innerHTML = [it(1, 'Vídeos'), it(2, 'Legenda'), it(3, 'Gerando os vídeos')].join('<span class="w-6 h-px bg-surface-container-highest"></span>');
    }
    drawSteps();

    const sent = () => rows.filter((r) => r.status === 'done');
    const busy = () => rows.some((r) => r.status === 'waiting' || r.status === 'uploading');

    function drawHead() {
      const n = sent().length;
      const can = n > 0 && !busy() && !starting;
      head.innerHTML = headerHTML(`
        <button id="l-start" type="button" ${can ? '' : 'disabled'} class="relative flex items-center gap-space-xs px-space-md py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold shadow-[0_4px_20px_rgba(124,92,255,0.35)] hover:brightness-105 active:scale-[0.98] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none">
          ${starting ? spin(20) : '<span class="material-symbols-outlined text-[20px]">auto_awesome</span>'}
          <span>${n ? `Próximo: escolher legenda (${n} ${n === 1 ? 'vídeo' : 'vídeos'})` : 'Próximo: escolher legenda'}</span>
        </button>`);
      CA.$('#l-start', head).addEventListener('click', start);
    }

    function rowHTML(r) {
      const up = r.upload;
      let thumb;
      if (up) thumb = `<img alt="" class="w-full h-full object-cover" src="/api/uploads/${CA.esc(up.id)}/thumb" onerror="this.remove()">`;
      else if (r.status === 'error') thumb = '<span class="material-symbols-outlined text-error text-[28px]">broken_image</span><div class="absolute inset-0 bg-error/10"></div>';
      else thumb = '<span class="material-symbols-outlined text-outline text-[28px]">movie</span>';
      if (r.status === 'uploading') thumb += `<div class="absolute inset-0 bg-surface-container-lowest/60 flex items-center justify-center text-primary">${spin(24)}</div>`;
      const meta = up
        ? `${CA.fmt.dur(up.duration)} • ${CA.esc(up.resolution || `${up.width}x${up.height}`)}</span><span class="w-1 h-1 rounded-full bg-surface-container-highest"></span><span class="font-code-sm text-code-sm text-on-surface-variant">${CA.fmt.bytes(up.size)}`
        : CA.fmt.bytes(r.file.size);
      let status;
      if (r.status === 'uploading') {
        status = `<div class="flex flex-col flex-1 gap-1.5 min-w-[160px]">
          <div class="flex items-center justify-between"><div class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span><span class="font-label-xs text-label-xs font-semibold text-primary">Enviando (${Math.round(r.pct * 100)}%)</span></div></div>
          <div class="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden"><div class="h-full bg-gradient-to-r from-primary-container via-primary to-secondary transition-all duration-300 rounded-full" style="width:${Math.round(r.pct * 100)}%"></div></div>
        </div>`;
      } else if (r.status === 'done') {
        status = `<div class="px-2.5 py-1 rounded-lg bg-surface-container-highest text-tertiary flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">check_circle</span><span class="font-label-md text-label-md font-semibold">Enviado${up && !up.has_audio ? ' • sem áudio' : ''}</span></div>`;
      } else if (r.status === 'error') {
        status = `<div class="px-2.5 py-1 rounded-lg bg-error-container text-error flex items-center gap-1.5 min-w-0"><span class="material-symbols-outlined text-[16px] shrink-0">error</span><span class="font-label-md text-label-md font-semibold truncate" title="${CA.esc(r.error)}">${CA.esc(r.error)}</span></div>`;
      } else {
        status = '<span class="px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface-variant font-label-md text-label-md flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">schedule</span><span>Aguardando envio</span></span>';
      }
      const canRemove = r.status !== 'uploading';
      return `
      <div data-key="${r.key}" class="relative overflow-hidden rounded-xl bg-surface-container-low p-space-md shadow-sm transition-all duration-200 hover:bg-surface-container">
        ${r.status === 'uploading' ? '<div class="absolute top-0 left-0 bottom-0 w-1 bg-gradient-to-b from-[#7C5CFF] to-[#FF5CA8]"></div>' : ''}
        ${r.status === 'error' ? '<div class="absolute top-0 left-0 bottom-0 w-1 bg-error"></div>' : ''}
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div class="flex items-center gap-space-md min-w-0 lg:w-[38%]">
            <div class="relative w-28 h-[4.5rem] rounded-lg overflow-hidden shrink-0 bg-surface-container-lowest shadow-sm flex items-center justify-center">${thumb}</div>
            <div class="flex flex-col min-w-0 gap-0.5">
              <span class="font-title-sm text-title-sm font-semibold truncate ${r.status === 'error' ? 'text-error' : 'text-on-surface'}" title="${CA.esc(r.file.name)}">${CA.esc(r.file.name)}</span>
              <div class="flex items-center gap-2"><span class="font-code-sm text-code-sm text-on-surface-variant font-medium">${meta}</span></div>
            </div>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-space-md lg:flex-1">
            ${r.status === 'error' ? '' : presetSelectHTML(presets, r.preset, 'data-preset')}
            <div class="flex items-center gap-2 flex-1 min-w-0">${status}</div>
          </div>
          <div class="flex items-center gap-space-xs shrink-0 self-end lg:self-center">
            ${canRemove ? '<button type="button" data-remove title="Remover da lista" class="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-error-container hover:text-error text-on-surface-variant flex items-center justify-center transition-colors"><span class="material-symbols-outlined text-[18px]">close</span></button>' : ''}
          </div>
        </div>
      </div>`;
    }

    function drawQueue() {
      drawHead();
      if (!rows.length) {
        queue.innerHTML = `<div class="mt-space-lg">${CA.emptyState({ icon: 'layers', title: 'Nenhum vídeo na lista', text: 'Arraste os vídeos para a área acima. Depois de enviados, escolha o formato de cada um e siga para a legenda.' })}</div>`;
        return;
      }
      const total = sent().reduce((s, r) => s + (r.upload.duration || 0), 0);
      const nSent = sent().length;
      queue.innerHTML = `
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md mt-space-lg mb-space-md">
          <div class="flex items-center gap-space-md flex-wrap">
            <div class="flex items-center gap-space-xs">
              <span class="font-headline-md text-headline-md text-on-surface font-bold">Vídeos do lote</span>
              <span class="px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface font-code-sm text-code-sm font-semibold">${rows.length} ${rows.length === 1 ? 'arquivo' : 'arquivos'}</span>
            </div>
            ${total ? `<div class="h-4 w-px bg-surface-container-high hidden sm:block"></div>
            <div class="flex items-center gap-space-xs text-on-surface-variant font-label-md text-label-md"><span class="material-symbols-outlined text-[16px] text-primary">schedule</span><span>Total: <strong class="text-on-surface font-semibold">${CA.fmt.dur(total)}</strong> de material bruto</span></div>` : ''}
          </div>
        </div>
        <div class="flex flex-col gap-space-sm" id="l-rows">${rows.map(rowHTML).join('')}</div>
        <div class="sticky bottom-4 mt-space-lg p-space-md rounded-2xl bg-surface-container-lowest/90 backdrop-blur-xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-space-md z-30">
          <div class="flex items-center gap-space-md">
            <div class="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-primary text-[22px]">${busy() ? 'upload' : 'task_alt'}</span></div>
            <div class="flex flex-col">
              <span class="font-title-sm text-title-sm text-on-surface font-semibold">${nSent} de ${rows.length} ${rows.length === 1 ? 'vídeo enviado' : 'vídeos enviados'}</span>
              <span class="font-body-sm text-body-sm text-on-surface-variant">${busy() ? 'Aguarde terminar o envio para começar a editar.' : (nSent ? 'Tudo pronto. Os vídeos serão editados um de cada vez.' : 'Nenhum vídeo enviado com sucesso.')}</span>
            </div>
          </div>
          <div class="flex items-center gap-space-sm shrink-0">
            <button type="button" id="l-clear" ${busy() ? 'disabled' : ''} class="px-space-md py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-title-sm text-title-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Limpar lista</button>
            <button type="button" id="l-start2" ${nSent && !busy() && !starting ? '' : 'disabled'} class="flex items-center gap-space-xs px-space-md py-2 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold hover:brightness-110 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed">${starting ? spin() : '<span class="material-symbols-outlined text-[18px]">play_arrow</span>'}<span>Próximo: legenda</span></button>
          </div>
        </div>`;
      CA.$('#l-start2', queue).addEventListener('click', start);
      CA.$('#l-clear', queue).addEventListener('click', () => { rows.splice(0, rows.length); drawQueue(); });
    }

    function updateRow(r) {
      if (ctx.gone) return;
      const el = CA.$(`[data-key="${r.key}"]`, queue);
      if (!el) { drawQueue(); return; }
      el.outerHTML = rowHTML(r);
    }

    function addFiles(list) {
      const files = Array.from(list || []);
      if (!files.length) return;
      files.forEach((f) => rows.push({ key: `r${++seq}`, file: f, status: 'waiting', pct: 0, upload: null, error: '', preset: lastPreset }));
      drawQueue();
      pump();
    }

    async function pump() {
      if (pumping) return;
      pumping = true;
      try {
        let r;
        while (!ctx.gone && (r = rows.find((x) => x.status === 'waiting'))) {
          r.status = 'uploading';
          r.pct = 0;
          drawQueue();
          let lastPaint = 0;
          try {
            r.upload = await CA.upload('/api/uploads?name=' + encodeURIComponent(r.file.name), r.file, (p) => {
              r.pct = p;
              const now = Date.now();
              if (now - lastPaint > 150) { lastPaint = now; updateRow(r); }
            });
            r.status = 'done';
          } catch (e) {
            r.status = 'error';
            r.error = e.message;
          }
          if (ctx.gone) break;
          if (!rows.includes(r)) continue;
          drawQueue();
        }
      } finally {
        pumping = false;
      }
    }

    // etapa 2: escolher a legenda vendo o vídeo do lote
    async function start() {
      if (!sent().length || busy() || starting) return;
      etapa = 2; drawSteps();
      CA.$('#l-step1', ctx.main).classList.add('hidden');
      head.classList.add('hidden');
      const leg = CA.$('#l-leg', ctx.main);
      leg.classList.remove('hidden');
      await CA.loteLegenda(leg, ctx, {
        uploads: sent().map((r) => {   // formato de cada vídeo vem da predefinição escolhida nele
          const pr = presets.find((x) => x.id === r.preset);
          const asp = pr && pr.options ? pr.options.aspect : 'original';
          const saida = asp === 'fundo' ? 'fundo' : asp === '9:16' || asp === 'cinema' || asp === '1:1' ? 'vertical' : asp === '16:9' ? 'horizontal'
            : (r.upload.width > r.upload.height ? 'horizontal' : 'vertical');
          return { ...r.upload, saida };
        }),
        onBack: () => {
          etapa = 1; drawSteps();
          leg.classList.add('hidden'); leg.innerHTML = '';
          CA.$('#l-step1', ctx.main).classList.remove('hidden');
          head.classList.remove('hidden');
        },
        onOk: (esc) => gerar(esc),
      });
    }

    // etapa 3: corta silêncio, põe a legenda escolhida e gera tudo, sem perguntar mais nada
    async function gerar(escolha) {
      const items = sent().map((r) => ({ upload_id: r.upload.id, preset_id: r.preset || null }));
      if (!items.length || starting) return;
      starting = true;
      etapa = 3; drawSteps();
      try {
        const res = await CA.api('/api/batch', { method: 'POST', body: { items, caption_style: escolha.caption_style, captions: !!escolha.caption_style, cut_silence: true } });
        if (ctx.gone) return;
        history.replaceState(null, '', '#/lote/' + encodeURIComponent(res.batch_id));
        CA.toast(`${res.jobs.length} ${res.jobs.length === 1 ? 'vídeo entrou' : 'vídeos entraram'} na fila de edição.`, 'ok');
        await renderBatch(ctx, res.batch_id, presets);
      } catch (e) {
        CA.toast(e.message, 'error');
        starting = false;
        etapa = 2; drawSteps();
        const ok = CA.$('#ll-ok', ctx.main);
        if (ok) ok.disabled = false;
      }
    }

    drop.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
    input.addEventListener('change', () => { addFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('bg-surface-container', 'outline-primary'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('bg-surface-container', 'outline-primary'); }));
    drop.addEventListener('drop', (e) => addFiles(e.dataTransfer && e.dataTransfer.files));

    queue.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-preset]');
      if (!sel) return;
      const row = rows.find((r) => r.key === sel.closest('[data-key]').dataset.key);
      if (row) row.preset = sel.value;
      lastPreset = sel.value;
      const ic = sel.parentElement.querySelector('[data-picon]');
      if (ic) ic.textContent = presetIcon(presets, sel.value);
    });
    queue.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove]');
      if (!rm) return;
      const key = rm.closest('[data-key]').dataset.key;
      const i = rows.findIndex((r) => r.key === key);
      if (i >= 0 && rows[i].status !== 'uploading') rows.splice(i, 1);
      drawQueue();
    });

    drawQueue();
  }

  // ======================================================================== acompanhar o lote
  const TABS = [
    { key: 'all', label: 'Todos' },
    { key: 'queued', label: 'Na fila' },
    { key: 'processing', label: 'Editando', dot: true },
    { key: 'done', label: 'Prontos' },
    { key: 'error', label: 'Erro' },
  ];
  const inTab = (j, t) => t === 'all' || (t === 'error' ? (j.status === 'error' || j.status === 'canceled') : j.status === t);

  async function renderBatch(ctx, batchId, presets) {
    const state = { jobs: [], uploads: {}, queuePos: {}, tab: 'all', sig: '' };

    ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16"><div id="b-head"></div><div id="b-body"></div></div>`;
    const headBox = CA.$('#b-head', ctx.main);
    const body = CA.$('#b-body', ctx.main);

    async function load() {
      const [jobs, all] = await Promise.all([
        CA.api('/api/jobs?batch=' + encodeURIComponent(batchId)),
        CA.api('/api/jobs?kind=all').catch(() => []),
      ]);
      if (jobs.some((j) => !state.uploads[j.upload_id])) {
        const ups = await CA.api('/api/uploads').catch(() => []);
        ups.forEach((u) => { state.uploads[u.id] = u; });
      }
      const queued = all.filter((j) => j.status === 'queued').sort((a, b) => a.created - b.created);
      state.queuePos = {};
      queued.forEach((j, i) => { state.queuePos[j.id] = i + 1; });
      jobs.sort((a, b) => a.created - b.created || String(a.name).localeCompare(String(b.name)));
      return jobs;
    }

    const durOf = (j) => {
      if (j.result && j.result.duration_after != null) return j.result.duration_after;
      if (j.range) return j.range[1] - j.range[0];
      const u = state.uploads[j.upload_id];
      return u ? u.duration : null;
    };

    function drawHead() {
      const ready = state.jobs.filter((j) => j.status === 'done');
      const zip = ready.length
        ? `<a href="/api/jobs/zip?ids=${ready.map((j) => encodeURIComponent(j.id)).join(',')}" class="group flex items-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all duration-200">`
        : '<span aria-disabled="true" title="Nenhum vídeo pronto ainda" class="flex items-center gap-space-xs px-space-md py-2.5 rounded-xl bg-surface-container-low opacity-50 cursor-not-allowed">';
      headBox.innerHTML = headerHTML(`
        ${zip}<span class="material-symbols-outlined text-secondary text-[20px] group-hover:scale-110 transition-transform">folder_zip</span><span class="font-title-sm text-title-sm text-on-surface">Baixar todos em .ZIP</span><span class="ml-1 px-1.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-xs text-label-xs font-bold">${ready.length} ${ready.length === 1 ? 'pronto' : 'prontos'}</span>${ready.length ? '</a>' : '</span>'}
        <a href="#/lote" class="relative flex items-center gap-space-xs px-space-md py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold shadow-[0_4px_20px_rgba(124,92,255,0.35)] hover:brightness-105 active:scale-[0.98] transition-all duration-200"><span class="material-symbols-outlined text-[20px]">add</span><span>Novo lote</span></a>`);
    }

    function rowHTML(j) {
      const st = j.status;
      const prog = Math.round(j.progress || 0);
      const dur = durOf(j);
      const up = state.uploads[j.upload_id];
      const active = j.steps && j.steps.find((s) => s.status === 'active');
      let thumbOverlay = '';
      if (st === 'processing') thumbOverlay = `<div class="absolute inset-0 bg-surface-container-lowest/60 flex items-center justify-center text-primary">${spin(24)}</div>`;
      if (st === 'error') thumbOverlay = '<div class="absolute inset-0 bg-error/10 flex items-center justify-center"><span class="material-symbols-outlined text-error text-[28px]">error</span></div>';
      let status;
      if (st === 'processing') {
        status = `<div class="flex flex-col flex-1 gap-1.5 min-w-[160px]">
          <div class="flex items-center justify-between gap-2"><div class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span><span class="font-label-xs text-label-xs font-semibold text-primary">Editando ${prog}%</span></div><span class="font-code-sm text-code-sm text-on-surface-variant truncate">${CA.esc(active ? active.label + '...' : '')}</span></div>
          <div class="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden"><div class="h-full bg-gradient-to-r from-primary-container via-primary to-secondary transition-all duration-300 rounded-full" style="width:${prog}%"></div></div>
        </div>`;
      } else if (st === 'done') {
        const r = j.result || {};
        const saved = r.duration_before != null && r.duration_after != null ? r.duration_before - r.duration_after : 0;
        const bits = ['Pronto'];
        if (r.cuts != null) bits.push(`${r.cuts} ${r.cuts === 1 ? 'corte feito' : 'cortes feitos'}${saved >= 1 ? ` (-${CA.fmt.dur(saved)})` : ''}`);
        status = `<div class="px-2.5 py-1 rounded-lg bg-surface-container-highest text-tertiary flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">check_circle</span><span class="font-label-md text-label-md font-semibold">${bits.join(' • ')}</span></div>`;
      } else if (st === 'queued') {
        const pos = state.queuePos[j.id];
        status = `<span class="px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface-variant font-label-md text-label-md flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">hourglass_empty</span><span>Na fila${pos ? ` • Posição ${pos}` : ''}</span></span>`;
      } else if (st === 'canceled') {
        status = '<div class="px-2.5 py-1 rounded-lg bg-surface-container-highest text-outline flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">block</span><span class="font-label-md text-label-md font-semibold">Cancelado</span></div>';
      } else {
        status = `<div class="px-2.5 py-1 rounded-lg bg-error-container text-error flex items-center gap-1.5 min-w-0"><span class="material-symbols-outlined text-[16px] shrink-0">error</span><span class="font-label-md text-label-md font-semibold truncate" title="${CA.esc(j.error || '')}">Erro • ${CA.esc(j.error || 'Não foi possível editar')}</span></div>`;
      }
      let actions = '';
      if (st === 'done') {
        actions = `<a href="/api/jobs/${CA.esc(j.id)}/video?download=1" class="flex items-center gap-1.5 px-space-md py-2 rounded-xl bg-primary hover:bg-primary-fixed text-on-primary font-title-sm text-title-sm font-semibold transition-colors shadow-sm"><span class="material-symbols-outlined text-[18px]">download</span><span>Baixar</span></a>
          <a href="#/resultado/${CA.esc(j.id)}" title="Abrir resultado" class="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"><span class="material-symbols-outlined text-[18px]">open_in_new</span></a>`;
      } else if (st === 'processing') {
        actions = `<a href="#/processando/${CA.esc(j.id)}" class="px-3 py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-label-md text-label-md font-medium transition-colors">Ver</a>
          <button type="button" data-act="cancel" data-id="${CA.esc(j.id)}" class="px-3 py-2 rounded-xl bg-surface-container-high hover:bg-error-container hover:text-error text-on-surface-variant font-label-md text-label-md font-medium transition-colors">Cancelar</button>`;
      } else if (st === 'queued') {
        actions = `<button type="button" data-act="cancel" data-id="${CA.esc(j.id)}" title="Tirar da fila" class="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-error-container hover:text-error text-on-surface-variant flex items-center justify-center transition-colors"><span class="material-symbols-outlined text-[18px]">close</span></button>`;
      } else {
        actions = `<button type="button" data-act="retry" data-id="${CA.esc(j.id)}" class="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-label-md text-label-md font-medium transition-colors"><span class="material-symbols-outlined text-[16px]">sync</span><span>Tentar de novo</span></button>`;
      }
      const presetLabel = j.preset_name || 'Padrão do app';
      const presetObj = presets.find((p) => p.name === j.preset_name);
      return `
      <div class="relative overflow-hidden rounded-xl bg-surface-container-low p-space-md ${st === 'processing' ? 'shadow-md' : 'shadow-sm'} transition-all duration-200 hover:bg-surface-container">
        ${st === 'processing' ? '<div class="absolute top-0 left-0 bottom-0 w-1 bg-gradient-to-b from-[#7C5CFF] to-[#FF5CA8]"></div>' : ''}
        ${st === 'error' ? '<div class="absolute top-0 left-0 bottom-0 w-1 bg-error"></div>' : ''}
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div class="flex items-center gap-space-md min-w-0 lg:w-[38%]">
            <div class="relative w-28 h-[4.5rem] rounded-lg overflow-hidden shrink-0 bg-surface-container-lowest shadow-sm flex items-center justify-center ${st === 'queued' ? 'opacity-80' : ''}">
              <span class="material-symbols-outlined text-outline text-[28px]">movie</span>
              <img alt="" class="absolute inset-0 w-full h-full object-cover ${st === 'error' || st === 'canceled' ? 'grayscale opacity-50' : ''}" src="/api/jobs/${CA.esc(j.id)}/thumb?v=${st === 'done' ? 'pronto' : 'original'}" onerror="this.remove()">
              ${thumbOverlay}
              ${dur != null ? `<span class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-surface-container-lowest/80 text-[10px] font-code-sm text-on-surface-variant">${CA.fmt.dur(dur)}</span>` : ''}
            </div>
            <div class="flex flex-col min-w-0 gap-0.5">
              <span class="font-title-sm text-title-sm font-semibold truncate ${st === 'error' ? 'text-error' : 'text-on-surface'}" title="${CA.esc(j.name)}">${CA.esc(j.name)}</span>
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-code-sm text-code-sm text-on-surface-variant font-medium shrink-0">${dur != null ? CA.fmt.dur(dur) : '--:--'}${up && up.resolution ? ` • ${CA.esc(up.resolution)}` : ''}</span>
                <span class="w-1 h-1 rounded-full bg-surface-container-highest shrink-0"></span>
                <span class="font-code-sm text-code-sm text-on-surface-variant truncate">${CA.esc(CA.fmt.aspect(j.options ? j.options.aspect : 'original'))}</span>
              </div>
            </div>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-space-md lg:flex-1 min-w-0">
            <div class="relative shrink-0 sm:w-56">
              <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-container-lowest text-on-surface font-label-md text-label-md" title="A predefinição não muda depois que o lote começa">
                <div class="flex items-center gap-2 truncate"><span class="material-symbols-outlined text-on-surface-variant text-[18px]">${CA.esc(presetObj ? presetObj.icon || 'tune' : 'tune')}</span><span class="truncate font-semibold text-on-surface">${CA.esc(presetLabel)}</span></div>
                <span class="material-symbols-outlined text-on-surface-variant text-[16px]">lock</span>
              </div>
            </div>
            <div class="flex items-center gap-2 flex-1 min-w-0">${status}</div>
          </div>
          <div class="flex items-center gap-space-xs shrink-0 self-end lg:self-center">${actions}</div>
        </div>
      </div>`;
    }

    function draw() {
      drawHead();
      if (!state.jobs.length) {
        body.innerHTML = `<div class="mt-space-lg">${CA.emptyState({ icon: 'layers', title: 'Lote não encontrado', text: 'Esse lote não tem vídeos. Talvez eles tenham sido excluídos no Histórico.', action: 'Novo lote', href: '#/lote' })}</div>`;
        return;
      }
      const counts = {};
      TABS.forEach((t) => { counts[t.key] = state.jobs.filter((j) => inTab(j, t.key)).length; });
      const list = state.jobs.filter((j) => inTab(j, state.tab));
      const total = state.jobs.reduce((s, j) => s + (durOf(j) || 0), 0);
      const nDone = counts.done, nErr = counts.error, nRun = counts.queued + counts.processing;
      body.innerHTML = `
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md mt-space-md mb-space-md">
          <div class="flex items-center gap-space-md flex-wrap">
            <div class="flex items-center gap-space-xs">
              <span class="font-headline-md text-headline-md text-on-surface font-bold">Fila de edição</span>
              <span class="px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface font-code-sm text-code-sm font-semibold">${state.jobs.length} ${state.jobs.length === 1 ? 'vídeo' : 'vídeos'}</span>
            </div>
            ${total ? `<div class="h-4 w-px bg-surface-container-high hidden sm:block"></div>
            <div class="flex items-center gap-space-xs text-on-surface-variant font-label-md text-label-md"><span class="material-symbols-outlined text-[16px] text-primary">schedule</span><span>Total: <strong class="text-on-surface font-semibold">${CA.fmt.dur(total)}</strong> de vídeo</span></div>` : ''}
          </div>
          <div class="flex items-center gap-1.5 p-1 rounded-xl bg-surface-container-lowest overflow-x-auto">
            ${TABS.map((t) => {
              const on = state.tab === t.key;
              const badge = t.key === 'processing' ? 'bg-primary/20 text-primary' : (t.key === 'error' && counts.error ? 'bg-error-container text-error' : (on ? 'bg-surface-container-high' : 'bg-surface-container-low'));
              return `<button type="button" data-tab="${t.key}" class="px-3 py-1.5 rounded-lg font-label-md text-label-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${on ? 'bg-surface-container text-on-surface font-semibold' : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low font-medium'}">
                ${t.dot && counts.processing ? '<span class="w-2 h-2 rounded-full bg-primary animate-ping"></span>' : ''}<span>${t.label}</span>
                <span class="min-w-[16px] h-4 px-1 rounded-full ${badge} text-[10px] flex items-center justify-center font-code-sm">${counts[t.key]}</span></button>`;
            }).join('')}
          </div>
        </div>
        <div class="flex flex-col gap-space-sm">${list.length ? list.map(rowHTML).join('') : `<div class="py-space-xl text-center font-body-md text-body-md text-on-surface-variant rounded-xl bg-surface-container-low">Nenhum vídeo com esse status.</div>`}</div>
        <div class="sticky bottom-4 mt-space-lg p-space-md rounded-2xl bg-surface-container-lowest/90 backdrop-blur-xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-space-md z-30">
          <div class="flex items-center gap-space-md">
            <div class="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-primary text-[22px] ${nRun ? 'ca-spin' : ''}">${nRun ? 'autorenew' : 'task_alt'}</span></div>
            <div class="flex flex-col">
              <span class="font-title-sm text-title-sm text-on-surface font-semibold">${nRun ? `Editando o lote: ${nDone} de ${state.jobs.length} prontos` : 'Lote concluído'}</span>
              <span class="font-body-sm text-body-sm text-on-surface-variant">${nRun ? 'Pode sair desta tela, a edição continua. Os vídeos ficam no Histórico.' : `${nDone} ${nDone === 1 ? 'pronto' : 'prontos'}${nErr ? `, ${nErr} com erro ou cancelado${nErr === 1 ? '' : 's'}` : ''}. Todos ficam salvos no Histórico.`}</span>
            </div>
          </div>
          <div class="flex items-center gap-space-sm shrink-0">
            <a href="#/historico" class="px-space-md py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-title-sm text-title-sm font-medium transition-colors">Ver no Histórico</a>
            ${nDone ? `<a href="/api/jobs/zip?ids=${state.jobs.filter((j) => j.status === 'done').map((j) => encodeURIComponent(j.id)).join(',')}" class="flex items-center gap-space-xs px-space-md py-2 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold hover:brightness-110 active:scale-95 transition-all"><span class="material-symbols-outlined text-[18px]">folder_zip</span><span>Baixar .ZIP</span></a>` : ''}
          </div>
        </div>`;
    }

    async function refresh() {
      try {
        const jobs = await load();
        if (ctx.gone) return;
        const sig = JSON.stringify([jobs.map((j) => [j.id, j.status, j.progress, j.step]), state.queuePos]);
        if (sig === state.sig) return;
        state.sig = sig;
        state.jobs = jobs;
        draw();
      } catch (e) { if (!ctx.gone && e.status !== 401) CA.toast(e.message, 'error'); }
    }

    body.addEventListener('click', async (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) { state.tab = tab.dataset.tab; draw(); return; }
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.dataset.act === 'cancel') {
        const ok = await CA.confirm('Cancelar a edição deste vídeo?', 'Ele sai da fila. Você pode tentar de novo depois.', { ok: 'Cancelar edição', danger: true });
        if (!ok) return;
      }
      const old = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = spin(16);
      try {
        await CA.api(`/api/jobs/${encodeURIComponent(id)}/${btn.dataset.act === 'cancel' ? 'cancel' : 'retry'}`, { method: 'POST' });
        state.sig = '';
        await refresh();
      } catch (err) {
        CA.toast(err.message, 'error');
        if (btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
      }
    });

    state.jobs = await load();
    if (ctx.gone) return;
    draw();
    ctx.every(() => { if (state.jobs.some(isActive)) refresh(); }, 1500);
  }

  CA.view('lote', {
    menu: 'lote',
    async render(ctx) {
      const presets = await CA.api('/api/presets').catch(() => []);
      if (ctx.gone) return;
      if (ctx.params[0]) await renderBatch(ctx, ctx.params[0], presets || []);
      else await renderNew(ctx, presets || []);
    },
  });
})();
