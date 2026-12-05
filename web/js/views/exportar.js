/* Tela: Exportar (#/exportar/:jobId, aceita ?lote=BATCHID). Stitch: exportar */
(function () {
  const esc = CA.esc;
  const SPIN = '<span class="material-symbols-outlined ca-spin text-[20px]">progress_activity</span>';
  const PLATFORMS = [
    { key: 'youtube', name: 'YouTube', aspect: '16:9', icon: 'tv', tint: 'bg-secondary/20 text-secondary', desc: 'Horizontal para o canal, recortado seguindo o rosto da pessoa.' },
    { key: 'shorts', name: 'YouTube Shorts', aspect: '9:16', icon: 'smart_display', tint: 'bg-primary-container/20 text-primary-container', desc: 'Vertical, seguindo o rosto da pessoa.' },
    { key: 'reels', name: 'Instagram Reels', aspect: '9:16', icon: 'photo_camera', tint: 'bg-primary-container/20 text-primary-container', desc: 'Vertical, seguindo o rosto da pessoa.' },
    { key: 'tiktok', name: 'TikTok', aspect: '9:16', icon: 'music_note', tint: 'bg-primary-container/20 text-primary-container', desc: 'Vertical, seguindo o rosto da pessoa.' },
    { key: 'feed', name: 'Feed', aspect: '1:1', icon: 'crop_square', tint: 'bg-tertiary/20 text-tertiary', desc: 'Quadrado para o feed de qualquer rede, recortado seguindo o rosto da pessoa.' },
  ];
  const BAR = { '9:16': 'bg-primary-container', '16:9': 'bg-secondary', '1:1': 'bg-tertiary' };
  const ASPECT_NAME = { '9:16': 'Vertical', '16:9': 'Horizontal', '1:1': 'Quadrado' };

  function dims(aspect, base) {
    const long = Math.round((base * 16) / 9 / 2) * 2;
    if (aspect === '16:9') return [long, base];
    if (aspect === '9:16') return [base, long];
    return [base, base];
  }

  function currentAspect(w, h) {
    if (!w || !h) return null;
    const r = w / h;
    if (Math.abs(r - 16 / 9) < 0.03) return '16:9';
    if (Math.abs(r - 9 / 16) < 0.03) return '9:16';
    if (Math.abs(r - 1) < 0.03) return '1:1';
    return null;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  CA.view('exportar', {
    menu: 'historico',
    async render(ctx) {
      const id = ctx.params[0];
      if (!id) { location.replace('#/historico'); return; }
      const job = await CA.api(`/api/jobs/${encodeURIComponent(id)}`);
      if (ctx.gone) return;
      if (job.kind === 'analyze') { location.replace(`#/shorts/${encodeURIComponent(job.upload_id)}`); return; }
      if (job.status !== 'done' || !job.result) { location.replace(`#/processando/${encodeURIComponent(id)}`); return; }

      const [cfg, sug, up] = await Promise.all([
        CA.api('/api/settings').catch(() => ({})),
        CA.api(`/api/jobs/${encodeURIComponent(id)}/suggest`).catch(() => ({ title: '', description: '', hashtags: [] })),
        CA.api(`/api/uploads/${encodeURIComponent(job.upload_id)}`).catch(() => null),
      ]);
      if (ctx.gone) return;

      const r = job.result;
      const W = r.width || 16, H = r.height || 9;
      // Mesma regra do motor: não passa da resolução escolhida nem amplia além de 1080 quando o original é menor.
      const shortSrc = up && up.width && up.height ? Math.min(up.width, up.height) : 1080;
      const base = Math.min(Number(cfg.resolution) || 1080, Math.max(shortSrc, 1080));
      const after = Number(r.duration_after) || 0;
      const before = Number(r.duration_before) || 0;
      const bytesPerPixel = (r.size || 0) / (W * H);
      const cur = currentAspect(W, H);
      const estimate = (aspect) => { const [w, h] = dims(aspect, base); return bytesPerPixel * w * h; };
      const descText = [sug.description || '', (sug.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
      const savedPct = before > 0 ? Math.round(((before - after) / before) * 100) : 0;
      const qualityName = { alta: 'Alta', media: 'Média', leve: 'Leve' }[cfg.quality] || 'Alta';
      const resName = { 720: '720p', 1080: '1080p Full HD', 2160: '4K' }[base] || `${base}p`;

      const selected = new Set();

      const platformCard = (p) => {
        const [w, h] = dims(p.aspect, base);
        const same = p.aspect === '9:16';
        return `<label class="group relative flex items-start justify-between gap-space-sm p-space-md rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-all shadow-md select-none" data-card="${p.key}">
          <div class="flex items-start gap-space-md min-w-0">
            <div class="w-11 h-11 rounded-xl ${p.tint} flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[24px]">${p.icon}</span></div>
            <div class="flex flex-col min-w-0">
              <div class="flex items-center gap-space-xs flex-wrap">
                <span class="font-title-sm text-title-sm font-semibold text-on-surface">${p.name}</span>
                <span class="px-2 py-0.5 rounded ${p.aspect === '9:16' ? 'bg-primary-container text-surface-container-lowest' : 'bg-surface-container-high text-on-surface'} font-code-sm text-code-sm font-bold">${p.aspect}</span>
                ${cur === p.aspect ? '<span class="px-1.5 py-0.5 rounded bg-surface-container-high text-tertiary font-label-xs text-label-xs font-semibold">Formato deste vídeo</span>' : ''}
              </div>
              <span class="font-code-sm text-code-sm text-primary font-medium mt-0.5">${ASPECT_NAME[p.aspect]} ${w}×${h}</span>
              <p class="font-body-sm text-body-sm text-on-surface-variant mt-1">${p.desc}${same ? ' <span class="text-on-surface">Shorts, Reels e TikTok usam o mesmo arquivo 9:16: marcar mais de um gera um vídeo só.</span>' : ''}</p>
              <div class="flex items-center gap-space-sm mt-2 text-on-surface-variant font-code-sm text-code-sm">
                <span>Tamanho estimado: <strong class="text-on-surface">aprox. ${esc(CA.fmt.bytes(estimate(p.aspect)))}</strong></span>
              </div>
            </div>
          </div>
          <div class="pt-1 pl-2 flex-shrink-0">
            <input type="checkbox" class="sr-only" data-plat="${p.key}">
            <div data-ind class="w-6 h-6 rounded-lg bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors">
              <span class="material-symbols-outlined text-[18px] font-bold opacity-0">check</span>
            </div>
          </div>
        </label>`;
      };

      ctx.main.innerHTML = `
      <div id="ex-root" class="px-space-lg py-space-md pb-16">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md pb-space-lg mb-space-xs">
          <div class="flex flex-col gap-space-xs min-w-0">
            <a href="#/resultado/${encodeURIComponent(id)}" class="inline-flex items-center gap-1 font-label-md text-label-md text-on-surface-variant hover:text-on-surface w-fit"><span class="material-symbols-outlined text-[16px]">arrow_back</span>Voltar ao resultado</a>
            <div class="flex items-center gap-space-xs flex-wrap">
              <span class="font-headline-xl text-headline-xl text-on-surface font-bold tracking-tight">Exportar vídeo</span>
              <span class="px-2 py-0.5 rounded-full bg-surface-container-high text-primary font-label-xs text-label-xs font-semibold uppercase tracking-wider">Várias redes</span>
            </div>
            <p class="font-body-md text-body-md text-on-surface-variant max-w-2xl">Escolha as redes de destino. O app gera uma versão em cada formato, com as mesmas opções desta edição.</p>
          </div>
          <div class="flex items-center gap-space-sm shrink-0">
            <button id="ex-top" type="button" class="group relative overflow-hidden flex items-center gap-space-sm px-space-lg py-3 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold shadow-[0_4px_24px_rgba(148,125,255,0.4)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:brightness-100">
              <span class="material-symbols-outlined text-[20px]">download</span>
              <span data-count-label>Exportar selecionados</span>
              <span data-total-badge class="hidden ml-1 px-2 py-0.5 rounded-lg bg-black/25 backdrop-blur-md font-code-sm text-code-sm font-bold"></span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-start">
          <div class="xl:col-span-5 flex flex-col gap-space-md">
            <div class="rounded-xl bg-surface-container-low p-space-md shadow-xl flex flex-col gap-space-md relative overflow-hidden">
              <div class="flex items-center justify-between gap-space-sm pb-space-xs">
                <div class="flex items-center gap-space-xs min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full bg-secondary-container animate-ping flex-shrink-0"></span>
                  <span class="font-label-md text-label-md font-semibold text-on-surface truncate" title="${esc(job.name)}">${esc(job.name)}</span>
                </div>
                ${r.cuts ? `<div class="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-tertiary font-code-sm text-code-sm flex-shrink-0"><span class="material-symbols-outlined text-[14px]">auto_fix_high</span><span>${esc(r.cuts)} ${r.cuts === 1 ? 'corte' : 'cortes'}</span></div>` : ''}
              </div>
              <div class="relative w-full mx-auto rounded-xl bg-black overflow-hidden shadow-[inset_0_0_40px_rgba(0,0,0,0.8)]" style="aspect-ratio:${W} / ${H}; max-height:520px; max-width:${H > W ? Math.round((520 * W) / H) + 'px' : '100%'}">
                <video class="w-full h-full object-contain" controls playsinline preload="metadata" src="/api/jobs/${esc(id)}/video" poster="/api/jobs/${esc(id)}/thumb?v=pronto"></video>
                <div class="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-surface-container-lowest/90 backdrop-blur-md text-primary font-code-sm text-code-sm font-semibold pointer-events-none">${esc(cur || `${W}×${H}`)} atual</div>
              </div>
            </div>

            <div class="p-space-sm rounded-xl bg-surface-container flex flex-col gap-space-xs">
              <div class="flex items-center justify-between">
                <span class="font-label-md text-label-md font-semibold text-on-surface flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px] text-tertiary">analytics</span>Vídeo atual</span>
                <span class="font-code-sm text-code-sm text-secondary font-bold">${esc(CA.fmt.dur(after))} final</span>
              </div>
              <div class="grid grid-cols-2 gap-space-xs pt-1">
                <div class="p-2 rounded-lg bg-surface-container-low flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Resolução</span><span class="font-code-sm text-code-sm text-on-surface font-semibold">${esc(W)}×${esc(H)}</span></div>
                <div class="p-2 rounded-lg bg-surface-container-low flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Tamanho</span><span class="font-code-sm text-code-sm text-on-surface font-semibold">${esc(CA.fmt.bytes(r.size))}${after ? ` • ${esc(((r.size * 8) / after / 1e6).toFixed(1).replace('.', ','))} Mbps` : ''}</span></div>
              </div>
              <div class="flex items-center justify-between pt-1 px-1">
                <span class="font-body-sm text-body-sm text-on-surface-variant">Duração original: ${savedPct > 0 ? `<del class="text-outline">${esc(CA.fmt.dur(before))}</del>` : esc(CA.fmt.dur(before))}</span>
                ${savedPct > 0 ? `<span class="font-label-xs text-label-xs text-tertiary font-semibold">${savedPct}% mais curto</span>` : ''}
              </div>
            </div>

            <div class="p-space-sm rounded-xl bg-surface-container flex flex-col gap-space-xs">
              <div class="flex items-center justify-between text-on-surface-variant font-label-xs text-label-xs">
                <span>Tamanho estimado dos arquivos</span>
                <span class="text-on-surface font-code-sm" data-dist-total>Nada marcado</span>
              </div>
              <div class="w-full h-2.5 rounded-full bg-surface-container-highest overflow-hidden flex" data-dist-bar></div>
              <div class="flex items-center justify-between font-label-xs text-label-xs pt-0.5 text-on-surface-variant">
                ${['9:16', '16:9', '1:1'].map((a) => `<span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full ${BAR[a]}"></span>${a}</span>`).join('')}
              </div>
            </div>
          </div>

          <div class="xl:col-span-7 flex flex-col gap-space-md">
            <div class="flex flex-col gap-space-sm">
              <div class="flex items-center justify-between gap-space-sm">
                <h2 class="font-title-sm text-title-sm font-semibold text-on-surface flex items-center gap-space-xs"><span class="material-symbols-outlined text-primary text-[20px]">share</span>Redes de destino e formatos</h2>
                <span class="font-label-xs text-label-xs text-on-surface-variant">Marque quantas quiser</span>
              </div>
              <div class="flex flex-col gap-space-xs">${PLATFORMS.map(platformCard).join('')}</div>
            </div>

            <div id="ex-jobs" class="hidden"></div>

            <div class="p-space-md rounded-xl bg-surface-container-low shadow-lg flex flex-col gap-space-md">
              <div class="flex items-center gap-space-xs">
                <div class="w-7 h-7 rounded-lg bg-gradient-to-tr from-primary to-secondary flex items-center justify-center text-surface-container-lowest"><span class="material-symbols-outlined text-[18px]">edit_note</span></div>
                <span class="font-title-sm text-title-sm font-semibold text-on-surface">Título e descrição</span>
              </div>
              ${sug.title || sug.description ? '' : '<p class="font-body-sm text-body-sm text-on-surface-variant -mt-2">Não há fala transcrita neste vídeo para sugerir um texto. Escreva o seu e copie daqui.</p>'}
              <div class="flex flex-col gap-1.5">
                <label for="ex-title" class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">Título sugerido a partir da fala</label>
                <div class="flex items-center gap-space-xs p-2 rounded-xl bg-surface-container-lowest">
                  <input id="ex-title" type="text" class="w-full bg-transparent px-2 border-none font-body-md text-body-md text-on-surface focus:outline-none focus:ring-0 selection:bg-primary selection:text-on-primary" placeholder="Escreva um título" value="${esc(sug.title || '')}">
                  <button type="button" data-copy="ex-title" class="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-label-xs font-semibold transition-colors"><span class="material-symbols-outlined text-[16px]">content_copy</span><span>Copiar</span></button>
                </div>
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="ex-desc" class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">Descrição e hashtags</label>
                <div class="p-3 rounded-xl bg-surface-container-lowest flex flex-col gap-space-xs">
                  <textarea id="ex-desc" rows="4" class="w-full bg-transparent border-none p-0 font-body-sm text-body-sm text-on-surface focus:outline-none focus:ring-0 resize-y selection:bg-primary selection:text-on-primary" placeholder="Escreva uma descrição">${esc(descText)}</textarea>
                  <div class="flex items-center justify-between gap-space-sm pt-1">
                    <div class="flex items-center gap-1.5">
                      ${(sug.hashtags || []).length ? `<span class="px-2 py-0.5 rounded bg-surface-container text-tertiary font-code-sm text-code-sm">${sug.hashtags.length} ${sug.hashtags.length === 1 ? 'hashtag' : 'hashtags'}</span>` : ''}
                      <span class="font-label-xs text-label-xs text-on-surface-variant">Pronto para colar no YouTube, Instagram ou TikTok</span>
                    </div>
                    <button type="button" data-copy="ex-desc" class="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-label-xs font-semibold transition-colors"><span class="material-symbols-outlined text-[16px]">content_copy</span><span>Copiar</span></button>
                  </div>
                </div>
              </div>
            </div>

            <div class="p-space-md rounded-xl bg-surface-container-low shadow-lg flex flex-col gap-space-sm">
              <div class="flex items-center justify-between gap-space-sm">
                <span class="font-title-sm text-title-sm font-semibold text-on-surface flex items-center gap-space-xs"><span class="material-symbols-outlined text-on-surface-variant text-[20px]">tune</span>Como os arquivos são gerados</span>
                <a href="#/configuracoes" class="font-label-md text-label-md text-primary hover:text-primary-fixed-dim">Alterar</a>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-space-sm">
                <div class="p-2.5 rounded-lg bg-surface-container flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">Resolução</span><span class="font-body-sm text-body-sm text-on-surface font-semibold">${esc(resName)}</span></div>
                <div class="p-2.5 rounded-lg bg-surface-container flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">Qualidade</span><span class="font-body-sm text-body-sm text-on-surface font-semibold">${esc(qualityName)} • MP4</span></div>
                <div class="p-2.5 rounded-lg bg-surface-container flex flex-col min-w-0"><span class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider">Pasta de destino</span><span class="font-code-sm text-code-sm text-on-surface truncate" title="${esc(cfg.output_dir || '')}">${cfg.output_dir ? esc(cfg.output_dir) : 'Só no app'}</span></div>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row items-center justify-between gap-space-md p-space-md rounded-xl bg-surface-container-low shadow-xl">
              <div class="flex flex-col">
                <div class="flex items-center gap-space-xs">
                  <span class="font-headline-md text-headline-md font-bold text-on-surface" data-footer-count>Nenhum formato</span>
                  <span class="text-on-surface-variant" data-footer-dot>•</span>
                  <span class="font-code-sm text-code-sm text-secondary font-bold" data-footer-size></span>
                </div>
                <span class="font-label-xs text-label-xs text-on-surface-variant">Os tamanhos são aproximados, calculados pelo vídeo atual.</span>
              </div>
              <button id="ex-bottom" type="button" class="w-full sm:w-auto flex items-center justify-center gap-space-sm px-space-xl py-3.5 rounded-xl ca-gradient text-white font-headline-md text-headline-md font-bold shadow-[0_6px_28px_rgba(148,125,255,0.45)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:brightness-100">
                <span class="material-symbols-outlined text-[24px]">movie_edit</span><span class="whitespace-nowrap">Exportar selecionados</span>
              </button>
            </div>
          </div>
        </div>
      </div>`;

      const root = CA.$('#ex-root', ctx.main);
      const $ = (s) => CA.$(s, root);
      let exporting = false;

      const formats = () => {
        const set = new Set();
        PLATFORMS.forEach((p) => { if (selected.has(p.key)) set.add(p.aspect); });
        return ['9:16', '16:9', '1:1'].filter((a) => set.has(a));
      };

      function refresh() {
        CA.$$('[data-card]', root).forEach((card) => {
          const on = selected.has(card.dataset.card);
          const ind = CA.$('[data-ind]', card);
          ind.className = `w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${on ? 'bg-primary-container text-surface-container-lowest' : 'bg-surface-container-high text-on-surface-variant'}`;
          CA.$('span', ind).classList.toggle('opacity-0', !on);
          card.classList.toggle('ring-1', on);
          card.classList.toggle('ring-primary/60', on);
          CA.$('input', card).checked = on;
        });
        const fm = formats();
        const sizes = fm.map((a) => [a, estimate(a)]);
        const total = sizes.reduce((s, [, v]) => s + v, 0);
        const n = fm.length;
        const sizeTxt = n ? `aprox. ${CA.fmt.bytes(total)}` : '';
        CA.$('[data-count-label]', root).textContent = n ? `Exportar selecionados (${n} ${n === 1 ? 'arquivo' : 'arquivos'})` : 'Exportar selecionados';
        const badge = CA.$('[data-total-badge]', root);
        badge.textContent = sizeTxt;
        badge.classList.toggle('hidden', !n);
        CA.$('[data-footer-count]', root).textContent = n ? `${n} ${n === 1 ? 'arquivo' : 'arquivos'}` : 'Nenhum formato';
        CA.$('[data-footer-dot]', root).classList.toggle('hidden', !n);
        CA.$('[data-footer-size]', root).textContent = n ? `${sizeTxt} no total` : '';
        CA.$('[data-dist-total]', root).textContent = n ? `Total: ${sizeTxt}` : 'Nada marcado';
        CA.$('[data-dist-bar]', root).innerHTML = sizes.map(([a, v]) => `<div class="h-full ${BAR[a]} transition-all duration-300" style="width:${total ? (v / total) * 100 : 0}%" title="${a}: ${esc(CA.fmt.bytes(v))}"></div>`).join('');
        $('#ex-top').disabled = !n || exporting;
        $('#ex-bottom').disabled = !n || exporting;
      }

      root.addEventListener('change', (e) => {
        const t = e.target;
        if (t.matches && t.matches('input[data-plat]')) {
          if (t.checked) selected.add(t.dataset.plat); else selected.delete(t.dataset.plat);
          refresh();
        }
      });

      root.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-copy]');
        if (!c) return;
        const el = $('#' + c.dataset.copy);
        const text = (el.value || '').trim();
        if (!text) { CA.toast('Não há texto para copiar.'); return; }
        const ok = await copyText(text);
        if (ctx.gone) return;
        if (!ok) { CA.toast('Não foi possível copiar. Selecione o texto e use Ctrl+C.', 'error'); return; }
        const old = c.innerHTML;
        c.innerHTML = '<span class="material-symbols-outlined text-[16px] text-tertiary">done</span><span>Copiado</span>';
        setTimeout(() => { if (!ctx.gone) c.innerHTML = old; }, 1800);
      });

      // Lista das exportações criadas (com status ao vivo)
      let batchId = ctx.query.lote || null;
      let jobsPolling = false;
      let inflight = false;

      function rowHTML(j) {
        const done = j.status === 'done';
        const aspect = (j.options && j.options.aspect) || '';
        return `<div class="flex items-center gap-space-sm p-space-sm rounded-lg bg-surface-container">
          <div class="w-9 h-9 rounded-lg bg-surface-container-highest flex items-center justify-center flex-shrink-0 ${aspect === '9:16' ? 'text-primary' : aspect === '16:9' ? 'text-secondary' : 'text-tertiary'}">
            <span class="material-symbols-outlined text-[20px]">${aspect === '9:16' ? 'stay_current_portrait' : aspect === '16:9' ? 'tv' : 'crop_square'}</span>
          </div>
          <div class="flex flex-col min-w-0 flex-1">
            <span class="font-title-sm text-title-sm text-on-surface truncate" title="${esc(j.name)}">${esc(CA.fmt.aspect(aspect))}</span>
            <div class="flex items-center gap-space-xs flex-wrap">${CA.statusBadge(j.status, j.progress)}${done && j.result ? `<span class="font-code-sm text-code-sm text-on-surface-variant">${esc(j.result.width)}×${esc(j.result.height)} • ${esc(CA.fmt.bytes(j.result.size))}</span>` : ''}${j.status === 'processing' && j.eta != null ? `<span class="font-code-sm text-code-sm text-on-surface-variant">falta ${esc(CA.fmt.eta(j.eta))}</span>` : ''}</div>
          </div>
          <div class="flex items-center gap-space-xs flex-shrink-0">
            ${done ? `<a href="/api/jobs/${esc(j.id)}/video?download=1" class="flex items-center gap-1 px-3 py-1.5 rounded-lg ca-gradient text-white font-label-md text-label-md hover:brightness-110"><span class="material-symbols-outlined text-[16px]">download</span>Baixar</a>` : ''}
            <a href="${CA.jobHref(j)}" class="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface font-label-md text-label-md">${done ? 'Abrir' : 'Ver'}<span class="material-symbols-outlined text-[16px]">arrow_forward</span></a>
          </div>
        </div>`;
      }

      function renderJobs(list) {
        const box = $('#ex-jobs');
        box.classList.remove('hidden');
        const doneN = list.filter((j) => j.status === 'done').length;
        box.innerHTML = `<div class="p-space-md rounded-xl bg-surface-container-low shadow-lg flex flex-col gap-space-sm ca-fade-in">
          <div class="flex items-center justify-between gap-space-sm">
            <span class="font-title-sm text-title-sm font-semibold text-on-surface flex items-center gap-space-xs"><span class="material-symbols-outlined text-primary text-[20px]">movie</span>Exportações</span>
            <span class="font-label-xs text-label-xs text-on-surface-variant">${doneN} de ${list.length} ${list.length === 1 ? 'pronta' : 'prontas'}</span>
          </div>
          ${list.length ? list.map(rowHTML).join('') : '<p class="font-body-sm text-body-sm text-on-surface-variant">Nenhuma exportação encontrada.</p>'}
        </div>`;
      }

      async function loadJobs() {
        if (!batchId || inflight) return;
        inflight = true;
        try {
          const list = await CA.api(`/api/jobs?batch=${encodeURIComponent(batchId)}`);
          if (ctx.gone) return;
          list.sort((a, b) => (a.created || 0) - (b.created || 0));
          renderJobs(list);
          jobsPolling = list.some((j) => j.status === 'queued' || j.status === 'processing');
        } catch (e) {
          if (!ctx.gone) { jobsPolling = false; CA.toast(e.message, 'error'); }
        } finally {
          inflight = false;
        }
      }

      async function doExport(btn) {
        const fm = formats();
        if (!fm.length || exporting) return;
        exporting = true;
        const old = btn.innerHTML;
        btn.innerHTML = `${SPIN}<span>Criando exportações...</span>`;
        refresh();
        try {
          const res = await CA.api(`/api/jobs/${encodeURIComponent(id)}/export`, { method: 'POST', body: { formats: fm } });
          if (ctx.gone) return;
          batchId = res.batch_id;
          history.replaceState(null, '', `#/exportar/${encodeURIComponent(id)}?lote=${encodeURIComponent(batchId)}`);
          CA.toast(`${res.jobs.length} ${res.jobs.length === 1 ? 'exportação criada' : 'exportações criadas'}. Elas aparecem também no Histórico.`, 'ok');
          selected.clear();
          renderJobs(res.jobs);
          jobsPolling = true;
          $('#ex-jobs').scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (e) {
          if (!ctx.gone) CA.toast(e.message, 'error');
        } finally {
          if (!ctx.gone) { exporting = false; btn.innerHTML = old; refresh(); }
        }
      }

      $('#ex-top').addEventListener('click', (e) => doExport(e.currentTarget));
      $('#ex-bottom').addEventListener('click', (e) => doExport(e.currentTarget));

      refresh();
      if (batchId) { await loadJobs(); if (ctx.gone) return; }
      ctx.every(() => { if (jobsPolling) loadJobs(); }, 1500);
    },
  });
})();
