/* Tela Entrar: login ou criação do acesso (primeiro uso). */
(function () {
  const PREVIEW_STYLE = {
    font: 'Arial Black', size: 78, text_color: '#FFFFFF', highlight_color: '#FFE600',
    outline_color: '#000000', outline: 5, shadow: 2, words_per_line: 3, uppercase: true,
  };
  const PREVIEW_WORDS = ['Jogue', 'o', 'vídeo', 'e', 'receba', 'editado'];

  const inputCls = 'border-none w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface placeholder:text-outline font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/60 transition-all shadow-inner';

  function field(id, label, type, placeholder, extra = '') {
    const pw = type === 'password';
    return `<div class="space-y-1.5 text-left">
      <label class="block font-label-md text-label-md text-on-surface" for="${id}">${label}</label>
      <div class="relative flex items-center">
        <input id="${id}" type="${type}" placeholder="${placeholder}" class="${inputCls} ${pw ? 'pr-11' : ''}" ${extra}>
        ${pw ? `<button type="button" data-eye="${id}" aria-label="Mostrar ou ocultar senha" class="absolute right-3 text-outline hover:text-on-surface transition-colors p-1 flex"><span class="material-symbols-outlined text-[20px]">visibility</span></button>` : ''}
      </div>
    </div>`;
  }

  function bindEyes(root) {
    CA.$$('[data-eye]', root).forEach((b) => b.addEventListener('click', () => {
      const inp = CA.$('#' + b.dataset.eye, root);
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.firstElementChild.textContent = show ? 'visibility_off' : 'visibility';
    }));
  }

  function busy(btn, on, html) {
    btn.disabled = on;
    if (on) { btn.dataset.html = btn.innerHTML; btn.innerHTML = `<span class="material-symbols-outlined ca-spin text-[20px]">progress_activity</span><span>${html}</span>`; }
    else if (btn.dataset.html) btn.innerHTML = btn.dataset.html;
  }

  function forgotModal() {
    CA.modal(`
      <div class="flex items-center gap-3 mb-3">
        <div class="w-10 h-10 rounded-xl bg-primary-container/20 text-primary flex items-center justify-center"><span class="material-symbols-outlined">lock_reset</span></div>
        <h3 class="font-headline-md text-headline-md text-on-surface">Esqueci minha senha</h3>
      </div>
      <p class="font-body-md text-body-md text-on-surface-variant mb-4">Por segurança, para trocar a senha é preciso provar que você está neste computador: crie um arquivo vazio chamado <b class="text-on-surface">LIBERAR_SENHA.txt</b> dentro da pasta <b class="text-on-surface">data</b> do app e depois defina a nova senha aqui.</p>
      <div id="fg-flag" class="hidden mb-4 p-3 rounded-xl bg-surface-container-highest">
        <p class="font-label-md text-label-md text-on-surface-variant mb-2">Crie este arquivo vazio e clique em "Trocar senha" de novo:</p>
        <div class="flex items-center gap-2">
          <code id="fg-path" class="flex-1 min-w-0 break-all font-code-sm text-code-sm text-primary bg-surface-container-lowest rounded-lg px-2 py-1.5"></code>
          <button type="button" id="fg-copy" title="Copiar caminho" class="p-2 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface flex"><span class="material-symbols-outlined text-[18px]">content_copy</span></button>
        </div>
      </div>
      <form id="fg-form" class="space-y-4" novalidate>
        ${field('fg-pass', 'Nova senha', 'password', 'Pelo menos 6 caracteres', 'autocomplete="new-password"')}
        ${field('fg-pass2', 'Confirmar nova senha', 'password', 'Repita a senha', 'autocomplete="new-password"')}
        <p id="fg-err" class="hidden font-body-sm text-body-sm text-error"></p>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" data-close class="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright font-title-sm text-title-sm">Cancelar</button>
          <button type="submit" id="fg-ok" class="px-4 py-2 rounded-lg ca-gradient text-white font-title-sm text-title-sm hover:brightness-110 flex items-center gap-2">Trocar senha</button>
        </div>
      </form>`, {
      onMount(box, close) {
        bindEyes(box);
        CA.$('[data-close]', box).addEventListener('click', close);
        CA.$('#fg-pass', box).focus();
        const errEl = CA.$('#fg-err', box);
        const showErr = (m) => { errEl.textContent = m; errEl.classList.toggle('hidden', !m); };
        CA.$('#fg-copy', box).addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(CA.$('#fg-path', box).textContent); CA.toast('Caminho copiado.', 'ok'); }
          catch (_) { CA.toast('Não foi possível copiar. Selecione o texto e copie.', 'error'); }
        });
        CA.$('#fg-form', box).addEventListener('submit', async (e) => {
          e.preventDefault();
          const p1 = CA.$('#fg-pass', box).value, p2 = CA.$('#fg-pass2', box).value;
          if (p1.length < 6) return showErr('A senha precisa ter pelo menos 6 caracteres.');
          if (p1 !== p2) return showErr('As senhas não são iguais.');
          showErr('');
          const btn = CA.$('#fg-ok', box);
          busy(btn, true, 'Trocando...');
          try {
            const r = await CA.api('/api/auth/reset', { method: 'POST', body: { password: p1 } });
            if (r && r.ok === false) {
              CA.$('#fg-path', box).textContent = r.flag_path || '';
              CA.$('#fg-flag', box).classList.remove('hidden');
              busy(btn, false);
              return;
            }
            close();
            CA.toast('Senha trocada. Você já está dentro.', 'ok');
            CA.auth = null;
            CA.go('#/inicio');
          } catch (err) {
            busy(btn, false);
            showErr(err.message);
          }
        });
      },
    });
  }

  CA.view('entrar', {
    bare: true,
    async render(ctx) {
      const state = await CA.api('/api/auth/state');
      if (ctx.gone) return;
      const setup = state.configured === false;

      const form = setup ? `
        <div class="space-y-2 mb-8 text-left">
          <h2 class="font-headline-xl text-headline-xl text-on-surface tracking-tight">Criar seu acesso</h2>
          <p class="font-body-md text-body-md text-on-surface-variant">Primeiro uso: defina o e-mail e a senha que vão proteger este app.</p>
        </div>
        <form id="auth-form" class="space-y-4" novalidate>
          ${field('f-name', 'Nome', 'text', 'Como quer ser chamado', 'autocomplete="name"')}
          ${field('f-email', 'E-mail', 'email', 'seu@email.com', 'autocomplete="email"')}
          ${field('f-pass', 'Senha', 'password', 'Pelo menos 6 caracteres', 'autocomplete="new-password"')}
          ${field('f-pass2', 'Confirmar senha', 'password', 'Repita a senha', 'autocomplete="new-password"')}
          <p id="f-err" class="hidden font-body-sm text-body-sm text-error bg-error-container/30 rounded-lg px-3 py-2"></p>
          <button type="submit" id="f-submit" class="w-full h-11 mt-2 rounded-xl ca-gradient hover:brightness-110 text-white font-title-sm text-title-sm shadow-lg shadow-[#7C5CFF]/30 transition-all active:scale-[0.99] flex items-center justify-center gap-2"><span>Criar acesso</span><span class="material-symbols-outlined text-[20px]">arrow_forward</span></button>
        </form>
        <p class="mt-8 text-center font-body-sm text-body-sm text-on-surface-variant">Tudo fica salvo só neste computador.</p>` : `
        <div class="space-y-2 mb-8 text-left">
          <h2 class="font-headline-xl text-headline-xl text-on-surface tracking-tight">Bem-vindo de volta</h2>
          <p class="font-body-md text-body-md text-on-surface-variant">Entre para continuar editando.</p>
        </div>
        <form id="auth-form" class="space-y-4" novalidate>
          ${field('f-email', 'E-mail', 'email', 'seu@email.com', 'autocomplete="username"')}
          ${field('f-pass', 'Senha', 'password', 'Sua senha', 'autocomplete="current-password"')}
          <div class="flex items-center justify-end pt-1">
            <button type="button" id="f-forgot" class="font-body-sm text-body-sm text-primary hover:text-primary-fixed-dim transition-colors">Esqueci minha senha</button>
          </div>
          <p id="f-err" class="hidden font-body-sm text-body-sm text-error bg-error-container/30 rounded-lg px-3 py-2"></p>
          <button type="submit" id="f-submit" class="w-full h-11 mt-2 rounded-xl ca-gradient hover:brightness-110 text-white font-title-sm text-title-sm shadow-lg shadow-[#7C5CFF]/30 transition-all active:scale-[0.99] flex items-center justify-center gap-2"><span>Entrar</span><span class="material-symbols-outlined text-[20px]">arrow_forward</span></button>
        </form>
        <p class="mt-8 text-center font-body-sm text-body-sm text-on-surface-variant">Seus vídeos ficam só neste computador.</p>`;

      ctx.main.innerHTML = `
      <div class="relative w-full min-h-screen bg-surface flex flex-col lg:flex-row overflow-hidden">
        <div class="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-primary-container/15 blur-3xl pointer-events-none"></div>
        <div class="absolute top-1/2 left-1/3 -translate-y-1/2 w-80 h-80 rounded-full bg-secondary-container/20 blur-3xl pointer-events-none"></div>
        <div class="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-primary/10 blur-3xl pointer-events-none"></div>

        <section class="relative lg:w-7/12 w-full p-8 lg:p-14 flex flex-col justify-between z-10 select-none">
          <header class="flex items-center gap-3">
            <img src="/static/img/logo-64.png" alt="" class="w-10 h-10 rounded-xl shrink-0 shadow-[0_0_16px_rgba(56,170,255,.35)]">
            <div class="flex flex-col">
              <span class="font-headline-md text-headline-md text-on-surface tracking-tight leading-none">Corte</span>
              <span class="font-label-xs text-label-xs text-primary tracking-wider uppercase font-semibold leading-tight">Automático</span>
            </div>
          </header>

          <div class="my-auto py-10 flex flex-col xl:flex-row items-center gap-10 xl:gap-14">
            <div class="flex-1 max-w-lg space-y-6 text-center xl:text-left">
              <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high text-primary font-label-md text-label-md shadow-sm">
                <span class="material-symbols-outlined icon-fill text-[16px]">bolt</span>Edição automática no seu computador
              </div>
              <h1 class="font-display-lg text-display-lg text-on-surface tracking-tight leading-tight">Jogue o vídeo,<br><span class="bg-gradient-to-r from-primary via-primary-container to-secondary text-transparent bg-clip-text">receba editado.</span></h1>
              <p class="font-body-lg text-body-lg text-on-surface-variant leading-relaxed">Corta os silêncios, coloca legenda palavra por palavra e deixa no formato vertical, sem mexer em linha do tempo.</p>
              <div class="pt-2 flex flex-wrap items-center justify-center xl:justify-start gap-3 text-on-surface-variant font-label-md text-label-md">
                <div class="flex items-center gap-2 bg-surface-container-low px-3 py-2 rounded-xl"><span class="material-symbols-outlined text-tertiary text-[20px]">check_circle</span>Corte de silêncio sozinho</div>
                <div class="flex items-center gap-2 bg-surface-container-low px-3 py-2 rounded-xl"><span class="material-symbols-outlined text-secondary text-[20px]">check_circle</span>Vertical 9:16 seguindo o rosto</div>
              </div>
            </div>

            <div class="relative w-72 sm:w-80 h-[520px] rounded-[36px] bg-surface-container-lowest p-3 shadow-2xl shrink-0 group">
              <div class="absolute -inset-1 rounded-[40px] bg-gradient-to-tr from-primary/30 to-secondary/30 blur-md opacity-75 group-hover:opacity-100 transition-opacity"></div>
              <div class="relative w-full h-full rounded-[28px] overflow-hidden flex flex-col justify-between p-4" style="background:linear-gradient(160deg,#2a1f5c 0%,#14121f 45%,#3a0f2c 100%)">
                <div class="absolute inset-0 pointer-events-none" style="background:radial-gradient(circle at 50% 38%,rgba(148,125,255,.35),transparent 55%),radial-gradient(circle at 80% 85%,rgba(255,92,168,.25),transparent 50%)"></div>
                <div class="absolute left-1/2 top-[30%] -translate-x-1/2 w-32 h-32 rounded-full bg-white/5 flex items-center justify-center"><span class="material-symbols-outlined text-white/25 text-[64px]">person</span></div>
                <div class="relative z-10 flex items-center justify-between w-full">
                  <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 backdrop-blur-md shadow-md">
                    <span class="material-symbols-outlined text-secondary text-[16px]">content_cut</span>
                    <span class="font-label-xs text-label-xs text-on-surface">Silêncios cortados</span>
                  </div>
                  <span class="px-2 py-0.5 rounded-md bg-black/60 font-label-xs text-label-xs text-on-surface-variant">9:16</span>
                </div>
                <div class="relative z-10 flex flex-col items-center text-center gap-3 pb-6">
                  <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/25 backdrop-blur-md shadow-lg">
                    <span class="material-symbols-outlined text-primary text-[16px]">subtitles</span>
                    <span class="font-label-xs text-label-xs text-primary-fixed tracking-wide">Legenda automática</span>
                  </div>
                  <div id="e-cap" class="min-h-[64px] flex items-center justify-center px-2"></div>
                  <div class="w-full flex items-center justify-center gap-1 pt-1 opacity-80">
                    <span class="w-1 h-3 bg-primary rounded-full animate-pulse"></span>
                    <span class="w-1 h-6 bg-secondary rounded-full animate-pulse"></span>
                    <span class="w-1 h-8 bg-primary-container rounded-full animate-pulse"></span>
                    <span class="w-1 h-4 bg-tertiary rounded-full animate-pulse"></span>
                    <span class="w-1 h-7 bg-primary rounded-full animate-pulse"></span>
                    <span class="w-1 h-3 bg-secondary rounded-full"></span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <footer class="text-outline font-label-md text-label-md flex items-center justify-between pt-4">
            <span>Corte Automático</span>
            <span class="hidden sm:inline">Feito para quem quer postar mais e editar menos.</span>
          </footer>
        </section>

        <section class="lg:w-5/12 w-full flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-surface-container-lowest/60 z-10">
          <div class="w-full max-w-md bg-surface-container-low rounded-2xl p-8 sm:p-10 shadow-2xl shadow-black/80 flex flex-col ca-fade-in">${form}</div>
        </section>
      </div>`;

      // legenda animada da prévia
      const cap = CA.$('#e-cap', ctx.main);
      let hi = 0;
      const tick = () => { cap.innerHTML = CA.captionPreviewHTML(PREVIEW_STYLE, PREVIEW_WORDS, hi, 0.32); hi = (hi + 1) % PREVIEW_WORDS.length; };
      tick();
      ctx.every(tick, 450);

      bindEyes(ctx.main);
      const errEl = CA.$('#f-err', ctx.main);
      const showErr = (m) => { errEl.textContent = m || ''; errEl.classList.toggle('hidden', !m); };
      const forgot = CA.$('#f-forgot', ctx.main);
      if (forgot) forgot.addEventListener('click', forgotModal);
      (CA.$('#f-name', ctx.main) || CA.$('#f-email', ctx.main)).focus();

      CA.$('#auth-form', ctx.main).addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = CA.$('#f-email', ctx.main).value.trim();
        const password = CA.$('#f-pass', ctx.main).value;
        if (!email.includes('@')) return showErr('Digite um e-mail válido.');
        if (setup) {
          if (password.length < 6) return showErr('A senha precisa ter pelo menos 6 caracteres.');
          if (password !== CA.$('#f-pass2', ctx.main).value) return showErr('As senhas não são iguais.');
        } else if (!password) return showErr('Digite sua senha.');
        showErr('');
        const btn = CA.$('#f-submit', ctx.main);
        busy(btn, true, setup ? 'Criando...' : 'Entrando...');
        try {
          if (setup) {
            await CA.api('/api/auth/setup', { method: 'POST', body: { name: CA.$('#f-name', ctx.main).value.trim(), email, password } });
          } else {
            await CA.api('/api/auth/login', { method: 'POST', body: { email, password } });
          }
          CA.auth = null;
          CA.go('#/inicio');
        } catch (err) {
          if (ctx.gone) return;
          busy(btn, false);
          showErr(err.message);
        }
      });
    },
  });
})();
