import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { ClubNotice, NoticeSource } from './utils/notices';

// Avisos para todos os sócios: grava no Firestore (aparece dentro do app) e pede
// ao servidor para tocar o celular de quem ativou.

const BASE = import.meta.env.BASE_URL;
// O servidor roda no Netlify. Aberto pelo endereço do GitHub (que fica numa
// subpasta), o app chama esse mesmo servidor: o celular toca venha o aviso de
// onde vier.
const API = `${BASE === '/' ? '' : 'https://ferroviariotennis.netlify.app'}/api/avisos`;
const SYNC_KEY = 'ffc_push_sync';

export type PushState = 'unavailable' | 'install-first' | 'blocked' | 'off' | 'on';

// O servidor só existe quando o Netlify publica a partir do GitHub. Depois de um
// envio por ZIP ele some, e tudo que é push fica escondido no app.
let keyRequest: Promise<string | null> | null = null;
const serverKey = () => {
  keyRequest ??= fetch(API)
    .then(res => (res.ok ? res.json() : null))
    .then(data => (typeof data?.publicKey === 'string' ? data.publicKey : null))
    .catch(() => null)
    .then(key => { if (!key) keyRequest = null; return key; });
  return keyRequest;
};

const call = async (body: object) => {
  await auth.authStateReady(); // o app abre antes de o Firebase confirmar o login
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(API, {
    method: 'POST',
    keepalive: true, // termina o envio mesmo se a pessoa fechar o app
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Servidor de avisos respondeu ${res.status}`);
};

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const currentSubscription = async () => {
  const reg = await navigator.serviceWorker.getRegistration(BASE);
  return reg?.pushManager ? reg.pushManager.getSubscription() : null;
};

export async function pushState(): Promise<PushState> {
  try {
    if (!(await serverKey())) return 'unavailable';
    if (!supported()) return isIOS() && !isInstalled() ? 'install-first' : 'unavailable';
    if (Notification.permission === 'denied') return 'blocked';
    return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off';
  } catch {
    return 'unavailable';
  }
}

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function subscribeDevice() {
  const key = await serverKey();
  if (!key) throw new Error('Servidor de avisos fora do ar.');
  const applicationServerKey = bytes(key);
  const reg = await navigator.serviceWorker.register(`${BASE}push-sw.js`, { scope: BASE });
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  const usedKey = sub?.options.applicationServerKey;
  if (sub && usedKey && String(new Uint8Array(usedKey)) !== String(applicationServerKey)) {
    await sub.unsubscribe(); // feito com uma chave antiga: não receberia mais nada
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  await call({ action: 'subscribe', subscription: sub.toJSON() });
  localStorage.setItem(SYNC_KEY, `${auth.currentUser?.uid} ${new Date().toDateString()}`);
}

/** Chamar direto do toque no botão: o iPhone só mostra o pedido nesse momento. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await subscribeDevice();
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const sub = await currentSubscription();
  if (sub) {
    await call({ action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  localStorage.removeItem(SYNC_KEY);
  return 'off';
}

/** Uma vez por dia confirma ao servidor que este aparelho continua ativo. */
export async function refreshPush() {
  try {
    await auth.authStateReady();
    if (localStorage.getItem(SYNC_KEY) === `${auth.currentUser?.uid} ${new Date().toDateString()}`) return;
    if ((await pushState()) === 'on') await subscribeDevice();
  } catch (err) {
    console.warn('[avisos] não atualizou o aparelho:', err);
  }
}

/** Toca o celular de quem ativou. Nunca lança erro: a ação principal já foi feita. */
export async function pushNotice(source: NoticeSource, id: string) {
  try {
    if (!(await serverKey())) return;
    const own = await currentSubscription().catch(() => null); // este aparelho não precisa tocar
    await call({ action: 'notify', source, id, endpoint: own?.endpoint });
  } catch (err) {
    console.warn('[avisos] push não enviado:', err);
  }
}

/**
 * Publica um aviso para todos os sócios. O `id` descreve o fato (quadra + dia),
 * e as regras só deixam criar: se já existe, alguém avisou antes.
 * O documento não guarda quem avisou, porque a denúncia é anônima.
 */
export async function publishNotice(notice: Omit<ClubNotice, 'created_at'>): Promise<'sent' | 'duplicate' | 'blocked'> {
  const ref = doc(db, 'club_notices', notice.id);
  try {
    await setDoc(ref, { ...notice, created_at: new Date().toISOString() });
  } catch (err) {
    if (await getDoc(ref).then(snap => snap.exists(), () => false)) return 'duplicate';
    console.warn('[avisos] aviso geral não publicado:', err);
    return 'blocked';
  }
  void pushNotice('club_notices', notice.id);
  return 'sent';
}
