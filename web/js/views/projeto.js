/* Tela: Projeto (#/projeto/ID). Igual ao editor do CapCut: mídia do projeto (vídeos prontos e takes) à esquerda,
   reprodutor no meio, detalhes à direita e os vídeos em sequência na linha do tempo embaixo. */
(function () {
  const esc = CA.esc;
  const durJob = (j) => (j.result && j.result.duration_after) || (j.range ? j.range[1] - j.range[0] : 0) || 0;

  CA.view('projeto', {
    menu: 'inicio',
    async render(ctx) {
      const pid = ctx.params[0] || '';
      const [js, ups] = await Promise.all([CA.api('/api/jobs'), CA.api('/api/uploads').catch(() => [])]);
      if (ctx.gone) return;
      const uploads = {};
      (ups || []).forEach((u) => { uploads[u.id] = u; });
      const p = CA.projetos(js, uploads).find((x) => x.id === pid);
      if (!p) {
        ctx.main.innerHTML = `<div class="px-space-lg py-space-xl">${CA.emptyState({ icon: 'folder_off', title: 'Projeto não encontrado', text: 'Ele pode ter sido excluído.', action: 'Voltar ao início', href: '#/inicio' })}</div>`;
        return;
      }

      let aba = 'prontos';
      let sel = { tipo: 'job', item: p.done[0] || p.jobs[0] };
      const clips = p.jobs.map((j) => ({ j, d: Math.max(durJob(j), 0.5) }));
      const total = clips.reduce((s, c) => s + c.d, 0);
      let pos = 0;
      clips.forEach((c) => { c.ini = pos; pos += c.d; });

      const head = (icon, t, extra = '') => `<div class="h-10 shrink-0 px-3 flex items-center justify-between border-b border-surface-container-highest"><span class="flex items-center gap-2 text-[12px] font-semibold text-white min-w-0"><span class="material-symbols-outlined text-[17px] text-[#c9bdff]">${icon}</span><span class="truncate">${t}</span></span>${extra}</div>`;

      ctx.main.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-[minmax(320px,30%)_minmax(0,1fr)_minmax(260px,24%)] lg:grid-rows-[minmax(0,1fr)_230px] lg:h-[calc(100vh-108px)] gap-px bg-surface-container-highest">
        <section class="bg-surface-container-low flex flex-col min-h-0">
          ${head('perm_media', 'Mídia do projeto', '<a href="#/inicio" class="text-[11px] text-[#c9bdff] hover:text-white flex items-center gap-1"><span class="material-symbols-outlined text-[15px]">arrow_back</span>Projetos</a>')}
          <div class="flex gap-1 px-3 pt-3">
            <button data-aba="prontos" class="pj-aba px-3 py-1.5 rounded text-[12px] font-semibold">Vídeos prontos (${p.done.length})</button>
            <button data-aba="takes" class="pj-aba px-3 py-1.5 rounded text-[12px] font-semibold">Takes (${p.takes.length})</button>
          </div>
          <div id="pj-midia" class="p-3 grid grid-cols-3 gap-2 content-start overflow-y-auto min-h-0"></div>
        </section>

        <section class="bg-[#0b0c10] flex flex-col min-h-[420px] lg:min-h-0">
          <div id="pj-player-head"></div>
          <div class="flex-1 min-h-0 flex items-center justify-center p-3">
            <video id="pj-video" controls playsinline class="max-h-full max-w-full bg-black"></video>
            <p id="pj-sem" class="hidden text-[12px] text-on-surface-variant text-center"></p>
          </div>
        </section>

        <section class="bg-surface-container-low flex flex-col min-h-0">
          ${head('info', 'Detalhes')}
          <dl id="pj-det" class="p-3 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-[12px] overflow-y-auto min-h-0 content-start"></dl>
          <div id="pj-acoes" class="mt-auto p-3 border-t border-surface-container-highest flex flex-wrap gap-2 justify-end"></div>
        </section>

        <section class="lg:col-span-3 bg-surface-container-low flex min-h-[200px]">
          <div class="w-[92px] shrink-0 border-r border-surface-container-highest flex flex-col">
            <div class="h-7 border-b border-surface-container-highest"></div>
            <div class="flex-1 flex items-center justify-center gap-2 text-on-surface-variant"><span class="material-symbols-outlined text-[18px]">movie</span><span class="text-[11px]">Vídeos</span></div>
          </div>
          <div id="pj-scroll" class="flex-1 min-w-0 overflow-x-auto overflow-y-hidden">
            <div id="pj-tl" class="relative h-full"></div>
          </div>
        </section>
      </div>`;

      const midia = CA.$('#pj-midia', ctx.main);
      const video = CA.$('#pj-video', ctx.main);
      const sem = CA.$('#pj-sem', ctx.main);
      const tl = CA.$('#pj-tl', ctx.main);
      const scroll = CA.$('#pj-scroll', ctx.main);
      let pxs = 10;

      function tile(tipo, x) {
        const isJob = tipo === 'job';
        const on = sel.tipo === tipo && sel.item.id === x.id;
        const thumb = isJob ? `/api/jobs/${esc(x.id)}/thumb?v=${x.status === 'done' ? 'pronto' : 'original'}` : `/api/uploads/${esc(x.id)}/thumb`;
        const d = isJob ? durJob(x) : x.duration;
        const tag = isJob ? (x.status === 'done' ? 'Pronto' : x.status === 'error' ? 'Erro' : x.status === 'canceled' ? 'Cancelado' : 'Editando') : 'Take';
        return `<button data-tipo="${tipo}" data-id="${esc(x.id)}" class="text-left flex flex-col gap-1 min-w-0">
          <div class="relative aspect-square w-full overflow-hidden rounded bg-surface-container-lowest border ${on ? 'border-[#8874e4] ring-1 ring-[#8874e4]' : 'border-surface-container-highest hover:border-outline'}">
            <img alt="" loading="lazy" class="w-full h-full object-cover" src="${thumb}" onerror="this.remove()">
            <span class="absolute top-1 left-1 px-1 rounded-sm bg-black/75 text-white text-[10px]">${tag}</span>
            ${d ? `<span class="absolute top-1 right-1 px-1 rounded-sm bg-black/75 text-white text-[10px] font-code-sm">${esc(CA.fmt.dur(d))}</span>` : ''}
          </div>
          <span class="text-[11px] text-on-surface-variant truncate">${esc(x.name || x.upload_name || '')}</span>
        </button>`;
      }

      function drawMidia() {
        ctx.main.querySelectorAll('.pj-aba').forEach((b) => {
          const on = b.dataset.aba === aba;
          b.className = `pj-aba px-3 py-1.5 rounded text-[12px] font-semibold ${on ? 'bg-[#2a2650] text-white' : 'text-on-surface-variant hover:text-white'}`;
        });
        const list = aba === 'prontos' ? p.jobs.map((j) => tile('job', j)) : p.takes.map((u) => tile('take', u));
        midia.innerHTML = list.join('') || '<p class="col-span-3 text-[12px] text-on-surface-variant">Nada aqui ainda.</p>';
      }

      function row(k, v) { return v == null || v === '' ? '' : `<dt class="text-on-surface-variant">${k}</dt><dd class="text-white break-words">${v}</dd>`; }

      function drawSel() {
        const x = sel.item;
        const isJob = sel.tipo === 'job';
        const nome = esc(x.name || x.upload_name || 'Vídeo');
        CA.$('#pj-player-head', ctx.main).innerHTML = head('smart_display', `Reprodutor · ${nome}`);
        const ok = !isJob || x.status === 'done';
        video.classList.toggle('hidden', !ok);
        sem.classList.toggle('hidden', ok);
        if (ok) {
          const src = isJob ? `/api/jobs/${encodeURIComponent(x.id)}/video` : `/api/uploads/${encodeURIComponent(x.id)}/video`;
          if (video.getAttribute('src') !== src) video.setAttribute('src', src);
        } else {
          video.removeAttribute('src'); video.load();
          sem.textContent = x.status === 'error' ? 'Este vídeo deu erro na edição.' : x.status === 'canceled' ? 'Esta edição foi cancelada.' : 'Este vídeo ainda está sendo editado.';
        }
        const det = CA.$('#pj-det', ctx.main);
        const acoes = CA.$('#pj-acoes', ctx.main);
        const btn = (href, icon, t, main) => `<a href="${href}" class="flex items-center gap-1 px-3 py-1.5 rounded text-[12px] font-semibold ${main ? 'bg-[#8874e4] text-white hover:brightness-110' : 'bg-surface-container-high text-white hover:bg-surface-bright'}"><span class="material-symbols-outlined text-[16px]">${icon}</span>${t}</a>`;
        const zip = p.done.length > 1 ? btn(`/api/jobs/zip?ids=${p.done.map((j) => encodeURIComponent(j.id)).join(',')}`, 'folder_zip', `Baixar todos (${p.done.length})`) : '';
        if (isJob) {
          const r = x.result || {};
          det.innerHTML = [
            row('Projeto', esc(p.name)), row('Nome', nome), row('Take', esc(x.upload_name || '')),
            row('Resolução', r.width ? `${r.width} x ${r.height}` : ''),
            row('Duração', r.duration_after != null ? esc(CA.fmt.dur(r.duration_after)) : ''),
            row('Antes do corte', r.duration_before != null ? esc(CA.fmt.dur(r.duration_before)) : ''),
            row('Cortes', r.cuts != null ? String(r.cuts) : ''),
            row('Tamanho', r.size ? esc(CA.fmt.bytes(r.size)) : ''),
            row('Criado em', esc(CA.fmt.datetime(x.created))),
            row('Texto', x.text ? esc(x.text) : ''),
          ].join('');
          acoes.innerHTML = (x.status === 'done' ? btn(`/api/jobs/${encodeURIComponent(x.id)}/video?download=1`, 'download', 'Baixar', true) : '') + zip
            + btn(CA.jobHref(x), x.status === 'done' ? 'edit' : 'visibility', x.status === 'done' ? 'Modificar' : 'Ver andamento');
        } else {
          det.innerHTML = [row('Projeto', esc(p.name)), row('Take', nome), row('Resolução', esc(x.resolution || '')),
            row('Duração', x.duration ? esc(CA.fmt.dur(x.duration)) : ''), row('Formato', esc(x.format || '')),
            row('Enviado em', x.created ? esc(CA.fmt.datetime(x.created)) : '')].join('');
          acoes.innerHTML = zip + btn(`#/editar/${encodeURIComponent(x.id)}`, 'auto_fix_high', 'Editar de novo', true);
        }
        drawMidia();
        drawTl();
      }

      function drawTl() {
        pxs = Math.max(6, Math.min(60, (scroll.clientWidth - 40) / Math.max(total, 1)));
        const w = Math.ceil(total * pxs) + 40;
        const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => s * pxs >= 90) || 600;
        let marks = '';
        for (let t = 0; t <= total + step; t += step) marks += `<span class="absolute top-0 h-full border-l border-surface-container-highest pl-1 text-[10px] text-outline font-code-sm" style="left:${8 + t * pxs}px">${esc(CA.fmt.dur(t))}</span>`;
        const bloco = clips.map((c) => {
          const on = sel.tipo === 'job' && sel.item.id === c.j.id;
          const thumb = `/api/jobs/${esc(c.j.id)}/thumb?v=${c.j.status === 'done' ? 'pronto' : 'original'}`;
          return `<button data-tipo="job" data-id="${esc(c.j.id)}" title="${esc(c.j.name)}" class="absolute top-6 h-[72px] rounded overflow-hidden border-2 text-left ${on ? 'border-white' : 'border-[#0f6f78]'} ${c.j.status === 'done' ? '' : 'opacity-50'}" style="left:${8 + c.ini * pxs}px;width:${Math.max(c.d * pxs - 2, 6)}px;background:#145a61 url('${thumb}') left center/auto 100% repeat-x">
            <span class="absolute top-0 left-0 right-0 px-1 bg-[#0f6f78]/90 text-white text-[10px] truncate">${esc(c.j.name)}</span>
          </button>`;
        }).join('');
        tl.style.width = w + 'px';
        tl.innerHTML = `<div class="relative h-7 border-b border-surface-container-highest bg-surface-container-lowest">${marks}</div>
          <div class="relative" style="height:calc(100% - 28px)">${bloco}</div>
          <div id="pj-head" class="absolute top-0 bottom-0 w-0 z-10 pointer-events-none" style="left:8px"><i class="absolute -left-px top-0 bottom-0 w-[2px] bg-white"></i></div>`;
        moveHead();
      }

      function moveHead() {
        const h = CA.$('#pj-head', ctx.main);
        if (!h) return;
        const c = sel.tipo === 'job' ? clips.find((k) => k.j.id === sel.item.id) : null;
        h.style.left = `${8 + ((c ? c.ini : 0) + (c ? Math.min(video.currentTime || 0, c.d) : 0)) * pxs}px`;
      }

      ctx.main.addEventListener('click', (e) => {
        const a = e.target.closest('.pj-aba');
        if (a) { aba = a.dataset.aba; drawMidia(); return; }
        const b = e.target.closest('[data-tipo]');
        if (!b) return;
        const list = b.dataset.tipo === 'job' ? p.jobs : p.takes;
        const item = list.find((x) => x.id === b.dataset.id);
        if (item) { sel = { tipo: b.dataset.tipo, item }; drawSel(); }
      });
      video.addEventListener('timeupdate', moveHead);
      // ao terminar um vídeo pronto, segue para o próximo da linha do tempo
      video.addEventListener('ended', () => {
        if (sel.tipo !== 'job') return;
        const i = clips.findIndex((c) => c.j.id === sel.item.id);
        const next = clips.slice(i + 1).find((c) => c.j.status === 'done');
        if (next) { sel = { tipo: 'job', item: next.j }; drawSel(); video.play().catch(() => {}); }
      });
      const onResize = () => drawTl();
      window.addEventListener('resize', onResize);
      ctx.onLeave(() => { window.removeEventListener('resize', onResize); video.pause(); video.removeAttribute('src'); });
      drawSel();
    },
  });
})();
