/* Corte Automático: núcleo do front-end (API, rotas, casca, utilidades). */
(function () {
  const CA = {};
  window.CA = CA;

  // ------------------------------------------------------------ utilidades
  CA.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  CA.$ = (sel, root = document) => root.querySelector(sel);
  CA.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  CA.fmt = {
    dur(sec) {
      sec = Math.max(0, Math.round(Number(sec) || 0));
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
      return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
    },
    bytes(n) {
      n = Number(n) || 0;
      if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1).replace('.', ',') + ' GB';
      if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1).replace('.', ',') + ' MB';
      return Math.max(1, Math.round(n / 1024)) + ' KB';
    },
    ago(ts) {
      const d = Date.now() / 1000 - Number(ts || 0);
      if (d < 60) return 'agora mesmo';
      if (d < 3600) return `há ${Math.floor(d / 60)} min`;
      if (d < 86400) { const h = Math.floor(d / 3600); return `há ${h} hora${h > 1 ? 's' : ''}`; }
      if (d < 172800) return 'ontem';
      return CA.fmt.date(ts);
    },
    date(ts) {
      return new Date(Number(ts) * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
    },
    datetime(ts) {
      return new Date(Number(ts) * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    },
    eta(sec) {
      if (sec == null) return 'calculando...';
      sec = Math.max(0, Math.round(sec));
      if (sec < 60) return `${sec}s`;
      const m = Math.floor(sec / 60), s = sec % 60;
      return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m}min ${String(s).padStart(2, '0')}s`;
    },
    aspect(a) { return { 'original': 'Original', '9:16': 'Vertical 9:16', '1:1': 'Quadrado 1:1', '16:9': 'Horizontal 16:9', 'cinema': 'Cinema (faixa no 9:16)', 'fundo': 'Shorts com fundo desfocado' }[a] || a; },
  };

  // ------------------------------------------------------------ API
  CA.api = async function (path, opts = {}) {
    const init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(path, init);
    } catch (e) {
      const err = new Error('Sem conexão com o app. Confira se a janela do Vid Lote (iniciar.bat) está aberta.');
      err.status = 0;
      throw err;
    }
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      CA.go('#/entrar');
      const err = new Error('Faça login para continuar.');
      err.status = 401;
      throw err;
    }
    let data = null;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
    if (!res.ok) {
      const msg = (data && data.detail) ? (typeof data.detail === 'string' ? data.detail : 'Dados inválidos.') : `Erro ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  };

  /** Envia um arquivo cru (PUT) mostrando progresso. url já com ?name=... */
  CA.upload = function (url, file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch (_) { /* vazio */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else {
          if (xhr.status === 401) CA.go('#/entrar');
          reject(new Error((data && data.detail) || `Falha no envio (erro ${xhr.status}).`));
        }
      };
      xhr.onerror = () => reject(new Error('Falha no envio. Confira se o app está aberto.'));
      xhr.send(file);
    });
  };

  // ------------------------------------------------------------ toast e modais
  CA.toast = function (msg, type = 'info') {
    const colors = {
      info: 'bg-surface-container-high text-on-surface',
      ok: 'bg-surface-container-high text-on-surface border-l-4 border-tertiary',
      error: 'bg-error-container text-on-error-container',
    };
    const icon = { info: 'info', ok: 'check_circle', error: 'error' }[type] || 'info';
    const el = document.createElement('div');
    el.className = `pointer-events-auto flex items-start gap-2 max-w-sm px-4 py-3 rounded-xl shadow-[0_12px_32px_rgba(0,0,0,.5)] ca-fade-in ${colors[type] || colors.info}`;
    el.innerHTML = `<span class="material-symbols-outlined text-[20px] ${type === 'ok' ? 'text-tertiary' : ''}">${icon}</span><span class="font-body-md text-body-md whitespace-pre-line">${CA.esc(msg)}</span>`;
    CA.$('#toasts').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, type === 'error' ? 6000 : 3500);
  };

  CA.modal = function (html, { onMount, wide } = {}) {
    const root = CA.$('#modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm ca-fade-in';
    wrap.innerHTML = `<div class="w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-surface-container-low rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,.6)] p-6">${html}</div>`;
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    root.appendChild(wrap);
    if (onMount) onMount(wrap.firstElementChild, close);
    return close;
  };

  CA.confirm = function (title, text, { ok = 'Confirmar', danger = false } = {}) {
    return new Promise((resolve) => {
      CA.modal(`
        <h3 class="font-headline-md text-headline-md text-on-surface mb-2">${CA.esc(title)}</h3>
        <p class="font-body-md text-body-md text-on-surface-variant mb-6">${CA.esc(text)}</p>
        <div class="flex justify-end gap-2">
          <button data-r="0" class="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-title-sm text-title-sm">Cancelar</button>
          <button data-r="1" class="px-4 py-2 rounded-lg font-title-sm text-title-sm ${danger ? 'bg-error-container text-on-error-container hover:brightness-110' : 'ca-gradient text-white hover:brightness-110'}">${CA.esc(ok)}</button>
        </div>`, {
        onMount(box, close) {
          CA.$$('button[data-r]', box).forEach((b) => b.addEventListener('click', () => { close(); resolve(b.dataset.r === '1'); }));
        },
      });
    });
  };

  CA.prompt = function (title, { label = '', value = '', ok = 'Salvar' } = {}) {
    return new Promise((resolve) => {
      CA.modal(`
        <h3 class="font-headline-md text-headline-md text-on-surface mb-4">${CA.esc(title)}</h3>
        <label class="block font-label-md text-label-md text-on-surface-variant mb-1">${CA.esc(label)}</label>
        <input class="w-full bg-surface-container-highest rounded-lg px-3 py-2 text-on-surface border-none focus:ring-2 focus:ring-primary-container outline-none mb-6" value="${CA.esc(value)}">
        <div class="flex justify-end gap-2">
          <button data-r="0" class="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-title-sm text-title-sm">Cancelar</button>
          <button data-r="1" class="px-4 py-2 rounded-lg ca-gradient text-white font-title-sm text-title-sm hover:brightness-110">${CA.esc(ok)}</button>
        </div>`, {
        onMount(box, close) {
          const input = CA.$('input', box);
          input.focus(); input.select();
          const done = (v) => { close(); resolve(v); };
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value.trim() || null); });
          CA.$$('button[data-r]', box).forEach((b) => b.addEventListener('click', () => done(b.dataset.r === '1' ? (input.value.trim() || null) : null)));
        },
      });
    });
  };

  // ------------------------------------------------------------ opções de edição (compartilhado)
  CA.OPTIONS = [
    { key: 'cut_silence', icon: 'content_cut', label: 'Cortar silêncios', desc: 'Remove pausas, respiros longos e começo/fim parados.' },
    { key: 'captions', icon: 'subtitles', label: 'Legenda automática', desc: 'Legenda palavra por palavra no estilo escolhido.' },
    { key: 'vertical', icon: 'stay_current_portrait', label: 'Formato vertical 9:16', desc: 'Corta para vertical seguindo o rosto da pessoa.' },
    { key: 'music', icon: 'music_note', label: 'Música de fundo', desc: 'Abaixa sozinha quando tem alguém falando.' },
    { key: 'denoise', icon: 'graphic_eq', label: 'Remover ruído', desc: 'Limpa chiado, vento e barulho constante.' },
    { key: 'auto_zoom', icon: 'zoom_in', label: 'Zoom automático', desc: 'Aproxima a câmera em cortes alternados.' },
    { key: 'brand', icon: 'verified', label: 'Minha marca', desc: 'Logo, abertura e encerramento de "Minha marca".' },
    { key: 'foco_falante', icon: 'record_voice_over', label: 'Câmera em quem fala', desc: 'Fecha em quem está falando e troca quando o outro fala (podcast, entrevista).' },
    { key: 'movimento', icon: 'motion_photos_on', label: 'Movimento de câmera', desc: 'A câmera aproxima e afasta devagar em cada plano.' },
    { key: 'motion', icon: 'animation', label: 'Motion influencer', desc: 'Recorta a pessoa, troca o fundo e põe efeitos e legenda própria (vertical, demora mais).' },
  ];
  CA.SILENCE_LEVELS = [
    { key: 'leve', label: 'Leve', desc: 'só pausas longas' },
    { key: 'media', label: 'Média', desc: 'equilibrado' },
    { key: 'forte', label: 'Forte', desc: 'ritmo acelerado' },
  ];
  /** Lê o valor de uma opção (a chave "vertical" é derivada de aspect). */
  CA.optGet = (opts, key) => (key === 'vertical' ? opts.aspect === '9:16' : !!opts[key]);
  CA.optSet = (opts, key, val) => {
    if (key === 'vertical') opts.aspect = val ? '9:16' : 'original';
    else opts[key] = !!val;
    return opts;
  };
  CA.optSummary = (opts) => CA.OPTIONS.filter((o) => CA.optGet(opts, o.key));

  // ------------------------------------------------------------ ajustes de cor (mesmos controles do CapCut)
  CA.COLOR_GROUPS = [
    { title: 'Básico', items: [['temperatura', 'Temperatura', -50, 50], ['matiz', 'Matiz', -50, 50], ['saturacao', 'Saturação', -50, 50]] },
    { title: 'Claridade', items: [['exposicao', 'Exposição', -50, 50], ['contraste', 'Contraste', -50, 50], ['destacar', 'Destacar', -50, 50],
      ['sombra', 'Sombra', -50, 50], ['brancos', 'Brancos', -50, 50], ['pretos', 'Pretos', -50, 50], ['brilho', 'Brilho', -50, 50]] },
    { title: 'Efeitos', items: [['nitidez', 'Aumentar a nitidez', 0, 100], ['brilho_efeito', 'Brilho', 0, 100], ['particulas', 'Partículas', 0, 100],
      ['fade', 'Fade', 0, 100], ['vinheta', 'Vinheta', -50, 50]] },
  ];
  CA.HSL_COLORS = [['vermelho', '#ef4444'], ['laranja', '#f59e0b'], ['amarelo', '#facc15'], ['verde', '#22c55e'],
    ['ciano', '#22d3ee'], ['azul', '#3b82f6'], ['roxo', '#a855f7'], ['magenta', '#ec4899']];
  CA.colorDefault = () => {
    const c = { ativo: false, hsl: {} };
    CA.COLOR_GROUPS.forEach((g) => g.items.forEach(([k]) => { c[k] = 0; }));
    CA.HSL_COLORS.forEach(([k]) => { c.hsl[k] = { h: 0, s: 0, l: 0 }; });
    return c;
  };
  CA.colorNormalize = (c) => {
    const d = CA.colorDefault();
    if (!c) return d;
    d.ativo = !!c.ativo;
    CA.COLOR_GROUPS.forEach((g) => g.items.forEach(([k]) => { d[k] = Number(c[k]) || 0; }));
    CA.HSL_COLORS.forEach(([k]) => { const v = (c.hsl || {})[k] || {}; d.hsl[k] = { h: Number(v.h) || 0, s: Number(v.s) || 0, l: Number(v.l) || 0 }; });
    return d;
  };
  CA.colorChanged = (c) => {
    if (!c) return false;
    const plain = CA.COLOR_GROUPS.some((g) => g.items.some(([k]) => Number(c[k])));
    const hsl = Object.values(c.hsl || {}).some((v) => v.h || v.s || v.l);
    return plain || hsl;
  };

  /**
   * Painel de ajustes de cor. Desenha dentro de `box` e chama onChange(cor) a cada mudança.
   * opts.previewUrl: se vier, mostra a prévia real de um quadro (POST com {color, t}).
   * opts.duration: duração do vídeo (para trocar o quadro da prévia).
   */
  CA.colorPanel = function (box, initial, { onChange, previewUrl, duration } = {}) {
    let c = CA.colorNormalize(initial);
    let tab = 'basico';
    let hslSel = 'vermelho';
    let frameIdx = 1;
    const frames = [0.15, 0.35, 0.55, 0.75];
    let timer = null;
    let lastUrl = null;

    const slider = (key, label, min, max, val, extra = '') => `
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between">
          <span class="font-body-sm text-body-sm text-on-surface">${CA.esc(label)}</span>
          <input type="number" data-num="${key}" ${extra} min="${min}" max="${max}" value="${val}" class="w-16 bg-surface-container-highest border-none rounded-md px-2 py-0.5 text-right font-code-sm text-code-sm text-on-surface focus:ring-1 focus:ring-primary-container">
        </div>
        <input type="range" class="ca-range" data-key="${key}" ${extra} min="${min}" max="${max}" step="1" value="${val}">
      </div>`;

    function draw() {
      const tabs = [['basico', 'Básico'], ['hsl', 'HSL']].map(([k, l]) => `<button type="button" data-tab="${k}" class="flex-1 py-1.5 rounded-lg font-label-md text-label-md ${tab === k ? 'bg-surface-container-highest text-on-surface font-semibold' : 'text-on-surface-variant hover:text-on-surface'}">${l}</button>`).join('');
      let body = '';
      if (tab === 'basico') {
        body = CA.COLOR_GROUPS.map((g) => `
          <div class="flex flex-col gap-space-sm">
            <span class="font-label-xs text-label-xs uppercase tracking-wider text-outline font-semibold">${g.title}</span>
            ${g.items.map(([k, l, mn, mx]) => slider(k, l, mn, mx, c[k])).join('')}
          </div>`).join('');
      } else {
        const v = c.hsl[hslSel];
        body = `
          <div class="flex items-center gap-2 flex-wrap">
            ${CA.HSL_COLORS.map(([k, hex]) => `<button type="button" data-hsl="${k}" title="${k}" class="w-7 h-7 rounded-full border-2 flex items-center justify-center" style="border-color:${hex}">${k === hslSel ? `<span class="w-4 h-4 rounded-full" style="background:${hex}"></span>` : ''}</button>`).join('')}
          </div>
          <span class="font-label-md text-label-md text-on-surface-variant capitalize">${hslSel}</span>
          ${slider('h', 'Matiz', -50, 50, v.h, 'data-hslkey="h"')}
          ${slider('s', 'Saturação', -50, 50, v.s, 'data-hslkey="s"')}
          ${slider('l', 'Brilho', -50, 50, v.l, 'data-hslkey="l"')}
          <p class="font-body-sm text-body-sm text-outline">Laranja e roxo mexem também nas cores vizinhas (vermelho/amarelo e azul/magenta).</p>`;
      }
      box.innerHTML = `
        <div class="flex flex-col gap-space-md">
          <label class="flex items-center justify-between gap-space-sm cursor-pointer">
            <span class="flex flex-col">
              <span class="font-title-sm text-title-sm text-on-surface">Aplicar ajustes de cor</span>
              <span class="font-body-sm text-body-sm text-on-surface-variant">Mesmos controles do painel Ajuste do CapCut.</span>
            </span>
            <input type="checkbox" class="ca-toggle" data-ativo ${c.ativo ? 'checked' : ''}>
          </label>
          ${previewUrl ? `
          <div class="relative rounded-lg overflow-hidden bg-black aspect-video flex items-center justify-center">
            <img data-prev alt="Prévia do ajuste" class="max-h-full max-w-full object-contain">
            <div data-prevspin class="absolute inset-0 flex items-center justify-center pointer-events-none"><span class="material-symbols-outlined ca-spin text-white/70">progress_activity</span></div>
            <div class="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
              <button type="button" data-antes class="px-2.5 py-1 rounded-md bg-black/60 text-white font-label-xs text-label-xs backdrop-blur select-none">Segure para ver o original</button>
              <button type="button" data-frame class="px-2.5 py-1 rounded-md bg-black/60 text-white font-label-xs text-label-xs backdrop-blur flex items-center gap-1"><span class="material-symbols-outlined text-[14px]">skip_next</span>Outro quadro</button>
            </div>
          </div>` : ''}
          <div class="flex gap-1 p-1 rounded-xl bg-surface-container">${tabs}</div>
          <div class="flex flex-col gap-space-lg ${c.ativo ? '' : 'opacity-50'}">${body}</div>
          <button type="button" data-reset class="self-start px-space-md py-1.5 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-label-md text-label-md flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">restart_alt</span>Zerar ajustes</button>
        </div>`;
      bind();
      if (previewUrl) refresh(true);
    }

    function emit() { if (onChange) onChange(JSON.parse(JSON.stringify(c))); }

    function setVal(el, raw) {
      const min = Number(el.min), max = Number(el.max);
      const v = Math.max(min, Math.min(max, Math.round(Number(raw) || 0)));
      const hk = el.dataset.hslkey;
      if (hk) c.hsl[hslSel][hk] = v; else c[el.dataset.key || el.dataset.num] = v;
      if (!c.ativo && v !== 0) { c.ativo = true; const t = CA.$('[data-ativo]', box); if (t) t.checked = true; }
      return v;
    }

    function bind() {
      CA.$$('[data-tab]', box).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; draw(); }));
      CA.$$('[data-hsl]', box).forEach((b) => b.addEventListener('click', () => { hslSel = b.dataset.hsl; draw(); }));
      CA.$$('input[type=range]', box).forEach((r) => r.addEventListener('input', () => {
        const v = setVal(r, r.value);
        const num = CA.$(`[data-num="${r.dataset.key}"]${r.dataset.hslkey ? `[data-hslkey="${r.dataset.hslkey}"]` : ''}`, box);
        if (num) num.value = v;
        emit(); refresh();
      }));
      CA.$$('input[data-num]', box).forEach((n) => n.addEventListener('change', () => {
        const v = setVal(n, n.value);
        n.value = v;
        const r = CA.$(`[data-key="${n.dataset.num}"]${n.dataset.hslkey ? `[data-hslkey="${n.dataset.hslkey}"]` : ''}`, box);
        if (r) r.value = v;
        emit(); refresh();
      }));
      const tog = CA.$('[data-ativo]', box);
      tog.addEventListener('change', () => { c.ativo = tog.checked; emit(); draw(); });
      CA.$('[data-reset]', box).addEventListener('click', () => { const a = c.ativo; c = CA.colorDefault(); c.ativo = a; emit(); draw(); });
      const antes = CA.$('[data-antes]', box);
      if (antes) {
        const show = (orig) => refresh(true, orig);
        antes.addEventListener('pointerdown', () => show(true));
        ['pointerup', 'pointerleave'].forEach((ev) => antes.addEventListener(ev, () => show(false)));
      }
      const fr = CA.$('[data-frame]', box);
      if (fr) fr.addEventListener('click', () => { frameIdx = (frameIdx + 1) % frames.length; refresh(true); });
    }

    async function load(original) {
      const img = CA.$('[data-prev]', box);
      const spin = CA.$('[data-prevspin]', box);
      if (!img) return;
      if (spin) spin.style.display = '';
      try {
        const res = await fetch(previewUrl, {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ color: original ? {} : (c.ativo ? c : {}), t: (duration || 10) * frames[frameIdx] }),
        });
        if (!res.ok) throw new Error();
        const url = URL.createObjectURL(await res.blob());
        if (!box.isConnected) { URL.revokeObjectURL(url); return; }
        img.src = url;
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = url;
      } catch (_) { /* prévia é opcional */ } finally { if (spin) spin.style.display = 'none'; }
    }

    function refresh(now, original) {
      if (!previewUrl) return;
      clearTimeout(timer);
      timer = setTimeout(() => load(original), now ? 0 : 280);
    }

    draw();
    return { get: () => JSON.parse(JSON.stringify(c)) };
  };

  /** Prévia CSS aproximada de um estilo de legenda (usada em Escolher edição e Estilo de legenda). */
  const STOP = new Set('a o as os um uma uns umas de da do das dos em no na nos nas por para pra com sem e ou mas que se eu tu ele ela nós você vocês me te lhe meu minha seu sua é são foi tá tô já não sim ao à num numa pelo pela isso esse essa aqui ali lá como quando onde porque também ainda mais muito só'.split(' '));
  /** Índice da palavra-chave de um bloco (a maior que não seja palavra de ligação); -1 se não houver. */
  CA.keyIndex = function (words) {
    let best = -1, score = 0;
    words.forEach((w, i) => {
      const c = String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (!c || STOP.has(c)) return;
      const sc = c.length + (/^\d+$/.test(c) ? 2 : 0);
      if (sc > score) { best = i; score = sc; }
    });
    return best;
  };
  CA.captionPreviewHTML = function (style, words = ['ESSE', 'É', 'O', 'SEGREDO'], hiIndex = 1, scale = 0.42) {
    const st = style || {};
    const size = Math.max(10, Math.round((st.size || 78) * scale));
    const ol = Math.max(0, (st.outline ?? 5) * scale);
    const sh = Math.max(0, (st.shadow ?? 2) * scale);
    const shadows = [];
    if (ol > 0) {
      const o = ol.toFixed(1), c = st.outline_color || '#000';
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) shadows.push(`${x * o}px ${y * o}px 0 ${c}`);
    }
    if (sh > 0) shadows.push(`${sh * 1.5}px ${sh * 1.5}px 0 rgba(0,0,0,.6)`);
    const per = Math.max(1, st.words_per_line || 3);
    const start = Math.floor(hiIndex / per) * per;
    if (st.key_mode || st.reveal) {
      // legenda dinâmica (Base Captions): palavras entram uma a uma, palavra-chave em outra fonte/cor/tamanho
      const bloco = words.slice(start, start + per);
      const vis = st.reveal ? bloco.slice(0, hiIndex - start + 1) : bloco;
      const kk = st.key_mode && bloco.length > 1 ? CA.keyIndex(bloco) : -1;
      let out = '';
      vis.forEach((w, i) => {
        if (i === kk) {
          const t = st.key_uppercase ? w.toUpperCase() : w;
          const key = `<span style="font-family:'${CA.esc(st.key_font || st.font)}',serif;font-size:${Math.round(size * (st.key_scale || 1))}px;color:${st.key_color || '#fff'};font-style:${st.key_italic ? 'italic' : 'normal'};font-weight:${st.key_bold === false ? 400 : 900}">${CA.esc(t)}</span>`;
          out += st.key_line ? `${out ? '<br>' : ''}${key}${i < vis.length - 1 ? '<br>' : ''}` : `${out ? ' ' : ''}${key}`;
        } else {
          const t = st.uppercase ? w.toUpperCase() : w;
          out += `${out && !out.endsWith('<br>') ? ' ' : ''}${CA.esc(t)}`;
        }
      });
      return `<span style="display:inline-block;font-family:'${CA.esc(st.font || 'Inter')}',Inter,sans-serif;font-weight:${st.bold === false ? 400 : 700};font-style:${st.italic ? 'italic' : 'normal'};font-size:${size}px;line-height:1.1;color:${st.text_color || '#fff'};text-shadow:${shadows.join(',') || '0 2px 6px rgba(0,0,0,.6)'}">${out}</span>`;
    }
    const shown = words.slice(start, start + per);
    const ki = st.emphasis && shown.length > 1 ? CA.keyIndex(shown) : -1;
    const html = shown.map((w, i) => {
      const t = st.uppercase ? w.toUpperCase() : w;
      if (i === ki) return `<span style="color:${st.emphasis_color || '#F0F848'};${st.emphasis_italic === false ? '' : 'font-style:italic'}">${CA.esc(t)}</span>`;
      const color = (start + i) === hiIndex ? (st.highlight_color || '#FFE600') : (st.text_color || '#FFF');
      return `<span style="color:${color}">${CA.esc(t)}</span>`;
    }).join(' ');
    return `<span style="font-family:'${CA.esc(st.font || 'Arial Black')}',Inter,sans-serif;font-weight:${st.bold === false ? 400 : 900};font-size:${size}px;line-height:1.15;text-shadow:${shadows.join(',')};letter-spacing:.01em">${html}</span>`;
  };

  CA.STATUS = {
    queued: { label: 'Na fila', cls: 'bg-surface-container-highest text-on-surface-variant', icon: 'schedule' },
    processing: { label: 'Processando', cls: 'bg-primary-container/20 text-primary', icon: 'autorenew' },
    done: { label: 'Pronto', cls: 'bg-tertiary/15 text-tertiary', icon: 'check_circle' },
    error: { label: 'Erro', cls: 'bg-error-container/40 text-error', icon: 'error' },
    canceled: { label: 'Cancelado', cls: 'bg-surface-container-highest text-outline', icon: 'block' },
  };
  CA.statusBadge = function (status, progress) {
    const s = CA.STATUS[status] || CA.STATUS.queued;
    const txt = status === 'processing' && progress != null ? `${s.label} ${Math.round(progress)}%` : s.label;
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label-xs text-label-xs ${s.cls}"><span class="material-symbols-outlined text-[14px] ${status === 'processing' ? 'ca-spin' : ''}">${s.icon}</span>${txt}</span>`;
  };
  /** Rota certa para abrir um job conforme o estado. */
  CA.jobHref = (j) => (j.kind === 'analyze' ? `#/shorts/${j.upload_id}` : (j.status === 'done' ? `#/resultado/${j.id}` : `#/processando/${j.id}`));

  CA.emptyState = function ({ icon = 'movie', title, text, action, href }) {
    return `<div class="flex flex-col items-center justify-center text-center py-16 px-6 rounded-2xl bg-surface-container-low">
      <div class="w-16 h-16 rounded-full bg-surface-container-high flex items-center justify-center mb-4 shadow-[0_0_28px_rgba(148,125,255,0.18)]"><span class="material-symbols-outlined text-[32px] text-primary">${icon}</span></div>
      <h3 class="font-headline-md text-headline-md text-on-surface mb-1">${CA.esc(title)}</h3>
      <p class="font-body-md text-body-md text-on-surface-variant max-w-md mb-6">${CA.esc(text)}</p>
      ${action ? `<a href="${href}" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm hover:brightness-110 shadow-md"><span class="material-symbols-outlined text-[20px]">add</span>${CA.esc(action)}</a>` : ''}
    </div>`;
  };

  CA.pageHeader = function ({ eyebrow, eyebrowIcon = 'bolt', title, text, right = '' }) {
    return `<div class="relative flex flex-wrap items-end justify-between gap-4 mb-space-lg">
      <div class="flex flex-col gap-space-xs min-w-0">
        ${eyebrow ? `<div class="flex items-center gap-space-xs text-primary font-label-md text-label-md tracking-wider uppercase"><span class="material-symbols-outlined text-[18px]">${eyebrowIcon}</span><span>${CA.esc(eyebrow)}</span></div>` : ''}
        <h1 class="font-display-lg text-display-lg text-on-surface tracking-tight">${CA.esc(title)}</h1>
        ${text ? `<p class="font-body-lg text-body-lg text-on-surface-variant max-w-3xl">${CA.esc(text)}</p>` : ''}
      </div>
      ${right ? `<div class="flex items-center gap-2 flex-shrink-0">${right}</div>` : ''}
    </div>`;
  };

  // ------------------------------------------------------------ rotas e casca
  const views = {};
  CA.view = (name, def) => { views[name] = def; };
  CA.go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  let leaveFns = [];
  let renderToken = 0;
  CA.auth = null;

  // Menu em grupos, no estilo do painel de mídia do CapCut / Estúdio do Fluxo.
  const MENU = [
    { group: 'Criar' },
    { key: 'inicio', icon: 'home', label: 'Início', href: '#/inicio' },
    { key: 'novo', icon: 'auto_videocam', label: 'Novo vídeo', href: '#/novo' },
    { key: 'lote', icon: 'layers', label: 'Vídeos em lote', href: '#/lote' },
    { key: 'frases', icon: 'format_quote', label: 'Frases em lote', href: '#/frases' },
    { group: 'CapCut' },
    { key: 'capcut', icon: 'content_cut', label: 'Plugin CapCut', href: '#/capcut' },
    { group: 'Estilo' },
    { key: 'legenda', icon: 'subtitles', label: 'Legendas', href: '#/legenda' },
    { key: 'musicas', icon: 'music_note', label: 'Músicas', href: '#/musicas' },
    { key: 'marca', icon: 'verified', label: 'Minha marca', href: '#/marca' },
    { key: 'predefinicoes', icon: 'tune', label: 'Predefinições', href: '#/predefinicoes' },
    { group: 'Arquivo' },
    { key: 'historico', icon: 'history', label: 'Histórico', href: '#/historico' },
    { key: 'configuracoes', icon: 'settings', label: 'Configurações', href: '#/configuracoes' },
  ];

  function avatarHTML(size = 'w-10 h-10') {
    const a = CA.auth || {};
    if (a.avatar) return `<img alt="" class="${size} rounded-full object-cover flex-shrink-0 ring-1 ring-outline-variant" src="/api/settings/avatar?t=${CA.avatarVersion || 0}">`;
    const ini = (a.name || a.email || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    return `<div class="${size} rounded-full flex-shrink-0 ca-gradient flex items-center justify-center text-white font-title-sm text-title-sm">${CA.esc(ini)}</div>`;
  }
  CA.avatarHTML = avatarHTML;

  function userCardHTML() {
    const a = CA.auth || {};
    return `${avatarHTML()}<div class="flex flex-col min-w-0"><span class="font-title-sm text-title-sm text-on-surface truncate">${CA.esc(a.name || 'Minha conta')}</span><span class="font-label-xs text-label-xs text-tertiary truncate font-medium">${CA.esc(a.email || '')}</span></div>`;
  }

  function shellHTML(active) {
    // Layout estilo CapCut: barra de título fina + faixa de ferramentas com ícone e nome embaixo.
    const tabs = MENU.filter((m) => !m.group).map((m, i, arr) => {
      const on = m.key === active;
      const sep = i > 0 && MENU[MENU.indexOf(m) - 1].group ? '<span class="self-stretch my-2 w-px bg-surface-container-highest mx-1"></span>' : '';
      return `${sep}<a href="${m.href}" ${on ? 'aria-current="page"' : ''} title="${m.label}" class="relative flex flex-col items-center justify-center gap-[3px] min-w-[74px] px-2 h-full text-[11px] transition-colors ${on
        ? 'text-white font-semibold after:absolute after:left-3 after:right-3 after:bottom-0 after:h-[2px] after:bg-[#8874e4]'
        : 'text-on-surface-variant hover:text-white hover:bg-surface-container'}"><span class="material-symbols-outlined text-[22px] ${on ? 'text-[#ffd54a]' : ''}">${m.icon}</span><span class="whitespace-nowrap">${m.label}</span></a>`;
    }).join('');
    return `
    <div class="flex flex-col min-h-screen">
      <header class="fixed top-0 left-0 right-0 z-50 bg-surface-container-lowest">
        <div class="h-11 flex items-center justify-between px-space-md border-b border-surface-container-highest">
          <a href="#/inicio" class="flex items-center gap-2">
            <img src="/static/img/logo-64.png" alt="" class="w-6 h-6 rounded">
            <span class="text-[14px] font-bold text-white tracking-tight">Vid Lote</span>
            <span class="text-[11px] text-on-surface-variant hidden md:inline">· Estúdio de edição</span>
          </a>
          <div class="flex items-center gap-space-md min-w-0">
            <span class="text-[12px] text-white font-semibold truncate">${CA.esc((MENU.find((m) => m.key === active) || {}).label || 'Vid Lote')}</span>
            <div id="ca-engine" class="flex items-center gap-space-sm"></div>
          </div>
          <div class="flex items-center gap-space-sm">
            <a id="ca-user" href="#/configuracoes" class="hidden lg:flex items-center gap-2 min-w-0 max-w-[220px] [&_img]:w-7 [&_img]:h-7 [&>div:first-child]:w-7 [&>div:first-child]:h-7 [&>div:first-child]:text-[12px]">${userCardHTML()}</a>
            <a id="ca-head-avatar" href="#/configuracoes" title="Configurações" class="lg:hidden">${avatarHTML('w-7 h-7')}</a>
            <button id="ca-logout" title="Sair" class="text-on-surface-variant hover:text-white p-1 rounded flex items-center"><span class="material-symbols-outlined text-[18px]">logout</span></button>
            <a href="#/novo" class="flex items-center gap-1 bg-[#8874e4] hover:brightness-110 text-white text-[12px] font-bold px-3 py-[6px] rounded"><span class="material-symbols-outlined text-[17px]">add</span>Novo vídeo</a>
          </div>
        </div>
        <nav class="h-16 flex items-stretch px-space-sm bg-surface-container-low border-b border-surface-container-highest overflow-x-auto">${tabs}</nav>
      </header>
      <main id="view" class="relative pt-[108px] bg-surface min-h-screen w-full"></main>
    </div>`;
  }

  let engineTimer = null;
  async function refreshEngine() {
    const box = CA.$('#ca-engine');
    if (!box) return;
    try {
      const s = await CA.api('/api/system');
      const busy = s.processing || s.queued;
      const pill = busy
        ? `<a href="${s.processing ? `#/processando/${s.processing}` : '#/historico'}" class="flex items-center gap-2 font-label-md text-label-md text-primary bg-primary-container/15 px-space-sm py-space-xs rounded-full font-medium hover:bg-primary-container/25"><span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>Editando ${s.processing ? '1 vídeo' : ''}${s.queued ? `${s.processing ? ' · ' : ''}${s.queued} na fila` : ''}</a>`
        : `<span class="flex items-center gap-2 font-label-md text-label-md text-on-surface-variant bg-surface-container-low px-space-sm py-space-xs rounded-full font-medium"><span class="w-2 h-2 rounded-full bg-[#52c58e]"></span>Motor pronto</span>`;
      box.innerHTML = pill;
    } catch (_) {
      box.innerHTML = `<span class="flex items-center gap-2 font-label-md text-label-md text-[#2a2000] bg-[#ffd54a] px-space-sm py-space-xs rounded-full font-semibold"><span class="w-2 h-2 rounded-full bg-[#2a2000]"></span>App desconectado</span>`;
    }
  }

  async function ensureAuth() {
    try { CA.auth = await CA.api('/api/auth/state'); } catch (_) { CA.auth = { configured: false, logged_in: false }; }
    return CA.auth;
  }
  /** Recarrega nome/e-mail/foto do usuário e atualiza só o cartão do menu e o avatar do topo. */
  CA.refreshAuth = async () => {
    await ensureAuth();
    const card = CA.$('#ca-user');
    if (card) card.innerHTML = userCardHTML();
    const head = CA.$('#ca-head-avatar');
    if (head) head.innerHTML = avatarHTML('w-8 h-8');
  };

  let shellActive = null;
  CA.renderShell = function (force) {
    const app = CA.$('#app');
    const current = render.currentMenu;
    if (!force && shellActive === current && CA.$('#view')) return;
    shellActive = current;
    app.innerHTML = shellHTML(current);
    CA.$('#ca-logout').addEventListener('click', async () => {
      await CA.api('/api/auth/logout', { method: 'POST' }).catch(() => {});
      CA.auth = null;
      CA.go('#/entrar');
    });
    refreshEngine();
  };

  function parseHash() {
    const raw = (location.hash || '#/inicio').replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const parts = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
    const query = Object.fromEntries(new URLSearchParams(queryPart || ''));
    return { name: parts[0] || 'inicio', params: parts.slice(1), query };
  }

  async function render() {
    const token = ++renderToken;
    leaveFns.forEach((f) => { try { f(); } catch (_) { /* nada */ } });
    leaveFns = [];
    CA.$('#modal-root').innerHTML = '';
    const { name, params, query } = parseHash();
    const def = views[name] || views.inicio;
    if (!CA.auth || !CA.auth.logged_in) await ensureAuth();
    if (token !== renderToken) return;
    if (!CA.auth.logged_in && name !== 'entrar') { location.hash = '#/entrar'; return; }
    if (CA.auth.logged_in && name === 'entrar') { location.hash = '#/inicio'; return; }

    let main;
    if (def.bare) {
      shellActive = null;
      CA.$('#app').innerHTML = '<main id="view" class="min-h-screen"></main>';
      main = CA.$('#view');
    } else {
      render.currentMenu = def.menu || name;
      CA.renderShell();
      // elemento novo a cada tela: eventos postos no <main> pela tela anterior não se acumulam
      const old = CA.$('#view');
      main = document.createElement('main');
      main.id = 'view';
      main.className = 'relative pt-[108px] bg-surface min-h-screen w-full';
      old.replaceWith(main);
    }
    window.scrollTo(0, 0);
    const ctx = {
      params, query, main,
      onLeave(fn) { leaveFns.push(fn); },
      /** true se o usuário já saiu desta tela (use antes de mexer no DOM depois de um await) */
      get gone() { return token !== renderToken; },
      /** repete fn a cada ms enquanto a tela estiver aberta */
      every(fn, ms) { const id = setInterval(() => { if (token === renderToken) fn(); }, ms); leaveFns.push(() => clearInterval(id)); },
    };
    try {
      await def.render(ctx);
    } catch (e) {
      if (token !== renderToken || e.status === 401) return;
      console.error(e);
      main.innerHTML = `<div class="px-space-lg py-space-xl">${CA.emptyState({ icon: 'error', title: 'Não foi possível abrir esta tela', text: e.message || String(e), action: 'Voltar ao início', href: '#/novo' })}</div>`;
    }
  }

  CA.start = function () {
    window.addEventListener('hashchange', render);
    clearInterval(engineTimer);
    engineTimer = setInterval(refreshEngine, 4000);
    render();
  };
})();
