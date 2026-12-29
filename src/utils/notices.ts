// Avisos para todos os sócios. Este arquivo é usado pelo app e pelo servidor de
// push (netlify/functions/avisos.mts), então não pode importar nada do navegador
// nem do Firebase: é a fonte única dos textos.

export type CourtId = 'court1' | 'court2';
export type NoticeKind = 'released' | 'empty' | 'lights' | 'maintenance';

/** `released` vive em `slot_notifications`; os outros três em `club_notices`. */
export type NoticeSource = 'slot_notifications' | 'club_notices';

export interface ClubNotice {
  id: string;
  kind: NoticeKind;
  courtId: CourtId;
  date?: string | null; // yyyy-MM-dd
  startTime?: string | null; // HH:mm
  endTime?: string | null; // HH:mm
  created_at: string;
  expiresAt: string;
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

// Só entra no texto o que estiver no formato exato: o conteúdo vem do banco e
// vai parar na tela de todo mundo, então nunca repassamos texto livre.
const day = (value?: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return '';
  const weekday = WEEKDAYS[new Date(`${value}T12:00:00Z`).getUTCDay()];
  return weekday ? `${weekday}, ${m[3]}/${m[2]}` : '';
};
const time = (value?: string | null) => (/^\d{2}:\d{2}$/.test(value ?? '') ? value! : '');

export const courtName = (courtId: string) => (courtId === 'court1' ? 'Quadra 1' : 'Quadra 2');

export const noticeText = (
  n: Pick<ClubNotice, 'kind' | 'courtId' | 'date' | 'startTime' | 'endTime'>,
): { title: string; body: string } => {
  const court = courtName(n.courtId);
  const when = [day(n.date), time(n.startTime)].filter(Boolean).join(' às ');
  switch (n.kind) {
    case 'empty':
      return {
        title: 'Quadra vazia 🎾',
        body: `${court} está vazia agora.${time(n.endTime) ? ` Livre para jogar até ${time(n.endTime)}.` : ''}`,
      };
    case 'lights':
      return { title: 'Lâmpada queimada 💡', body: `${court} está com lâmpada queimada. Atenção nos jogos à noite.` };
    case 'maintenance':
      return {
        title: 'Quadra sem manutenção ⚠️',
        body: `${court} ficou sem nivelar o saibro${when ? ` depois do jogo de ${when}` : ''}.`,
      };
    default:
      return { title: 'Quadra liberada 🎾', body: `${court}${when ? ` • ${when}` : ''}. Abra o app para agendar.` };
  }
};
