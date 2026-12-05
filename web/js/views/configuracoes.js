/* Tela Configurações: conta, exportação padrão, pasta de destino e legenda. */
(function () {
  const RES = [
    { key: '720', icon: 'sd', label: '720p', desc: 'Mais leve e mais rápido de editar' },
    { key: '1080', icon: 'hd', label: '1080p Full HD', desc: 'Recomendado para redes sociais' },
    { key: '2160', icon: '4k', label: '4K Ultra HD', desc: 'Máxima nitidez, arquivo grande e edição mais demorada' },
  ];
  const QUALITY = [
    { key: 'alta', label: 'Alta', desc: 'Melhor imagem. Arquivo maior e a edição demora um pouco mais.' },
    { key: 'media', label: 'Média', desc: 'Equilíbrio entre imagem, tamanho do arquivo e velocidade.' },
    { key: 'leve', label: 'Leve', desc: 'Arquivo menor e edição mais rápida, com um pouco menos de nitidez.' },
  ];
  const LANGS = [
    { key: 'pt', label: 'Português' },
    { key: 'en', label: 'Inglês' },
    { key: 'es', label: 'Espanhol' },
    { key: 'auto', label: 'Detectar sozinho' },
  ];
  const MODELS = [
    { key: 'tiny', label: 'Rápida', desc: 'Transcreve rápido, erra mais palavras' },
    { key: 'base', label: 'Equilibrada', desc: 'Meio termo entre velocidade e acerto' },
    { key: 'small', label: 'Precisa', desc: 'Acerta mais palavras, demora mais', tag: 'Recomendada' },
  ];
  const FIELDS = ['name', 'email', 'resolution', 'quality', 'output_dir', 'language', 'whisper_model'];
  const inputCls = 'border-none w-full bg-surface-container rounded-xl px-space-md py-2.5 font-body-md text-body-md text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-inner';
  const SPIN = '<span class="material-symbols-outlined ca-spin text-[20px]">progress_activity</span>';

  function passwordModal() {
    const fld = (id, label, ac) => `<label class="block font-label-md text-label-md text-on-surface-variant mb-1" for="${id}">${label}</label>
      <input id="${id}" type="password" autocomplete="${ac}" class="w-full bg-surface-container-highest rounded-lg px-3 py-2 text-on-surface border-none focus:ring-2 focus:ring-primary-container outline-none mb-4">`;
    CA.modal(`
      <div class="flex items-center gap-3 mb-4">
        <div class="w-10 h-10 rounded-xl bg-primary-container/20 text-primary flex items-center justify-center"><span class="material-symbols-outlined">lock</span></div>
        <h3 class="font-headline-md text-headline-md text-on-surface">Trocar senha</h3>
      </div>
      <form id="pw-form" novalidate>
        ${fld('pw-cur', 'Senha atual', 'current-password')}
        ${fld('pw-new', 'Nova senha', 'new-password')}
        ${fld('pw-new2', 'Confirmar nova senha', 'new-password')}
        <p id="pw-err" class="hidden font-body-sm text-body-sm text-error mb-4"></p>
        <div class="flex justify-end gap-2">
          <button type="button" data-close class="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-title-sm text-title-sm">Cancelar</button>
          <button type="submit" id="pw-ok" class="px-4 py-2 rounded-lg ca-gradient text-white font-title-sm text-title-sm hover:brightness-110 flex items-center gap-2">Trocar senha</button>
        </div>
      </form>`, {
      onMount(box, close) {
        CA.$('[data-close]', box).addEventListener('click', close);
        CA.$('#pw-cur', box).focus();
        const err = CA.$('#pw-err', box);
        const showErr = (m) => { err.textContent = m || ''; err.classList.toggle('hidden', !m); };
        CA.$('#pw-form', box).addEventListener('submit', async (e) => {
          e.preventDefault();
          const cur = CA.$('#pw-cur', box).value, n1 = CA.$('#pw-new', box).value, n2 = CA.$('#pw-new2', box).value;
          if (!cur) return showErr('Digite a senha atual.');
          if (n1.length < 6) return showErr('A nova senha precisa ter pelo menos 6 caracteres.');
          if (n1 !== n2) return showErr('As senhas novas não são iguais.');
          showErr('');
          const btn = CA.$('#pw-ok', box);
          btn.disabled = true;
          btn.innerHTML = `${SPIN}Trocando...`;
          try {
            await CA.api('/api/settings/password', { method: 'PUT', body: { current: cur, new: n1 } });
            close();
            CA.toast('Senha trocada.', 'ok');
          } catch (ex) {
            btn.disabled = false;
            btn.innerHTML = 'Trocar senha';
            showErr(ex.message);
          }
        });
      },
    });
  }

  CA.view('configuracoes', {
    menu: 'configuracoes',
    async render(ctx) {
      const [cfg, sys] = await Promise.all([CA.api('/api/settings'), CA.api('/api/system').catch(() => ({ whisper_models: [] }))]);
      if (ctx.gone) return;
      const models = sys.whisper_models || [];
      const pick = (o) => Object.fromEntries(FIELDS.map((k) => [k, String(o[k] ?? '')]));
      let saved = pick(cfg);
      let cur = { ...saved };

      ctx.main.innerHTML = `
      <div id="cf-root" class="px-space-lg py-space-md pb-16">
        <div class="max-w-7xl mx-auto">
          ${CA.pageHeader({ eyebrow: 'Preferências', eyebrowIcon: 'tune', title: 'Configurações', text: 'Sua conta, o padrão de exportação, a pasta de destino e a legenda.' })}

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
            <div class="lg:col-span-7 flex flex-col gap-space-lg">

              <section class="bg-surface-container-low rounded-xl p-space-lg shadow-md flex flex-col gap-space-lg">
                <div class="flex items-center gap-space-sm">
                  <span class="material-symbols-outlined text-primary text-[22px]">manage_accounts</span>
                  <h2 class="font-headline-md text-headline-md text-on-surface">Conta</h2>
                </div>
                <div class="flex flex-col sm:flex-row items-center gap-space-lg bg-surface-container p-space-md rounded-xl">
                  <label class="relative group cursor-pointer shrink-0" title="Alterar foto">
                    <div id="cf-avatar"></div>
                    <div class="absolute inset-0 bg-surface-container-lowest/70 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-0.5 text-primary">
                      <span class="material-symbols-outlined text-[20px]">photo_camera</span><span class="font-label-xs text-[10px]">Alterar</span>
                    </div>
                    <input id="cf-avatar-file" type="file" accept=".png,.jpg,.jpeg,.webp" class="hidden">
                  </label>
                  <div class="flex flex-col gap-space-xs items-center sm:items-start text-center sm:text-left min-w-0">
                    <span id="cf-name-show" class="font-headline-md text-headline-md text-on-surface truncate max-w-full"></span>
                    <span id="cf-email-show" class="font-body-sm text-body-sm text-on-surface-variant truncate max-w-full"></span>
                    <button type="button" id="cf-avatar-btn" class="mt-1 flex items-center gap-1 font-label-md text-label-md text-primary hover:text-primary-fixed-dim transition-colors"><span class="material-symbols-outlined text-[16px]">upload_file</span><span>Alterar foto de perfil</span></button>
                  </div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                  <div class="flex flex-col gap-1.5">
                    <label for="cf-name" class="font-label-md text-label-md text-on-surface-variant">Nome</label>
                    <div class="relative flex items-center"><input id="cf-name" data-f="name" type="text" maxlength="80" class="${inputCls} pr-10"><span class="material-symbols-outlined text-outline text-[18px] absolute right-3 pointer-events-none">person</span></div>
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <label for="cf-email" class="font-label-md text-label-md text-on-surface-variant">E-mail de acesso</label>
                    <div class="relative flex items-center"><input id="cf-email" data-f="email" type="email" class="${inputCls} pr-10"><span class="material-symbols-outlined text-outline text-[18px] absolute right-3 pointer-events-none">mail</span></div>
                  </div>
                </div>
                <div class="bg-surface-container-high rounded-xl p-space-md flex flex-col sm:flex-row items-center justify-between gap-space-md">
                  <div class="flex items-center gap-space-md">
                    <div class="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center text-primary shrink-0"><span class="material-symbols-outlined text-[22px]">lock</span></div>
                    <div class="flex flex-col">
                      <span class="font-title-sm text-title-sm text-on-surface">Senha de acesso</span>
                      <span class="font-body-sm text-body-sm text-on-surface-variant">Protege o app neste computador</span>
                    </div>
                  </div>
                  <button type="button" id="cf-pass" class="w-full sm:w-auto px-space-md py-2 rounded-xl bg-surface-variant hover:bg-surface-bright text-on-surface font-label-md text-label-md flex items-center justify-center gap-1.5 shadow-sm"><span class="material-symbols-outlined text-[16px]">key</span>Trocar senha</button>
                </div>
              </section>

              <section class="bg-surface-container-low rounded-xl p-space-lg shadow-md flex flex-col gap-space-lg">
                <div class="flex items-center gap-space-sm">
                  <span class="material-symbols-outlined text-primary text-[22px]">video_settings</span>
                  <h2 class="font-headline-md text-headline-md text-on-surface">Exportação padrão</h2>
                </div>
                <div class="flex flex-col gap-space-xs">
                  <span class="font-label-md text-label-md text-on-surface-variant">Resolução</span>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
                    ${RES.map((r) => `<label class="cursor-pointer">
                        <input type="radio" name="cf-res" value="${r.key}" data-f="resolution" class="peer sr-only">
                        <div class="h-full p-space-md rounded-xl bg-surface-container peer-checked:bg-primary/10 peer-checked:shadow-[0_0_20px_rgba(124,92,255,0.22)] peer-checked:ring-1 peer-checked:ring-primary/50 transition-all flex items-start gap-space-sm hover:bg-surface-container-high">
                          <span class="material-symbols-outlined text-primary text-[20px] mt-0.5">${r.icon}</span>
                          <div class="flex flex-col"><span class="font-title-sm text-title-sm text-on-surface">${r.label}</span><span class="font-body-sm text-body-sm text-on-surface-variant">${r.desc}</span></div>
                        </div>
                      </label>`).join('')}
                  </div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                  <div class="flex flex-col gap-space-xs">
                    <span class="font-label-md text-label-md text-on-surface-variant">Formato do arquivo</span>
                    <div class="flex rounded-xl bg-surface-container p-1"><div class="flex-1 py-2 px-space-sm rounded-lg bg-surface-container-high text-on-surface font-label-md text-label-md shadow-sm text-center">MP4 (H.264)</div></div>
                    <span class="font-label-xs text-label-xs text-outline">Formato fixo, abre em qualquer celular, computador e rede social.</span>
                  </div>
                  <div class="flex flex-col gap-space-xs">
                    <span class="font-label-md text-label-md text-on-surface-variant">Qualidade</span>
                    <div id="cf-quality" class="flex rounded-xl bg-surface-container p-1 gap-1">
                      ${QUALITY.map((q) => `<button type="button" data-quality="${q.key}" class="flex-1 py-2 px-space-sm rounded-lg font-label-md text-label-md transition-all text-center">${q.label}</button>`).join('')}
                    </div>
                    <span id="cf-quality-desc" class="font-label-xs text-label-xs text-on-surface-variant"></span>
                  </div>
                </div>
              </section>
            </div>

            <div class="lg:col-span-5 flex flex-col gap-space-lg">
              <section class="bg-surface-container-low rounded-xl p-space-lg shadow-md flex flex-col gap-space-md">
                <div class="flex items-center gap-space-sm">
                  <span class="material-symbols-outlined text-primary text-[22px]">folder_special</span>
                  <h2 class="font-headline-md text-headline-md text-on-surface">Pasta de destino</h2>
                </div>
                <p class="font-body-sm text-body-sm text-on-surface-variant">Pasta do computador onde uma cópia de cada vídeo pronto é salva. Deixe vazio para os vídeos ficarem só no app.</p>
                <div class="flex items-center gap-space-xs">
                  <input id="cf-dir" data-f="output_dir" type="text" placeholder="Ex.: C:\\Users\\voce\\Videos\\Cortes" class="${inputCls} flex-1 min-w-0 font-label-md text-label-md">
                  <button type="button" id="cf-open" class="px-space-md py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-label-md text-label-md flex items-center gap-1.5 shrink-0 shadow-sm"><span class="material-symbols-outlined text-[18px]">folder_open</span><span>Abrir pasta</span></button>
                </div>
                <span id="cf-dir-hint" class="font-label-xs text-label-xs text-on-surface-variant"></span>
              </section>

              <section class="bg-surface-container-low rounded-xl p-space-lg shadow-md flex flex-col gap-space-md">
                <div class="flex items-center gap-space-sm">
                  <span class="material-symbols-outlined text-primary text-[22px]">subtitles</span>
                  <h2 class="font-headline-md text-headline-md text-on-surface">Legenda automática</h2>
                </div>
                <div class="flex flex-col gap-1.5">
                  <label for="cf-lang" class="font-label-md text-label-md text-on-surface-variant">Idioma da fala</label>
                  <div class="relative flex items-center">
                    <select id="cf-lang" data-f="language" class="${inputCls} appearance-none cursor-pointer pr-10">${LANGS.map((l) => `<option value="${l.key}">${l.label}</option>`).join('')}</select>
                    <span class="material-symbols-outlined text-outline text-[20px] absolute right-3 pointer-events-none">expand_more</span>
                  </div>
                </div>
                <div class="flex flex-col gap-space-xs pt-1">
                  <span class="font-label-md text-label-md text-on-surface-variant">Precisão da transcrição</span>
                  <div class="flex flex-col gap-space-sm">
                    ${MODELS.map((m) => {
                      const ok = models.includes(m.key);
                      return `<label class="${ok ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}">
                        <input type="radio" name="cf-model" value="${m.key}" data-f="whisper_model" class="peer sr-only" ${ok ? '' : 'disabled'}>
                        <div class="flex items-center justify-between gap-space-sm p-space-sm rounded-xl bg-surface-container peer-checked:bg-primary/10 peer-checked:ring-1 peer-checked:ring-primary/50 transition-all ${ok ? 'hover:bg-surface-container-high' : ''}">
                          <div class="flex flex-col">
                            <div class="flex items-center gap-1.5"><span class="font-title-sm text-title-sm text-on-surface">${m.label}</span>${m.tag ? `<span class="px-1.5 py-0.5 rounded font-label-xs text-[10px] bg-tertiary/15 text-tertiary">${m.tag}</span>` : ''}</div>
                            <span class="font-body-sm text-body-sm text-on-surface-variant">${ok ? m.desc : 'Não instalado neste computador'}</span>
                          </div>
                          <span class="material-symbols-outlined text-[20px] text-primary opacity-0 [.peer:checked~div_&]:opacity-100">check_circle</span>
                        </div>
                      </label>`;
                    }).join('')}
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>

        <aside class="fixed bottom-0 left-0 right-0 bg-surface-container-low/95 backdrop-blur-md px-space-lg py-space-md shadow-[0_-4px_24px_rgba(0,0,0,0.6)] z-30 flex items-center justify-between gap-space-md">
          <div id="cf-status" class="flex items-center gap-space-sm font-body-md text-body-md"></div>
          <div class="flex items-center gap-space-md">
            <button type="button" id="cf-discard" class="px-space-lg py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface font-title-sm text-title-sm transition-all">Descartar</button>
            <button type="button" id="cf-save" class="px-space-xl py-2.5 rounded-xl ca-gradient text-white font-title-sm text-title-sm shadow-[0_4px_20px_rgba(124,92,255,0.35)] hover:brightness-110 active:scale-[0.98] transition-all flex items-center gap-space-xs"><span class="material-symbols-outlined text-[20px]">save</span><span>Salvar alterações</span></button>
          </div>
        </aside>
        <div class="h-20"></div>
      </div>`;

      const root = CA.$('#cf-root', ctx.main);
      const $ = (s) => CA.$(s, root);
      const $$ = (s) => CA.$$(s, root);
      const isDirty = () => FIELDS.some((k) => cur[k] !== saved[k]);

      function paintAvatar() {
        $('#cf-avatar').innerHTML = CA.avatarHTML('w-20 h-20 shadow-lg text-[26px]');
      }

      function paintStatus() {
        const d = isDirty();
        $('#cf-status').innerHTML = d
          ? '<span class="w-2.5 h-2.5 rounded-full bg-tertiary animate-pulse shadow-[0_0_8px_rgba(123,208,255,0.6)]"></span><span class="text-on-surface font-medium">Alterações não salvas</span>'
          : '<span class="material-symbols-outlined text-[18px] text-tertiary">check_circle</span><span class="text-on-surface-variant">Tudo salvo</span>';
        $('#cf-discard').disabled = !d;
        $('#cf-discard').classList.toggle('opacity-50', !d);
      }

      function paintQuality() {
        $$('[data-quality]').forEach((b) => {
          const on = b.dataset.quality === cur.quality;
          b.className = `flex-1 py-2 px-space-sm rounded-lg font-label-md text-label-md transition-all text-center ${on ? 'bg-surface-container-high text-on-surface shadow-sm font-semibold' : 'text-on-surface-variant hover:text-on-surface'}`;
        });
        const q = QUALITY.find((x) => x.key === cur.quality);
        $('#cf-quality-desc').textContent = q ? q.desc : '';
      }

      function paintDirHint() {
        $('#cf-dir-hint').textContent = cur.output_dir.trim()
          ? 'Cada vídeo pronto também é copiado para essa pasta.'
          : 'Vazio: os vídeos ficam só no app (baixe pelo Histórico).';
      }

      function fill() {
        $('#cf-name').value = cur.name;
        $('#cf-email').value = cur.email;
        $('#cf-dir').value = cur.output_dir;
        $('#cf-lang').value = cur.language;
        $$('input[name=cf-res]').forEach((r) => { r.checked = r.value === cur.resolution; });
        $$('input[name=cf-model]').forEach((r) => { r.checked = r.value === cur.whisper_model; });
        $('#cf-name-show').textContent = saved.name || 'Sem nome';
        $('#cf-email-show').textContent = saved.email;
        paintQuality();
        paintDirHint();
        paintStatus();
      }

      root.addEventListener('input', (e) => {
        const f = e.target.dataset && e.target.dataset.f;
        if (!f) return;
        cur[f] = e.target.value;
        if (f === 'output_dir') paintDirHint();
        paintStatus();
      });
      root.addEventListener('change', (e) => {
        const f = e.target.dataset && e.target.dataset.f;
        if (!f) return;
        cur[f] = e.target.value;
        paintStatus();
      });
      $('#cf-quality').addEventListener('click', (e) => {
        const b = e.target.closest('[data-quality]');
        if (!b) return;
        cur.quality = b.dataset.quality;
        paintQuality();
        paintStatus();
      });
      $('#cf-pass').addEventListener('click', passwordModal);
      $('#cf-avatar-btn').addEventListener('click', () => $('#cf-avatar-file').click());

      $('#cf-avatar-file').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const ext = (file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
        if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) { CA.toast('Envie uma imagem PNG, JPG ou WEBP.', 'error'); return; }
        const btn = $('#cf-avatar-btn');
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `${SPIN.replace('text-[20px]', 'text-[16px]')}<span>Enviando foto...</span>`;
        try {
          await CA.upload(`/api/settings/avatar?name=${encodeURIComponent(file.name)}`, file);
          CA.avatarVersion = Date.now();
          await CA.refreshAuth();
          if (ctx.gone) return;
          paintAvatar();
          CA.toast('Foto atualizada.', 'ok');
        } catch (ex) {
          CA.toast(ex.message, 'error');
        } finally {
          if (!ctx.gone) { btn.disabled = false; btn.innerHTML = html; }
        }
      });

      $('#cf-open').addEventListener('click', async () => {
        const path = cur.output_dir.trim();
        if (!path) { CA.toast('Digite o caminho de uma pasta primeiro.', 'error'); return; }
        const btn = $('#cf-open');
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = SPIN.replace('text-[20px]', 'text-[18px]');
        try {
          await CA.api('/api/settings/open-folder', { method: 'POST', body: { path } });
        } catch (ex) {
          CA.toast(ex.status === 404 ? 'Essa pasta ainda não existe. Ela é criada quando você salvar.' : ex.message, 'error');
        } finally {
          if (!ctx.gone) { btn.disabled = false; btn.innerHTML = html; }
        }
      });

      $('#cf-discard').addEventListener('click', () => { cur = { ...saved }; fill(); });

      $('#cf-save').addEventListener('click', async () => {
        if (!cur.email.includes('@')) { CA.toast('Digite um e-mail válido.', 'error'); return; }
        const body = {};
        FIELDS.forEach((k) => { if (cur[k] !== saved[k]) body[k] = k === 'output_dir' || k === 'name' ? cur[k].trim() : cur[k]; });
        if (!Object.keys(body).length) { CA.toast('Nada para salvar.', 'info'); return; }
        const btn = $('#cf-save');
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `${SPIN}<span>Salvando...</span>`;
        try {
          const res = await CA.api('/api/settings', { method: 'PUT', body });
          await CA.refreshAuth();
          if (ctx.gone) return;
          saved = pick(res);
          cur = { ...saved };
          fill();
          paintAvatar();
          CA.toast('Configurações salvas.', 'ok');
        } catch (ex) {
          CA.toast(ex.message, 'error');
        } finally {
          if (!ctx.gone) { btn.disabled = false; btn.innerHTML = html; }
        }
      });

      paintAvatar();
      fill();
    },
  });
})();
