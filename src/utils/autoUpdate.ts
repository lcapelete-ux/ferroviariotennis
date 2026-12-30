/**
 * Atualiza o app sozinho em todos os celulares.
 *
 * Cada publicação gera um version.json. O app aberto compara com a própria versão
 * ao abrir, ao voltar para a tela e a cada 5 minutos. Se mudou, recarrega assim que
 * ninguém está usando; no meio de uma reserva mostra só o aviso com o botão.
 */
const VERSION_URL = `${import.meta.env.BASE_URL}version.json`;
const CHECK_EVERY = 5 * 60_000;
const IDLE_BEFORE_RELOAD = 30_000;
const RETRY_SAME_VERSION = 10 * 60_000;
const KEY = 'ffc_auto_update';

let newVersion: string | null = null;
let lastTouch = 0;
let typedOn: string | null = null;
let checking = false;
let reloading = false;

/** "30/12 09:50" — para o sócio dizer qual versão aparece no celular dele. */
export const versionLabel = new Date(Number(__APP_VERSION__)).toLocaleString('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** Janela aberta, texto digitado ou toque recente: recarregar perderia o que a pessoa faz. */
function isBusy() {
  return Date.now() - lastTouch < IDLE_BEFORE_RELOAD
    || typedOn === window.location.pathname
    || document.querySelector('.fixed.inset-0:not(.pointer-events-none)') !== null;
}

/** Não insiste na mesma versão, para nunca recarregar em laço. */
function alreadyTried(version: string) {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return last?.version === version && Date.now() - last.at < RETRY_SAME_VERSION;
  } catch {
    return true;
  }
}

async function reload(version: string) {
  if (reloading) return;
  reloading = true;
  try { sessionStorage.setItem(KEY, JSON.stringify({ version, at: Date.now() })); } catch { /* segue */ }
  // Troca a página guardada pelo celular antes de recarregar. O login não é tocado.
  try {
    await fetch(window.location.href, { cache: 'reload', signal: AbortSignal.timeout(8000) });
  } catch { /* recarrega mesmo assim */ }
  window.location.reload();
}

function showBanner() {
  if (document.getElementById('ffc-update')) return;
  const bar = document.createElement('div');
  bar.id = 'ffc-update';
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:10000;max-width:420px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:16px;background:#011a0d;color:#fff;font:600 14px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)';
  const text = document.createElement('span');
  text.textContent = 'Nova versão disponível';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Atualizar';
  button.style.cssText = 'border:0;border-radius:12px;padding:10px 16px;background:#c8f020;color:#011a0d;font:800 14px system-ui,sans-serif;cursor:pointer';
  button.onclick = () => {
    button.disabled = true;
    button.textContent = 'Atualizando...';
    if (newVersion) reload(newVersion);
  };
  bar.append(text, button);
  document.body.append(bar);
}

function apply() {
  if (!newVersion || reloading || document.visibilityState !== 'visible') return;
  if (!isBusy() && !alreadyTried(newVersion)) reload(newVersion);
  else showBanner();
}

async function check() {
  if (checking || reloading || document.visibilityState !== 'visible') return;
  checking = true;
  try {
    const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const { version } = await res.json();
    newVersion = typeof version === 'string' && version !== __APP_VERSION__ ? version : null;
    if (!newVersion) document.getElementById('ffc-update')?.remove();
  } catch {
    // Sem internet ou publicação em andamento: tenta de novo na próxima.
  } finally {
    checking = false;
  }
  apply();
}

export function startAutoUpdate() {
  if (import.meta.env.DEV) return;
  const touched = () => { lastTouch = Date.now(); };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
    window.addEventListener(type, touched, { capture: true, passive: true });
  }
  window.addEventListener('input', () => { typedOn = window.location.pathname; }, true);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  window.addEventListener('online', check);
  setInterval(check, CHECK_EVERY);
  setInterval(apply, 10_000);
  check();
}
