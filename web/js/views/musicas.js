/* Tela Biblioteca de músicas: músicas do usuário para usar de fundo nos vídeos. */
(function () {
  const AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];
  const MOOD = {
    animada: { label: 'Animada', icon: 'local_fire_department', cls: 'bg-secondary-container/30 text-secondary' },
    calma: { label: 'Calma', icon: 'spa', cls: 'bg-primary-container/20 text-primary' },
    'épica': { label: 'Épica', icon: 'bolt', cls: 'bg-tertiary/15 text-tertiary' },
    outra: { label: 'Outra', icon: 'music_note', cls: 'bg-surface-container-highest text-on-surface-variant' },
  };
  const moodInfo = (m) => MOOD[m] || { label: String(m || '').replace(/^./, (c) => c.toUpperCase()), icon: 'music_note', cls: MOOD.outra.cls };
  const volHint = (v) => (v <= 10 ? 'Bem baixinha, quase só ambiente.'
    : v <= 25 ? 'Fundo ideal: dá para ouvir sem atrapalhar a voz.'
      : v <= 40 ? 'Mais presente, boa para vídeos com pouca fala.'
        : 'Alta: pode competir com a voz.');
  const inputCls = 'w-full bg-surface-container-highest rounded-lg px-3 py-2 text-on-surface border-none focus:ring-2 focus:ring-primary-container outline-none';

  function musicModal({ title, name, mood, moods, pasta = '', pastas = [], ok }) {
    return new Promise((resolve) => {
      CA.modal(`
        <h3 class="font-headline-md text-headline-md text-on-surface mb-4">${CA.esc(title)}</h3>
        <label class="block font-label-md text-label-md text-on-surface-variant mb-1">Nome</label>
        <input id="mm-name" class="${inputCls} mb-4" value="${CA.esc(name)}" maxlength="120">
        <label class="block font-label-md text-label-md text-on-surface-variant mb-1">Pasta</label>
        <input id="mm-pasta" list="mm-pastas" class="${inputCls} mb-4" value="${CA.esc(pasta)}" maxlength="120" placeholder="Ex: Calmas, Motivacionais (vazio = sem pasta)">
        <datalist id="mm-pastas">${pastas.map((p) => `<option value="${CA.esc(p)}">`).join('')}</datalist>
        <label class="block font-label-md text-label-md text-on-surface-variant mb-1">Clima</label>
        <div class="grid grid-cols-2 gap-2 mb-6">
          ${moods.map((m) => { const i = moodInfo(m); return `<label class="cursor-pointer"><input type="radio" name="mm-mood" value="${CA.esc(m)}" class="peer sr-only" ${m === mood ? 'checked' : ''}><div class="px-3 py-2 rounded-lg bg-surface-container-highest peer-checked:bg-primary-container peer-checked:text-on-primary-container text-on-surface-variant flex items-center gap-2 font-label-md text-label-md transition-colors"><span class="material-symbols-outlined text-[18px]">${i.icon}</span>${CA.esc(i.label)}</div></label>`; }).join('')}
        </div>
        <div class="flex justify-end gap-2">
          <button data-r="0" class="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-title-sm text-title-sm">Cancelar</button>
          <button data-r="1" class="px-4 py-2 rounded-lg ca-gradient text-white font-title-sm text-title-sm hover:brightness-110">${CA.esc(ok)}</button>
        </div>`, {
        onMount(box, close) {
          const inp = CA.$('#mm-name', box);
          inp.focus(); inp.select();
          const done = (yes) => {
            const v = { name: inp.value.trim(), pasta: CA.$('#mm-pasta', box).value.trim(), mood: (CA.$('input[name=mm-mood]:checked', box) || {}).value || 'outra' };
            close();
            resolve(yes ? v : null);
          };
          inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); });
          CA.$$('button[data-r]', box).forEach((b) => b.addEventListener('click', () => done(b.dataset.r === '1')));
        },
      });
    });
  }

  CA.view('musicas', {
    menu: 'musicas',
    async render(ctx) {
      let data = await CA.api('/api/music');
      if (ctx.gone) return;
      let items = data.items || [];
      const moods = data.moods || Object.keys(MOOD);
      let filter = 'all', search = '', pastaFilter = 'all';
      const NO_PASTA = 'Sem pasta';
      const pastaOf = (i) => (i.pasta ? String(i.pasta) : NO_PASTA);
      const pastaNames = () => Array.from(new Set(items.map(pastaOf))).sort((a, b) => (a === NO_PASTA) - (b === NO_PASTA) || a.localeCompare(b, 'pt-BR'));
      const audio = new Audio();
      audio.preload = 'none';
      let cur = null;
      ctx.onLeave(() => { audio.pause(); audio.removeAttribute('src'); audio.load(); });

      const vol0 = Math.min(60, Math.max(0, Math.round((Number(data.volume) || 0) * 100)));

      ctx.main.innerHTML = `
      <div id="mu-root" class="relative px-space-lg py-space-md pb-16">
        <div class="absolute -top-32 right-12 w-96 h-96 rounded-full bg-primary-container/10 blur-3xl pointer-events-none"></div>
        <div class="absolute top-64 left-1/3 w-80 h-80 rounded-full bg-secondary-container/10 blur-3xl pointer-events-none"></div>

        <section class="relative z-10 grid grid-cols-1 xl:grid-cols-12 gap-space-md items-stretch mb-space-lg">
          <div class="xl:col-span-7 bg-surface-container rounded-xl p-space-lg flex flex-col justify-between shadow-[0_4px_20px_rgba(0,0,0,0.35)] relative overflow-hidden">
            <div class="flex flex-col gap-space-xs">
              <div class="flex items-center gap-space-xs">
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded font-label-xs text-label-xs bg-primary-container/20 text-primary uppercase"><span class="material-symbols-outlined text-[14px]">graphic_eq</span>Suas músicas</span>
                <span id="mu-count" class="font-label-xs text-label-xs text-on-surface-variant"></span>
              </div>
              <h1 class="font-display-lg text-display-lg text-on-surface tracking-tight mt-1">Biblioteca de músicas</h1>
              <p class="font-body-md text-body-md text-on-surface-variant max-w-xl">Músicas de fundo para seus vídeos. Use só faixas livres de direitos autorais. Na edição, a música abaixa sozinha quando alguém está falando.</p>
            </div>
            <div class="mt-space-lg flex flex-wrap items-center gap-space-md bg-surface-container-low/70 -mx-space-lg -mb-space-lg px-space-lg py-space-md">
              <label class="cursor-pointer inline-flex items-center gap-space-xs px-space-md py-2.5 rounded-xl font-title-sm text-title-sm text-on-surface bg-surface-container-high hover:bg-surface-container-highest transition-all shadow-md group">
                <span class="material-symbols-outlined text-[18px] text-primary group-hover:-translate-y-0.5 transition-transform">cloud_upload</span>
                <span>Enviar minha música</span>
                <input id="mu-file" type="file" class="hidden" accept="${AUDIO_EXT.join(',')},audio/*">
              </label>
              <div class="flex items-center gap-1.5 text-on-surface-variant font-label-md text-label-md"><span class="material-symbols-outlined text-[16px] text-outline">verified</span>MP3, WAV, M4A, AAC, OGG ou FLAC, até 300 MB</div>
              <div class="w-full flex flex-col sm:flex-row sm:items-center gap-space-sm">
                <input id="mu-folder" type="text" aria-label="Caminho da pasta do PC" placeholder="Cole o caminho da pasta, ex: D:\Musicas\Trilhas" class="flex-1 min-w-0 bg-surface-container-lowest rounded-xl px-3 py-2.5 text-on-surface border-none focus:ring-2 focus:ring-primary-container outline-none placeholder:text-outline font-body-md text-body-md">
                <button type="button" id="mu-import" class="inline-flex items-center justify-center gap-space-xs px-space-md py-2.5 rounded-xl font-title-sm text-title-sm text-white bg-surface-container-high hover:bg-surface-container-highest transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"><span class="material-symbols-outlined text-[18px] text-primary">folder_open</span><span>Importar pasta do PC</span></button>
              </div>
              <p id="mu-import-msg" class="w-full font-label-md text-label-md text-on-surface-variant hidden"></p>
            </div>
          </div>

          <div class="xl:col-span-5 bg-surface-container rounded-xl p-space-lg flex flex-col justify-between shadow-[0_4px_20px_rgba(0,0,0,0.35)]">
            <div class="flex items-start justify-between gap-space-sm">
              <div class="flex items-center gap-space-sm">
                <div class="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center text-primary shadow-[0_0_15px_rgba(148,125,255,0.25)]"><span class="material-symbols-outlined text-[22px]">tune</span></div>
                <div class="flex flex-col">
                  <span class="font-headline-md text-headline-md text-on-surface">Mixagem automática</span>
                  <span class="font-label-md text-label-md text-on-surface-variant">A música abaixa sozinha quando alguém fala</span>
                </div>
              </div>
              <span class="material-symbols-outlined text-primary text-[20px]">auto_awesome</span>
            </div>
            <div class="my-space-md flex flex-col gap-space-xs">
              <div class="flex items-center justify-between">
                <span class="font-label-md text-label-md text-on-surface-variant">Volume da música em relação à voz</span>
                <span id="mu-vol-val" class="font-title-sm text-title-sm text-primary"></span>
              </div>
              <div class="py-2"><input id="mu-vol" type="range" min="0" max="60" step="1" value="${vol0}" class="ca-range"></div>
              <div class="p-space-sm rounded-lg bg-surface-container-low flex items-center gap-space-xs text-on-surface-variant">
                <span class="material-symbols-outlined text-[16px] text-tertiary">volume_down</span>
                <p id="mu-vol-hint" class="font-label-md text-label-md"></p>
              </div>
            </div>
            <div class="flex items-center justify-between font-label-md text-label-md text-on-surface-variant">
              <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-tertiary"></span>Vale para todos os vídeos com música</span>
              <span id="mu-vol-status"></span>
            </div>
          </div>
        </section>

        <section class="relative z-10 flex flex-col gap-space-sm mb-space-md">
          <div class="w-full bg-surface-container rounded-xl p-space-sm flex items-center gap-space-md shadow-md">
            <div class="relative flex-1 flex items-center">
              <span class="material-symbols-outlined absolute left-3 text-[20px] text-outline pointer-events-none">search</span>
              <input id="mu-search" type="text" placeholder="Buscar pelo nome da música" class="border-none w-full pl-10 pr-space-md py-2.5 rounded-lg bg-surface-container-low text-on-surface placeholder:text-outline font-body-md text-body-md outline-none focus:ring-1 focus:ring-primary transition-all">
            </div>
          </div>
          <div id="mu-moods" class="flex items-center gap-2 overflow-x-auto pb-1 whitespace-nowrap"></div>
          <div id="mu-pastas" class="flex items-center gap-2 overflow-x-auto pb-1 whitespace-nowrap"></div>
        </section>

        <div id="mu-uploading" class="relative z-10"></div>
        <section id="mu-list" class="relative z-10 flex flex-col gap-space-xs"></section>
        <div id="mu-spacer" class="h-0"></div>

        <aside id="mu-player" class="hidden fixed bottom-0 left-0 right-0 bg-surface-container-low/95 backdrop-blur-xl px-space-lg py-space-sm z-40 shadow-[0_-4px_24px_rgba(0,0,0,0.65)] flex flex-col md:flex-row items-center justify-between gap-space-md">
          <div class="flex items-center gap-space-md min-w-[220px] max-w-[320px]">
            <div class="w-12 h-12 rounded-lg ca-gradient flex items-center justify-center shrink-0 shadow-md"><span class="material-symbols-outlined icon-fill text-white text-[22px]">music_note</span></div>
            <div class="flex flex-col min-w-0">
              <span id="pl-name" class="font-title-sm text-title-sm text-on-surface truncate"></span>
              <span id="pl-sub" class="font-body-sm text-body-sm text-on-surface-variant truncate"></span>
            </div>
          </div>
          <div class="flex flex-col items-center gap-1 w-full max-w-xl">
            <div class="flex items-center gap-space-md">
              <button type="button" id="pl-back" title="Voltar 5 segundos" class="text-on-surface-variant hover:text-on-surface flex"><span class="material-symbols-outlined text-[20px]">replay_5</span></button>
              <button type="button" id="pl-toggle" title="Tocar ou pausar" class="w-9 h-9 rounded-full ca-gradient text-white flex items-center justify-center shadow-[0_0_14px_rgba(148,125,255,0.4)] hover:scale-105 transition-transform"><span class="material-symbols-outlined icon-fill text-[20px]">play_arrow</span></button>
              <button type="button" id="pl-fwd" title="Avançar 5 segundos" class="text-on-surface-variant hover:text-on-surface flex"><span class="material-symbols-outlined text-[20px]">forward_5</span></button>
            </div>
            <div class="w-full flex items-center gap-space-sm">
              <span id="pl-t" class="font-label-xs text-label-xs text-on-surface-variant w-10 text-right">0:00</span>
              <div id="pl-bar" class="relative flex-1 h-1.5 bg-surface-container-highest rounded-full overflow-hidden cursor-pointer"><div id="pl-fill" class="absolute left-0 top-0 bottom-0 w-0 ca-gradient rounded-full"></div></div>
              <span id="pl-d" class="font-label-xs text-label-xs text-on-surface-variant w-10">0:00</span>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0" title="Volume desta prévia (não muda o vídeo)">
            <span class="material-symbols-outlined text-outline text-[20px]">volume_up</span>
            <input id="pl-vol" type="range" min="0" max="100" value="80" class="ca-range w-24">
          </div>
        </aside>
      </div>`;

      const root = CA.$('#mu-root', ctx.main);
      const $ = (s) => CA.$(s, root);
      const $$ = (s) => CA.$$(s, root);
      audio.volume = 0.8;

      // ------------------------------------------------ volume da música (configuração)
      const volEl = $('#mu-vol');
      const paintVol = () => { const v = Number(volEl.value); $('#mu-vol-val').textContent = `${v}%`; $('#mu-vol-hint').innerHTML = `<span class="text-on-surface font-medium">${v}%</span> ${volHint(v)}`; };
      paintVol();
      volEl.addEventListener('input', paintVol);
      volEl.addEventListener('change', async () => {
        const st = $('#mu-vol-status');
        st.innerHTML = '<span class="flex items-center gap-1"><span class="material-symbols-outlined ca-spin text-[16px]">progress_activity</span>Salvando</span>';
        volEl.disabled = true;
        try {
          await CA.api('/api/settings', { method: 'PUT', body: { music_volume: Number(volEl.value) / 100 } });
          if (ctx.gone) return;
          st.innerHTML = '<span class="flex items-center gap-1 text-tertiary"><span class="material-symbols-outlined text-[16px]">check</span>Salvo</span>';
        } catch (e) {
          CA.toast(e.message, 'error');
          if (!ctx.gone) st.textContent = '';
        } finally {
          if (!ctx.gone) volEl.disabled = false;
        }
      });

      // ------------------------------------------------ lista
      function moodPills() {
        const count = (m) => items.filter((i) => i.mood === m).length;
        const pill = (key, label, icon, n) => {
          const on = filter === key;
          return `<button type="button" data-filter="${CA.esc(key)}" class="px-3.5 py-1.5 rounded-full font-label-md text-label-md transition-all flex items-center gap-1 ${on ? 'bg-primary-container text-on-primary-container shadow-[0_0_16px_rgba(124,92,255,0.3)]' : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'}">${icon ? `<span class="material-symbols-outlined text-[16px]">${icon}</span>` : ''}${CA.esc(label)} (${n})</button>`;
        };
        $('#mu-moods').innerHTML = pill('all', 'Todas', '', items.length) + moods.map((m) => { const i = moodInfo(m); return pill(m, i.label, i.icon, count(m)); }).join('');
        const pbox = $('#mu-pastas');
        const names = pastaNames();
        pbox.innerHTML = names.length > 1 || (names.length === 1 && names[0] !== NO_PASTA)
          ? `<span class="font-label-md text-label-md text-on-surface-variant shrink-0">Pasta:</span>` + ['all', ...names].map((k) => {
            const on = pastaFilter === k;
            const n = k === 'all' ? items.length : items.filter((i) => pastaOf(i) === k).length;
            return `<button type="button" data-pasta="${CA.esc(k)}" class="px-3.5 py-1.5 rounded-full font-label-md text-label-md transition-all flex items-center gap-1 ${on ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'}"><span class="material-symbols-outlined text-[16px]">${k === 'all' ? 'folder_copy' : 'folder'}</span>${CA.esc(k === 'all' ? 'Todas' : k)} (${n})</button>`;
          }).join('')
          : '';
        $('#mu-count').textContent = `• ${items.length} ${items.length === 1 ? 'faixa' : 'faixas'}`;
      }

      function wave(it) {
        const peaks = (it.peaks && it.peaks.length) ? it.peaks : new Array(48).fill(0.15);
        return peaks.map((p) => `<div class="flex-1 rounded-full bg-outline-variant" style="height:${Math.max(10, Math.round(Number(p) * 100))}%"></div>`).join('');
      }

      function rowHTML(it) {
        const mi = moodInfo(it.mood);
        return `<div data-row="${CA.esc(it.id)}" class="grid grid-cols-1 lg:grid-cols-12 items-center gap-space-sm p-space-sm md:p-space-md rounded-xl bg-surface-container hover:bg-surface-container-high transition-all shadow-sm">
          <div class="lg:col-span-5 flex items-center gap-space-md min-w-0">
            <button type="button" data-play="${CA.esc(it.id)}" title="Ouvir" class="w-11 h-11 rounded-full bg-surface-container-highest hover:bg-primary-container hover:text-on-primary-container text-on-surface flex items-center justify-center shrink-0 transition-colors"><span class="material-symbols-outlined icon-fill text-[24px]">play_arrow</span></button>
            <div class="w-12 h-12 rounded-lg bg-surface-container-lowest flex items-center justify-center shrink-0 shadow-md"><span class="material-symbols-outlined text-[22px] text-primary">music_note</span></div>
            <div class="flex flex-col min-w-0">
              <div class="flex items-center gap-2 min-w-0"><span class="font-title-sm text-title-sm text-on-surface truncate">${CA.esc(it.name)}</span><span data-live class="hidden w-2 h-2 rounded-full bg-tertiary animate-pulse shrink-0" title="Tocando agora"></span></div>
              <span class="font-body-sm text-body-sm text-on-surface-variant truncate">${it.pasta ? `${CA.esc(it.pasta)} • ` : ''}Enviada ${CA.esc(CA.fmt.ago(it.created))}</span>
            </div>
          </div>
          <div class="lg:col-span-2 flex items-center">
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-label-xs text-label-xs ${mi.cls}"><span class="material-symbols-outlined text-[14px]">${mi.icon}</span>${CA.esc(mi.label)}</span>
          </div>
          <div class="lg:col-span-3 flex items-center">
            <div data-wave="${CA.esc(it.id)}" title="Clique para tocar deste ponto" class="w-full flex items-center gap-[2px] h-8 px-2 bg-surface-container-lowest/80 rounded-lg overflow-hidden cursor-pointer">${wave(it)}</div>
          </div>
          <div class="lg:col-span-1 font-label-md text-label-md text-on-surface-variant lg:text-center">${CA.fmt.dur(it.duration)}</div>
          <div class="lg:col-span-1 flex items-center justify-end gap-1">
            <button type="button" data-edit="${CA.esc(it.id)}" title="Editar nome, pasta e clima" class="p-2 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest transition-colors flex"><span class="material-symbols-outlined text-[20px]">edit</span></button>
            <button type="button" data-del="${CA.esc(it.id)}" title="Excluir" class="p-2 rounded-lg text-on-surface-variant hover:text-error hover:bg-surface-container-highest transition-colors flex"><span class="material-symbols-outlined text-[20px]">delete</span></button>
          </div>
        </div>`;
      }

      function renderList() {
        moodPills();
        const list = $('#mu-list');
        if (!items.length) {
          list.innerHTML = CA.emptyState({ icon: 'library_music', title: 'Sua biblioteca está vazia', text: 'Adicione aqui as suas músicas, de preferência livres de direitos autorais. Depois é só ligar "Música de fundo" na edição: ela abaixa sozinha quando alguém fala.' });
          return;
        }
        const q = search.trim().toLowerCase();
        const shown = items.filter((i) => (filter === 'all' || i.mood === filter) && (pastaFilter === 'all' || pastaOf(i) === pastaFilter) && (!q || String(i.name).toLowerCase().includes(q)));
        const grouped = pastaFilter === 'all' && pastaNames().length > 1;
        const body = !shown.length ? '' : (grouped
          ? pastaNames().map((pn) => { const g = shown.filter((i) => pastaOf(i) === pn); return g.length ? `<div class="flex items-center gap-2 mt-space-sm px-space-md font-title-sm text-title-sm text-on-surface"><span class="material-symbols-outlined text-[18px] text-primary">folder</span>${CA.esc(pn)}<span class="font-label-md text-label-md text-on-surface-variant">(${g.length})</span></div>` + g.map(rowHTML).join('') : ''; }).join('')
          : shown.map(rowHTML).join(''));
        list.innerHTML = `<div class="hidden lg:grid grid-cols-12 px-space-md py-1.5 font-label-xs text-label-xs text-outline uppercase tracking-wider">
            <div class="col-span-5">Faixa</div><div class="col-span-2">Clima</div><div class="col-span-3">Forma de onda</div><div class="col-span-1 text-center">Duração</div><div class="col-span-1 text-right">Ações</div>
          </div>` + (shown.length ? body : `<div class="py-10 text-center font-body-md text-body-md text-on-surface-variant">Nada encontrado com esse filtro.</div>`);
        paintPlaying();
      }

      // ------------------------------------------------ player
      function paintPlaying() {
        const playing = cur && !audio.paused;
        $$('[data-row]').forEach((r) => {
          const on = r.dataset.row === cur;
          r.classList.toggle('bg-surface-container-high', on);
          r.classList.toggle('shadow-[0_0_20px_rgba(124,92,255,0.18)]', on);
          r.classList.toggle('bg-surface-container', !on);
          const live = CA.$('[data-live]', r);
          if (live) live.classList.toggle('hidden', !(on && playing));
          const b = CA.$('[data-play]', r);
          const isOn = on && playing;
          b.className = `w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all ${isOn ? 'ca-gradient text-white shadow-lg hover:scale-105' : 'bg-surface-container-highest hover:bg-primary-container hover:text-on-primary-container text-on-surface'}`;
          b.firstElementChild.textContent = isOn ? 'pause' : 'play_arrow';
          b.title = isOn ? 'Pausar' : 'Ouvir';
        });
        const player = $('#mu-player');
        const it = items.find((i) => i.id === cur);
        player.classList.toggle('hidden', !it);
        $('#mu-spacer').className = it ? 'h-28' : 'h-0';
        if (it) {
          $('#pl-name').textContent = it.name;
          $('#pl-sub').textContent = `${moodInfo(it.mood).label} • ${playing ? 'Tocando' : 'Pausada'}`;
          $('#pl-toggle').firstElementChild.textContent = playing ? 'pause' : 'play_arrow';
        }
        paintProgress();
      }

      function paintProgress() {
        const d = audio.duration || (items.find((i) => i.id === cur) || {}).duration || 0;
        const t = audio.currentTime || 0;
        const frac = d ? Math.min(1, t / d) : 0;
        $('#pl-fill').style.width = `${frac * 100}%`;
        $('#pl-t').textContent = CA.fmt.dur(t);
        $('#pl-d').textContent = CA.fmt.dur(d);
        $$('[data-wave]').forEach((w) => {
          const bars = w.children;
          const n = w.dataset.wave === cur ? Math.floor(frac * bars.length) : 0;
          for (let i = 0; i < bars.length; i++) bars[i].style.background = i < n ? '#cabeff' : '';
        });
      }

      function play(id, frac) {
        if (cur !== id) {
          cur = id;
          audio.src = `/api/music/${encodeURIComponent(id)}/audio`;
          if (frac) audio.addEventListener('loadedmetadata', () => { audio.currentTime = frac * audio.duration; }, { once: true });
        } else if (frac != null && audio.duration) {
          audio.currentTime = frac * audio.duration;
        }
        audio.play().catch((e) => { if (!ctx.gone && e.name !== 'AbortError') CA.toast('Não foi possível tocar essa música.', 'error'); });
        paintPlaying();
      }
      function toggle(id) {
        if (cur === id && !audio.paused) audio.pause();
        else play(id);
      }

      audio.addEventListener('play', () => { if (!ctx.gone) paintPlaying(); });
      audio.addEventListener('pause', () => { if (!ctx.gone) paintPlaying(); });
      audio.addEventListener('ended', () => { if (!ctx.gone) paintPlaying(); });
      audio.addEventListener('timeupdate', () => { if (!ctx.gone) paintProgress(); });
      audio.addEventListener('loadedmetadata', () => { if (!ctx.gone) paintProgress(); });

      $('#pl-toggle').addEventListener('click', () => { if (cur) toggle(cur); });
      $('#pl-back').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 5); });
      $('#pl-fwd').addEventListener('click', () => { if (audio.duration) audio.currentTime = Math.min(audio.duration, audio.currentTime + 5); });
      $('#pl-bar').addEventListener('click', (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (cur && audio.duration) audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
      });
      $('#pl-vol').addEventListener('input', (e) => { audio.volume = Number(e.target.value) / 100; });

      // ------------------------------------------------ ações
      async function reload() {
        const d = await CA.api('/api/music');
        if (ctx.gone) return;
        items = d.items || [];
        renderList();
      }

      root.addEventListener('click', async (e) => {
        const f = e.target.closest('[data-filter]');
        if (f) { filter = f.dataset.filter; renderList(); return; }
        const pf = e.target.closest('[data-pasta]');
        if (pf) { pastaFilter = pf.dataset.pasta; renderList(); return; }
        const p = e.target.closest('[data-play]');
        if (p) { toggle(p.dataset.play); return; }
        const w = e.target.closest('[data-wave]');
        if (w) { const r = w.getBoundingClientRect(); play(w.dataset.wave, Math.min(0.99, Math.max(0, (e.clientX - r.left) / r.width))); return; }
        const ed = e.target.closest('[data-edit]');
        if (ed) {
          const it = items.find((i) => i.id === ed.dataset.edit);
          if (!it) return;
          const v = await musicModal({ title: 'Editar música', name: it.name, mood: it.mood, pasta: it.pasta || '', pastas: pastaNames().filter((n) => n !== NO_PASTA), moods, ok: 'Salvar' });
          if (!v || ctx.gone) return;
          try {
            await CA.api(`/api/music/${encodeURIComponent(it.id)}`, { method: 'PATCH', body: { name: v.name || it.name, mood: v.mood, pasta: v.pasta } });
            CA.toast('Música atualizada.', 'ok');
            await reload();
          } catch (err) { CA.toast(err.message, 'error'); }
          return;
        }
        const del = e.target.closest('[data-del]');
        if (del) {
          const it = items.find((i) => i.id === del.dataset.del);
          if (!it) return;
          const yes = await CA.confirm('Excluir música?', `"${it.name}" sai da biblioteca. Vídeos já editados com ela não mudam.`, { ok: 'Excluir', danger: true });
          if (!yes || ctx.gone) return;
          del.disabled = true;
          del.innerHTML = '<span class="material-symbols-outlined ca-spin text-[20px]">progress_activity</span>';
          try {
            await CA.api(`/api/music/${encodeURIComponent(it.id)}`, { method: 'DELETE' });
            if (cur === it.id) { audio.pause(); cur = null; }
            CA.toast('Música excluída.', 'ok');
            await reload();
          } catch (err) {
            CA.toast(err.message, 'error');
            await reload().catch(() => {});
          }
        }
      });

      $('#mu-search').addEventListener('input', (e) => { search = e.target.value; renderList(); });

      $('#mu-file').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const ext = (file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
        if (!AUDIO_EXT.includes(ext)) { CA.toast('Formato não aceito. Envie MP3, WAV, M4A, AAC, OGG ou FLAC.', 'error'); return; }
        const v = await musicModal({ title: 'Enviar música', name: file.name.replace(/\.[^.]+$/, ''), mood: filter !== 'all' ? filter : 'outra', pasta: pastaFilter !== 'all' && pastaFilter !== NO_PASTA ? pastaFilter : '', pastas: pastaNames().filter((n) => n !== NO_PASTA), moods, ok: 'Enviar' });
        if (!v || ctx.gone) return;
        const box = $('#mu-uploading');
        box.innerHTML = `<div class="mb-space-sm p-space-md rounded-xl bg-surface-container flex items-center gap-space-md">
            <span class="material-symbols-outlined ca-spin text-primary">progress_activity</span>
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-2 mb-1.5"><span class="font-title-sm text-title-sm text-on-surface truncate">Enviando ${CA.esc(v.name || file.name)}</span><span id="mu-up-pct" class="font-label-md text-label-md text-primary">0%</span></div>
              <div class="h-1.5 rounded-full bg-surface-container-highest overflow-hidden"><div id="mu-up-bar" class="h-full ca-gradient w-0 transition-all"></div></div>
            </div>
          </div>`;
        const url = `/api/music?name=${encodeURIComponent(file.name)}&mood=${encodeURIComponent(v.mood)}&title=${encodeURIComponent(v.name || file.name.replace(/\.[^.]+$/, ''))}&pasta=${encodeURIComponent(v.pasta || '')}`;
        try {
          const created = await CA.upload(url, file, (p) => {
            if (ctx.gone) return;
            const pct = Math.round(p * 100);
            const a = $('#mu-up-pct'), b = $('#mu-up-bar');
            if (a) a.textContent = pct >= 100 ? 'Lendo o áudio...' : `${pct}%`;
            if (b) b.style.width = `${pct}%`;
          });
          if (ctx.gone) return;
          if (v.pasta && created && created.id && created.pasta !== v.pasta) {
            await CA.api(`/api/music/${encodeURIComponent(created.id)}`, { method: 'PATCH', body: { pasta: v.pasta } }).catch(() => {});
          }
          box.innerHTML = '';
          CA.toast('Música adicionada à biblioteca.', 'ok');
          filter = 'all';
          await reload();
        } catch (err) {
          if (!ctx.gone) box.innerHTML = '';
          CA.toast(err.message, 'error');
        }
      });

      $('#mu-import').addEventListener('click', async () => {
        const inp = $('#mu-folder'), btn = $('#mu-import'), msg = $('#mu-import-msg');
        const path = inp.value.trim().replace(/^"|"$/g, '');
        const say = (t) => { msg.textContent = t; msg.classList.toggle('hidden', !t); };
        if (!path) { say('Cole o caminho da pasta que tem as músicas.'); inp.focus(); return; }
        const old = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined ca-spin text-[18px]">progress_activity</span><span>Importando...</span>';
        say('Lendo a pasta e as subpastas. Isso pode levar alguns minutos se houver muitas músicas.');
        try {
          const r = await CA.api('/api/music/import-folder', { method: 'POST', body: { path } });
          if (ctx.gone) return;
          const n = r && r.imported != null ? r.imported : ((r && r.items) || []).length;
          say(n ? '' : 'Nenhuma música nova encontrada nessa pasta.');
          if (n) CA.toast(`${n} ${n === 1 ? 'música importada' : 'músicas importadas'}. Os originais continuam no lugar.`, 'ok');
          inp.value = '';
          filter = 'all'; pastaFilter = 'all';
          await reload();
        } catch (err) {
          if (!ctx.gone) say(err.message);
          CA.toast(err.message, 'error');
        } finally {
          if (btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
        }
      });
      $('#mu-folder').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#mu-import').click(); });

      renderList();
    },
  });
})();
