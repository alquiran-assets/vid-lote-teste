/* Tela: Processando (#/processando/:jobId). Stitch: processando + cartão de erro de erro_e_vazio */
(function () {
  const esc = CA.esc;
  const SPIN = '<span class="material-symbols-outlined ca-spin text-[18px]">progress_activity</span>';
  const STEP_DESC = {
    analise: 'Medindo o volume do áudio para achar as pausas',
    legendas: 'Transcrevendo a fala palavra por palavra',
    cortes: 'Removendo pausas e respiros longos',
    formato: 'Enquadrando no formato escolhido',
    render: 'Gerando o arquivo final do vídeo',
    marca: 'Juntando abertura e encerramento',
    final: 'Conferindo e salvando o resultado',
    sugestoes: 'Procurando os trechos com mais ritmo',
  };

  function stepHTML(s) {
    const pct = Math.round((s.progress || 0) * 100);
    const desc = esc(STEP_DESC[s.key] || '');
    if (s.status === 'done') {
      return `<div class="flex items-start gap-space-md p-space-sm rounded-lg hover:bg-surface-container/40 transition-colors">
        <div class="flex items-center justify-center w-8 h-8 rounded-full bg-emerald-950/60 text-emerald-400 mt-0.5 flex-shrink-0 shadow-sm"><span class="material-symbols-outlined icon-fill text-[18px]">check_circle</span></div>
        <div class="flex flex-col flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2"><span class="font-title-sm text-title-sm text-on-surface font-semibold">${esc(s.label)}</span>
          <span class="font-code-sm text-emerald-400 font-semibold bg-emerald-950/40 px-2 py-0.5 rounded-full uppercase tracking-wider text-[10px]">Concluído</span></div>
          <span class="font-body-sm text-body-sm text-on-surface-variant">${desc}</span>
        </div></div>`;
    }
    if (s.status === 'active') {
      return `<div class="flex items-start gap-space-md p-space-sm rounded-lg bg-surface-container shadow-[0_0_20px_-4px_rgba(124,92,255,0.2)]">
        <div class="flex items-center justify-center w-8 h-8 rounded-full bg-primary-container/30 text-primary mt-0.5 flex-shrink-0"><span class="material-symbols-outlined ca-spin text-[18px]">progress_activity</span></div>
        <div class="flex flex-col flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-space-xs"><span class="font-title-sm text-title-sm text-on-surface font-semibold">${esc(s.label)}</span>
              <span class="relative flex h-1.5 w-1.5"><span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span><span class="relative inline-flex rounded-full h-1.5 w-1.5 bg-primary"></span></span></div>
            <span class="font-code-sm text-primary font-semibold bg-primary-container/20 px-2 py-0.5 rounded-full uppercase tracking-wider text-[10px]">Em andamento</span>
          </div>
          <span class="font-body-sm text-body-sm text-primary-fixed-dim">${desc} (${pct}%)</span>
          <div class="mt-space-xs w-full h-1 rounded-full bg-surface-container-highest overflow-hidden"><div class="h-full bg-primary rounded-full transition-all duration-500" style="width:${pct}%"></div></div>
        </div></div>`;
    }
    const map = {
      waiting: { icon: 'schedule', badge: 'Aguardando', cls: 'opacity-60', ic: 'bg-surface-container-high text-outline', bc: 'text-outline bg-surface-container' },
      skipped: { icon: 'remove', badge: 'Pulada', cls: 'opacity-40', ic: 'bg-surface-container-high text-outline', bc: 'text-outline bg-surface-container' },
      error: { icon: 'error', badge: 'Falhou', cls: '', ic: 'bg-error-container/40 text-error', bc: 'text-error bg-error-container/30' },
      canceled: { icon: 'block', badge: 'Cancelada', cls: 'opacity-60', ic: 'bg-surface-container-high text-outline', bc: 'text-outline bg-surface-container' },
    };
    const m = map[s.status] || map.waiting;
    return `<div class="flex items-start gap-space-md p-space-sm rounded-lg ${m.cls}">
      <div class="flex items-center justify-center w-8 h-8 rounded-full ${m.ic} mt-0.5 flex-shrink-0"><span class="material-symbols-outlined text-[18px]">${m.icon}</span></div>
      <div class="flex flex-col flex-1 min-w-0">
        <div class="flex items-center justify-between gap-2"><span class="font-title-sm text-title-sm text-on-surface font-medium ${s.status === 'skipped' ? 'line-through' : ''}">${esc(s.label)}</span>
        <span class="font-code-sm ${m.bc} px-2 py-0.5 rounded-full uppercase tracking-wider text-[10px]">${m.badge}</span></div>
        <span class="font-body-sm text-body-sm text-on-surface-variant">${s.status === 'skipped' ? 'Não foi necessária neste vídeo' : desc}</span>
      </div></div>`;
  }

  CA.view('processando', {
    menu: 'novo',
    async render(ctx) {
      const id = ctx.params[0];
      if (!id) { location.replace('#/historico'); return; }
      let job = await CA.api(`/api/jobs/${encodeURIComponent(id)}`);
      if (ctx.gone) return;
      if (job.kind === 'analyze') { location.replace(`#/shorts/${encodeURIComponent(job.upload_id)}`); return; }
      // "Gerar e baixar" (tela de edição): baixa o vídeo sozinho quando termina
      function fim() {
        if (ctx.query.baixar) {
          const a = document.createElement('a');
          a.href = `/api/jobs/${encodeURIComponent(id)}/video?download=1`;
          a.download = '';
          document.body.appendChild(a); a.click(); a.remove();
        }
        location.replace(`#/resultado/${encodeURIComponent(id)}`);
      }
      if (job.status === 'done') { fim(); return; }

      const up = await CA.api(`/api/uploads/${encodeURIComponent(job.upload_id)}`).catch(() => null);
      if (ctx.gone) return;
      const fileName = job.upload_name || (up && up.name) || job.name;
      const meta = up ? [CA.fmt.dur(up.duration), up.resolution, up.format].filter(Boolean).join(' • ') : '';
      const range = Array.isArray(job.range) ? `Trecho ${CA.fmt.dur(job.range[0])} a ${CA.fmt.dur(job.range[1])}` : '';

      ctx.main.innerHTML = `
      <div id="pr-root" class="px-space-lg py-space-md pb-16">
        <div class="relative w-full flex flex-col items-center justify-center py-space-lg px-space-md min-h-[calc(100vh-8rem)] overflow-hidden">
          <div class="absolute w-[560px] h-[340px] -top-10 bg-gradient-to-tr from-primary-container/20 via-secondary-container/15 to-transparent rounded-full blur-[110px] pointer-events-none"></div>
          <div class="absolute w-[420px] h-[280px] bottom-10 bg-gradient-to-br from-tertiary-container/10 via-primary/10 to-transparent rounded-full blur-[90px] pointer-events-none"></div>
          <div class="relative w-full max-w-[740px] flex flex-col items-center">
            <div id="pr-pill" class="inline-flex items-center gap-space-xs bg-surface-container-high/80 backdrop-blur-md px-space-md py-1 rounded-full shadow-sm mb-space-md"></div>
            <div class="text-center mb-space-xl px-space-sm">
              <h1 id="pr-title" class="font-headline-xl text-headline-xl text-on-surface tracking-tight mb-space-xs"></h1>
              <p id="pr-sub" class="font-body-md text-body-md text-on-surface-variant max-w-xl mx-auto leading-relaxed"></p>
            </div>
            <div id="pr-card" class="w-full"></div>
            <div id="pr-actions" class="w-full flex flex-col sm:flex-row items-center justify-between gap-space-md mt-space-lg px-space-xs"></div>
          </div>
        </div>
      </div>`;

      const root = CA.$('#pr-root', ctx.main);
      const $ = (s) => CA.$(s, root);
      let lastState = null;
      let polling = true;
      let inflight = false;
      let ahead = null;

      const fileBanner = () => `
        <div class="flex items-center justify-between gap-space-sm bg-surface-container p-space-sm rounded-lg">
          <div class="flex items-center gap-space-md min-w-0">
            <div class="relative w-16 h-12 flex-shrink-0 rounded-lg overflow-hidden bg-surface-container-highest shadow-sm flex items-center justify-center">
              <span class="material-symbols-outlined text-outline text-[20px] absolute">movie</span>
              <img alt="" class="relative w-full h-full object-cover" src="/api/jobs/${esc(id)}/thumb?v=original" onerror="this.remove()">
              ${up ? `<div class="absolute inset-0 bg-gradient-to-t from-surface-container-lowest/80 to-transparent flex items-end p-1"><span class="font-code-sm text-[10px] text-on-surface leading-none">${esc(CA.fmt.dur(up.duration))}</span></div>` : ''}
            </div>
            <div class="flex flex-col min-w-0">
              <div class="flex items-center gap-space-xs min-w-0"><span class="material-symbols-outlined text-primary text-[18px]">movie</span>
                <span class="font-title-sm text-title-sm text-on-surface truncate font-semibold" title="${esc(job.name)}">${esc(job.name)}</span></div>
              <span class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wider truncate">${esc([fileName !== job.name ? fileName : '', meta, range].filter(Boolean).join(' • '))}</span>
            </div>
          </div>
          <div class="hidden sm:flex items-center gap-space-xs bg-surface-container-high px-space-sm py-1 rounded-full flex-shrink-0">
            <span class="material-symbols-outlined text-tertiary text-[16px]">${job.options && job.options.aspect === '9:16' ? 'stay_current_portrait' : 'aspect_ratio'}</span>
            <span class="font-label-xs text-label-xs text-on-surface font-medium">${esc(job.preset_name || CA.fmt.aspect((job.options && job.options.aspect) || 'original'))}</span>
          </div>
        </div>`;

      function pill(text, color, ping) {
        return `<span class="relative flex h-2 w-2">${ping ? `<span class="animate-ping absolute inline-flex h-full w-full rounded-full ${color} opacity-75"></span>` : ''}<span class="relative inline-flex rounded-full h-2 w-2 ${color}"></span></span>
          <span class="font-code-sm text-code-sm text-on-surface tracking-wider uppercase font-semibold">${text}</span>`;
      }

      function buildRunning() {
        $('#pr-card').innerHTML = `
          <div class="w-full bg-surface-container-low rounded-xl shadow-[0_12px_36px_rgba(0,0,0,0.55)] p-space-xl flex flex-col gap-space-lg">
            <div class="flex flex-col gap-space-sm">
              <div class="flex flex-wrap items-baseline justify-between gap-space-sm">
                <div class="flex items-baseline gap-space-xs">
                  <span id="pr-pct" class="font-display-lg text-display-lg text-on-surface font-bold tracking-tight">0%</span>
                  <span id="pr-pct-label" class="font-label-md text-label-md text-primary font-medium tracking-wide">concluído</span>
                </div>
                <div class="flex items-center gap-space-xs text-on-surface-variant">
                  <span class="material-symbols-outlined text-[18px]">timer</span>
                  <span id="pr-eta" class="font-code-sm text-code-sm"></span>
                </div>
              </div>
              <div class="relative w-full h-3.5 bg-surface-container-highest rounded-full overflow-hidden p-[2px]">
                <div id="pr-bar" class="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] via-[#947DFF] to-[#FF5CA8] transition-all duration-700 ease-out shadow-[0_0_18px_rgba(124,92,255,0.7)]" style="width:0%"></div>
              </div>
            </div>
            ${fileBanner()}
            <div id="pr-steps" class="flex flex-col gap-space-xs pt-space-xs"></div>
            <div class="flex items-center gap-space-sm bg-surface-container-high/60 backdrop-blur-sm p-space-md rounded-lg">
              <span class="material-symbols-outlined text-tertiary text-[22px] flex-shrink-0">lightbulb</span>
              <p class="font-body-sm text-body-sm text-on-surface-variant"><strong class="text-on-surface font-medium">Dica:</strong> você pode ir para outra tela ou enviar outro vídeo. A edição continua sozinha e aparece no Histórico quando ficar pronta.</p>
            </div>
          </div>`;
        $('#pr-actions').innerHTML = `
          <button id="pr-cancel" type="button" class="w-full sm:w-auto inline-flex items-center justify-center gap-space-xs px-space-lg py-space-sm bg-surface-container-low hover:bg-surface-container-high text-on-surface-variant hover:text-error transition-all rounded-xl font-label-md text-label-md shadow-sm disabled:opacity-60">
            <span class="material-symbols-outlined text-[18px]">close</span><span>Cancelar</span>
          </button>
          <div class="flex items-center gap-space-md text-on-surface-variant">
            <a href="#/novo" class="inline-flex items-center gap-space-xs font-body-sm text-body-sm hover:text-primary transition-colors"><span class="material-symbols-outlined text-[16px]">add</span>Enviar outro vídeo</a>
            <span class="text-outline-variant">•</span>
            <a href="#/historico" class="font-body-sm text-body-sm hover:text-on-surface transition-colors">Ver histórico</a>
          </div>`;
        $('#pr-cancel').addEventListener('click', onCancel);
      }

      function updateRunning() {
        const queued = job.status === 'queued';
        const pct = Math.round(job.progress || 0);
        $('#pr-pill').innerHTML = queued ? pill('Na fila', 'bg-outline', false) : pill('Editando agora', 'bg-secondary', true);
        $('#pr-title').textContent = queued ? 'Seu vídeo está na fila' : 'Editando seu vídeo';
        $('#pr-sub').textContent = queued
          ? (ahead == null ? 'Ele começa assim que o motor terminar o que está fazendo.' : (ahead > 0 ? `${ahead} ${ahead === 1 ? 'vídeo está' : 'vídeos estão'} na frente. Ele começa sozinho assim que chegar a vez dele.` : 'Ele é o próximo e começa em instantes.'))
          : 'Fique tranquilo: estamos transformando sua gravação bruta em um vídeo pronto para publicar.';
        $('#pr-pct').textContent = queued ? 'Na fila' : `${pct}%`;
        $('#pr-pct-label').textContent = queued ? (ahead > 0 ? `${ahead} na frente` : 'aguardando') : 'concluído';
        $('#pr-bar').style.width = `${queued ? 0 : pct}%`;
        $('#pr-eta').innerHTML = queued ? 'Começa quando chegar a vez' : `Tempo estimado restante: <strong class="text-on-surface font-semibold">${esc(CA.fmt.eta(job.eta))}</strong>`;
        $('#pr-steps').innerHTML = (job.steps || []).map(stepHTML).join('');
      }

      function buildEnded() {
        const isError = job.status === 'error';
        $('#pr-pill').innerHTML = isError ? pill('Falhou', 'bg-error', false) : pill('Cancelada', 'bg-outline', false);
        $('#pr-title').textContent = isError ? 'A edição não deu certo' : 'Edição cancelada';
        $('#pr-sub').textContent = isError ? 'O vídeo original continua salvo. Você pode tentar de novo ou enviar outro arquivo.' : 'Nada foi gerado. O vídeo original continua salvo no app.';
        const sizeTxt = up ? ` (${CA.fmt.bytes(up.size)})` : '';
        $('#pr-card').innerHTML = `
          <section class="relative w-full rounded-xl bg-surface-container-lowest p-space-md md:p-space-lg shadow-xl overflow-hidden ca-fade-in">
            <div class="absolute inset-0 ${isError ? 'bg-gradient-to-r from-error-container/20 via-surface-container-low to-surface-container-low' : 'bg-surface-container-low'} pointer-events-none"></div>
            ${isError ? '<div class="absolute -left-12 -bottom-12 w-48 h-48 rounded-full bg-error/10 blur-2xl pointer-events-none"></div>' : ''}
            <div class="relative z-10 flex flex-col gap-space-md">
              <div class="flex items-start gap-space-md">
                <div class="w-11 h-11 rounded-xl ${isError ? 'bg-error-container/40' : 'bg-surface-container-high'} flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                  <span class="material-symbols-outlined ${isError ? 'text-error' : 'text-outline'} text-[24px]">${isError ? 'error' : 'block'}</span>
                </div>
                <div class="flex flex-col gap-1 min-w-0">
                  <div class="flex flex-wrap items-center gap-space-xs">
                    <span class="font-title-sm text-title-sm font-bold text-on-surface tracking-tight">${isError ? 'Não conseguimos editar este vídeo.' : 'Edição cancelada'}</span>
                    <span class="px-2 py-0.5 rounded-full ${isError ? 'bg-error-container text-error' : 'bg-surface-container-highest text-outline'} font-label-xs text-label-xs uppercase tracking-wider font-semibold">${isError ? 'Erro' : 'Cancelada'}</span>
                  </div>
                  <p class="font-body-md text-body-md text-on-surface-variant">${isError
                    ? 'Alguma etapa falhou. Às vezes é algo passageiro, então vale tentar de novo. Se continuar, o arquivo pode estar corrompido ou em um formato que o app não consegue ler.'
                    : 'Você interrompeu esta edição antes de terminar. Dá para começar de novo com as mesmas opções.'}</p>
                  <div class="flex flex-wrap items-center gap-space-sm pt-1">
                    <span class="font-label-xs text-label-xs text-outline">Arquivo:</span>
                    <span class="font-code-sm text-code-sm text-on-surface bg-surface-container px-2 py-0.5 rounded truncate max-w-full">${esc(fileName)}</span>
                    ${sizeTxt ? `<span class="font-code-sm text-code-sm text-outline">${esc(sizeTxt)}</span>` : ''}
                  </div>
                  ${isError && job.error ? `
                  <details class="mt-space-sm group">
                    <summary class="cursor-pointer select-none font-label-md text-label-md text-on-surface-variant hover:text-on-surface flex items-center gap-1 list-none">
                      <span class="material-symbols-outlined text-[18px] transition-transform group-open:rotate-90">chevron_right</span>Ver detalhe técnico
                    </summary>
                    <pre class="mt-space-xs p-space-sm rounded-lg bg-surface-container-lowest font-code-sm text-code-sm text-on-surface-variant whitespace-pre-wrap break-words max-h-60 overflow-auto">${esc(job.error)}</pre>
                  </details>` : ''}
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-space-sm md:justify-end">
                <button id="pr-retry" type="button" class="flex items-center gap-space-xs px-space-md h-10 rounded-xl ${isError ? 'bg-error text-on-error shadow-md shadow-error/20' : 'ca-gradient text-white shadow-md'} font-title-sm text-body-sm hover:brightness-110 active:scale-95 transition-all disabled:opacity-70">
                  <span class="material-symbols-outlined text-[18px]">refresh</span><span>Tentar de novo</span>
                </button>
                <a href="#/novo" class="flex items-center gap-space-xs px-space-md h-10 rounded-xl bg-surface-container-high text-on-surface font-title-sm text-body-sm hover:bg-surface-bright active:scale-95 transition-all">
                  <span class="material-symbols-outlined text-[18px]">${isError ? 'upload' : 'home'}</span><span>${isError ? 'Enviar outro' : 'Voltar ao início'}</span>
                </a>
              </div>
            </div>
          </section>`;
        $('#pr-actions').innerHTML = `<div></div>
          <a href="#/editar/${encodeURIComponent(job.upload_id)}?from=${encodeURIComponent(id)}" class="inline-flex items-center gap-space-xs font-body-sm text-body-sm text-on-surface-variant hover:text-primary transition-colors"><span class="material-symbols-outlined text-[16px]">tune</span>Mudar as opções desta edição</a>`;
        $('#pr-retry').addEventListener('click', onRetry);
      }

      function apply() {
        if (job.kind === 'analyze') { location.replace(`#/shorts/${encodeURIComponent(job.upload_id)}`); return; }
        if (job.status === 'done') { polling = false; fim(); return; }
        const ended = job.status === 'error' || job.status === 'canceled';
        const state = ended ? job.status : 'running';
        if (state !== lastState) {
          lastState = state;
          if (ended) buildEnded(); else buildRunning();
        }
        polling = !ended;
        if (!ended) updateRunning();
      }

      async function countAhead() {
        try {
          const all = await CA.api('/api/jobs?kind=all');
          ahead = all.filter((j) => j.id !== id && (j.status === 'processing' || (j.status === 'queued' && (j.created || 0) < (job.created || 0)))).length;
        } catch (_) { ahead = null; }
      }

      async function tick() {
        if (!polling || inflight) return;
        inflight = true;
        try {
          const j = await CA.api(`/api/jobs/${encodeURIComponent(id)}`);
          if (j.status === 'queued') await countAhead();
          if (ctx.gone) return;
          job = j;
          apply();
        } catch (e) {
          if (!ctx.gone && e.status === 404) { polling = false; CA.toast(e.message, 'error'); }
        } finally {
          inflight = false;
        }
      }

      async function onCancel() {
        const ok = await CA.confirm('Cancelar a edição?', 'O que já foi feito nesta edição será descartado. O vídeo original continua salvo no app.', { ok: 'Cancelar edição', danger: true });
        if (!ok || ctx.gone) return;
        const btn = $('#pr-cancel');
        if (btn) { btn.disabled = true; btn.innerHTML = `${SPIN}<span>Cancelando...</span>`; }
        try {
          job = await CA.api(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
          if (ctx.gone) return;
          apply();
        } catch (e) {
          if (ctx.gone) return;
          CA.toast(e.message, 'error');
          if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">close</span><span>Cancelar</span>'; }
        }
      }

      async function onRetry() {
        const btn = $('#pr-retry');
        btn.disabled = true;
        btn.innerHTML = `${SPIN}<span>Recolocando na fila...</span>`;
        try {
          job = await CA.api(`/api/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
          if (job.status === 'queued') await countAhead();
          if (ctx.gone) return;
          CA.toast('Edição colocada na fila de novo.', 'ok');
          apply();
        } catch (e) {
          if (ctx.gone) return;
          CA.toast(e.message, 'error');
          btn.disabled = false;
          btn.innerHTML = '<span class="material-symbols-outlined text-[18px]">refresh</span><span>Tentar de novo</span>';
        }
      }

      if (job.status === 'queued') { await countAhead(); if (ctx.gone) return; }
      apply();
      ctx.every(tick, 1000);
    },
  });
})();
