import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import nodemailer from 'nodemailer';
import webpush, { type PushSubscription } from 'web-push';
import firebaseConfig from '../../firebase-applet-config.json';
import { noticeText, type ClubNotice } from '../../src/utils/notices';

// Servidor dos avisos: toca os celulares (Web Push) e manda os problemas por
// e-mail (pelo Gmail do próprio clube).
//
// O push não precisa de nenhuma senha configurada: as chaves são criadas na
// primeira visita e guardadas no Netlify Blobs. Os e-mails e a senha de app do
// Gmail o admin cadastra pelo app e ficam no mesmo lugar, porque as configurações
// do Firestore são públicas. Quem chama é conferido lendo o Firestore com o
// próprio login da pessoa, então valem as regras do banco.
//
//   GET                                  -> chave pública usada para ativar
//   POST { action: 'subscribe', ... }    -> guarda este aparelho
//   POST { action: 'unsubscribe', ... }  -> esquece este aparelho
//   POST { action: 'notify', ... }       -> envia um aviso já salvo no Firestore
//   POST { action: 'email-status' }      -> e-mails cadastrados (só admin)
//   POST { action: 'email-save', ... }   -> testa e guarda e-mails e senha de app (só admin)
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

// Os problemas também vão por e-mail; horário livre, não.
const BY_EMAIL = ['lights', 'maintenance', 'other'];

interface Device { uid: string; subscription: PushSubscription }
// Conta que envia. A senha de app só vale para ela.
const SENDER = 'tennisffc2@gmail.com';

interface ClubEmail { to: string[]; key: string }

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

const clubEmail = async (): Promise<ClubEmail | null> => {
  const saved = await store().get('email', { type: 'json' });
  return saved && { ...saved, to: [saved.to].flat() }; // o primeiro formato guardava um e-mail só
};

/**
 * Quem lê as denúncias é admin: a própria regra do banco responde. Pede um documento
 * que não existe (404 = a regra deixou ler; 403 = não é admin), porque este banco
 * recusa listas pela API REST até para quem tem permissão.
 */
const isAdmin = async (token: string) => {
  const { status } = await fetch(`${DOCS}/admin_alerts/verificacao`, { headers: { Authorization: `Bearer ${token}` } });
  return status === 200 || status === 404;
};

/** Devolve null se o e-mail saiu, ou o motivo de não ter saído. */
async function sendEmail({ to, key }: ClubEmail, subject: string, text: string): Promise<string | null> {
  const gmail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: SENDER, pass: key },
    connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 8000,
  });
  try {
    const { rejected } = await gmail.sendMail({ from: { name: 'Tennis FFC', address: SENDER }, to, subject, text });
    return rejected.length ? `O Gmail recusou este endereço: ${rejected.join(', ')}` : null;
  } catch (err) {
    const { code, responseCode } = err as { code?: string; responseCode?: number };
    console.error('[avisos] e-mail não enviado:', code, responseCode);
    if (code === 'EAUTH') return `O Gmail não aceitou a senha de app. Crie outra na conta ${SENDER} e cole aqui.`;
    return 'O Gmail não enviou o e-mail. Tente de novo em alguns minutos.';
  }
}

async function saveEmail(to: unknown, key: unknown) {
  const next: ClubEmail = {
    // Um por linha, ou separados por vírgula ou espaço.
    to: [...new Set(String(to ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean))],
    key: (typeof key === 'string' && key.replace(/\s/g, '')) || (await clubEmail())?.key || '',
  };
  const wrong = next.to.filter(email => !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(email));
  if (wrong.length) return json({ error: `Confira este e-mail: ${wrong.join(', ')}` }, 400);
  if (!next.to.length) return json({ error: 'Digite pelo menos um e-mail.' }, 400);
  // Também evita mandar ao Gmail a senha normal da conta, colada por engano.
  if (!/^[a-z]{16}$/.test(next.key)) return json({ error: 'A senha de app do Google tem 16 letras. Copie de novo e cole aqui.' }, 400);
  const problem = await sendEmail(next, 'Teste do app Tennis FFC', 'Funcionou! Os problemas que os sócios avisarem pelo app vão chegar neste e-mail.');
  if (problem) return json({ error: problem }, 400);
  await store().setJSON('email', next);
  return json({ to: next.to });
}

async function emailNotice(notice: ClubNotice, { title, body }: { title: string; body: string }, createdAt: number) {
  const club = await clubEmail();
  if (!club) return false;
  const when = new Date(createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  const lines = ['Um sócio avisou pelo app, sem se identificar:', body];
  if (notice.kind === 'maintenance' && notice.startTime) lines.push('Quem jogou está no app, em Admin > Penalidades.');
  lines.push('Todos os sócios também foram avisados. Quando estiver resolvido, toque em "Resolvido" no aviso, na tela inicial do app, para ele sair da tela de todos.');
  return !(await sendEmail(club, `${title} ${when}`, lines.join('\n\n')));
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
  const text = noticeText(notice);
  const payload = JSON.stringify({ ...text, tag: id });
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
  const ring = async () => {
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
  };
  const [emailed] = await Promise.all([
    BY_EMAIL.includes(notice.kind) && emailNotice(notice, text, found.createTime),
    ...Array.from({ length: CONCURRENCY }, ring),
  ]);

  console.log(`[avisos] ${notice.kind}: tocou ${sent} de ${devices.length} aparelhos, ${failed} falhas, e-mail ${emailed ? 'enviado' : 'não'}`);

  const { blobs: old } = await db.list({ prefix: 'sent/' });
  await Promise.all(old.filter(b => Number(b.key.split('/')[1]) < hour - 1).map(b => db.delete(b.key)));
  return json({ sent, failed, emailed });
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
      case 'email-status':
      case 'email-save':
        if (!(await isAdmin(token))) return json({ error: 'Só o administrador pode ver e mudar o e-mail do clube.' }, 403);
        return body.action === 'email-save' ? await saveEmail(body.to, body.key) : json({ to: (await clubEmail())?.to ?? null });
      default:
        return json({ error: 'Pedido inválido.' }, 400);
    }
  } catch (err) {
    console.error('[avisos]', err);
    return json({ error: 'Falha no servidor de avisos.' }, 500);
  }
};
