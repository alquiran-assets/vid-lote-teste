/* Frases em lote: 1 vídeo + várias frases, estilo do texto e trilha por cópia. Gera N vídeos. */
(function () {
  const spin = (size = 18) => `<span class="material-symbols-outlined ca-spin text-[${size}px]">progress_activity</span>`;
  const isActive = (j) => j.status === 'queued' || j.status === 'processing';
  const STYLES = [
    { key: 'reto', label: 'Reto', desc: 'Branco, centralizado embaixo' },
    { key: 'serifado', label: 'Serifado', desc: 'Letra serifada com brilho amarelado' },
    { key: 'olho_de_peixe', label: 'Olho de peixe', desc: 'Serifada arqueada, no meio da tela' },
  ];
  const VIDEO_EXT = /\.(mp4|mov|mkv|m4v|webm|avi)$/i;
  const NO_PASTA = 'Sem pasta';
  const inputCls = 'bg-surface-container-lowest text-on-surface border-none rounded-xl px-3 py-2 focus:ring-2 focus:ring-primary-container outline-none placeholder:text-outline';
  const selectCls = 'w-full appearance-none pl-3 pr-8 py-2 rounded-xl bg-surface-container-lowest text-on-surface font-label-md text-label-md font-semibold border-none cursor-pointer hover:bg-surface-container transition-colors focus:ring-2 focus:ring-primary-container outline-none';
  const btnGhost = 'px-space-md py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-white font-title-sm text-title-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-space-xs';
  const btnMain = 'flex items-center gap-space-xs px-space-md py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm font-semibold hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed';
  let lastStyle = 'serifado';

  const pastaOf = (m) => (m && m.pasta ? String(m.pasta) : NO_PASTA);
  function groupByPasta(items) {
    const g = new Map();
    items.forEach((m) => { const k = pastaOf(m); if (!g.has(k)) g.set(k, []); g.get(k).push(m); });
    return Array.from(g.entries()).sort((a, b) => (a[0] === NO_PASTA) - (b[0] === NO_PASTA) || a[0].localeCompare(b[0], 'pt-BR'));
  }
  function musicOptionsHTML(items, value) {
    return `<option value="">Sem música</option>` + groupByPasta(items).map(([pasta, list]) =>
      `<optgroup label="${CA.esc(pasta)}">${list.map((m) => `<option value="${CA.esc(m.id)}" ${m.id === value ? 'selected' : ''}>${CA.esc(m.name)} (${CA.fmt.dur(m.duration)})</option>`).join('')}</optgroup>`).join('');
  }
  const chevron = '<span class="material-symbols-outlined text-on-surface-variant text-[16px] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">expand_more</span>';

  function headerHTML(right = '') {
    return `<div class="flex flex-col md:flex-row md:items-center justify-between gap-space-md py-space-md">
      <div class="flex flex-col gap-space-xs">
        <span class="font-headline-xl text-headline-xl text-on-surface font-bold tracking-tight">Frases em lote</span>
        <p class="font-body-md text-body-md text-on-surface-variant max-w-2xl">Um vídeo, várias frases. Cada frase vira uma cópia com o texto sobreposto e a trilha que você escolher.</p>
      </div>
      <div class="flex items-center gap-space-sm shrink-0 flex-wrap">${right}</div>
    </div>`;
  }
  const sectionTitle = (t, sub = '') => `<div class="flex items-baseline gap-space-sm mb-space-sm"><h2 class="font-headline-md text-headline-md text-on-surface font-semibold">${t}</h2>${sub ? `<span class="font-body-sm text-body-sm text-on-surface-variant">${sub}</span>` : ''}</div>`;

  // lê TXT em UTF-8 e, se não for, em Windows-1252 (Bloco de Notas antigo)
  async function readText(file) {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); } catch (_) { /* tenta o outro */ }
    return new TextDecoder('windows-1252').decode(buf);
  }
  const splitLines = (t) => String(t || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  // ======================================================================== montar
  const REF_W = 540;
  const MIME_TRACK = 'application/x-vidlote-trilha';
  const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
  const CONTORNOS = [['nenhum', 'Nenhum'], ['leve', 'Leve'], ['medio', 'Médio']];
  const SOMBRAS = [['nenhuma', 'Nenhuma'], ['suave', 'Suave'], ['media', 'Média']];
  const CORES = [['padrao', 'Padrão', ''], ['branco', 'Branco', '#f4f4f6'], ['pastel', 'Pastel', '#cdb9f2'], ['creme', 'Creme', '#f3e4bd']];
  const SIZE_MIN = 0.6, SIZE_MAX = 1.6;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const iconBtn = 'w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-bright text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0';
  const miniSel = 'w-full appearance-none pl-2 pr-6 py-1.5 rounded-lg bg-surface-container-lowest text-on-surface font-label-md text-label-md font-semibold border-none cursor-pointer hover:bg-surface-container transition-colors focus:ring-2 focus:ring-primary-container outline-none';
  const miniChev = '<span class="material-symbols-outlined text-on-surface-variant text-[14px] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none">expand_more</span>';

  async function renderNew(ctx) {
    const st = {
      video: { status: 'idle', file: null, pct: 0, upload: null, error: '' },
      rows: [], seq: 0, style: lastStyle, cor: 'padrao', contorno: 'leve', sombra: 'suave',
      musics: [], musicState: 'loading', pastaSel: '', trackSel: '', starting: false, error: '',
    };
    const layers = new Map(); // chave -> { p: Promise, val }
    const audio = new Audio();
    audio.preload = 'none';
    let playingId = null, drag = null, dropCur = '';
    ctx.onLeave(() => {
      st.rows.forEach((r) => clearTimeout(r.lt));
      audio.pause(); audio.removeAttribute('src'); audio.load();
      layers.forEach((e) => { if (e.val && e.val.url) URL.revokeObjectURL(e.val.url); });
      layers.clear();
    });

    ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16">
      ${headerHTML()}
      <div id="f-err"></div>
      <section class="grid grid-cols-1 lg:grid-cols-2 gap-space-lg mt-space-sm">
        <div>
          ${sectionTitle('Vídeo', 'um só, repetido em todas as cópias')}
          <div id="f-video"></div>
          <input id="f-vfile" type="file" accept="video/*,.mkv,.mov,.m4v,.avi,.webm" class="hidden">
        </div>
        <div>
          ${sectionTitle('Frases', 'uma por linha')}
          <div id="f-txtbox" class="rounded-2xl bg-surface-container-low p-space-md flex flex-col gap-space-sm outline-2 outline-dashed outline-transparent transition-all">
            <textarea id="f-text" rows="6" maxlength="40000" placeholder="Cole as frases aqui, uma em cada linha, ou solte um arquivo TXT sobre esta caixa." class="${inputCls} w-full resize-y font-body-md text-body-md"></textarea>
            <div class="flex items-center justify-between gap-space-sm flex-wrap">
              <div class="flex items-center gap-space-sm flex-wrap">
                <button type="button" id="f-build" class="${btnGhost}"><span class="material-symbols-outlined text-[18px]">playlist_add</span><span>Montar lista</span></button>
                <button type="button" id="f-pick-txt" class="${btnGhost}"><span class="material-symbols-outlined text-[18px]">description</span><span>Abrir arquivo TXT</span></button>
                <input id="f-tfile" type="file" accept=".txt,text/plain" class="hidden">
              </div>
              <span id="f-count" class="font-label-md text-label-md text-on-surface-variant"></span>
            </div>
          </div>
        </div>
      </section>

      <section class="mt-space-xl">
        ${sectionTitle('Aparência de todos', 'cada vídeo pode ser ajustado depois')}
        <div id="f-global" class="rounded-2xl bg-surface-container-low p-space-md flex flex-wrap items-end gap-x-space-lg gap-y-space-md"></div>
      </section>

      <section class="mt-space-xl">
        ${sectionTitle('Seus vídeos', 'arraste a frase para onde quiser')}
        <div class="grid grid-cols-1 lg:grid-cols-[17rem_minmax(0,1fr)] gap-space-lg">
          <aside id="f-tracks"></aside>
          <div id="f-grid" class="self-start"></div>
        </div>
      </section>

      <div id="f-foot" class="sticky bottom-4 mt-space-xl p-space-md rounded-2xl bg-surface-container-lowest/90 backdrop-blur-xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-space-md z-30"></div>
    </div>`;

    const $ = (s) => CA.$(s, ctx.main);
    const vBox = $('#f-video'), vInput = $('#f-vfile'), tArea = $('#f-text'), tBox = $('#f-txtbox');
    const tFile = $('#f-tfile');
    const globalBox = $('#f-global'), tracksBox = $('#f-tracks'), grid = $('#f-grid'), foot = $('#f-foot'), errBox = $('#f-err');

    const musicById = (id) => st.musics.find((m) => m.id === id);
    const hasEmpty = () => st.rows.some((r) => !r.text.trim());
    const rowOf = (el) => { const a = el && el.closest ? el.closest('[data-key]') : null; return a ? st.rows.find((x) => x.key === a.dataset.key) : null; };
    const cardEl = (r) => grid.querySelector(`[data-key="${r.key}"]`);
    const uniform = (f, v) => st.rows.length > 0 && st.rows.every((r) => r[f] === v);

    function newRow(text, old) {
      const o = old || {};
      return {
        key: `p${++st.seq}`, text, music_id: o.music_id || '', x: o.x == null ? null : o.x, y: o.y == null ? null : o.y,
        size: o.size || 1, style: o.style || st.style, cor: o.cor || st.cor, contorno: o.contorno || st.contorno, sombra: o.sombra || st.sombra,
        layer: null, lstate: 'idle', ltok: 0, lt: null, upl: null,
      };
    }

    // ------------------------------------------------ vídeo
    function drawVideo() {
      const v = st.video;
      if (v.status === 'uploading') {
        const p = Math.round(v.pct * 100);
        vBox.innerHTML = `<div class="rounded-2xl bg-surface-container-low p-space-lg flex flex-col gap-space-sm">
          <div class="flex items-center justify-between gap-2"><span class="font-title-sm text-title-sm text-on-surface truncate" title="${CA.esc(v.file.name)}">${CA.esc(v.file.name)}</span><span class="font-label-md text-label-md text-primary font-semibold">${p >= 100 ? 'Lendo o vídeo...' : `Enviando ${p}%`}</span></div>
          <div class="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden"><div class="h-full bg-gradient-to-r from-primary-container via-primary to-secondary transition-all duration-300 rounded-full" style="width:${p}%"></div></div>
        </div>`;
      } else if (v.status === 'done') {
        const u = v.upload;
        vBox.innerHTML = `<div class="rounded-2xl bg-surface-container-low p-space-md flex items-center gap-space-md">
          <div class="relative w-24 h-32 rounded-lg overflow-hidden shrink-0 bg-surface-container-lowest flex items-center justify-center"><span class="material-symbols-outlined text-outline text-[28px]">movie</span><img alt="" class="absolute inset-0 w-full h-full object-cover" src="/api/uploads/${CA.esc(u.id)}/thumb" onerror="this.remove()"></div>
          <div class="flex flex-col min-w-0 gap-1 flex-1">
            <span class="font-title-sm text-title-sm text-on-surface truncate" title="${CA.esc(v.file.name)}">${CA.esc(v.file.name)}</span>
            <span class="font-code-sm text-code-sm text-on-surface-variant">${CA.fmt.dur(u.duration)} • ${CA.esc(u.resolution || `${u.width}x${u.height}`)} • ${CA.fmt.bytes(u.size)}</span>
            <div class="mt-1"><button type="button" data-vpick class="${btnGhost}"><span class="material-symbols-outlined text-[18px]">swap_horiz</span><span>Trocar vídeo</span></button></div>
          </div>
        </div>`;
      } else {
        const bad = v.status === 'error';
        vBox.innerHTML = `<div data-vpick id="f-vdrop" class="rounded-2xl bg-surface-container-low hover:bg-surface-container p-space-xl flex flex-col items-center justify-center text-center cursor-pointer transition-all outline-2 outline-dashed outline-transparent min-h-[11rem]">
          <span class="material-symbols-outlined ${bad ? 'text-white' : 'text-primary'} text-[32px] mb-space-xs">${bad ? 'error' : 'cloud_upload'}</span>
          ${bad ? `<div class="px-3 py-1.5 rounded-lg bg-error-container text-white font-label-md text-label-md font-semibold mb-space-xs max-w-full">${CA.esc(v.error)}</div>` : ''}
          <h3 class="font-title-sm text-title-sm text-on-surface">${bad ? 'Tentar outro vídeo' : 'Arraste o vídeo aqui ou clique para escolher'}</h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant mt-1">Um vídeo só. MP4, MOV, MKV, M4V, WEBM ou AVI.</p>
        </div>`;
      }
    }

    async function sendVideo(file) {
      if (!file) return;
      if (!VIDEO_EXT.test(file.name) && !(file.type || '').startsWith('video/')) {
        st.video = { status: 'error', file: null, pct: 0, upload: null, error: 'Esse arquivo não é um vídeo. Envie MP4, MOV, MKV, M4V, WEBM ou AVI.' };
        drawVideo(); drawGrid();
        return;
      }
      st.video = { status: 'uploading', file, pct: 0, upload: null, error: '' };
      drawVideo(); drawFoot(); drawGrid();
      let last = 0;
      try {
        const up = await CA.upload('/api/uploads?name=' + encodeURIComponent(file.name), file, (p) => {
          const now = Date.now();
          if (now - last > 150 && st.video.file === file) { last = now; st.video.pct = p; drawVideo(); }
        });
        if (ctx.gone) return;
        st.video = { status: 'done', file, pct: 1, upload: up, error: '' };
      } catch (e) {
        if (ctx.gone) return;
        st.video = { status: 'error', file: null, pct: 0, upload: null, error: e.message };
      }
      drawVideo(); drawFoot(); drawGrid(true);
    }

    // ------------------------------------------------ aparência de todos
    function seg(name, opts, cur) {
      return `<div class="inline-flex p-1 rounded-xl bg-surface-container-lowest gap-1" role="group">${opts.map(([v, l]) => {
        const on = cur === v;
        return `<button type="button" data-g="${name}" data-v="${v}" aria-pressed="${on}" class="px-3 py-1.5 rounded-lg font-label-md text-label-md font-semibold transition-colors ${on ? 'bg-primary text-on-primary' : 'text-white hover:bg-surface-container-high'}">${l}</button>`;
      }).join('')}</div>`;
    }
    const dotStyle = (c) => (c[2] ? `background:${c[2]}` : '');
    function segCor(curV) {
      return `<div class="inline-flex p-1 rounded-xl bg-surface-container-lowest gap-1" role="group">${CORES.map((c) => {
        const on = curV === c[0];
        return `<button type="button" data-g="cor" data-v="${c[0]}" aria-pressed="${on}" class="pl-2 pr-3 py-1.5 rounded-lg font-label-md text-label-md font-semibold transition-colors flex items-center gap-1.5 ${on ? 'bg-primary text-on-primary' : 'text-white hover:bg-surface-container-high'}"><span class="w-3.5 h-3.5 rounded-full shrink-0 ${c[2] ? '' : 'border border-dashed border-white/70'}" style="${dotStyle(c)}"></span>${c[1]}</button>`;
      }).join('')}</div>`;
    }
    function drawGlobal() {
      const lab = (t) => `<span class="font-label-md text-label-md text-on-surface-variant">${t}</span>`;
      const cur = (f, opts) => { const o = opts.find(([v]) => uniform(f, v)); return o ? o[0] : ''; };
      globalBox.innerHTML = `
        <div class="flex flex-col gap-1.5">${lab('Estilo de todos')}${seg('style', STYLES.map((s) => [s.key, s.label]), cur('style', STYLES.map((s) => [s.key])))}</div>
        <div class="flex flex-col gap-1.5">${lab('Cor de todos')}${segCor(cur('cor', CORES))}</div>
        <div class="flex flex-col gap-1.5">${lab('Contorno de todos')}${seg('contorno', CONTORNOS, cur('contorno', CONTORNOS))}</div>
        <div class="flex flex-col gap-1.5">${lab('Sombra de todos')}${seg('sombra', SOMBRAS, cur('sombra', SOMBRAS))}</div>
        <button type="button" data-g="resetpos" ${st.rows.some((r) => r.x != null) ? '' : 'disabled'} class="${btnGhost}"><span class="material-symbols-outlined text-[18px]">restart_alt</span><span>Posição padrão em todos</span></button>`;
    }

    // ------------------------------------------------ camada de texto
    function layerKey(r) { return JSON.stringify([st.video.upload.id, r.style, r.cor, r.text.trim(), r.size, r.contorno, r.sombra]); }
    function getLayer(r, key) {
      let e = layers.get(key);
      if (e) return e.p;
      const body = { upload_id: st.video.upload.id, style: r.style, cor: r.cor, text: r.text.trim(), size: r.size, contorno: r.contorno, sombra: r.sombra };
      const p = fetch('/api/phrases/layer', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(async (res) => {
          if (res.status === 401) { CA.go('#/entrar'); throw new Error('Sessão expirada.'); }
          if (!res.ok) throw new Error('Falha ao montar a prévia.');
          const g = (h) => res.headers.get(h);
          const w = Number(g('X-Layer-W')), h = Number(g('X-Layer-H')), dx = Number(g('X-Default-X')), dy = Number(g('X-Default-Y'));
          if (!g('X-Layer-W') || !g('X-Default-X') || !(w > 0) || !(h > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error('Resposta da prévia incompleta.');
          const num = (h2, d) => { const v = g(h2); return v !== null && Number.isFinite(Number(v)) ? Number(v) : d; };
          return { url: URL.createObjectURL(await res.blob()), w, h, dx, dy, minx: num('X-Min-X', 0), maxx: num('X-Max-X', 1), miny: num('X-Min-Y', 0), maxy: num('X-Max-Y', 1) };
        });
      e = { p, val: null };
      layers.set(key, e);
      p.then((v) => { e.val = v; trimLayers(); }, () => { if (layers.get(key) === e) layers.delete(key); });
      return p;
    }
    function trimLayers() {
      if (layers.size <= 60) return;
      const used = new Set(st.rows.map((r) => r.layer && r.layer.url));
      for (const [k, e] of layers) {
        if (layers.size <= 40) break;
        if (e.val && !used.has(e.val.url)) { URL.revokeObjectURL(e.val.url); layers.delete(k); }
      }
    }
    function queueLayer(r, now) {
      clearTimeout(r.lt);
      if (!st.video.upload) return;
      if (r.text.trim()) { r.lstate = 'loading'; paintStage(r); }
      r.lt = setTimeout(() => loadLayer(r), now ? 0 : 250);
    }
    async function loadLayer(r) {
      const up = st.video.upload;
      if (!up || ctx.gone) return;
      if (!r.text.trim()) { r.layer = null; r.lstate = 'idle'; paintStage(r); return; }
      const token = ++r.ltok;
      const key = layerKey(r);
      try {
        const l = await getLayer(r, key);
        if (token !== r.ltok || ctx.gone || !st.rows.includes(r)) return;
        r.layer = l; r.lstate = 'ok';
      } catch (_) {
        if (token !== r.ltok || ctx.gone || !st.rows.includes(r)) return;
        r.lstate = 'error';
      }
      paintStage(r); updateCtl(r);
    }

    const refW = () => Math.min(REF_W, st.video.upload.width || REF_W);
    const refH = () => refW() * (st.video.upload.height / st.video.upload.width);
    // limites do centro (o backend manda; o texto não sai do quadro)
    const bounds = (L) => [L.minx, Math.max(L.minx, L.maxx), L.miny, Math.max(L.miny, L.maxy)];
    const clampPos = (L, x, y) => { const [a, b, c, d] = bounds(L); return [clamp(x, a, b), clamp(y, c, d)]; };
    function eff(r) {
      const L = r.layer;
      if (!L) return r.x == null ? null : [r.x, r.y];
      return clampPos(L, r.x == null ? L.dx : r.x, r.y == null ? L.dy : r.y);
    }
    function placeOv(r) {
      const c = cardEl(r); if (!c) return;
      const ov = c.querySelector('[data-ov]');
      if (!r.layer) { ov.classList.add('hidden'); return; }
      const [x, y] = eff(r);
      ov.classList.remove('hidden');
      ov.style.width = `${r.layer.w / refW() * 100}%`;
      ov.style.left = `${x * 100}%`;
      ov.style.top = `${y * 100}%`;
    }
    function paintStage(r) {
      const c = cardEl(r); if (!c) return;
      const ov = c.querySelector('[data-ov]'), limg = c.querySelector('[data-limg]'), stat = c.querySelector('[data-lstat]');
      if (r.layer) { if (limg.dataset.u !== r.layer.url) { limg.dataset.u = r.layer.url; limg.src = r.layer.url; } placeOv(r); } else ov.classList.add('hidden');
      ov.style.opacity = r.lstate === 'loading' ? '0.5' : r.lstate === 'error' ? '0.3' : '1';
      let h = '';
      if (!r.text.trim()) h = '<span class="px-2 py-1 rounded-lg bg-surface-container-highest text-white font-label-xs text-label-xs">Escreva a frase</span>';
      else if (r.lstate === 'loading') h = `<span class="p-1.5 rounded-full bg-surface-container-highest text-white flex">${spin(16)}</span>`;
      else if (r.lstate === 'error') h = '<button type="button" data-retry class="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-error-container text-white font-label-xs text-label-xs font-semibold"><span class="material-symbols-outlined text-[14px]">refresh</span><span>Prévia indisponível. Tentar de novo</span></button>';
      stat.innerHTML = h;
    }
    function updateCtl(r) {
      const c = cardEl(r); if (!c) return;
      c.querySelector('[data-sizeval]').textContent = `${Math.round(r.size * 100)}%`;
      c.querySelector('[data-size="-1"]').disabled = r.size <= SIZE_MIN + 0.001;
      c.querySelector('[data-size="1"]').disabled = r.size >= SIZE_MAX - 0.001;
      c.querySelector('[data-copypos]').disabled = !eff(r);
    }

    // ------------------------------------------------ trilha do card
    function musicHTML(r) {
      const ok = st.musicState === 'ok';
      if (r.upl != null) {
        const p = Math.round(r.upl * 100);
        return `<div class="rounded-xl bg-surface-container-high px-2 py-2 flex flex-col gap-1.5"><span class="font-label-xs text-label-xs text-white">${p >= 100 ? 'Lendo o áudio...' : `Enviando o áudio ${p}%`}</span><div class="h-1.5 rounded-full bg-surface-container-lowest overflow-hidden"><div class="h-full ca-gradient" style="width:${p}%"></div></div></div>`;
      }
      if (r.music_id) {
        const m = musicById(r.music_id);
        return `<div class="rounded-xl bg-surface-container-high pl-1 pr-1 py-1 flex items-center gap-1.5">
          <button type="button" data-play="${r.key}" title="Ouvir a trilha" aria-label="Ouvir a trilha" class="w-8 h-8 rounded-full bg-surface-container-highest hover:bg-primary-container text-white flex items-center justify-center shrink-0 transition-colors"><span class="material-symbols-outlined icon-fill text-[18px]">play_arrow</span></button>
          <span class="flex-1 min-w-0 truncate font-label-md text-label-md text-on-surface" title="${CA.esc(m ? m.name : '')}">${m ? CA.esc(m.name) : 'Trilha removida da biblioteca'}</span>
          <button type="button" data-musicrm title="Remover a trilha" aria-label="Remover a trilha" class="w-8 h-8 rounded-lg hover:bg-error-container text-white flex items-center justify-center shrink-0 transition-colors"><span class="material-symbols-outlined text-[16px]">close</span></button>
        </div>`;
      }
      return `<div class="rounded-xl border border-dashed border-outline-variant px-2 py-2 flex flex-col gap-1.5">
        <span class="font-label-md text-label-md text-on-surface-variant text-center">Solte uma trilha aqui</span>
        ${ok && st.musics.length ? `<div class="relative"><select data-music aria-label="Escolher a trilha" class="${miniSel}">${musicOptionsHTML(st.musics, '').replace('Sem música', 'Ou escolha na lista')}</select>${miniChev}</div>` : ''}
      </div>`;
    }
    function paintMusic(r) {
      const c = cardEl(r); if (!c) return;
      c.querySelector('[data-musicbox]').innerHTML = musicHTML(r);
      paintPlay();
    }
    function paintPlay() {
      CA.$$('[data-play]', grid).forEach((b) => {
        const r = st.rows.find((x) => x.key === b.dataset.play);
        const on = !!r && !!r.music_id && r.music_id === playingId && !audio.paused;
        b.firstElementChild.textContent = on ? 'pause' : 'play_arrow';
        b.title = on ? 'Pausar' : 'Ouvir a trilha';
      });
      CA.$$('[data-tplay]', tracksBox).forEach((b) => {
        const on = b.dataset.tplay === playingId && !audio.paused;
        b.firstElementChild.textContent = on ? 'pause' : 'play_arrow';
        b.title = on ? 'Pausar' : 'Ouvir a trilha';
      });
    }
    audio.addEventListener('play', paintPlay);
    audio.addEventListener('pause', paintPlay);
    audio.addEventListener('ended', paintPlay);
    audio.addEventListener('error', () => { if (!ctx.gone && audio.getAttribute('src')) CA.toast('Não foi possível tocar essa trilha.', 'error'); });
    function togglePlay(id) {
      if (!id) return;
      if (playingId === id && !audio.paused) { audio.pause(); return; }
      if (playingId !== id) { playingId = id; audio.src = `/api/music/${encodeURIComponent(id)}/audio`; }
      audio.play().catch((err) => { if (!ctx.gone && err.name !== 'AbortError') CA.toast('Não foi possível tocar essa trilha.', 'error'); });
    }

    function applyMusic(targets, id) {
      targets.forEach((r) => { r.music_id = id || ''; paintMusic(r); });
      drawTracks(); drawFoot();
    }

    async function sendAudio(file, targets) {
      if (!AUDIO_EXT.test(file.name)) { CA.toast('Formato não aceito. Solte MP3, WAV, M4A, AAC, OGG ou FLAC.', 'error'); return; }
      targets = targets.filter((r) => st.rows.includes(r));
      targets.forEach((r) => { r.upl = 0; paintMusic(r); });
      drawFoot();
      let last = 0;
      try {
        const created = await CA.upload('/api/music?name=' + encodeURIComponent(file.name), file, (p) => {
          const now = Date.now();
          if (now - last < 120 || ctx.gone) return;
          last = now; targets.forEach((r) => { r.upl = p; paintMusic(r); });
        });
        if (ctx.gone) return;
        if (created && created.id) {
          st.musics.push(created); st.musicState = 'ok';
          targets.forEach((r) => { r.upl = null; if (st.rows.includes(r)) r.music_id = created.id; });
          CA.toast(targets.length > 1 ? 'Áudio salvo na biblioteca e aplicado a todos.' : 'Áudio salvo na biblioteca e aplicado.', 'ok');
        } else { targets.forEach((r) => { r.upl = null; }); }
      } catch (e) {
        if (ctx.gone) return;
        targets.forEach((r) => { r.upl = null; });
        CA.toast(e.message, 'error');
      }
      targets.forEach((r) => paintMusic(r));
      drawTracks(); drawFoot();
    }

    // ------------------------------------------------ painel de trilhas
    const pastasList = () => groupByPasta(st.musics).map(([p]) => p);
    const poolOf = () => (st.pastaSel ? st.musics.filter((m) => pastaOf(m) === st.pastaSel) : st.musics);
    function drawTracks() {
      if (ctx.gone) return;
      const shell = (inner) => `<div class="rounded-2xl bg-surface-container-low p-space-sm flex flex-col gap-space-sm lg:sticky lg:top-20 lg:max-h-[calc(100vh-11rem)]">
        <div class="flex items-center justify-between gap-2 px-1"><h3 class="font-title-sm text-title-sm text-on-surface font-semibold">Trilhas</h3><a href="#/musicas" class="font-label-md text-label-md text-on-surface-variant hover:text-white underline underline-offset-2">Gerenciar</a></div>${inner}</div>`;
      if (st.musicState === 'loading') { tracksBox.innerHTML = shell(`<div class="flex items-center gap-space-sm text-on-surface-variant px-1 py-space-sm">${spin(18)}<span class="font-body-md text-body-md">Carregando as trilhas...</span></div>`); return; }
      if (st.musicState === 'error') { tracksBox.innerHTML = shell(`<div class="rounded-xl bg-error-container p-space-sm flex flex-col gap-space-sm"><span class="font-body-md text-body-md text-white">Não foi possível carregar as trilhas. ${CA.esc(st.musicError || '')}</span><button type="button" data-act="reload-music" class="${btnGhost}"><span class="material-symbols-outlined text-[18px]">sync</span><span>Tentar de novo</span></button></div>`); return; }
      const hint = '<p class="font-body-sm text-body-sm text-on-surface-variant px-1">Arraste uma trilha e solte sobre um vídeo. Com Shift, vale para todos. Também dá para soltar um áudio do PC.</p>';
      if (!st.musics.length) { tracksBox.innerHTML = shell(`<p class="font-body-md text-body-md text-on-surface-variant px-1">A biblioteca está vazia. Importe trilhas em Músicas ou solte um áudio do PC sobre um vídeo.</p>`); return; }
      const pastas = pastasList();
      const pool = poolOf();
      if (st.trackSel && !st.musics.some((m) => m.id === st.trackSel)) st.trackSel = '';
      const groups = groupByPasta(pool);
      const rowH = (m) => `<div draggable="true" data-track="${CA.esc(m.id)}" aria-pressed="${m.id === st.trackSel}" class="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl cursor-grab active:cursor-grabbing transition-colors ${m.id === st.trackSel ? 'bg-primary-container ring-1 ring-primary' : 'bg-surface-container hover:bg-surface-container-high'}">
          <button type="button" data-tplay="${CA.esc(m.id)}" title="Ouvir a trilha" aria-label="Ouvir ${CA.esc(m.name)}" class="w-8 h-8 rounded-full bg-surface-container-highest hover:bg-primary-container text-white flex items-center justify-center shrink-0 transition-colors"><span class="material-symbols-outlined icon-fill text-[18px]">play_arrow</span></button>
          <div class="flex-1 min-w-0 flex flex-col"><span class="truncate font-label-md text-label-md text-on-surface font-semibold" title="${CA.esc(m.name)}">${CA.esc(m.name)}</span><span class="font-code-sm text-code-sm text-on-surface-variant">${CA.fmt.dur(m.duration)}</span></div>
          <span class="material-symbols-outlined text-on-surface-variant text-[18px] shrink-0">drag_indicator</span>
        </div>`;
      const can = st.rows.length > 0 && pool.length > 0;
      tracksBox.innerHTML = shell(`
        ${pastas.length > 1 || (pastas.length === 1 && pastas[0] !== NO_PASTA) ? `<div class="relative"><select data-pasta aria-label="Pasta" class="${selectCls}"><option value="">Todas as pastas</option>${pastas.map((p) => `<option value="${CA.esc(p)}" ${p === st.pastaSel ? 'selected' : ''}>${CA.esc(p)}</option>`).join('')}</select>${chevron}</div>` : ''}
        ${hint}
        <div class="flex flex-col gap-1 overflow-y-auto min-h-[6rem] max-h-[22rem] lg:max-h-none lg:flex-1 pr-1">${groups.map(([pasta, list]) => `${groups.length > 1 || pasta !== NO_PASTA ? `<span class="font-label-xs text-label-xs text-on-surface-variant uppercase tracking-wide px-1 pt-1">${CA.esc(pasta)}</span>` : ''}${list.map(rowH).join('')}`).join('')}</div>
        <div class="flex flex-col gap-1.5">
          <button type="button" data-act="same" ${can && st.trackSel ? '' : 'disabled'} title="${st.trackSel ? '' : 'Clique numa trilha para escolher'}" class="${btnGhost} justify-center"><span class="material-symbols-outlined text-[18px]">music_note</span><span>Mesma trilha em todos</span></button>
          <button type="button" data-act="seq" ${can ? '' : 'disabled'} class="${btnGhost} justify-center"><span class="material-symbols-outlined text-[18px]">shuffle</span><span>Trilhas em sequência</span></button>
          <button type="button" data-act="none" ${st.rows.some((r) => r.music_id) ? '' : 'disabled'} class="${btnGhost} justify-center"><span class="material-symbols-outlined text-[18px]">music_off</span><span>Tirar de todos</span></button>
        </div>`);
      paintPlay();
    }
    async function loadMusic() {
      st.musicState = 'loading'; drawTracks();
      try {
        const d = await CA.api('/api/music');
        if (ctx.gone) return;
        st.musics = d.items || [];
        st.musicState = 'ok';
        st.rows.forEach((r) => { if (r.music_id && !musicById(r.music_id)) r.music_id = ''; });
      } catch (e) {
        if (ctx.gone) return;
        st.musicState = 'error'; st.musicError = e.message;
      }
      drawTracks(); st.rows.forEach(paintMusic); drawFoot();
    }
    function applyTracks(mode) {
      const pool = poolOf();
      if (mode === 'none') st.rows.forEach((r) => { r.music_id = ''; });
      else if (!pool.length) return;
      else if (mode === 'same') st.rows.forEach((r) => { r.music_id = st.trackSel || pool[0].id; });
      else st.rows.forEach((r, i) => { r.music_id = pool[i % pool.length].id; });
      st.rows.forEach(paintMusic); drawTracks();
    }

    // ------------------------------------------------ grade de vídeos
    function cardHTML(r, i) {
      const up = st.video.upload;
      const sel = (name, opts, cur) => `<div class="relative"><select data-${name} aria-label="${name === 'contorno' ? 'Contorno' : 'Sombra'} do vídeo ${i + 1}" class="${miniSel}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>${miniChev}</div>`;
      return `<article data-key="${r.key}" class="rounded-2xl bg-surface-container-low p-space-sm flex flex-col gap-space-sm ring-2 ring-transparent transition-shadow">
        <div class="flex items-center justify-between px-1">
          <span class="font-code-sm text-code-sm text-on-surface-variant">${i + 1}</span>
          <div class="flex items-center gap-0.5">
          <button type="button" data-copypos title="Copiar a posição deste texto para todos" aria-label="Copiar a posição deste texto para todos" class="w-7 h-7 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"><span class="material-symbols-outlined text-[16px]">content_copy</span></button>
          <button type="button" data-remove title="Remover este vídeo" aria-label="Remover o vídeo ${i + 1}" class="w-7 h-7 rounded-lg hover:bg-error-container text-on-surface-variant hover:text-white flex items-center justify-center transition-colors"><span class="material-symbols-outlined text-[16px]">close</span></button>
          </div>
        </div>
        <div data-stage class="relative w-full overflow-hidden rounded-xl bg-surface-container-lowest select-none" style="aspect-ratio:${up.width}/${up.height}">
          <div class="absolute inset-0 flex items-center justify-center"><span class="material-symbols-outlined text-outline text-[28px]">movie</span></div>
          <img alt="" draggable="false" class="absolute inset-0 w-full h-full object-cover" src="/api/uploads/${CA.esc(up.id)}/thumb" onerror="this.remove()">
          <div data-ov tabindex="0" role="group" aria-label="Frase do vídeo ${i + 1}. Arraste ou use as setas para mover." class="hidden absolute cursor-grab outline-1 outline-dashed outline-white/30 hover:outline-white/80 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-white" style="transform:translate(-50%,-50%);touch-action:none"><img data-limg alt="" draggable="false" class="w-full block pointer-events-none select-none"></div>
          <div data-lstat class="absolute inset-x-0 bottom-0 p-1.5 flex justify-center pointer-events-none"></div>
        </div>
        <textarea data-text rows="3" maxlength="200" placeholder="Escreva a frase" aria-label="Frase do vídeo ${i + 1}" class="${inputCls} w-full resize-none font-body-md text-body-md ${r.text.trim() ? '' : 'ring-2 ring-error-container'}">${CA.esc(r.text)}</textarea>
        <div class="flex items-center justify-between gap-2">
          <span class="font-label-md text-label-md text-on-surface-variant">Tamanho</span>
          <div class="flex items-center gap-1">
            <button type="button" data-size="-1" title="Diminuir o texto" aria-label="Diminuir o texto" class="${iconBtn}"><span class="material-symbols-outlined text-[18px]">remove</span></button>
            <span data-sizeval class="w-11 text-center font-code-sm text-code-sm text-on-surface"></span>
            <button type="button" data-size="1" title="Aumentar o texto" aria-label="Aumentar o texto" class="${iconBtn}"><span class="material-symbols-outlined text-[18px]">add</span></button>
          </div>
        </div>
        <div class="flex flex-col gap-1"><span class="font-label-xs text-label-xs text-on-surface-variant">Estilo</span><div data-stylebox>${cardStyleHTML(r, i)}</div></div>
        <div class="flex flex-col gap-1"><span class="font-label-xs text-label-xs text-on-surface-variant">Cor</span><div data-corbox>${cardCorHTML(r, i)}</div></div>
        <div class="grid grid-cols-2 gap-2">
          <label class="flex flex-col gap-1"><span class="font-label-xs text-label-xs text-on-surface-variant">Contorno</span>${sel('contorno', CONTORNOS, r.contorno)}</label>
          <label class="flex flex-col gap-1"><span class="font-label-xs text-label-xs text-on-surface-variant">Sombra</span>${sel('sombra', SOMBRAS, r.sombra)}</label>
        </div>
        <div data-musicbox></div>
      </article>`;
    }
    function cardStyleHTML(r, i) {
      return `<div class="flex p-0.5 rounded-lg bg-surface-container-lowest gap-0.5" role="group" aria-label="Estilo do vídeo ${i + 1}">${STYLES.map((s) => {
        const on = r.style === s.key;
        return `<button type="button" data-cstyle="${s.key}" title="${CA.esc(s.desc)}" aria-pressed="${on}" class="flex-auto px-1.5 py-1.5 rounded-md whitespace-nowrap font-label-xs text-label-xs font-semibold transition-colors ${on ? 'bg-primary text-on-primary' : 'text-white hover:bg-surface-container-high'}">${s.label}</button>`;
      }).join('')}</div>`;
    }
    function cardCorHTML(r, i) {
      const cur = CORES.find((c) => c[0] === r.cor) || CORES[0];
      return `<div class="flex items-center gap-2.5 px-0.5" role="group" aria-label="Cor do texto do vídeo ${i + 1}">${CORES.map((c) => {
        const on = r.cor === c[0];
        return `<button type="button" data-ccor="${c[0]}" title="${c[1]}" aria-label="Cor ${c[1]}" aria-pressed="${on}" class="w-6 h-6 rounded-full shrink-0 transition-shadow ${c[2] ? '' : 'border border-dashed border-white/70'} ${on ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-low' : 'hover:ring-2 hover:ring-white/40 hover:ring-offset-2 hover:ring-offset-surface-container-low'}" style="${dotStyle(c)}"></button>`;
      }).join('')}<span class="ml-auto font-label-xs text-label-xs text-on-surface-variant">${cur[1]}</span></div>`;
    }
    function paintLook(r) {
      const c = cardEl(r); if (!c) return;
      const i = st.rows.indexOf(r);
      c.querySelector('[data-stylebox]').innerHTML = cardStyleHTML(r, i);
      c.querySelector('[data-corbox]').innerHTML = cardCorHTML(r, i);
    }
    function drawGrid(refetch) {
      if (ctx.gone) return;
      const v = st.video;
      if (v.status !== 'done' || !st.rows.length) {
        const text = v.status === 'uploading' ? 'Aguarde o envio do vídeo terminar.'
          : (v.status !== 'done' && !st.rows.length) ? 'Envie o vídeo e cole as frases. Cada frase vira um vídeo que você vê aqui, já com o texto por cima.'
          : v.status !== 'done' ? 'Envie o vídeo para ver as cópias com as frases por cima.'
          : 'Cole as frases na caixa acima e clique em Montar lista.';
        grid.innerHTML = CA.emptyState({ icon: 'format_quote', title: 'Seus vídeos aparecem aqui', text });
        drawFoot(); drawCount(); drawGlobal();
        return;
      }
      grid.innerHTML = `<div class="grid gap-space-md" style="grid-template-columns:repeat(auto-fill,minmax(224px,1fr))">${st.rows.map(cardHTML).join('')}
        <button type="button" data-add class="rounded-2xl border-2 border-dashed border-outline-variant hover:border-primary hover:bg-surface-container-low text-on-surface-variant hover:text-white min-h-[10rem] flex flex-col items-center justify-center gap-1 transition-colors"><span class="material-symbols-outlined text-[28px]">add</span><span class="font-title-sm text-title-sm">Adicionar frase</span></button></div>`;
      st.rows.forEach((r) => { updateCtl(r); paintMusic(r); paintStage(r); if (refetch || (!r.layer && r.text.trim() && r.lstate !== 'loading')) queueLayer(r, true); });
      drawFoot(); drawCount(); drawGlobal();
    }
    function drawCount() {
      const n = st.rows.length;
      $('#f-count').textContent = n ? `${n} ${n === 1 ? 'frase na lista' : 'frases na lista'}` : '';
    }
    function setRowsFromLines(lines) {
      const prev = st.rows;
      prev.forEach((r) => clearTimeout(r.lt));
      st.rows = lines.map((t, i) => newRow(t, prev[i]));
      drawGrid(true); drawTracks();
    }
    function setAllLayers() { st.rows.forEach((r) => queueLayer(r, true)); }

    // ------------------------------------------------ rodapé e envio
    function styleHint() {
      const ks = Array.from(new Set(st.rows.map((r) => r.style)));
      return ks.length === 1 ? `estilo ${STYLES.find((s) => s.key === ks[0]).label.toLowerCase()}` : 'estilos variados';
    }
    function drawFoot() {
      if (ctx.gone) return;
      const n = st.rows.length, v = st.video;
      let hint, can = false;
      if (v.status === 'uploading') hint = 'Aguarde o envio do vídeo terminar.';
      else if (v.status !== 'done') hint = 'Envie o vídeo para continuar.';
      else if (!n) hint = 'Adicione pelo menos uma frase.';
      else if (hasEmpty()) hint = 'Preencha ou remova as frases vazias.';
      else if (st.rows.some((r) => r.upl != null)) hint = 'Aguarde o envio do áudio terminar.';
      else { can = !st.starting; hint = `${n} ${n === 1 ? 'cópia' : 'cópias'} de ${CA.fmt.dur(v.upload.duration)}, ${styleHint()}.`; }
      foot.innerHTML = `<div class="flex items-center gap-space-md min-w-0">
          <div class="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-primary text-[22px]">${can ? 'task_alt' : 'info'}</span></div>
          <span class="font-body-md text-body-md text-on-surface">${CA.esc(hint)}</span>
        </div>
        <button type="button" id="f-go" ${can ? '' : 'disabled'} class="${btnMain} shrink-0">${st.starting ? spin(20) : '<span class="material-symbols-outlined text-[20px]">auto_awesome</span>'}<span>${n ? `Gerar ${n} ${n === 1 ? 'vídeo' : 'vídeos'}` : 'Gerar vídeos'}</span></button>`;
    }

    async function start() {
      if (st.starting || st.video.status !== 'done' || !st.rows.length || hasEmpty() || st.rows.some((r) => r.upl != null)) return;
      st.starting = true; st.error = ''; errBox.innerHTML = ''; drawFoot();
      audio.pause();
      try {
        const items = st.rows.map((r) => {
          const it = { text: r.text.trim(), music_id: r.music_id || null, style: r.style, cor: r.cor, size: r.size, contorno: r.contorno, sombra: r.sombra };
          const p = r.x == null ? null : eff(r);
          if (p) { it.x = r4(p[0]); it.y = r4(p[1]); }
          return it;
        });
        const res = await CA.api('/api/phrases', {
          method: 'POST',
          body: { upload_id: st.video.upload.id, style: st.style, cor: st.cor, contorno: st.contorno, sombra: st.sombra, items },
        });
        if (ctx.gone) return;
        lastStyle = st.style;
        history.replaceState(null, '', '#/frases/' + encodeURIComponent(res.batch_id));
        CA.toast(`${res.jobs.length} ${res.jobs.length === 1 ? 'cópia entrou' : 'cópias entraram'} na fila.`, 'ok');
        await renderBatch(ctx, res.batch_id);
      } catch (e) {
        st.starting = false;
        if (ctx.gone) return;
        errBox.innerHTML = `<div class="mb-space-sm rounded-xl bg-error-container p-space-md flex items-center gap-space-sm"><span class="material-symbols-outlined text-white text-[20px]">error</span><span class="font-body-md text-body-md text-white">${CA.esc(e.message)}</span></div>`;
        CA.toast(e.message, 'error');
        drawFoot();
      }
    }

    // ------------------------------------------------ eventos: vídeo e frases
    vInput.addEventListener('change', () => { const f = vInput.files && vInput.files[0]; vInput.value = ''; sendVideo(f); });
    vBox.addEventListener('click', (e) => { if (e.target.closest('[data-vpick]')) vInput.click(); });
    ['dragenter', 'dragover'].forEach((ev) => vBox.addEventListener(ev, (e) => { e.preventDefault(); const d = CA.$('#f-vdrop', vBox); if (d) d.classList.add('bg-surface-container', 'outline-primary'); }));
    ['dragleave', 'drop'].forEach((ev) => vBox.addEventListener(ev, (e) => { e.preventDefault(); const d = CA.$('#f-vdrop', vBox); if (d) d.classList.remove('bg-surface-container', 'outline-primary'); }));
    vBox.addEventListener('drop', (e) => {
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (!files.length || st.video.status === 'uploading') return;
      if (files.length > 1) CA.toast('Só um vídeo por vez. Usei o primeiro.', 'info');
      sendVideo(files[0]);
    });

    async function loadTxt(file) {
      if (!file) return;
      try {
        const lines = splitLines(await readText(file));
        if (!lines.length) { CA.toast('O arquivo está vazio.', 'error'); return; }
        tArea.value = lines.join('\n');
        setRowsFromLines(lines);
        CA.toast(`${lines.length} ${lines.length === 1 ? 'frase carregada' : 'frases carregadas'}.`, 'ok');
      } catch (e) { CA.toast('Não foi possível ler o arquivo.', 'error'); }
    }
    $('#f-pick-txt').addEventListener('click', () => tFile.click());
    tFile.addEventListener('change', () => { const f = tFile.files && tFile.files[0]; tFile.value = ''; loadTxt(f); });
    ['dragenter', 'dragover'].forEach((ev) => tBox.addEventListener(ev, (e) => { e.preventDefault(); tBox.classList.add('outline-primary'); }));
    ['dragleave', 'drop'].forEach((ev) => tBox.addEventListener(ev, (e) => { e.preventDefault(); tBox.classList.remove('outline-primary'); }));
    tBox.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) loadTxt(f); });
    $('#f-build').addEventListener('click', () => {
      const lines = splitLines(tArea.value);
      if (!lines.length) { CA.toast('Escreva ou cole pelo menos uma frase.', 'error'); return; }
      setRowsFromLines(lines);
    });

    // ------------------------------------------------ eventos: aparência de todos
    globalBox.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]');
      if (!b || b.disabled) return;
      const g = b.dataset.g, v = b.dataset.v;
      if (g === 'style') { st.style = v; lastStyle = v; st.rows.forEach((r) => { r.style = v; paintLook(r); }); setAllLayers(); drawFoot(); }
      else if (g === 'cor') { st.cor = v; st.rows.forEach((r) => { r.cor = v; paintLook(r); }); setAllLayers(); }
      else if (g === 'contorno') { st.contorno = v; st.rows.forEach((r) => { r.contorno = v; const s = cardEl(r) && cardEl(r).querySelector('[data-contorno]'); if (s) s.value = v; }); setAllLayers(); }
      else if (g === 'sombra') { st.sombra = v; st.rows.forEach((r) => { r.sombra = v; const s = cardEl(r) && cardEl(r).querySelector('[data-sombra]'); if (s) s.value = v; }); setAllLayers(); }
      else if (g === 'resetpos') { st.rows.forEach((r) => { r.x = null; r.y = null; placeOv(r); updateCtl(r); }); }
      drawGlobal();
    });

    // ------------------------------------------------ eventos: painel de trilhas
    tracksBox.addEventListener('change', (e) => { if (e.target.matches('[data-pasta]')) { st.pastaSel = e.target.value; drawTracks(); } });
    tracksBox.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (act) { if (act.dataset.act === 'reload-music') loadMusic(); else applyTracks(act.dataset.act); return; }
      const pl = e.target.closest('[data-tplay]');
      if (pl) { togglePlay(pl.dataset.tplay); return; }
      const row = e.target.closest('[data-track]');
      if (row) { st.trackSel = st.trackSel === row.dataset.track ? '' : row.dataset.track; drawTracks(); }
    });
    tracksBox.addEventListener('dragstart', (e) => {
      const row = e.target.closest && e.target.closest('[data-track]');
      if (!row) return;
      e.dataTransfer.setData(MIME_TRACK, row.dataset.track);
      e.dataTransfer.setData('text/plain', row.dataset.track);
      e.dataTransfer.effectAllowed = 'copy';
    });
    tracksBox.addEventListener('dragend', () => clearDrop());

    // ------------------------------------------------ eventos: grade (soltar trilha ou áudio)
    function setDrop(key) {
      if (key === dropCur) return;
      dropCur = key;
      CA.$$('[data-key]', grid).forEach((a) => {
        const on = key === 'all' || a.dataset.key === key;
        a.classList.toggle('ring-primary', on);
        a.classList.toggle('ring-transparent', !on);
      });
    }
    function clearDrop() { setDrop(''); }
    const dropKind = (e) => {
      const t = Array.from((e.dataTransfer && e.dataTransfer.types) || []);
      return t.includes(MIME_TRACK) ? 'track' : t.includes('Files') ? 'file' : '';
    };
    grid.addEventListener('dragover', (e) => {
      const kind = dropKind(e); if (!kind) return;
      const art = e.target.closest('[data-key]'); if (!art) { clearDrop(); return; }
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      setDrop(e.shiftKey ? 'all' : art.dataset.key);
    });
    grid.addEventListener('dragleave', (e) => { if (!grid.contains(e.relatedTarget)) clearDrop(); });
    grid.addEventListener('drop', (e) => {
      const kind = dropKind(e); if (!kind) return;
      e.preventDefault(); clearDrop();
      const r = rowOf(e.target); if (!r) return;
      const targets = e.shiftKey ? st.rows.slice() : [r];
      if (kind === 'track') { applyMusic(targets, e.dataTransfer.getData(MIME_TRACK)); if (targets.length > 1) CA.toast('Trilha aplicada a todos.', 'ok'); return; }
      const files = Array.from(e.dataTransfer.files || []).filter((f) => AUDIO_EXT.test(f.name));
      if (!files.length) { CA.toast('Solte um arquivo de áudio: MP3, WAV, M4A, AAC, OGG ou FLAC.', 'error'); return; }
      if (files.length > 1) CA.toast('Um áudio por vez. Usei o primeiro.', 'info');
      sendAudio(files[0], targets);
    });

    // ------------------------------------------------ eventos: grade (cards)
    grid.addEventListener('input', (e) => {
      if (!e.target.matches('[data-text]')) return;
      const r = rowOf(e.target); if (!r) return;
      r.text = e.target.value;
      const bad = !r.text.trim();
      e.target.classList.toggle('ring-2', bad); e.target.classList.toggle('ring-error-container', bad);
      drawFoot();
      if (bad) { clearTimeout(r.lt); r.ltok++; r.layer = null; r.lstate = 'idle'; paintStage(r); updateCtl(r); } else queueLayer(r, false);
    });
    grid.addEventListener('change', (e) => {
      const r = rowOf(e.target); if (!r) return;
      if (e.target.matches('[data-contorno]')) { r.contorno = e.target.value; queueLayer(r, true); drawGlobal(); }
      else if (e.target.matches('[data-sombra]')) { r.sombra = e.target.value; queueLayer(r, true); drawGlobal(); }
      else if (e.target.matches('[data-music]')) { if (e.target.value) applyMusic([r], e.target.value); }
    });
    grid.addEventListener('click', (e) => {
      if (e.target.closest('[data-add]')) {
        st.rows.push(newRow(''));
        drawGrid(); drawTracks();
        const ta = CA.$$('[data-text]', grid); if (ta.length) ta[ta.length - 1].focus();
        return;
      }
      const r = rowOf(e.target); if (!r) return;
      if (e.target.closest('[data-remove]')) {
        clearTimeout(r.lt); r.ltok++;
        st.rows.splice(st.rows.indexOf(r), 1);
        drawGrid(); drawTracks();
      } else if (e.target.closest('[data-size]')) {
        const d = Number(e.target.closest('[data-size]').dataset.size);
        r.size = Math.round(clamp(r.size + d * 0.1, SIZE_MIN, SIZE_MAX) * 10) / 10;
        updateCtl(r); queueLayer(r, false);
      } else if (e.target.closest('[data-cstyle]')) {
        const v = e.target.closest('[data-cstyle]').dataset.cstyle;
        if (r.style === v) return;
        r.style = v; paintLook(r); queueLayer(r, false); drawGlobal(); drawFoot();
      } else if (e.target.closest('[data-ccor]')) {
        const v = e.target.closest('[data-ccor]').dataset.ccor;
        if (r.cor === v) return;
        r.cor = v; paintLook(r); queueLayer(r, false); drawGlobal();
      } else if (e.target.closest('[data-copypos]')) {
        const p = eff(r); if (!p) return;
        st.rows.forEach((o) => { o.x = p[0]; o.y = p[1]; placeOv(o); updateCtl(o); });
        drawGlobal();
        CA.toast('Posição copiada para todos os vídeos.', 'ok');
      } else if (e.target.closest('[data-musicrm]')) {
        if (audio.getAttribute('src') && playingId === r.music_id) audio.pause();
        applyMusic([r], '');
      } else if (e.target.closest('[data-play]')) {
        togglePlay(r.music_id);
      } else if (e.target.closest('[data-retry]')) {
        queueLayer(r, true);
      }
    });

    // arrastar a frase dentro do vídeo (mouse e toque)
    grid.addEventListener('pointerdown', (e) => {
      const ov = e.target.closest('[data-ov]');
      if (!ov || e.button > 0) return;
      const r = rowOf(ov); if (!r || !r.layer) return;
      const [x0, y0] = eff(r);
      drag = { r, ov, id: e.pointerId, sx: e.clientX, sy: e.clientY, x0, y0, rect: ov.parentElement.getBoundingClientRect(), moved: false };
      ov.setPointerCapture(e.pointerId);
      ov.classList.add('cursor-grabbing');
      ov.focus({ preventScroll: true });
      e.preventDefault();
    });
    grid.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { r } = drag; if (!r.layer) return;
      [r.x, r.y] = clampPos(r.layer, drag.x0 + (e.clientX - drag.sx) / drag.rect.width, drag.y0 + (e.clientY - drag.sy) / drag.rect.height);
      placeOv(r);
      if (!drag.moved) { drag.moved = true; updateCtl(r); drawGlobal(); }
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.ov.classList.remove('cursor-grabbing');
      drag = null;
    };
    grid.addEventListener('pointerup', endDrag);
    grid.addEventListener('pointercancel', endDrag);
    grid.addEventListener('keydown', (e) => {
      const ov = e.target.closest && e.target.closest('[data-ov]');
      if (!ov) return;
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!k) return;
      const r = rowOf(ov); if (!r || !r.layer) return;
      e.preventDefault();
      const step = e.shiftKey ? 0.05 : 0.01, [x, y] = eff(r);
      [r.x, r.y] = clampPos(r.layer, x + k[0] * step, y + k[1] * step);
      placeOv(r); updateCtl(r); drawGlobal();
    });

    foot.addEventListener('click', (e) => { if (e.target.closest('#f-go')) start(); });

    drawVideo(); drawGlobal(); drawTracks(); drawGrid();
    loadMusic();
  }

  // ======================================================================== acompanhar
  async function renderBatch(ctx, batchId) {
    const state = { jobs: [], musics: {}, sig: '', loaded: false };
    ctx.main.innerHTML = `<div class="px-space-lg py-space-md pb-16"><div id="b-head"></div><div id="b-body"></div></div>`;
    const headBox = CA.$('#b-head', ctx.main), body = CA.$('#b-body', ctx.main);

    async function load() {
      const jobs = await CA.api('/api/jobs?batch=' + encodeURIComponent(batchId));
      jobs.sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.created - b.created);
      return jobs;
    }
    const prog = (j) => (j.status === 'done' ? 100 : (j.status === 'processing' ? Math.round(j.progress || 0) : 0));
    const zipHref = (jobs) => `/api/jobs/zip?ids=${jobs.map((j) => encodeURIComponent(j.id)).join(',')}`;

    function remaining() {
      const done = state.jobs.filter((j) => j.status === 'done' && j.started && j.finished);
      const avg = done.length ? done.reduce((s, j) => s + (j.finished - j.started), 0) / done.length : null;
      let total = 0, known = false;
      state.jobs.forEach((j) => {
        if (j.status === 'processing') { if (j.eta != null) { total += j.eta; known = true; } else if (avg) { total += avg; known = true; } }
        else if (j.status === 'queued' && avg) { total += avg; known = true; }
      });
      return known ? total : null;
    }

    function drawHead() {
      const ready = state.jobs.filter((j) => j.status === 'done');
      const zip = ready.length
        ? `<a href="${zipHref(ready)}" class="${btnMain}"><span class="material-symbols-outlined text-[20px]">folder_zip</span><span>Exportar todos (zip)</span><span class="ml-1 px-1.5 py-0.5 rounded-full bg-white/20 font-label-xs text-label-xs font-bold">${ready.length}</span></a>`
        : `<span aria-disabled="true" title="Nenhuma cópia pronta ainda" class="${btnMain} opacity-50 cursor-not-allowed"><span class="material-symbols-outlined text-[20px]">folder_zip</span><span>Exportar todos (zip)</span></span>`;
      headBox.innerHTML = headerHTML(`${zip}<a href="#/frases" class="${btnGhost}"><span class="material-symbols-outlined text-[18px]">add</span><span>Novo lote de frases</span></a>`);
    }

    function rowHTML(j, i) {
      const st = j.status, p = prog(j);
      const m = j.music_id ? state.musics[j.music_id] : null;
      let status;
      if (st === 'processing') {
        status = `<div class="flex flex-col flex-1 gap-1.5 min-w-[160px]">
          <div class="flex items-center justify-between gap-2"><span class="font-label-xs text-label-xs font-semibold text-primary flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>Gerando ${p}%</span><span class="font-code-sm text-code-sm text-on-surface-variant">${j.eta != null ? `restam ${CA.fmt.eta(j.eta)}` : 'calculando...'}</span></div>
          <div class="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden"><div class="h-full bg-gradient-to-r from-primary-container via-primary to-secondary transition-all duration-300 rounded-full" style="width:${p}%"></div></div></div>`;
      } else if (st === 'done') {
        status = '<div class="px-2.5 py-1 rounded-lg bg-surface-container-highest text-tertiary flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">check_circle</span><span class="font-label-md text-label-md font-semibold">Pronto</span></div>';
      } else if (st === 'queued') {
        status = '<span class="px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface-variant font-label-md text-label-md flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">hourglass_empty</span><span>Na fila</span></span>';
      } else if (st === 'canceled') {
        status = '<div class="px-2.5 py-1 rounded-lg bg-surface-container-highest text-on-surface-variant flex items-center gap-1.5"><span class="material-symbols-outlined text-[16px]">block</span><span class="font-label-md text-label-md font-semibold">Cancelado</span></div>';
      } else {
        status = `<div class="px-2.5 py-1 rounded-lg bg-error-container text-white flex items-center gap-1.5 min-w-0"><span class="material-symbols-outlined text-[16px] shrink-0">error</span><span class="font-label-md text-label-md font-semibold truncate" title="${CA.esc(j.error || '')}">Erro: ${CA.esc(j.error || 'não foi possível gerar')}</span></div>`;
      }
      const btn = 'flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright text-white font-label-md text-label-md font-medium transition-colors';
      let actions = '';
      if (st === 'done') {
        actions = `<a href="/api/jobs/${CA.esc(j.id)}/video?download=1" class="flex items-center gap-1.5 px-space-md py-2 rounded-xl bg-primary hover:bg-primary-fixed text-on-primary font-title-sm text-title-sm font-semibold transition-colors"><span class="material-symbols-outlined text-[18px]">download</span><span>Exportar</span></a>`;
      } else if (st === 'processing' || st === 'queued') {
        actions = `<button type="button" data-act="cancel" data-id="${CA.esc(j.id)}" class="${btn} hover:bg-error-container"><span class="material-symbols-outlined text-[16px]">close</span><span>Cancelar</span></button>`;
      } else {
        actions = `<button type="button" data-act="retry" data-id="${CA.esc(j.id)}" class="${btn}"><span class="material-symbols-outlined text-[16px]">refresh</span><span>Refazer</span></button>`;
      }
      return `<div class="relative overflow-hidden rounded-xl bg-surface-container-low p-space-md hover:bg-surface-container transition-colors">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div class="flex items-center gap-space-md min-w-0 lg:w-[42%]">
            <span class="font-code-sm text-code-sm text-on-surface-variant w-6 text-center shrink-0">${i + 1}</span>
            <div class="flex flex-col min-w-0 gap-0.5">
              <span class="font-title-sm text-title-sm text-on-surface truncate" title="${CA.esc(j.text || j.name)}">${CA.esc(j.text || j.name)}</span>
              <span class="font-body-sm text-body-sm text-on-surface-variant truncate">${m ? `Trilha: ${CA.esc(m.name)}` : (j.music_id ? 'Trilha removida da biblioteca' : 'Sem música')}</span>
            </div>
          </div>
          <div class="flex items-center gap-2 flex-1 min-w-0">${status}</div>
          <div class="flex items-center gap-space-xs shrink-0 self-end lg:self-center">${actions}</div>
        </div>
      </div>`;
    }

    function draw() {
      drawHead();
      if (!state.jobs.length) {
        body.innerHTML = `<div class="mt-space-lg">${CA.emptyState({ icon: 'format_quote', title: 'Lote não encontrado', text: 'Esse lote não tem cópias. Talvez elas tenham sido excluídas no Histórico.', action: 'Novo lote de frases', href: '#/frases' })}</div>`;
        return;
      }
      const n = state.jobs.length;
      const nDone = state.jobs.filter((j) => j.status === 'done').length;
      const nRun = state.jobs.filter(isActive).length;
      const nBad = state.jobs.filter((j) => j.status === 'error' || j.status === 'canceled').length;
      const pct = Math.round(state.jobs.reduce((s, j) => s + prog(j), 0) / n);
      const rest = remaining();
      body.innerHTML = `
        <div class="rounded-2xl bg-surface-container-low p-space-md mb-space-md flex flex-col gap-space-sm">
          <div class="flex items-center justify-between gap-space-sm flex-wrap">
            <span class="font-headline-md text-headline-md text-on-surface font-semibold">${nRun ? `Gerando: ${nDone} de ${n} prontos` : `${nDone} de ${n} prontos`}</span>
            <div class="flex items-center gap-space-md">
              ${nRun && rest != null ? `<span class="font-label-md text-label-md text-on-surface-variant">Tempo restante: <strong class="text-on-surface">${CA.fmt.eta(rest)}</strong></span>` : ''}
              ${nRun ? '<button type="button" data-act="cancel-all" class="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-high hover:bg-error-container text-white font-label-md text-label-md font-medium transition-colors"><span class="material-symbols-outlined text-[16px]">close</span><span>Cancelar o que falta</span></button>' : ''}
            </div>
          </div>
          <div class="flex items-center gap-space-sm"><div class="flex-1 h-2.5 rounded-full bg-surface-container-lowest overflow-hidden"><div class="h-full bg-gradient-to-r from-primary-container via-primary to-secondary transition-all duration-300 rounded-full" style="width:${pct}%"></div></div><span class="font-code-sm text-code-sm text-on-surface w-10 text-right">${pct}%</span></div>
          ${!nRun && nBad ? `<span class="font-body-sm text-body-sm text-on-surface-variant">${nBad} ${nBad === 1 ? 'cópia com erro ou cancelada' : 'cópias com erro ou canceladas'}. Use "Refazer" para tentar de novo.</span>` : ''}
          ${!nRun && !nBad ? '<span class="font-body-sm text-body-sm text-on-surface-variant">Tudo pronto. As cópias também ficam no Histórico.</span>' : ''}
        </div>
        <div class="flex flex-col gap-space-sm">${state.jobs.map(rowHTML).join('')}</div>`;
    }

    async function refresh() {
      try {
        const jobs = await load();
        if (ctx.gone) return;
        const sig = JSON.stringify(jobs.map((j) => [j.id, j.status, j.progress, j.eta, j.error]));
        if (sig === state.sig && state.loaded) return;
        state.sig = sig; state.jobs = jobs; state.loaded = true;
        draw();
      } catch (e) { if (!ctx.gone && e.status !== 401) CA.toast(e.message, 'error'); }
    }

    body.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'cancel-all') {
        const ok = await CA.confirm('Cancelar o que falta?', 'As cópias prontas ficam salvas. As que estão na fila ou sendo geradas são canceladas.', { ok: 'Cancelar', danger: true });
        if (!ok) return;
        const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = spin(16);
        try {
          await Promise.all(state.jobs.filter(isActive).map((j) => CA.api(`/api/jobs/${encodeURIComponent(j.id)}/cancel`, { method: 'POST' })));
        } catch (err) { CA.toast(err.message, 'error'); if (btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
        state.sig = ''; await refresh();
        return;
      }
      if (act === 'cancel') {
        const ok = await CA.confirm('Cancelar esta cópia?', 'Ela sai da fila. Você pode refazer depois.', { ok: 'Cancelar cópia', danger: true });
        if (!ok) return;
      }
      const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = spin(16);
      try {
        await CA.api(`/api/jobs/${encodeURIComponent(btn.dataset.id)}/${act === 'cancel' ? 'cancel' : 'retry'}`, { method: 'POST' });
        state.sig = ''; await refresh();
      } catch (err) {
        CA.toast(err.message, 'error');
        if (btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
      }
    });

    try {
      const d = await CA.api('/api/music');
      (d.items || []).forEach((m) => { state.musics[m.id] = m; });
    } catch (_) { /* nomes das trilhas são opcionais */ }
    if (ctx.gone) return;
    try {
      state.jobs = await load();
      state.loaded = true;
      state.sig = JSON.stringify(state.jobs.map((j) => [j.id, j.status, j.progress, j.eta, j.error]));
    } catch (e) {
      if (ctx.gone) return;
      body.innerHTML = `<div class="mt-space-lg">${CA.emptyState({ icon: 'error', title: 'Não foi possível abrir o lote', text: e.message, action: 'Novo lote de frases', href: '#/frases' })}</div>`;
      return;
    }
    draw();
    ctx.every(() => { if (state.jobs.some(isActive)) refresh(); }, 1500);
  }

  CA.view('frases', {
    menu: 'frases',
    async render(ctx) {
      if (ctx.params[0]) await renderBatch(ctx, ctx.params[0]);
      else await renderNew(ctx);
    },
  });
})();
