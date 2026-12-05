/* Cortes para Shorts: analisa um vídeo longo e sugere trechos verticais. */
(function () {
  const spin = (size = 18) => `<span class="material-symbols-outlined ca-spin text-[${size}px]">progress_activity</span>`;
  const DEFAULT_PRESET = 'shorts-youtube';

  function potential(score) {
    if (score >= 80) return { label: 'Alto potencial', cls: 'bg-primary-container/80 text-surface-container-lowest font-bold', icon: 'local_fire_department', iconCls: 'text-secondary' };
    if (score >= 60) return { label: 'Bom potencial', cls: 'bg-surface-container-highest text-on-surface font-semibold', icon: 'bolt', iconCls: 'text-tertiary' };
    return { label: 'Médio', cls: 'bg-surface-container text-on-surface-variant', icon: 'trending_flat', iconCls: 'text-outline' };
  }

  function headerHTML({ eyebrow, title, text, right = '' }) {
    return `
    <div class="relative w-full">
      <div class="absolute -top-12 left-1/4 w-96 h-48 bg-primary/10 rounded-full blur-3xl pointer-events-none"></div>
      <div class="absolute -top-16 right-1/4 w-80 h-44 bg-secondary/10 rounded-full blur-3xl pointer-events-none"></div>
    </div>
    <div class="relative flex flex-col md:flex-row md:items-center justify-between gap-space-md py-space-md">
      <div class="flex flex-col max-w-3xl min-w-0">
        <div class="flex items-center gap-space-xs mb-1 flex-wrap">${eyebrow}</div>
        <h1 class="font-headline-xl text-headline-xl text-on-surface tracking-tight font-bold">${title}</h1>
        <p class="font-body-md text-body-md text-on-surface-variant mt-1">${text}</p>
      </div>
      <div class="flex items-center gap-space-sm shrink-0 flex-wrap">${right}</div>
    </div>`;
  }

  const pill = (icon, txt) => `<span class="px-2 py-0.5 rounded-full bg-surface-container-high text-tertiary font-label-xs text-label-xs uppercase tracking-wider flex items-center gap-1"><span class="material-symbols-outlined text-[13px]">${icon}</span>${txt}</span>`;

  CA.view('shorts', {
    menu: 'novo',
    async render(ctx) {
      const uid = ctx.params[0];
      if (!uid) { CA.go('#/novo'); return; }
      const enc = encodeURIComponent(uid);
      const [up, presets, cap] = await Promise.all([
        CA.api(`/api/uploads/${enc}`),
        CA.api('/api/presets').catch(() => []),
        CA.api('/api/caption-style').catch(() => null),
      ]);
      if (ctx.gone) return;
      const style = cap && cap.style;
      const nameEyebrow = `<span class="text-outline text-label-xs">•</span><span class="font-code-sm text-code-sm text-on-surface-variant truncate max-w-md" title="${CA.esc(up.name)}">${CA.esc(up.name)}</span>`;
      const backBtn = `<a href="#/editar/${CA.esc(uid)}" class="px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-title-sm text-title-sm transition-all flex items-center gap-2"><span class="material-symbols-outlined text-[18px]">arrow_back</span><span>Voltar para edição</span></a>`;

      let mode = null; // 'intro' | 'running' | 'error' | 'ready'
      let poll = false;
      let an = null;          // análise completa (etapas, pontos-chave, títulos)
      let iaDisp = false;     // Claude Code instalado no PC
      let useIA = false;      // dono marcou "entender o roteiro com IA"
      const fmtT = (t) => CA.fmt.dur(t || 0);

      ctx.main.innerHTML = '<div class="px-space-lg py-space-md pb-32"><div id="s-root"></div></div>';
      const root = CA.$('#s-root', ctx.main);

      async function analyze(btn) {
        const old = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = `${spin(20)}<span>Começando...</span>`; }
        try {
          const job = await CA.api(`/api/uploads/${enc}/analyze`, { method: 'POST', body: { ia: useIA } });
          if (ctx.gone) return;
          showRunning(job);
        } catch (e) {
          CA.toast(e.message, 'error');
          if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
        }
      }

      // ------------------------------------------------------------ sem análise
      function showIntro() {
        mode = 'intro';
        poll = false;
        const noAudio = up.has_audio === false;
        const short = up.duration < 25;
        const crit = (icon, t, d) => `<div class="p-space-md rounded-xl bg-surface-container-lowest flex items-start gap-space-sm"><span class="material-symbols-outlined text-primary text-[20px] mt-0.5">${icon}</span><div><span class="font-title-sm text-title-sm text-on-surface block mb-0.5">${t}</span><span class="font-body-sm text-body-sm text-on-surface-variant">${d}</span></div></div>`;
        root.innerHTML = headerHTML({
          eyebrow: pill('bolt', 'Cortes para Shorts') + nameEyebrow,
          title: 'Cortes para Shorts e Reels',
          text: 'O app ouve o vídeo inteiro e separa os trechos de 20 a 60 segundos com mais chance de prender a atenção. Você escolhe quais viram vídeo vertical.',
          right: backBtn,
        }) + `
        <section class="mt-space-sm rounded-xl bg-surface-container-low p-space-lg shadow-xl relative overflow-hidden">
          <div class="flex flex-col lg:flex-row gap-space-lg items-stretch">
            <div class="relative w-full lg:w-2/5 rounded-xl overflow-hidden bg-surface-container-lowest aspect-video shadow-2xl flex items-center justify-center">
              <span class="material-symbols-outlined text-outline-variant text-[48px]">movie</span>
              <img alt="" class="absolute inset-0 w-full h-full object-cover" src="/api/uploads/${CA.esc(uid)}/thumb" onerror="this.remove()">
              <div class="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-transparent to-transparent"></div>
              <div class="absolute bottom-space-sm left-space-sm right-space-sm flex items-center justify-between">
                <span class="px-2 py-1 rounded-md bg-surface-container-lowest/90 font-code-sm text-code-sm text-tertiary font-semibold">${CA.fmt.dur(up.duration)}</span>
                <span class="px-2 py-1 rounded bg-surface-container-highest/80 backdrop-blur-md text-on-surface font-label-xs text-label-xs">${CA.esc(up.resolution || '')}</span>
              </div>
            </div>
            <div class="flex-1 flex flex-col justify-between gap-space-md">
              <div class="flex flex-col gap-space-sm">
                <h2 class="font-headline-md text-headline-md text-on-surface font-semibold">Como os trechos são escolhidos</h2>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                  ${crit('speed', 'Ritmo da fala', 'Trechos com fala corrida, sem enrolação.')}
                  ${crit('graphic_eq', 'Energia da voz', 'Momentos em que a voz está mais forte.')}
                  ${crit('psychology', 'Gancho no começo', 'Frases que abrem com pergunta, número ou "segredo".')}
                  ${crit('volume_off', 'Pouco silêncio', 'Menos pausas, mais conteúdo por segundo.')}
                </div>
              </div>
              ${noAudio ? `<div class="flex items-start gap-space-sm p-space-md rounded-xl bg-error-container/30 text-on-error-container"><span class="material-symbols-outlined text-error">mic_off</span><span class="font-body-md text-body-md">Este vídeo não tem áudio. A análise usa a fala para achar os trechos, então não dá para gerar cortes dele.</span></div>`
                : (short ? `<div class="flex items-start gap-space-sm p-space-md rounded-xl bg-surface-container text-on-surface-variant"><span class="material-symbols-outlined text-tertiary">info</span><span class="font-body-md text-body-md">Este vídeo é curto (${CA.fmt.dur(up.duration)}). Os cortes têm no mínimo 20 segundos, então talvez não apareça nenhum trecho.</span></div>` : '')}
              <div class="flex items-center gap-space-md flex-wrap">
                <button id="s-analyze" type="button" ${noAudio ? 'disabled' : ''} class="relative group px-space-lg py-3 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold shadow-lg shadow-primary-container/20 hover:brightness-110 active:scale-[0.98] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
                  <span class="material-symbols-outlined text-[20px] transition-transform group-hover:rotate-12">auto_awesome</span><span>Analisar vídeo</span>
                </button>
                <span class="font-body-sm text-body-sm text-on-surface-variant">A análise transcreve a fala e pode levar alguns minutos em vídeos longos.</span>
              </div>
              ${iaDisp ? `<label class="w-fit flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-container text-on-surface font-label-md text-label-md cursor-pointer" title="Usa o Claude Code deste PC (seu plano) para ler a transcrição inteira e montar etapas, pontos-chave e 5 títulos por corte.">
                <input id="s-ia" type="checkbox" ${useIA ? 'checked' : ''} class="rounded border-none bg-surface-container-highest text-primary focus:ring-0">
                <span class="material-symbols-outlined text-[16px] text-tertiary">psychology</span>Entender o roteiro com IA (Claude)</label>` : ''}
            </div>
          </div>
        </section>`;
        const b = CA.$('#s-analyze', root);
        if (b) b.addEventListener('click', () => analyze(b));
        const ia = CA.$('#s-ia', root);
        if (ia) ia.addEventListener('change', () => { useIA = ia.checked; });
      }

      // ------------------------------------------------------------ analisando
      function showRunning(job) {
        const first = mode !== 'running';
        mode = 'running';
        poll = true;
        const prog = Math.round(job.progress || 0);
        const steps = (job.steps || []).filter((s) => s.status !== 'skipped');
        const stepHTML = (s) => {
          let icon;
          if (s.status === 'done') icon = '<span class="material-symbols-outlined icon-fill text-tertiary text-[20px]">check_circle</span>';
          else if (s.status === 'active') icon = `<span class="text-primary">${spin(20)}</span>`;
          else icon = '<span class="material-symbols-outlined text-outline text-[20px]">radio_button_unchecked</span>';
          return `<div class="flex items-center gap-space-sm p-space-sm rounded-lg ${s.status === 'active' ? 'bg-primary-container/10' : ''}">
            ${icon}<span class="flex-1 font-body-md text-body-md ${s.status === 'waiting' ? 'text-on-surface-variant' : 'text-on-surface'}">${CA.esc(s.label)}</span>
            ${s.status === 'active' ? `<span class="font-code-sm text-code-sm text-primary">${Math.round((s.progress || 0) * 100)}%</span>` : ''}
          </div>`;
        };
        const html = `
          <section class="mt-space-sm rounded-xl bg-surface-container-low p-space-lg shadow-xl relative overflow-hidden max-w-3xl">
            <div class="flex items-center justify-between gap-space-md mb-space-sm">
              <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full bg-secondary animate-pulse"></span><h2 class="font-headline-md text-headline-md text-on-surface font-semibold">${job.status === 'queued' ? 'Na fila para analisar' : 'Analisando o vídeo'}</h2></div>
              <span class="font-display-lg text-display-lg text-on-surface">${prog}%</span>
            </div>
            <div class="w-full h-3 rounded-full bg-surface-container-lowest overflow-hidden mb-space-sm"><div class="h-full bg-gradient-to-r from-primary-container via-primary to-secondary transition-all duration-500 rounded-full" style="width:${prog}%"></div></div>
            <p class="font-body-sm text-body-sm text-on-surface-variant mb-space-md">${job.status === 'queued' ? 'Outro vídeo está sendo editado agora. A análise começa assim que ele terminar.' : `Tempo estimado: ${CA.esc(CA.fmt.eta(job.eta))}`}</p>
            <div class="flex flex-col gap-1">${steps.map(stepHTML).join('')}</div>
          </section>`;
        if (first) {
          root.innerHTML = headerHTML({
            eyebrow: pill('bolt', 'Cortes para Shorts') + nameEyebrow,
            title: 'Cortes para Shorts e Reels',
            text: 'Estamos ouvindo o vídeo para achar os melhores trechos. Pode sair desta tela, a análise continua.',
            right: backBtn,
          }) + '<div id="s-run"></div>';
        }
        const box = CA.$('#s-run', root);
        if (box) box.innerHTML = html;
      }

      // ------------------------------------------------------------ erro na análise
      function showError(job) {
        mode = 'error';
        poll = false;
        root.innerHTML = headerHTML({
          eyebrow: pill('bolt', 'Cortes para Shorts') + nameEyebrow,
          title: 'Cortes para Shorts e Reels',
          text: 'A análise deste vídeo não terminou.',
          right: backBtn,
        }) + `
        <section class="relative w-full rounded-xl bg-surface-container-lowest p-space-lg shadow-xl overflow-hidden max-w-3xl">
          <div class="absolute inset-0 bg-gradient-to-r from-error-container/20 via-surface-container-low to-surface-container-low pointer-events-none"></div>
          <div class="relative z-10 flex items-start gap-space-md">
            <div class="w-11 h-11 rounded-xl bg-error-container/40 flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-error text-[24px]">${job.status === 'canceled' ? 'block' : 'error'}</span></div>
            <div class="flex flex-col gap-space-sm min-w-0">
              <span class="font-title-sm text-title-sm font-bold text-on-surface">${job.status === 'canceled' ? 'Análise cancelada' : 'Não conseguimos analisar este vídeo.'}</span>
              ${job.error && job.status !== 'canceled' ? `<p class="font-body-md text-body-md text-on-surface-variant">${CA.esc(job.error)}</p>` : ''}
              <div class="flex items-center gap-space-sm pt-1 flex-wrap">
                <button id="s-retry" type="button" class="flex items-center gap-space-xs px-space-md h-10 rounded-xl bg-error text-on-error font-title-sm text-body-sm hover:brightness-110 active:scale-95 transition-all"><span class="material-symbols-outlined text-[18px]">refresh</span><span>Analisar de novo</span></button>
                <a href="#/novo" class="flex items-center gap-space-xs px-space-md h-10 rounded-xl bg-surface-container-high text-on-surface font-title-sm text-body-sm hover:bg-surface-bright transition-all"><span class="material-symbols-outlined text-[18px]">upload</span><span>Enviar outro</span></a>
              </div>
            </div>
          </div>
        </section>`;
        const b = CA.$('#s-retry', root);
        b.addEventListener('click', () => analyze(b));
      }

      // ------------------------------------------------------------ trechos prontos
      function showReady(cands) {
        mode = 'ready';
        poll = false;
        // container novo a cada exibição, para não acumular ouvintes de clique
        const root = document.createElement('div');
        CA.$('#s-root', ctx.main).replaceChildren(root);
        const dur = up.duration || 1;
        const items = cands.map((c, i) => ({ ...c, n: i + 1, sel: true, title: c.title || `Corte ${i + 1}` }));
        const presetDefault = presets.some((p) => p.id === DEFAULT_PRESET) ? DEFAULT_PRESET : (presets[0] ? presets[0].id : '');
        let presetId = presetDefault;
        let range = null; // trecho tocando agora

        const right = `
          <button id="s-again" type="button" class="px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-title-sm text-title-sm transition-all flex items-center gap-2"><span class="material-symbols-outlined text-[18px]">refresh</span><span>Analisar de novo</span></button>
          ${items.length ? `<button data-generate type="button" class="relative group px-space-lg py-2.5 rounded-xl bg-gradient-to-r from-primary-container via-primary to-secondary text-surface-container-lowest font-title-sm text-title-sm font-semibold shadow-lg shadow-primary-container/20 hover:shadow-primary-container/40 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center gap-2 disabled:opacity-60 disabled:pointer-events-none">
            <span class="material-symbols-outlined text-[20px] transition-transform group-hover:rotate-12">auto_awesome</span><span>Gerar cortes selecionados (<span data-count>${items.length}</span>)</span></button>` : ''}`;
        const head = headerHTML({
          eyebrow: pill('bolt', 'Cortes para Shorts') + `<span class="text-outline text-label-xs">•</span><span class="font-code-sm text-code-sm text-on-surface-variant">${items.length} ${items.length === 1 ? 'trecho encontrado' : 'trechos encontrados'}</span>`,
          title: 'Cortes para Shorts e Reels',
          text: 'O app ouviu o vídeo inteiro e separou os trechos com mais chance de prender a atenção. Marque os que quer transformar em vídeo vertical.',
          right,
        });

        if (!items.length) {
          root.innerHTML = head + `<div class="mt-space-sm">${CA.emptyState({ icon: 'content_cut', title: 'Nenhum trecho sugerido', text: 'Não encontramos trechos bons (vídeo curto ou com pouca fala). Os cortes precisam de 20 a 60 segundos de fala contínua.' })}</div>
            <div class="mt-space-md flex justify-center">${backBtn}</div>`;
          CA.$('#s-again', root).addEventListener('click', (e) => analyze(e.currentTarget));
          return;
        }

        const best = Math.max(...items.map((c) => c.score));
        const segs = items.map((c) => `<button type="button" data-seg="${c.n}" title="Corte ${c.n}: ${CA.fmt.dur(c.start)} a ${CA.fmt.dur(c.end)}" class="absolute top-0 bottom-0 rounded-[3px] bg-primary/30 hover:bg-primary/55 ring-1 ring-primary/60 transition-colors" style="left:${(c.start / dur) * 100}%;width:${Math.max(0.6, ((c.end - c.start) / dur) * 100)}%"><span class="absolute top-0.5 left-1 font-code-sm text-[10px] text-on-surface font-bold">${c.n}</span></button>`).join('');
        const chips = items.map((c) => `<button type="button" data-seg="${c.n}" class="px-2 py-0.5 rounded-md bg-surface-container-lowest hover:bg-surface-container-high font-code-sm text-code-sm ${c.n % 2 ? 'text-primary' : 'text-secondary'} font-bold transition-colors">Corte ${c.n} [${CA.fmt.dur(c.start)}]</button>`).join('');

        const cardHTML = (c) => {
          const p = potential(c.score);
          const words = String(c.text || c.title).replace(/\s+/g, ' ').trim().split(' ').slice(0, 6);
          const capHTML = style ? CA.captionPreviewHTML(style, words, 1, 0.2) : '';
          return `
          <article data-card="${c.n}" class="group relative flex flex-col rounded-xl bg-surface-container-low overflow-hidden transition-all duration-300 ${c.sel ? 'shadow-lg shadow-primary-container/10 ring-2 ring-primary' : 'opacity-80 hover:opacity-100'}">
            <div class="relative w-full aspect-[9/16] bg-surface-container-lowest overflow-hidden">
              <video muted playsinline preload="metadata" class="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${c.sel ? '' : 'grayscale-[25%]'}" src="/api/uploads/${CA.esc(uid)}/video#t=${(c.start + 0.5).toFixed(2)}"></video>
              <div class="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-transparent to-surface-container-lowest/70"></div>
              <div class="relative z-10 p-2.5 flex items-start justify-between">
                <button type="button" data-check="${c.n}" aria-label="${c.sel ? 'Desmarcar' : 'Selecionar'} corte ${c.n}" class="w-6 h-6 rounded-md ${c.sel ? 'bg-primary text-on-primary' : 'bg-surface-container-highest text-transparent'} flex items-center justify-center shadow-md transition-transform hover:scale-110 active:scale-95"><span class="material-symbols-outlined text-[18px] font-bold">check</span></button>
                <div class="flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container-lowest/85 backdrop-blur-md shadow-md" title="Nota estimada pelas regras do app, não é garantia de visualizações">
                  <span class="material-symbols-outlined text-[14px] ${p.iconCls}">${p.icon}</span><span class="font-label-xs text-label-xs font-bold text-on-surface">${c.score}/100</span>
                </div>
              </div>
              ${capHTML ? `<div class="absolute inset-x-2 top-[62%] -translate-y-1/2 z-10 flex items-center justify-center text-center pointer-events-none">${capHTML}</div>` : ''}
              <div class="absolute bottom-2.5 inset-x-2.5 z-10 flex items-center justify-between gap-1">
                <span class="px-2 py-1 rounded-md bg-surface-container-lowest/90 backdrop-blur-sm text-tertiary font-code-sm text-code-sm font-semibold">${CA.fmt.dur(c.end - c.start)}</span>
                <span class="px-2 py-1 rounded-md font-label-xs text-label-xs uppercase ${p.cls}">${p.label}</span>
              </div>
            </div>
            <div class="p-space-sm flex flex-col flex-1 justify-between gap-space-xs">
              <div>
                <div class="flex items-center gap-1 text-on-surface-variant font-code-sm text-code-sm mb-1"><span class="material-symbols-outlined text-[14px]">schedule</span><span>[${CA.fmt.dur(c.start)} - ${CA.fmt.dur(c.end)}]</span></div>
                ${c.gancho ? `<p class="font-label-xs text-label-xs text-secondary mb-1 line-clamp-2" title="${CA.esc(c.por_que || '')}"><strong>Gancho:</strong> ${CA.esc(c.gancho)}</p>` : ''}
                <label class="sr-only" for="s-title-${c.n}">Título do corte ${c.n}</label>
                <textarea id="s-title-${c.n}" data-title="${c.n}" rows="2" maxlength="80" class="w-full resize-none bg-transparent hover:bg-surface-container focus:bg-surface-container-lowest rounded-md px-1 -mx-1 py-0.5 font-title-sm text-title-sm text-on-surface font-semibold leading-snug border-none outline-none focus:ring-2 focus:ring-primary-container" title="Clique para editar o título">${CA.esc(c.title)}</textarea>
                ${(c.titulos || []).length > 1 ? `<div class="flex flex-col gap-1 mt-1">${c.titulos.map((t, k) => `<button type="button" data-tit="${c.n}" data-k="${k}" class="w-fit max-w-full text-left px-1.5 py-0.5 rounded bg-surface-container hover:bg-surface-container-high font-label-xs text-label-xs text-on-surface-variant hover:text-on-surface truncate" title="Usar este título">${CA.esc(t)}</button>`).join('')}</div>` : ''}
              </div>
              <div class="pt-1 flex flex-col gap-1.5">
                <div class="p-1.5 rounded-lg bg-surface-container flex items-start gap-1.5">
                  <span class="material-symbols-outlined text-secondary text-[15px] shrink-0 mt-0.5">record_voice_over</span>
                  <span class="font-label-xs text-label-xs text-on-surface-variant leading-tight line-clamp-3 font-medium" title="${CA.esc(c.text)}"><strong class="text-on-surface">Fala:</strong> ${CA.esc(c.text)}</span>
                </div>
                <div class="flex items-center justify-between pt-1">
                  <span class="font-label-xs text-label-xs text-outline flex items-center gap-1"><span class="material-symbols-outlined text-[15px]">edit_note</span>Título editável</span>
                  <button type="button" data-seg="${c.n}" class="h-7 px-2 rounded-lg hover:bg-surface-container flex items-center gap-1 text-on-surface-variant hover:text-on-surface font-label-xs text-label-xs transition-colors" title="Tocar este trecho no player"><span class="material-symbols-outlined text-[16px]">visibility</span>Ver trecho</button>
                </div>
              </div>
            </div>
          </article>`;
        };

        root.innerHTML = head + `
          <section class="mt-space-sm rounded-xl bg-surface-container-low p-space-md shadow-xl relative overflow-hidden">
            <div class="flex flex-col lg:flex-row items-stretch gap-space-md">
              <div class="relative w-full lg:w-3/5 rounded-xl overflow-hidden bg-black aspect-video shadow-2xl">
                <video id="s-player" controls preload="metadata" class="absolute inset-0 w-full h-full object-contain" poster="/api/uploads/${CA.esc(uid)}/thumb" src="/api/uploads/${CA.esc(uid)}/video"></video>
                <div class="absolute top-0 left-0 right-0 z-10 flex items-center justify-between p-space-md pointer-events-none">
                  <div class="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-lowest/80 backdrop-blur-md min-w-0"><span class="material-symbols-outlined text-secondary text-[16px]">movie</span><span class="font-code-sm text-code-sm text-on-surface font-medium truncate max-w-xs md:max-w-md">${CA.esc(up.name)}</span></div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    ${up.resolution ? `<span class="px-2 py-1 rounded bg-secondary-container/90 text-on-secondary-container font-label-xs text-label-xs font-bold tracking-wide uppercase">${CA.esc(up.resolution)}</span>` : ''}
                    <span class="px-2 py-1 rounded bg-surface-container-highest/80 backdrop-blur-md text-on-surface font-label-xs text-label-xs">Original</span>
                  </div>
                </div>
                <div id="s-playing" class="hidden absolute bottom-16 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 rounded-full bg-primary-container/90 text-white font-label-md text-label-md shadow-lg pointer-events-none"></div>
              </div>
              <div class="flex-1 flex flex-col justify-between rounded-xl bg-surface-container p-space-md gap-space-md">
                <div class="flex flex-col gap-space-sm">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full bg-secondary animate-pulse"></span><h2 class="font-headline-md text-headline-md text-on-surface font-semibold">Mapa dos trechos</h2></div>
                    <span class="font-label-xs text-label-xs text-secondary bg-secondary-container/40 px-2.5 py-1 rounded-full uppercase tracking-wider font-semibold">${items.length} ${items.length === 1 ? 'trecho' : 'trechos'}</span>
                  </div>
                  <p class="font-body-sm text-body-sm text-on-surface-variant">Cada faixa roxa é um trecho sugerido no vídeo original. Clique numa faixa para tocar do começo ao fim dela.</p>
                </div>
                <div class="bg-surface-container-low p-space-sm rounded-xl flex flex-col gap-2">
                  <div class="flex items-center justify-between font-label-xs text-label-xs text-on-surface-variant">
                    <span class="flex items-center gap-1 text-primary"><span class="material-symbols-outlined text-[14px]">timeline</span>Linha do tempo do vídeo</span>
                    <span class="font-code-sm text-code-sm text-outline">${CA.fmt.dur(dur)} no total</span>
                  </div>
                  <div id="s-track" class="relative h-14 w-full bg-surface-container-lowest rounded-lg overflow-hidden cursor-pointer">
                    ${segs}
                    <div id="s-head" class="absolute top-0 bottom-0 w-0.5 bg-secondary pointer-events-none" style="left:0%"><span class="absolute -top-0.5 -left-[3px] w-2 h-2 rounded-full bg-secondary shadow-[0_0_8px_#ffb0cd]"></span></div>
                  </div>
                  <div class="flex items-center justify-between gap-2 px-1 font-code-sm text-code-sm text-outline">
                    <span>0:00</span><div class="flex items-center gap-2 flex-wrap justify-center">${chips}</div><span>${CA.fmt.dur(dur)}</span>
                  </div>
                </div>
                <div class="grid grid-cols-3 gap-2">
                  <div class="p-2 rounded-lg bg-surface-container-low flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Trechos</span><span class="font-headline-md text-headline-md text-primary font-bold">${items.length}</span></div>
                  <div class="p-2 rounded-lg bg-surface-container-low flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Melhor nota</span><span class="font-headline-md text-headline-md text-secondary font-bold">${best}/100</span></div>
                  <div class="p-2 rounded-lg bg-surface-container-low flex flex-col"><span class="font-label-xs text-label-xs text-on-surface-variant">Tempo nos cortes</span><span class="font-headline-md text-headline-md text-tertiary font-bold">${CA.fmt.dur(items.reduce((s, c) => s + (c.end - c.start), 0))}</span></div>
                </div>
              </div>
            </div>
          </section>
          ${an && (an.etapas || []).length ? `
          <section class="mt-space-xl flex flex-col gap-space-sm">
            <div class="flex items-center gap-space-sm flex-wrap">
              <h2 class="font-headline-lg text-headline-lg font-bold text-on-surface tracking-tight">Roteiro do vídeo</h2>
              <span class="px-2.5 py-0.5 rounded-full bg-surface-container-high text-primary font-code-sm text-code-sm font-semibold">${an.etapas.length} etapas · ${an.origem === 'ia' ? 'análise com IA' : 'análise local'}</span>
            </div>
            ${an.aviso_ia ? `<p class="font-body-sm text-body-sm text-on-surface-variant">A IA não respondeu (${CA.esc(an.aviso_ia)}). Ficou a análise local.</p>` : ''}
            ${an.resumo && an.origem === 'ia' ? `<p class="max-w-4xl font-body-md text-body-md text-on-surface-variant">${CA.esc(an.resumo)}</p>` : ''}
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-space-sm">
              ${an.etapas.map((e) => `
              <div class="p-space-sm rounded-xl bg-surface-container-low flex flex-col gap-1">
                <button type="button" data-time="${e.ini}" class="w-fit font-code-sm text-code-sm text-tertiary hover:underline">${e.n}. ${fmtT(e.ini)} - ${fmtT(e.fim)}</button>
                <span class="font-title-sm text-title-sm text-on-surface font-semibold leading-snug">${CA.esc(e.titulo)}</span>
                ${(e.palavras || []).length ? `<span class="font-label-xs text-label-xs text-outline">${e.palavras.map(CA.esc).join(' · ')}</span>` : ''}
                <ul class="flex flex-col gap-0.5 mt-1">${(e.pontos || []).map((p) => `<li class="font-body-sm text-body-sm text-on-surface-variant leading-snug">${p.t != null ? `<button type="button" data-time="${p.t}" class="font-code-sm text-[11px] text-primary hover:underline mr-1">${fmtT(p.t)}</button>` : '• '}${CA.esc(p.texto)}</li>`).join('')}</ul>
              </div>`).join('')}
            </div>
          </section>` : ''}
          <section class="mt-space-xl flex flex-col gap-space-md">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
              <div class="flex items-center gap-space-sm">
                <h2 class="font-headline-lg text-headline-lg font-bold text-on-surface tracking-tight">Trechos sugeridos</h2>
                <span class="px-2.5 py-0.5 rounded-full bg-surface-container-high text-primary font-code-sm text-code-sm font-semibold">${items.length} ${items.length === 1 ? 'encontrado' : 'encontrados'}</span>
              </div>
              <div class="flex items-center gap-space-xs">
                <button id="s-toggle" type="button" class="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-title-sm text-title-sm transition-colors">Desmarcar todos</button>
              </div>
            </div>
            <div class="flex items-start gap-space-sm p-space-sm rounded-xl bg-surface-container-low text-on-surface-variant">
              <span class="material-symbols-outlined text-tertiary text-[20px]">info</span>
              <p class="font-body-sm text-body-sm">A nota de 0 a 100 é uma estimativa feita por regras, não uma previsão de visualizações. Ela soma o ritmo da fala, a energia da voz, o gancho no começo do trecho e o pouco silêncio.</p>
            </div>
            <div id="s-grid" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-space-md">${items.map(cardHTML).join('')}</div>
          </section>
          <div class="fixed bottom-6 left-0 right-0 px-space-lg pointer-events-none z-30">
            <div class="max-w-5xl mx-auto rounded-2xl bg-surface-container-high/90 backdrop-blur-2xl p-3 sm:px-6 sm:py-3.5 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-3 pointer-events-auto ring-1 ring-white/10">
              <div class="flex items-center gap-space-md min-w-0">
                <div class="w-10 h-10 rounded-xl bg-gradient-to-tr from-primary to-secondary flex items-center justify-center shrink-0 shadow-md"><span class="material-symbols-outlined text-surface-container-lowest text-[22px]">content_cut</span></div>
                <div class="flex flex-col min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-title-sm text-title-sm text-on-surface font-bold"><span data-count class="text-primary">${items.length}</span> <span data-count-word>cortes selecionados</span></span>
                    <span class="w-1 h-1 rounded-full bg-outline"></span>
                    <span data-total class="font-code-sm text-code-sm text-tertiary font-semibold"></span>
                  </div>
                  <span data-preset-hint class="font-body-sm text-body-sm text-on-surface-variant truncate"></span>
                </div>
              </div>
              <div class="flex items-center gap-space-sm w-full md:w-auto justify-end flex-wrap">
                <label class="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-surface-container text-on-surface font-label-md text-label-md font-semibold cursor-pointer" title="Recorta a pessoa, troca o fundo e põe efeitos, sons e legenda própria. Demora mais.">
                  <input id="s-motion" type="checkbox" class="rounded border-none bg-surface-container-highest text-primary focus:ring-0">
                  <span class="material-symbols-outlined text-[16px] text-tertiary">animation</span>Motion
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined text-tertiary text-[16px] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">tune</span>
                  <select id="s-preset" class="appearance-none pl-9 pr-8 py-2.5 rounded-xl bg-surface-container text-on-surface font-label-md text-label-md font-semibold border-none cursor-pointer focus:ring-2 focus:ring-primary-container outline-none" title="Predefinição usada nos cortes">
                    ${presets.map((p) => `<option value="${CA.esc(p.id)}" ${p.id === presetId ? 'selected' : ''}>${CA.esc(p.name)}</option>`).join('')}
                    <option value="" ${!presetId ? 'selected' : ''}>Padrão do app</option>
                  </select>
                  <span class="material-symbols-outlined text-on-surface-variant text-[16px] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">expand_more</span>
                </div>
                <button data-generate type="button" class="w-full sm:w-auto px-space-lg py-3 rounded-xl bg-gradient-to-r from-primary-container via-primary to-secondary text-surface-container-lowest font-title-sm text-title-sm font-bold shadow-xl shadow-primary-container/25 hover:shadow-primary-container/50 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:pointer-events-none">
                  <span class="material-symbols-outlined text-[20px]">auto_awesome</span><span>Gerar cortes selecionados</span>
                </button>
              </div>
            </div>
          </div>`;

        const player = CA.$('#s-player', root);
        const headEl = CA.$('#s-head', root);
        const playing = CA.$('#s-playing', root);

        function presetHint() {
          const p = presets.find((x) => x.id === presetId);
          const opts = p ? p.options : null;
          if (!opts) return 'Usando as opções padrão do app.';
          const on = CA.optSummary(opts).map((o) => o.label.toLowerCase());
          return `${CA.fmt.aspect(opts.aspect)}${on.length ? ', ' + on.filter((l) => !l.startsWith('formato')).join(', ') : ''}.`;
        }

        function syncStats() {
          const sel = items.filter((c) => c.sel);
          CA.$$('[data-count]', root).forEach((el) => { el.textContent = sel.length; });
          const w = CA.$('[data-count-word]', root);
          if (w) w.textContent = sel.length === 1 ? 'corte selecionado' : 'cortes selecionados';
          const t = CA.$('[data-total]', root);
          if (t) t.textContent = `${CA.fmt.dur(sel.reduce((s, c) => s + (c.end - c.start), 0))} no total`;
          const h = CA.$('[data-preset-hint]', root);
          if (h) h.textContent = presetHint();
          CA.$$('[data-generate]', root).forEach((b) => { if (!b.dataset.busy) b.disabled = sel.length === 0; });
          const tg = CA.$('#s-toggle', root);
          if (tg) tg.textContent = sel.length ? 'Desmarcar todos' : 'Selecionar todos';
        }

        function redrawCard(c) {
          const el = CA.$(`[data-card="${c.n}"]`, root);
          if (!el) return;
          ['shadow-lg', 'shadow-primary-container/10', 'ring-2', 'ring-primary'].forEach((k) => el.classList.toggle(k, c.sel));
          ['opacity-80', 'hover:opacity-100'].forEach((k) => el.classList.toggle(k, !c.sel));
          const b = CA.$('[data-check]', el);
          ['bg-primary', 'text-on-primary'].forEach((k) => b.classList.toggle(k, c.sel));
          ['bg-surface-container-highest', 'text-transparent'].forEach((k) => b.classList.toggle(k, !c.sel));
          b.setAttribute('aria-label', `${c.sel ? 'Desmarcar' : 'Selecionar'} corte ${c.n}`);
          const v = CA.$('video', el);
          if (v) v.classList.toggle('grayscale-[25%]', !c.sel);
        }

        function playRange(n) {
          const c = items.find((x) => x.n === n);
          if (!c || !player) return;
          range = c;
          player.currentTime = c.start;
          player.play().catch(() => {});
          playing.textContent = `Tocando o corte ${c.n}: ${CA.fmt.dur(c.start)} a ${CA.fmt.dur(c.end)}`;
          playing.classList.remove('hidden');
          CA.$$('#s-track [data-seg]', root).forEach((b) => b.classList.toggle('bg-primary/70', Number(b.dataset.seg) === n));
          player.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        function stopRange() {
          range = null;
          playing.classList.add('hidden');
          CA.$$('#s-track [data-seg]', root).forEach((b) => b.classList.remove('bg-primary/70'));
        }

        player.addEventListener('timeupdate', () => {
          headEl.style.left = `${Math.min(100, (player.currentTime / dur) * 100)}%`;
          if (range && player.currentTime >= range.end) { player.pause(); stopRange(); }
        });
        player.addEventListener('seeking', () => { if (range && (player.currentTime < range.start - 0.5 || player.currentTime > range.end)) stopRange(); });
        ctx.onLeave(() => { try { player.pause(); } catch (_) { /* nada */ } });

        root.addEventListener('click', async (e) => {
          const seg = e.target.closest('[data-seg]');
          if (seg) { playRange(Number(seg.dataset.seg)); return; }
          const tm = e.target.closest('[data-time]');
          if (tm) { stopRange(); player.currentTime = Number(tm.dataset.time); player.play().catch(() => {}); player.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
          const tit = e.target.closest('[data-tit]');
          if (tit) {
            const c = items.find((x) => x.n === Number(tit.dataset.tit));
            c.title = c.titulos[Number(tit.dataset.k)];
            const ta = CA.$(`[data-title="${c.n}"]`, root);
            if (ta) ta.value = c.title;
            return;
          }
          const track = e.target.closest('#s-track');
          if (track) {
            const r = track.getBoundingClientRect();
            stopRange();
            player.currentTime = ((e.clientX - r.left) / r.width) * dur;
            return;
          }
          const chk = e.target.closest('[data-check]');
          if (chk) {
            const c = items.find((x) => x.n === Number(chk.dataset.check));
            c.sel = !c.sel;
            redrawCard(c);
            syncStats();
            return;
          }
          if (e.target.closest('#s-toggle')) {
            const any = items.some((c) => c.sel);
            items.forEach((c) => { c.sel = !any; redrawCard(c); });
            syncStats();
            return;
          }
          if (e.target.closest('#s-again')) {
            const ok = await CA.confirm('Analisar o vídeo de novo?', 'Os trechos atuais serão trocados pelo resultado da nova análise.', { ok: 'Analisar de novo' });
            if (ok) analyze(e.target.closest('#s-again'));
            return;
          }
          const gen = e.target.closest('[data-generate]');
          if (gen) generate();
        });
        root.addEventListener('input', (e) => {
          const t = e.target.closest('[data-title]');
          if (t) { const c = items.find((x) => x.n === Number(t.dataset.title)); if (c) c.title = t.value; }
        });
        root.addEventListener('keydown', (e) => {
          if (e.target.matches('[data-title]') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
        });
        CA.$('#s-preset', root).addEventListener('change', (e) => { presetId = e.target.value; syncStats(); });

        async function generate() {
          const sel = items.filter((c) => c.sel);
          if (!sel.length) { CA.toast('Marque pelo menos um trecho.', 'error'); return; }
          const btns = CA.$$('[data-generate]', root);
          const olds = btns.map((b) => b.innerHTML);
          btns.forEach((b) => { b.disabled = true; b.dataset.busy = '1'; b.innerHTML = `${spin(20)}<span>Criando cortes...</span>`; });
          const p = presets.find((x) => x.id === presetId);
          try {
            const res = await CA.api(`/api/uploads/${enc}/shorts`, {
              method: 'POST',
              body: {
                candidates: sel.map((c) => ({ start: c.start, end: c.end, title: (c.title || '').trim() || `Corte ${c.n}` })),
                preset_id: presetId || null,
                preset_name: p ? p.name : null,
                options: CA.$('#s-motion', root).checked ? { motion: true } : undefined,
              },
            });
            if (ctx.gone) return;
            CA.toast(`${res.jobs.length} ${res.jobs.length === 1 ? 'corte entrou' : 'cortes entraram'} na fila de edição.`, 'ok');
            CA.go('#/lote/' + encodeURIComponent(res.batch_id));
          } catch (err) {
            CA.toast(err.message, 'error');
            btns.forEach((b, i) => { if (b.isConnected) { delete b.dataset.busy; b.innerHTML = olds[i]; } });
            syncStats();
          }
        }

        syncStats();
      }

      // ------------------------------------------------------------ carregar estado
      async function load() {
        const data = await CA.api(`/api/uploads/${enc}/shorts`);
        if (ctx.gone) return;
        an = data.analise || null;
        iaDisp = !!data.ia_disponivel;
        const job = data.job;
        if (job && (job.status === 'queued' || job.status === 'processing')) showRunning(job);
        else if (job && job.status === 'done' && Array.isArray(data.candidates)) { if (mode !== 'ready') showReady(data.candidates); }
        else if (Array.isArray(data.candidates)) { if (mode !== 'ready') showReady(data.candidates); }
        else if (job && (job.status === 'error' || job.status === 'canceled')) showError(job);
        else showIntro();
      }

      await load();
      ctx.every(async () => {
        if (!poll) return;
        try { await load(); } catch (e) { if (!ctx.gone && e.status !== 401) CA.toast(e.message, 'error'); }
      }, 1000);
    },
  });
})();
