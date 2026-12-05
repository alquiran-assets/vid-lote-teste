/* Tela: Resultado (#/resultado/:jobId). Stitch: resultado */
(function () {
  const esc = CA.esc;
  const SPIN = '<span class="material-symbols-outlined ca-spin text-[16px]">progress_activity</span>';

  function ratioLabel(w, h) {
    if (!w || !h) return '';
    const r = w / h;
    const known = [[16 / 9, '16:9'], [9 / 16, '9:16'], [1, '1:1'], [4 / 3, '4:3'], [3 / 4, '3:4'], [4 / 5, '4:5']];
    const hit = known.find(([v]) => Math.abs(v - r) < 0.03);
    return hit ? hit[1] : `${w}×${h}`;
  }

  function metric(icon, color, value, label) {
    return `<div class="bg-surface-container p-space-md rounded-xl flex flex-col justify-between">
      <div class="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center ${color} mb-space-sm"><span class="material-symbols-outlined text-[18px]">${icon}</span></div>
      <div><div class="font-headline-md text-headline-md text-on-surface font-bold">${value}</div>
      <div class="font-body-sm text-body-sm text-on-surface-variant mt-0.5">${label}</div></div>
    </div>`;
  }

  CA.view('resultado', {
    menu: 'historico',
    async render(ctx) {
      const id = ctx.params[0];
      if (!id) { location.replace('#/historico'); return; }
      const job = await CA.api(`/api/jobs/${encodeURIComponent(id)}`);
      if (ctx.gone) return;
      if (job.kind === 'analyze') { location.replace(`#/shorts/${encodeURIComponent(job.upload_id)}`); return; }
      if (job.status !== 'done' || !job.result) { location.replace(`#/processando/${encodeURIComponent(id)}`); return; }

      const r = job.result;
      const o = job.options || {};
      const W = r.width || 16, H = r.height || 9;
      const vertical = H > W * 1.05;
      const square = !vertical && W <= H * 1.05;
      const before = Number(r.duration_before) || 0;
      const after = Number(r.duration_after) || 0;
      const saved = before - after;
      const savedPct = before > 0 ? Math.round((saved / before) * 100) : 0;
      const ratio = ratioLabel(W, H);
      const chips = CA.optSummary(o);
      const copied = r.copied_to || '';
      const copyFailed = copied.startsWith('Não foi possível');

      const videoTag = `<video class="w-full h-full object-contain bg-black" controls playsinline preload="metadata" src="/api/jobs/${esc(id)}/video?v=${esc(job.finished || job.updated || '')}" poster="/api/jobs/${esc(id)}/thumb?v=pronto${esc(job.finished || job.updated || '')}"></video>`;
      const badge = `<span class="absolute top-3 left-3 z-20 pointer-events-none bg-surface-container-lowest/80 backdrop-blur-md px-space-sm py-1 rounded-full font-code-sm text-code-sm text-on-surface flex items-center gap-1.5 shadow-sm"><span class="w-2 h-2 rounded-full bg-tertiary"></span>${esc(ratio)} • ${esc(W)}×${esc(H)}</span>`;

      const player = vertical ? `
        <div class="relative w-full max-w-[370px] bg-surface-container-lowest rounded-[2.5rem] p-3 shadow-2xl shadow-surface-container-lowest/80 flex flex-col items-center">
          <div class="w-24 h-4 bg-surface-container-high rounded-full mb-2 flex items-center justify-center gap-1.5"><div class="w-2 h-2 rounded-full bg-surface-container-lowest"></div><div class="w-1.5 h-1.5 rounded-full bg-surface-container"></div></div>
          <div class="relative w-full rounded-[2rem] overflow-hidden bg-black shadow-inner" style="aspect-ratio:${W} / ${H}">${badge}${videoTag}</div>
        </div>` : `
        <div class="relative w-full ${square ? 'max-w-[520px]' : ''} bg-surface-container-low rounded-xl p-3 shadow-2xl">
          <div class="relative w-full rounded-lg overflow-hidden bg-black shadow-inner" style="aspect-ratio:${W} / ${H}">${badge}${videoTag}</div>
        </div>`;

      const leftCols = vertical || square ? 'lg:col-span-5' : 'lg:col-span-7';
      const rightCols = vertical || square ? 'lg:col-span-7' : 'lg:col-span-5';

      let savedPill;
      if (saved >= 0.5) savedPill = `<div class="flex items-center gap-space-xs bg-[#10B981]/15 px-space-md py-space-xs rounded-full"><span class="material-symbols-outlined text-[#10B981] text-[18px]">trending_down</span><span class="font-label-md text-label-md text-[#10B981] font-bold tracking-tight">${esc(CA.fmt.dur(saved))} a menos (${savedPct}%)</span></div>`;
      else if (saved <= -0.5) savedPill = `<div class="flex items-center gap-space-xs bg-surface-container-high px-space-md py-space-xs rounded-full"><span class="material-symbols-outlined text-on-surface-variant text-[18px]">add</span><span class="font-label-md text-label-md text-on-surface-variant font-semibold">${esc(CA.fmt.dur(-saved))} a mais (abertura e encerramento)</span></div>`;
      else savedPill = `<div class="flex items-center gap-space-xs bg-surface-container-high px-space-md py-space-xs rounded-full"><span class="material-symbols-outlined text-on-surface-variant text-[18px]">drag_handle</span><span class="font-label-md text-label-md text-on-surface-variant font-semibold">Mesma duração</span></div>`;

      const cutsLabel = o.cut_silence ? (r.cuts ? 'Pausas e respiros removidos' : 'Nenhuma pausa longa para cortar') : 'Corte de silêncio desligado';
      const capLabel = o.captions ? (r.captions ? 'Blocos de legenda no vídeo' : 'Nenhuma fala encontrada para legendar') : 'Legenda desligada';

      ctx.main.innerHTML = `
      <div id="rs-root" class="px-space-lg py-space-md pb-16">
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-space-md mb-space-lg bg-surface-container-low p-space-md rounded-xl shadow-lg relative overflow-hidden">
          <div class="absolute -right-16 -top-16 w-56 h-56 bg-primary/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="flex items-center gap-space-md z-10 min-w-0">
            <div class="w-12 h-12 rounded-xl bg-primary-container/20 flex items-center justify-center text-primary shadow-sm flex-shrink-0"><span class="material-symbols-outlined icon-fill text-[28px]">verified</span></div>
            <div class="flex flex-col min-w-0">
              <div class="flex items-center gap-space-sm"><span class="font-label-xs text-label-xs uppercase tracking-wider text-primary font-semibold">Edição concluída</span><span class="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span></div>
              <h1 class="font-headline-lg text-headline-lg text-on-surface tracking-tight truncate" title="${esc(job.name)}">${esc(job.name)}</h1>
              <span class="font-body-sm text-body-sm text-on-surface-variant truncate">${job.upload_name ? `Original: ${esc(job.upload_name)} • ` : ''}${esc(CA.fmt.datetime(job.finished || job.created))}</span>
            </div>
          </div>
          <div class="flex items-center gap-space-sm z-10 flex-shrink-0">
            <div class="hidden xl:flex items-center gap-space-xs bg-surface-container-high px-space-md py-space-xs rounded-full">
              <span class="material-symbols-outlined text-primary text-[18px]">auto_awesome</span>
              <span class="font-label-md text-label-md text-on-surface">Pronto para publicar nas redes</span>
            </div>
            <button id="rs-folder" type="button" class="bg-surface-container-highest hover:bg-surface-bright text-on-surface px-space-md py-space-xs rounded-lg font-label-md text-label-md transition-all flex items-center gap-space-xs shadow-sm disabled:opacity-60">
              <span class="material-symbols-outlined text-[16px]">folder_open</span><span>Abrir pasta</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          <div class="${leftCols} flex flex-col items-center">
            ${player}
            <div class="flex flex-wrap items-center justify-center gap-space-md mt-space-md text-on-surface-variant">
              <span class="flex items-center gap-1 font-label-xs text-label-xs"><span class="material-symbols-outlined text-[16px] text-tertiary">aspect_ratio</span>${esc(CA.fmt.aspect(o.aspect || 'original'))}</span>
              <span class="w-1 h-1 rounded-full bg-outline"></span>
              <span class="flex items-center gap-1 font-label-xs text-label-xs"><span class="material-symbols-outlined text-[16px] text-primary">timer</span>${esc(CA.fmt.dur(after))} de vídeo</span>
              <span class="w-1 h-1 rounded-full bg-outline"></span>
              <span class="flex items-center gap-1 font-label-xs text-label-xs"><span class="material-symbols-outlined text-[16px] text-secondary">sd_card</span>${esc(CA.fmt.bytes(r.size))}</span>
            </div>
          </div>

          <div class="${rightCols} flex flex-col gap-space-lg">
            <div class="bg-surface-container-low p-space-lg rounded-xl shadow-md relative overflow-hidden">
              <div class="flex items-center justify-between gap-space-sm mb-space-md">
                <div class="flex items-center gap-space-xs"><span class="material-symbols-outlined text-primary text-[20px]">analytics</span>
                <h2 class="font-title-sm text-title-sm text-on-surface tracking-tight uppercase">Números da edição</h2></div>
                ${job.preset_name ? `<span class="font-label-xs text-label-xs text-tertiary bg-tertiary-container/20 px-space-sm py-0.5 rounded-full font-medium truncate">${esc(job.preset_name)}</span>` : ''}
              </div>
              <div class="bg-surface-container p-space-md rounded-xl flex flex-col sm:flex-row items-center justify-between gap-space-md mb-space-md">
                <div class="flex items-baseline gap-space-md">
                  <div class="flex flex-col"><span class="font-label-xs text-label-xs text-outline uppercase font-semibold">Antes</span>
                  <span class="font-headline-lg text-headline-lg text-outline ${saved >= 0.5 ? 'line-through' : ''} tracking-tight">${esc(CA.fmt.dur(before))}</span></div>
                  <span class="material-symbols-outlined text-outline-variant text-[24px]">arrow_right_alt</span>
                  <div class="flex flex-col"><span class="font-label-xs text-label-xs text-tertiary uppercase font-semibold">Depois</span>
                  <span class="font-display-lg text-display-lg text-[#10B981] font-bold tracking-tight">${esc(CA.fmt.dur(after))}</span></div>
                </div>
                ${savedPill}
              </div>
              <div class="grid grid-cols-2 xl:grid-cols-4 gap-space-sm">
                ${metric('content_cut', 'text-primary', `${esc(r.cuts || 0)} ${r.cuts === 1 ? 'corte' : 'cortes'}`, cutsLabel)}
                ${metric('subtitles', 'text-secondary', `${esc(r.captions || 0)} ${r.captions === 1 ? 'bloco' : 'blocos'}`, capLabel)}
                ${metric('aspect_ratio', 'text-tertiary', `${esc(W)}×${esc(H)}`, 'Resolução final')}
                ${metric('sd_card', 'text-primary', esc(CA.fmt.bytes(r.size)), 'Tamanho do arquivo')}
              </div>
              <div class="flex flex-wrap items-center gap-space-xs mt-space-md">
                <span class="font-label-xs text-label-xs text-outline uppercase tracking-wider mr-1">Edição usada</span>
                ${chips.length ? chips.map((c) => `<span class="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-md text-label-md"><span class="material-symbols-outlined text-[15px] text-primary">${c.icon}</span>${esc(c.key === 'vertical' ? 'Vertical 9:16' : c.label)}</span>`).join('')
                  : '<span class="font-body-sm text-body-sm text-on-surface-variant">Nenhum recurso ligado</span>'}
                ${o.aspect && o.aspect !== 'original' && o.aspect !== '9:16' ? `<span class="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-md text-label-md"><span class="material-symbols-outlined text-[15px] text-primary">aspect_ratio</span>${esc(CA.fmt.aspect(o.aspect))}</span>` : ''}
              </div>
              ${copied ? `
              <div class="mt-space-md flex items-start gap-space-sm p-space-sm rounded-lg ${copyFailed ? 'bg-error-container/20' : 'bg-surface-container'}">
                <span class="material-symbols-outlined text-[18px] ${copyFailed ? 'text-error' : 'text-tertiary'}">${copyFailed ? 'warning' : 'drive_file_move'}</span>
                <span class="font-body-sm text-body-sm text-on-surface-variant break-all">${copyFailed ? esc(copied) : `Cópia salva em <span class="font-code-sm text-code-sm text-on-surface">${esc(copied)}</span>`}</span>
              </div>` : ''}
            </div>

            <div class="bg-surface-container-low p-space-lg rounded-xl shadow-md flex flex-col gap-space-md">
              <div class="flex items-center justify-between">
                <h2 class="font-title-sm text-title-sm text-on-surface tracking-tight uppercase flex items-center gap-space-xs"><span class="material-symbols-outlined text-primary text-[20px]">download</span>Baixar</h2>
                <span class="font-code-sm text-code-sm text-outline">MP4 (H.264 / AAC)</span>
              </div>
              <div class="flex flex-col sm:flex-row flex-wrap items-stretch gap-space-sm">
                <a href="/api/jobs/${esc(id)}/video?download=1" class="w-full sm:flex-1 py-3.5 px-space-lg rounded-xl text-white font-headline-md text-headline-md flex items-center justify-center gap-space-sm shadow-xl hover:brightness-110 active:scale-[0.99] transition-all ca-gradient whitespace-nowrap">
                  <span class="material-symbols-outlined text-[22px]">download</span><span>Baixar vídeo</span>
                </a>
                ${job.has_srt ? `
                <a href="/api/jobs/${esc(id)}/srt" class="w-full sm:w-auto py-3.5 px-space-md bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-xl font-label-md text-label-md flex items-center justify-center gap-space-xs transition-colors shadow-sm whitespace-nowrap">
                  <span class="material-symbols-outlined text-tertiary text-[20px]">description</span><span>Baixar legenda .SRT</span>
                </a>` : ''}
                <a href="#/editar/${encodeURIComponent(job.upload_id)}?from=${encodeURIComponent(id)}" class="w-full sm:w-auto py-3.5 px-space-md bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface rounded-xl font-label-md text-label-md flex items-center justify-center gap-space-xs transition-colors whitespace-nowrap">
                  <span class="material-symbols-outlined text-[20px]">tune</span><span>Editar de novo</span>
                </a>
              </div>
            </div>

            ${o.captions ? `
            <div class="bg-surface-container-low p-space-lg rounded-xl shadow-md flex flex-col gap-space-md">
              <div class="flex flex-wrap items-center justify-between gap-space-sm">
                <div class="flex flex-col">
                  <h2 class="font-title-sm text-title-sm text-on-surface tracking-tight uppercase flex items-center gap-space-xs"><span class="material-symbols-outlined text-secondary text-[20px]">subtitles</span>Legenda</h2>
                  <p class="font-body-sm text-body-sm text-on-surface-variant">Corrija o que estiver errado e clique em gerar de novo.</p>
                </div>
                <button type="button" id="rs-leg-abrir" class="px-space-md py-2 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface font-label-md text-label-md flex items-center gap-1"><span class="material-symbols-outlined text-[18px]">edit</span>Ajustar legenda</button>
              </div>
              <div id="rs-leg" class="hidden flex-col gap-space-sm"></div>
            </div>` : ''}

            <div class="bg-surface-container-low p-space-lg rounded-xl shadow-md flex flex-col gap-space-md">
              <div class="flex items-center justify-between gap-space-sm">
                <div class="flex flex-col">
                  <h2 class="font-title-sm text-title-sm text-on-surface tracking-tight flex items-center gap-space-xs"><span class="material-symbols-outlined text-secondary text-[20px]">share</span>Exportar para redes</h2>
                  <p class="font-body-sm text-body-sm text-on-surface-variant">Gere versões em outros formatos e pegue um título e uma descrição sugeridos.</p>
                </div>
                <a href="#/exportar/${encodeURIComponent(id)}" class="flex-shrink-0 font-label-md text-label-md text-primary hover:text-primary-fixed-dim flex items-center gap-1 whitespace-nowrap">Exportar para redes<span class="material-symbols-outlined text-[16px]">arrow_forward</span></a>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
                ${[['tv', 'YouTube', 'Horizontal 16:9', 'group-hover:text-primary'], ['stay_current_portrait', 'Shorts, Reels e TikTok', 'Vertical 9:16', 'group-hover:text-secondary'], ['crop_square', 'Feed', 'Quadrado 1:1', 'group-hover:text-tertiary']].map(([icon, name, sub, hov]) => `
                <a href="#/exportar/${encodeURIComponent(id)}" class="group p-space-md bg-surface-container hover:bg-surface-container-high rounded-xl flex items-center justify-between gap-2 transition-all shadow-sm">
                  <div class="flex items-center gap-space-sm min-w-0">
                    <div class="w-10 h-10 rounded-lg bg-surface-container-lowest flex items-center justify-center text-on-surface ${hov} transition-colors flex-shrink-0"><span class="material-symbols-outlined text-[24px]">${icon}</span></div>
                    <div class="flex flex-col text-left min-w-0"><span class="font-label-md text-label-md text-on-surface font-semibold leading-tight">${name}</span><span class="font-label-xs text-label-xs text-outline">${sub}</span></div>
                  </div>
                  <span class="material-symbols-outlined text-outline ${hov} transition-colors text-[20px]">arrow_forward</span>
                </a>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>`;

      const root = CA.$('#rs-root', ctx.main);

      // ---- ajustar a legenda: edita as frases e gera o vídeo de novo com elas
      const legAbrir = CA.$('#rs-leg-abrir', root);
      if (legAbrir) legAbrir.addEventListener('click', async () => {
        const box = CA.$('#rs-leg', root);
        const aberta = !box.classList.contains('hidden');
        box.classList.toggle('hidden', aberta);
        box.classList.toggle('flex', !aberta);
        if (aberta) return;
        box.innerHTML = `<span class="text-on-surface-variant font-body-sm text-body-sm flex items-center gap-2">${SPIN}Carregando a legenda...</span>`;
        let frases;
        try { frases = await CA.api(`/api/jobs/${encodeURIComponent(id)}/legenda`); } catch (e) { box.innerHTML = `<span class="font-body-sm text-body-sm text-on-surface-variant">${esc(e.message)}</span>`; return; }
        if (ctx.gone) return;
        const mm = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
        box.innerHTML = `<p class="font-body-sm text-[12px] text-on-surface-variant">Dica: escreva em <strong class="text-on-surface">CAIXA ALTA</strong> a palavra que você quer em destaque. No vídeo ela sai normal, só ganha o destaque.</p>
          <div class="flex flex-col gap-1 max-h-[420px] overflow-y-auto pr-1">
            ${frases.map((f) => `<label class="grid grid-cols-[44px_1fr] items-center gap-2">
              <span class="font-code-sm text-[11px] text-outline">${mm(f.start)}</span>
              <input data-frase="${f.i}" data-orig="${esc(f.text)}" value="${esc(f.text)}" class="h-9 px-2 rounded-lg bg-surface-container-lowest border border-surface-container-highest focus:border-[#8874e4] focus:ring-0 font-body-sm text-body-sm text-on-surface"></label>`).join('')}
          </div>
          <div class="flex flex-wrap items-center gap-space-sm">
            <button type="button" id="rs-leg-gerar" class="px-space-md py-2.5 rounded-xl ca-gradient text-white font-label-md text-label-md font-bold flex items-center gap-1.5 disabled:opacity-60"><span class="material-symbols-outlined text-[18px]">refresh</span>Gerar novamente com a legenda ajustada</button>
            <span id="rs-leg-n" class="font-body-sm text-body-sm text-on-surface-variant"></span>
          </div>`;
        const contar = () => {
          const n = CA.$$('[data-frase]', box).filter((i) => i.value.trim() !== i.dataset.orig).length;
          CA.$('#rs-leg-n', box).textContent = n ? `${n} ${n === 1 ? 'frase alterada' : 'frases alteradas'}` : '';
        };
        box.addEventListener('input', contar);
        CA.$('#rs-leg-gerar', box).addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          const mud = CA.$$('[data-frase]', box).filter((i) => i.value.trim() && i.value.trim() !== i.dataset.orig)
            .map((i) => ({ i: Number(i.dataset.frase), text: i.value.trim() }));
          btn.disabled = true;
          try {
            if (mud.length) await CA.api(`/api/jobs/${encodeURIComponent(id)}/legenda`, { method: 'PUT', body: { frases: mud } });
            await CA.api(`/api/jobs/${encodeURIComponent(id)}/regerar`, { method: 'POST' });
            if (ctx.gone) return;
            CA.toast('Gerando o vídeo de novo com a legenda ajustada.', 'ok');
            CA.go(`#/processando/${encodeURIComponent(id)}`);
          } catch (err) {
            if (!ctx.gone) { btn.disabled = false; CA.toast(err.message, 'error'); }
          }
        });
      });
      CA.$('#rs-folder', root).addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const old = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `${SPIN}<span>Abrindo...</span>`;
        try {
          await CA.api('/api/settings/open-folder', { method: 'POST', body: { job_id: id } });
          if (!ctx.gone) CA.toast('Pasta aberta no Explorador de Arquivos.', 'ok');
        } catch (err) {
          if (!ctx.gone) CA.toast(err.message, 'error');
        } finally {
          if (!ctx.gone) { btn.disabled = false; btn.innerHTML = old; }
        }
      });
    },
  });
})();
