/* Tela: Início (#/inicio). Igual à tela inicial do CapCut: "Criar projeto" em cima e os projetos feitos embaixo.
   Projeto = os vídeos que saíram de uma mesma edição (mesmo lote), com os takes usados dentro dele. */
(function () {
  const esc = CA.esc;
  const isActive = (j) => j.status === 'queued' || j.status === 'processing';

  /** Agrupa os trabalhos em projetos (por lote; sem lote, cada trabalho é um projeto). */
  CA.projetos = function (jobs, uploads) {
    const map = new Map();
    (jobs || []).filter((j) => j.kind !== 'analyze').forEach((j) => {
      const key = j.batch_id || j.id;
      if (!map.has(key)) map.set(key, { id: key, jobs: [] });
      map.get(key).jobs.push(j);
    });
    return [...map.values()].map((p) => {
      p.jobs.sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || (a.created || 0) - (b.created || 0));
      const first = p.jobs[0];
      const upIds = [...new Set(p.jobs.map((j) => j.upload_id).filter(Boolean))];
      p.takes = upIds.map((id) => uploads[id] || { id, name: (p.jobs.find((j) => j.upload_id === id) || {}).upload_name || 'Take' });
      p.name = (first.upload_name || first.name || 'Projeto').replace(/\.[^.]+$/, '').replace(/ - frase \d+$/, '');
      p.created = Math.max(...p.jobs.map((j) => j.updated || j.created || 0));
      p.done = p.jobs.filter((j) => j.status === 'done');
      p.size = p.done.reduce((s, j) => s + ((j.result && j.result.size) || 0), 0);
      p.dur = p.done.reduce((s, j) => s + ((j.result && j.result.duration_after) || 0), 0);
      p.active = p.jobs.some(isActive);
      p.cover = p.done[0] || first;
      return p;
    }).sort((a, b) => b.created - a.created);
  };

  function card(p) {
    const badge = p.active
      ? '<span class="absolute top-1.5 left-1.5 px-1.5 rounded-sm bg-[#8874e4] text-white text-[10px] font-semibold">Editando</span>'
      : (!p.done.length ? '<span class="absolute top-1.5 left-1.5 px-1.5 rounded-sm bg-[#ffd54a] text-[#2a2000] text-[10px] font-semibold">Sem vídeo pronto</span>' : '');
    const count = p.jobs.length > 1 ? `<span class="absolute bottom-1.5 left-1.5 px-1 rounded-sm bg-black/75 text-white text-[10px] font-semibold flex items-center gap-0.5"><span class="material-symbols-outlined text-[12px]">movie</span>${p.done.length}</span>` : '';
    const lixo = p.active ? '' : `<button type="button" data-lixo="${esc(p.id)}" title="Mandar para a lixeira" class="absolute top-1.5 right-1.5 z-10 w-7 h-7 rounded bg-black/70 hover:bg-[#8874e4] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition"><span class="material-symbols-outlined text-[17px]">delete</span></button>`;
    return `
      <a href="#/projeto/${encodeURIComponent(p.id)}" title="${esc(p.name)}" class="group flex flex-col gap-1 min-w-0">
        <div class="relative aspect-square w-full overflow-hidden rounded-md bg-surface-container-lowest border border-transparent group-hover:border-[#8874e4] flex items-center justify-center">${lixo}
          <span class="material-symbols-outlined text-[32px] text-outline absolute">movie</span>
          <img alt="" loading="lazy" class="relative h-full w-full object-cover" src="/api/jobs/${esc(p.cover.id)}/thumb?v=${p.cover.status === 'done' ? 'pronto' : 'original'}" onerror="this.remove()">
          ${badge}${count}
        </div>
        <span class="text-[12px] text-white font-semibold truncate uppercase">${esc(p.name)}</span>
        <span class="text-[11px] text-on-surface-variant truncate -mt-1">${esc(p.size ? CA.fmt.bytes(p.size) : '0 B')} | ${esc(CA.fmt.dur(p.dur))}</span>
      </a>`;
  }

  CA.view('inicio', {
    menu: 'inicio',
    async render(ctx) {
      ctx.main.innerHTML = `
      <div class="px-space-lg py-space-lg flex flex-col gap-space-lg">
        <a href="#/novo" class="group flex items-center justify-center gap-3 h-[88px] rounded-lg bg-gradient-to-r from-[#5a49b8] via-[#8874e4] to-[#a796f0] hover:brightness-110 transition">
          <span class="w-7 h-7 rounded bg-[#15161b] text-white flex items-center justify-center"><span class="material-symbols-outlined text-[20px]">add</span></span>
          <span class="text-[19px] font-bold text-[#15161b]">Criar projeto</span>
        </a>
        <section class="flex flex-col gap-space-md">
          <div class="flex items-center justify-between gap-space-md">
            <h1 id="in-title" class="text-[15px] font-semibold text-white">Projetos</h1>
            <div class="flex items-center gap-space-sm">
              <label class="relative"><span class="material-symbols-outlined text-[17px] text-outline absolute left-2 top-1/2 -translate-y-1/2">search</span>
                <input id="in-busca" type="search" placeholder="Buscar projeto" class="h-8 w-56 pl-8 pr-2 rounded bg-surface-container-lowest border border-surface-container-highest focus:border-[#8874e4] focus:ring-0 text-[12px] text-white placeholder:text-outline"></label>
              <button type="button" id="in-lixeira" title="Lixeira" class="h-8 px-2 rounded bg-surface-container-high hover:bg-surface-bright text-white flex items-center gap-1 text-[12px]"><span class="material-symbols-outlined text-[18px]">delete</span><span id="in-lixeira-n"></span></button>
            </div>
          </div>
          <div id="in-grid" class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10 gap-x-space-md gap-y-space-lg"></div>
        </section>
        <section id="in-lixo" class="hidden flex-col gap-space-md">
          <div class="flex flex-wrap items-center gap-space-sm">
            <h2 class="text-[15px] font-semibold text-white">Lixeira</h2>
            <span class="text-[12px] text-on-surface-variant">Restaure o que quiser manter. "Apagar de vez" não tem volta.</span>
            <button type="button" id="in-lixo-vazia" class="h-8 px-3 rounded bg-surface-container-high hover:bg-surface-bright text-white text-[12px]">Apagar de vez tudo da lixeira</button>
          </div>
          <div id="in-lixo-grid" class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10 gap-x-space-md gap-y-space-lg"></div>
        </section>
      </div>`;

      const grid = CA.$('#in-grid', ctx.main);
      const busca = CA.$('#in-busca', ctx.main);
      let projs = [];

      function draw() {
        const q = busca.value.trim().toLowerCase();
        const list = projs.filter((p) => !q || p.name.toLowerCase().includes(q));
        CA.$('#in-title', ctx.main).textContent = `Projetos (${projs.length})`;
        grid.innerHTML = list.length ? list.map(card).join('')
          : `<p class="col-span-full text-[12px] text-on-surface-variant py-space-lg">${q ? 'Nenhum projeto com esse nome.' : 'Nenhum projeto feito ainda. Clique em "Criar projeto" para começar.'}</p>`;
      }

      async function load() {
        const [js, ups] = await Promise.all([CA.api('/api/jobs'), CA.api('/api/uploads').catch(() => [])]);
        if (ctx.gone) return;
        const uploads = {};
        (ups || []).forEach((u) => { uploads[u.id] = u; });
        // Projetos ocultos da tela Início (só esconde; nada é apagado, continua no Histórico).
        const OCULTOS = new Set(['0c9c26a0d0f0']); // DÁ PRA CRESCER NO YOUTUBE... ROBLOX (vídeo de jogo)
        projs = CA.projetos(js, uploads).filter((p) => !OCULTOS.has(p.id));
        draw();
      }

      busca.addEventListener('input', draw);

      // ---- lixeira: o projeto (todos os vídeos dele) vai para a Lixeira do app; dá para restaurar
      let lixo = [];
      let vendoLixo = false;
      const lixoSec = CA.$('#in-lixo', ctx.main);
      async function loadLixo() {
        lixo = await CA.api('/api/lixeira').catch(() => []);
        if (ctx.gone) return;
        const grupos = new Map();
        lixo.forEach((j) => { const k = j.batch_id || j.id; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(j); });
        CA.$('#in-lixeira-n', ctx.main).textContent = grupos.size ? String(grupos.size) : '';
        CA.$('#in-lixo-grid', ctx.main).innerHTML = grupos.size ? [...grupos.values()].map((js) => {
          const j = js[0];
          const nome = (j.upload_name || j.name || 'Projeto').replace(/\.[^.]+$/, '');
          const ids = js.map((x) => x.id).join(',');
          return `<div class="flex flex-col gap-1 min-w-0">
            <div class="relative aspect-square w-full overflow-hidden rounded-md bg-surface-container-lowest flex items-center justify-center">
              <span class="material-symbols-outlined text-[32px] text-outline absolute">movie</span>
              <img alt="" loading="lazy" class="relative h-full w-full object-cover opacity-60" src="/api/lixeira/${esc(j.id)}/thumb" onerror="this.remove()"></div>
            <span class="text-[12px] text-white font-semibold truncate uppercase" title="${esc(nome)}">${esc(nome)}</span>
            <div class="flex gap-1">
              <button type="button" data-restaurar="${esc(ids)}" class="h-7 px-2 rounded bg-[#8874e4] hover:brightness-110 text-white text-[11px] font-semibold">Restaurar</button>
              <button type="button" data-apagar="${esc(ids)}" class="h-7 px-2 rounded bg-surface-container-high hover:bg-surface-bright text-white text-[11px]">Apagar de vez</button>
            </div></div>`;
        }).join('') : '<p class="col-span-full text-[12px] text-on-surface-variant">A lixeira está vazia.</p>';
        CA.$('#in-lixo-vazia', ctx.main).classList.toggle('hidden', !grupos.size);
      }
      CA.$('#in-lixeira', ctx.main).addEventListener('click', () => {
        vendoLixo = !vendoLixo;
        lixoSec.classList.toggle('hidden', !vendoLixo);
        lixoSec.classList.toggle('flex', vendoLixo);
        if (vendoLixo) { loadLixo(); lixoSec.scrollIntoView({ behavior: 'smooth' }); }
      });
      ctx.main.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-lixo],[data-restaurar],[data-apagar],#in-lixo-vazia');
        if (!b) return;
        e.preventDefault(); e.stopPropagation();
        try {
          if (b.dataset.lixo) {
            const p = projs.find((x) => x.id === b.dataset.lixo);
            if (!p) return;
            await CA.api('/api/lixeira', { method: 'POST', body: { ids: p.jobs.map((j) => j.id) } });
            CA.toast(`"${p.name}" foi para a lixeira.`, 'ok');
            await load(); await loadLixo();
          } else if (b.dataset.restaurar) {
            await CA.api('/api/lixeira/restaurar', { method: 'POST', body: { ids: b.dataset.restaurar.split(',') } });
            CA.toast('Projeto restaurado.', 'ok');
            await load(); await loadLixo();
          } else {
            const ids = b.dataset.apagar ? b.dataset.apagar.split(',') : lixo.map((j) => j.id);
            const ok = await CA.confirm(b.dataset.apagar ? 'Apagar este projeto de vez?' : 'Apagar de vez tudo da lixeira?',
              'Não tem volta: os vídeos editados somem do app.', { ok: 'Apagar de vez', danger: true });
            if (!ok) return;
            await CA.api('/api/lixeira/apagar', { method: 'POST', body: { ids } });
            CA.toast('Apagado de vez.', 'ok');
            await loadLixo();
          }
        } catch (err) { if (!ctx.gone) CA.toast(err.message, 'error'); }
      }, true);
      await load();
      loadLixo();
      ctx.every(() => { if (projs.some((p) => p.active)) load().catch(() => {}); }, 4000);
    },
  });
})();
