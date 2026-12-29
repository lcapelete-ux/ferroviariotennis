import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import webpush, { type PushSubscription } from 'web-push';
import firebaseConfig from '../../firebase-applet-config.json';
import { noticeText, type ClubNotice } from '../../src/utils/notices';

// Servidor dos avisos no celular (Web Push).
//
// Não precisa de nenhuma senha configurada: as chaves de push são criadas na
// primeira visita e guardadas no Netlify Blobs, e quem chama é conferido lendo o
// Firestore com o próprio login da pessoa, então valem as regras do banco.
//
//   GET                                  -> chave pública usada para ativar
//   POST { action: 'subscribe', ... }    -> guarda este aparelho
//   POST { action: 'unsubscribe', ... }  -> esquece este aparelho
//   POST { action: 'notify', ... }       -> envia um aviso já salvo no Firestore
//
// O app chama /api/avisos; o netlify.toml encaminha /api/* para as funções.

const DOCS = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const HOUR = 3_600_000;
const MAX_PER_HOUR = 30; // freio contra abuso ou erro que dispare avisos sem parar
const MAX_AGE = 10 * 60_000; // só avisa o que acabou de acontecer
const CONCURRENCY = 40;

// O endereço de entrega vem do navegador: aceitar só os serviços de push reais
// impede que o servidor seja usado para chamar endereços arbitrários.
const PUSH_HOSTS = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

interface Device { uid: string; subscription: PushSubscription }

const HEADERS = {
  'Cache-Control': 'no-store',
  // O app também é aberto pelo GitHub Pages, que não tem servidor e chama este.
  'Access-Control-Allow-Origin': 'https://lcapelete-ux.github.io',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

const store = () => getStore({ name: 'avisos', consistency: 'strong' });
const deviceKey = (endpoint: string) => `devices/${createHash('sha256').update(endpoint).digest('hex')}`;

async function vapidKeys() {
  const db = store();
  type Keys = { publicKey: string; privateKey: string };
  const saved = (await db.get('vapid', { type: 'json' })) as Keys | null;
  if (saved) return saved;
  // Duas primeiras visitas simultâneas: só uma grava, e as duas usam a gravada.
  await db.setJSON('vapid', webpush.generateVAPIDKeys(), { onlyIfNew: true });
  return (await db.get('vapid', { type: 'json' })) as Keys;
}

/** Lê um documento com o login de quem chamou. O Firestore valida o token. */
async function readAs(token: string, path: string) {
  const res = await fetch(`${DOCS}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const doc = (await res.json()) as { createTime: string; fields?: Record<string, { stringValue?: string }> };
  const fields = Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, v]) => [k, v.stringValue ?? null]));
  return { createTime: Date.parse(doc.createTime), fields };
}

const uidFrom = (token: string): string | null => {
  try {
    const { sub } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return typeof sub === 'string' && /^[\w-]{1,128}$/.test(sub) ? sub : null;
  } catch {
    return null;
  }
};

async function subscribe(uid: string, token: string, subscription: PushSubscription | undefined) {
  const { endpoint, keys } = subscription ?? {};
  if (typeof endpoint !== 'string' || !PUSH_HOSTS.test(endpoint) || !keys?.p256dh || !keys?.auth) {
    return json({ error: 'Aparelho inválido.' }, 400);
  }
  if (!(await readAs(token, `users/${uid}`))) return json({ error: 'Entre no app novamente.' }, 401);
  const device: Device = { uid, subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } };
  await store().setJSON(deviceKey(endpoint), device);
  return json({ ok: true });
}

async function notify(token: string, source: unknown, id: unknown, endpoint: unknown) {
  if ((source !== 'slot_notifications' && source !== 'club_notices') || typeof id !== 'string' || !/^[\w-]{1,200}$/.test(id)) {
    return json({ error: 'Aviso inválido.' }, 400);
  }
  const found = await readAs(token, `${source}/${id}`);
  if (!found) return json({ error: 'Aviso não encontrado.' }, 404);
  if (Date.now() - found.createTime > MAX_AGE) return json({ error: 'Aviso antigo.' }, 409);

  // A hora de criação do documento entra na chave: garante um envio só por aviso
  // (publicado de novo depois de resolvido, é outro aviso) e, contando a pasta da
  // hora, limita quantos saem.
  const db = store();
  const hour = Math.floor(found.createTime / HOUR);
  const { blobs: sentThisHour } = await db.list({ prefix: `sent/${hour}/` });
  if (sentThisHour.length >= MAX_PER_HOUR) return json({ error: 'Muitos avisos nesta hora.' }, 429);
  const { modified } = await db.setJSON(`sent/${hour}/${source}/${id}/${found.createTime}`, true, { onlyIfNew: true });
  if (!modified) return json({ sent: 0, duplicate: true });

  const notice = { ...found.fields, kind: source === 'slot_notifications' ? 'released' : found.fields.kind } as unknown as ClubNotice;
  const payload = JSON.stringify({ ...noticeText(notice), tag: id });
  const { publicKey, privateKey } = await vapidKeys();
  // Os serviços de push só aceitam contato https.
  const subject = (process.env.URL || `https://${firebaseConfig.authDomain}`).replace(/^http:/, 'https:');
  const options = {
    vapidDetails: { subject, publicKey, privateKey },
    // Celular desligado: entrega ao religar, mas só enquanto o aviso ainda valer.
    TTL: Math.round(Math.min(Math.max(Date.parse(notice.expiresAt) - Date.now() || 0, 60_000), 24 * HOUR) / 1000),
    urgency: 'high' as const, // com prioridade menor, celular parado só toca quando for mexido
  };

  // Quem avisou não precisa ser avisado: fica de fora só o aparelho de onde saiu.
  const own = typeof endpoint === 'string' ? deviceKey(endpoint) : null;
  const { blobs: devices } = await db.list({ prefix: 'devices/' });
  const queue = devices.map(b => b.key).filter(key => key !== own);
  let sent = 0, failed = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let key = queue.pop(); key; key = queue.pop()) {
      const device = (await db.get(key, { type: 'json' })) as Device | null;
      if (!device) continue;
      try {
        await webpush.sendNotification(device.subscription, payload, options);
        sent++;
      } catch (err) {
        const { statusCode: status, body } = err as { statusCode?: number; body?: string };
        // 404/410: a pessoa desinstalou ou bloqueou. Esquece o aparelho.
        if (status === 404 || status === 410) await db.delete(key);
        else { failed++; console.error('[avisos] falha no envio:', status ?? err, body ?? ''); }
      }
    }
  }));

  console.log(`[avisos] ${notice.kind}: tocou ${sent} de ${devices.length} aparelhos, ${failed} falhas`);

  const { blobs: old } = await db.list({ prefix: 'sent/' });
  await Promise.all(old.filter(b => Number(b.key.split('/')[1]) < hour - 1).map(b => db.delete(b.key)));
  return json({ sent, failed });
}

export default async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  try {
    if (req.method === 'GET') return json({ publicKey: (await vapidKeys()).publicKey });
    if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

    const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    const uid = uidFrom(token);
    if (!uid) return json({ error: 'Entre no app novamente.' }, 401);

    const body = await req.json().catch(() => null);
    switch (body?.action) {
      case 'subscribe':
        return await subscribe(uid, token, body.subscription);
      case 'unsubscribe':
        // O endereço é secreto e só o próprio aparelho o conhece.
        if (typeof body.endpoint === 'string') await store().delete(deviceKey(body.endpoint));
        return json({ ok: true });
      case 'notify':
        return await notify(token, body.source, body.id, body.endpoint);
      default:
        return json({ error: 'Pedido inválido.' }, 400);
    }
  } catch (err) {
    console.error('[avisos]', err);
    return json({ error: 'Falha no servidor de avisos.' }, 500);
  }
};
