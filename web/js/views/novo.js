/* Tela: Novo vídeo (#/novo, aceita ?preset=ID). Stitch: enviar_v_deo */
(function () {
  const esc = CA.esc;
  const VIDEO_EXT = ['mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi'];
  const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp'];
  const MAX_BYTES = 4 * 1024 ** 3;

  CA.view('novo', {
    menu: 'novo',
    async render(ctx) {
      const presetId = ctx.query.preset || '';
      const presetQ = presetId ? `?preset=${encodeURIComponent(presetId)}` : '';

      const panelHead = (icon, title, extra = '') => `<div class="h-10 shrink-0 px-3 flex items-center justify-between border-b border-surface-container-highest"><span class="flex items-center gap-2 text-[12px] font-semibold text-white"><span class="material-symbols-outlined text-[17px] text-[#c9bdff]">${icon}</span>${title}</span>${extra}</div>`;
      const step = (icon, t, d) => `<li class="flex gap-2"><span class="material-symbols-outlined text-[17px] text-[#ffd54a] shrink-0">${icon}</span><span><span class="block text-[12px] text-white font-semibold">${t}</span><span class="block text-[11px] text-on-surface-variant">${d}</span></span></li>`;
      const link = (href, icon, t) => `<a href="${href}" class="flex items-center justify-between text-[12px] text-white hover:text-[#c9bdff]"><span class="flex items-center gap-2"><span class="material-symbols-outlined text-[17px]">${icon}</span>${t}</span><span class="material-symbols-outlined text-[16px]">chevron_right</span></a>`;
      const marks = Array.from({ length: 13 }, (_, i) => `<span class="absolute top-0 h-full border-l border-surface-container-highest pl-1 text-[10px] text-outline font-code-sm" style="left:${(i / 12) * 100}%">00:${String(i * 5).padStart(2, '0')}</span>`).join('');

      ctx.main.innerHTML = `
      <div id="nv-root" class="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)_280px] lg:grid-rows-[minmax(0,1fr)_150px] lg:h-[calc(100vh-108px)] gap-px bg-surface-container-highest">
        <section aria-label="Mídia" class="bg-surface-container-low flex flex-col min-h-0">
          ${panelHead('perm_media', 'Mídia')}
          <div class="p-3 flex flex-col gap-3 overflow-y-auto min-h-0">
            <button id="nv-import" type="button" class="w-full flex items-center justify-center gap-2 py-3 rounded border border-dashed border-outline/50 bg-surface-container hover:bg-surface-container-high hover:border-[#8874e4] text-white text-[12px] font-semibold">
              <span class="material-symbols-outlined text-[20px] text-[#c9bdff]">add</span>Importar vídeo
            </button>
            <div id="nv-preset" class="hidden"></div>
            <p class="text-[11px] text-on-surface-variant leading-relaxed">Importe o vídeo bruto. Ele abre direto nas opções de edição e, quando ficar pronto, vira um projeto na tela Início.</p>
          </div>
        </section>

        <section aria-label="Player" class="bg-[#0b0c10] flex flex-col min-h-[420px] lg:min-h-0">
          ${panelHead('smart_display', 'Player', '<span class="text-[11px] text-on-surface-variant">Edição automática</span>')}
          <div class="flex-1 min-h-0 p-4 flex">
            <div id="nv-drop" class="group relative flex-1 flex flex-col items-center justify-center text-center p-6 rounded border border-dashed border-outline/40 hover:border-[#8874e4] bg-black/40 transition-colors cursor-pointer overflow-hidden">
              <div id="nv-drop-body" class="relative z-10 flex flex-col items-center w-full"></div>
            </div>
            <input id="nv-file" type="file" class="hidden" accept="${VIDEO_EXT.map((e) => '.' + e).join(',')},video/*">
          </div>
        </section>

        <section aria-label="Detalhes" class="bg-surface-container-low flex flex-col min-h-0">
          ${panelHead('tune', 'Detalhes')}
          <div class="p-3 overflow-y-auto min-h-0 flex flex-col gap-4">
            <div>
              <p class="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#c9bdff] mb-2">O que o app faz sozinho</p>
              <ul class="flex flex-col gap-3">
                ${step('content_cut', 'Corta os silêncios', 'Tira pausas e respiros longos.')}
                ${step('subtitles', 'Coloca legenda', 'Palavra por palavra, no seu estilo.')}
                ${step('crop_portrait', 'Ajusta o formato', 'Vertical, horizontal ou quadrado.')}
                ${step('music_note', 'Música e marca', 'Trilha, logo, abertura e encerramento.')}
              </ul>
            </div>
            <div class="border-t border-surface-container-highest pt-3">
              <p class="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#c9bdff] mb-2">Arquivo aceito</p>
              <dl class="grid grid-cols-2 gap-y-1 text-[11px]"><dt class="text-on-surface-variant">Formatos</dt><dd class="text-white text-right">MP4, MOV, MKV</dd><dt class="text-on-surface-variant">Qualidade</dt><dd class="text-white text-right">Até 4K</dd><dt class="text-on-surface-variant">Tamanho</dt><dd class="text-white text-right">Até 4 GB</dd></dl>
            </div>
            <div class="border-t border-surface-container-highest pt-3 flex flex-col gap-2">
              ${link('#/legenda', 'subtitles', 'Estilo da legenda')}
              ${link('#/predefinicoes', 'tune', 'Predefinições')}
              ${link('#/lote', 'layers', 'Vários vídeos de uma vez')}
            </div>
          </div>
        </section>

        <section id="nv-tl" aria-label="Linha do tempo" class="lg:col-span-3 bg-surface-container-low flex flex-col min-h-[150px]">
          <div class="relative h-6 shrink-0 border-b border-surface-container-highest bg-surface-container-lowest overflow-hidden">${marks}</div>
          <div class="flex-1 flex items-center gap-3 px-3 py-3 min-h-0">
            <span class="material-symbols-outlined text-[18px] text-outline">movie</span>
            <div class="flex-1 h-full min-h-[56px] rounded border border-dashed border-outline/40 flex items-center justify-center gap-2 text-[12px] text-on-surface-variant">
              <span class="material-symbols-outlined text-[18px]">upload</span>Arraste o vídeo aqui e comece a criar
            </div>
          </div>
        </section>
      </div>`;

      const root = CA.$('#nv-root', ctx.main);
      const drop = CA.$('#nv-drop', root);
      const body = CA.$('#nv-drop-body', root);
      const input = CA.$('#nv-file', root);
      let uploading = false;

      function idleHTML() {
        return `
          <div class="w-14 h-14 rounded-full bg-[#8874e4] flex items-center justify-center text-white mb-4 group-hover:scale-105 transition-transform">
            <span class="material-symbols-outlined icon-fill text-[28px]">upload</span>
          </div>
          <span class="text-[17px] font-semibold text-white mb-1">Arraste seu vídeo aqui ou clique para escolher</span>
          <span class="text-[12px] text-on-surface-variant mb-4 max-w-md">O app corta os silêncios, coloca legenda e ajusta o formato sozinho, aqui no seu computador.</span>
          <button id="nv-pick" type="button" class="flex items-center gap-2 px-4 py-2 rounded bg-surface-container-highest hover:bg-surface-bright text-white text-[12px] font-semibold">
            <span class="material-symbols-outlined text-[18px] text-[#c9bdff]">folder_open</span>Selecionar arquivo do computador
          </button>
          <div id="nv-pasta-box" class="mt-5 w-full max-w-xl flex flex-col gap-2 items-center cursor-default" title="Pasta com o vídeo e as imagens e vídeos de apoio">
            <span class="text-[11px] text-on-surface-variant">Ou use uma pasta com o vídeo + imagens e vídeos de apoio (o vídeo mais longo é o principal). Você também pode arrastar o vídeo junto com as imagens.</span>
            <div class="flex w-full gap-2">
              <input id="nv-pasta" type="text" placeholder="Cole o caminho da pasta, ex: D:\\Videos\\Projeto 1" class="min-w-0 flex-1 h-9 px-3 rounded bg-surface-container text-white text-[12px] border-none focus:ring-1 focus:ring-primary">
              <button id="nv-pasta-usar" type="button" class="px-3 h-9 rounded bg-[#8874e4] hover:brightness-110 text-white text-[12px] font-semibold">Usar pasta</button>
              <button id="nv-pasta-escolher" type="button" class="px-3 h-9 rounded bg-surface-container-highest hover:bg-surface-bright text-white text-[12px] font-semibold flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">folder</span>Escolher…</button>
            </div>
          </div>`;
      }

      function progressHTML(file) {
        return `
          <div class="flex items-center justify-center w-20 h-20 rounded-full bg-surface-container-high shadow-[0_0_36px_rgba(148,125,255,0.4)] mb-space-md">
            <div class="w-14 h-14 rounded-full bg-gradient-to-tr from-[#7C5CFF] to-[#FF5CA8] flex items-center justify-center text-white">
              <span class="material-symbols-outlined ca-spin text-[28px]">progress_activity</span>
            </div>
          </div>
          <span id="nv-status" class="font-headline-lg text-headline-lg text-on-surface mb-space-xs">Enviando vídeo...</span>
          <span class="font-body-md text-body-md text-on-surface-variant max-w-lg truncate mb-space-lg" title="${esc(file.name)}">${esc(file.name)}</span>
          <div class="w-full max-w-xl flex flex-col gap-space-xs">
            <div class="relative w-full h-3.5 bg-surface-container-highest rounded-full overflow-hidden p-[2px]">
              <div id="nv-bar" class="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] via-[#947DFF] to-[#FF5CA8] shadow-[0_0_18px_rgba(124,92,255,0.7)] transition-all duration-300" style="width:0%"></div>
            </div>
            <div class="flex items-center justify-between font-code-sm text-code-sm text-on-surface-variant">
              <span id="nv-bytes">0 KB de ${esc(CA.fmt.bytes(file.size))}</span>
              <span id="nv-pct" class="text-on-surface font-semibold">0%</span>
            </div>
          </div>
          <span class="font-label-xs text-label-xs text-outline mt-space-md">Não feche esta janela até o envio terminar.</span>`;
      }

      function showIdle() {
        body.innerHTML = idleHTML();
        CA.$('#nv-pick', body).addEventListener('click', (e) => { e.stopPropagation(); input.click(); });
        const box = CA.$('#nv-pasta-box', body);
        box.addEventListener('click', (e) => e.stopPropagation());
        CA.$('#nv-pasta-usar', body).addEventListener('click', () => usarPasta(CA.$('#nv-pasta', body).value));
        CA.$('#nv-pasta', body).addEventListener('keydown', (e) => { if (e.key === 'Enter') usarPasta(e.target.value); });
        CA.$('#nv-pasta-escolher', body).addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const r = await CA.api('/api/apoio/escolher-pasta', { method: 'POST' });
            if (ctx.gone) return;
            if (r && r.path) { CA.$('#nv-pasta', body).value = r.path; usarPasta(r.path); }
          } catch (err) { if (!ctx.gone) CA.toast(err.message, 'error'); } finally { btn.disabled = false; }
        });
      }

      // pasta com o vídeo + assets: o app acha o vídeo principal e monta a biblioteca de apoio
      async function usarPasta(path, principal) {
        path = (path || '').trim();
        if (!path) { CA.toast('Cole o caminho da pasta ou clique em Escolher.', 'error'); return; }
        if (uploading) return;
        uploading = true;
        body.innerHTML = `<span class="material-symbols-outlined ca-spin text-[32px] text-primary mb-3">progress_activity</span><span class="text-[14px] text-white">Lendo a pasta e copiando os arquivos...</span><span class="text-[11px] text-on-surface-variant mt-1 max-w-md truncate">${esc(path)}</span>`;
        try {
          const r = await CA.api('/api/apoio/pasta', { method: 'POST', body: { path, principal } });
          if (ctx.gone) return;
          if (r.escolher) {
            uploading = false;
            body.innerHTML = `<span class="text-[14px] text-white font-semibold mb-1">Qual é o vídeo principal?</span><span class="text-[11px] text-on-surface-variant mb-3">Achei mais de um vídeo parecido de tamanho. Os outros viram apoio.</span>
              <div class="flex flex-col gap-2 w-full max-w-md">${r.escolher.map((v) => `<button type="button" data-pri="${esc(v.nome)}" class="px-3 py-2 rounded bg-surface-container-highest hover:bg-surface-bright text-white text-[12px] text-left flex justify-between gap-3"><span class="truncate">${esc(v.nome)}</span><span class="text-on-surface-variant flex-shrink-0">${Math.round(v.duracao)} s</span></button>`).join('')}</div>
              <button id="nv-voltar" type="button" class="mt-3 text-[11px] text-on-surface-variant hover:text-white">Voltar</button>`;
            body.querySelectorAll('[data-pri]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); usarPasta(path, b.dataset.pri); }));
            CA.$('#nv-voltar', body).addEventListener('click', (e) => { e.stopPropagation(); showIdle(); });
            return;
          }
          if (r.falhas && r.falhas.length) CA.toast(`${r.falhas.length} arquivo(s) não entraram: ${r.falhas[0]}`, 'error');
          CA.toast(`Vídeo e ${r.assets} ${r.assets === 1 ? 'item de apoio' : 'itens de apoio'} prontos.`, 'ok');
          CA.go(`#/editar/${encodeURIComponent(r.upload.id)}${presetQ}`);
        } catch (err) {
          if (ctx.gone) return;
          CA.toast(err.message, 'error');
          uploading = false;
          showIdle();
        }
      }

      async function send(file, extras = []) {
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (!file.name.includes('.') || !VIDEO_EXT.includes(ext)) {
          CA.toast('Formato não aceito. Envie MP4, MOV, MKV, M4V, WEBM ou AVI.', 'error');
          return;
        }
        if (file.size > MAX_BYTES) {
          CA.toast('Arquivo grande demais. O limite é de 4 GB.', 'error');
          return;
        }
        uploading = true;
        drop.classList.remove('cursor-pointer');
        body.innerHTML = progressHTML(file);
        try {
          const up = await CA.upload('/api/uploads?name=' + encodeURIComponent(file.name), file, (p) => {
            if (ctx.gone) return;
            const pct = Math.min(100, Math.round(p * 100));
            const bar = CA.$('#nv-bar', body);
            if (!bar) return;
            bar.style.width = pct + '%';
            CA.$('#nv-pct', body).textContent = pct + '%';
            CA.$('#nv-bytes', body).textContent = `${CA.fmt.bytes(file.size * p)} de ${CA.fmt.bytes(file.size)}`;
            if (pct >= 100) CA.$('#nv-status', body).textContent = 'Lendo o vídeo...';
          });
          if (ctx.gone) return;
          let ok = 0;
          for (let i = 0; i < extras.length; i++) {   // imagens e vídeos de apoio que vieram junto
            const st = CA.$('#nv-status', body);
            if (st) st.textContent = `Enviando apoio ${i + 1} de ${extras.length}...`;
            try { await CA.upload(`/api/uploads/${encodeURIComponent(up.id)}/apoio?name=${encodeURIComponent(extras[i].name)}`, extras[i], () => {}); ok++; }
            catch (e) { if (!ctx.gone) CA.toast(`${extras[i].name}: ${e.message}`, 'error'); }
            if (ctx.gone) return;
          }
          CA.toast(extras.length ? `Vídeo e ${ok} ${ok === 1 ? 'item de apoio enviados' : 'itens de apoio enviados'}.` : 'Vídeo enviado.', 'ok');
          CA.go(`#/editar/${encodeURIComponent(up.id)}${presetQ}`);
        } catch (e) {
          if (ctx.gone) return;
          CA.toast(e.message, 'error');
          uploading = false;
          drop.classList.add('cursor-pointer');
          showIdle();
        } finally {
          input.value = '';
        }
      }

      function handleFiles(files) {
        if (uploading || !files || !files.length) return;
        const arq = Array.from(files);
        const ext = (f) => (f.name.split('.').pop() || '').toLowerCase();
        if (arq.length > 1 && arq.some((f) => IMG_EXT.includes(ext(f)))) {
          // vídeo + imagens (e vídeos de apoio): o maior vídeo é o principal, o resto vira biblioteca de apoio
          const videos = arq.filter((f) => VIDEO_EXT.includes(ext(f))).sort((a, b) => b.size - a.size);
          if (!videos.length) { CA.toast('Junto com as imagens, envie o vídeo principal.', 'error'); return; }
          send(videos[0], arq.filter((f) => f !== videos[0]));
          return;
        }
        if (files.length > 1) {
          CA.toast('Para vários vídeos de uma vez, use o Lote');
          CA.go('#/lote');
          return;
        }
        send(files[0]);
      }

      showIdle();
      drop.addEventListener('click', () => { if (!uploading) input.click(); });
      input.addEventListener('change', () => handleFiles(input.files));
      CA.$('#nv-import', root).addEventListener('click', () => { if (!uploading) input.click(); });
      const tl = CA.$('#nv-tl', root);
      ['dragenter', 'dragover'].forEach((ev) => tl.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); }));
      tl.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); handleFiles(e.dataTransfer && e.dataTransfer.files); });

      const glowOn = ['border-[#8874e4]', 'bg-[#2a2650]'];
      ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!uploading) drop.classList.add(...glowOn);
      }));
      drop.addEventListener('dragleave', (e) => {
        e.preventDefault();
        if (!drop.contains(e.relatedTarget)) drop.classList.remove(...glowOn);
      });
      drop.addEventListener('drop', (e) => {
        e.preventDefault(); e.stopPropagation();
        drop.classList.remove(...glowOn);
        handleFiles(e.dataTransfer && e.dataTransfer.files);
      });
      // Evita que o navegador abra o arquivo se ele for solto fora da área.
      const block = (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); };
      window.addEventListener('dragover', block);
      window.addEventListener('drop', block);
      ctx.onLeave(() => { window.removeEventListener('dragover', block); window.removeEventListener('drop', block); });

      // Predefinição escolhida (vinda de Predefinições > Usar)
      if (presetId) {
        CA.api('/api/presets').then((list) => {
          if (ctx.gone) return;
          const p = (list || []).find((x) => x.id === presetId);
          if (!p) return;
          const box = CA.$('#nv-preset', root);
          box.innerHTML = `<span class="inline-flex items-center gap-2 px-space-sm py-1 rounded-full bg-primary-container/15 text-primary font-label-md text-label-md">
            <span class="material-symbols-outlined text-[16px]">${esc(p.icon || 'tune')}</span>Usando a predefinição: <strong class="font-semibold">${esc(p.name)}</strong>
            <a href="#/novo" class="ml-1 text-on-surface-variant hover:text-on-surface flex items-center" title="Não usar predefinição"><span class="material-symbols-outlined text-[16px]">close</span></a></span>`;
          box.classList.remove('hidden');
        }).catch(() => {});
      }

    },
  });
})();
