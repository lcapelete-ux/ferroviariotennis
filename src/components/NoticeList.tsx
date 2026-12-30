import { AlertTriangle, BellRing, Lightbulb, Wrench, X } from 'lucide-react';
import { noticeText, type ClubNotice } from '../utils/notices';

interface Props {
  notices: ClubNotice[];
  onDismiss: (id: string) => void;
  /** Só para horário liberado: abre a agenda no dia. */
  onOpenDate: (date: string) => void;
  /** Só para o admin: tira o aviso da tela de todos. */
  onResolve?: (notice: ClubNotice) => void;
}

const ICONS = { released: BellRing, empty: BellRing, lights: Lightbulb, maintenance: AlertTriangle, other: Wrench };

export default function NoticeList({ notices, onDismiss, onOpenDate, onResolve }: Props) {
  if (notices.length === 0) return null;
  return (
    <div className="mb-6 space-y-2">
      {notices.map(notice => {
        const { title, body } = noticeText(notice);
        const Icon = ICONS[notice.kind] ?? BellRing;
        return (
          <div key={notice.id} className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 shadow-sm">
            <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5 text-amber-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-amber-900 uppercase tracking-tight">{title}</p>
              <p className="text-xs text-amber-700 whitespace-pre-line break-words">{body}</p>
              {notice.kind === 'released' && notice.date && (
                <button
                  onClick={() => onOpenDate(notice.date!)}
                  className="mt-2 px-3 py-1.5 bg-amber-600 text-white text-[10px] font-black rounded-lg uppercase hover:bg-amber-700 transition-colors whitespace-nowrap"
                >
                  Ver Agora
                </button>
              )}
              {onResolve && notice.kind !== 'released' && (
                <button
                  onClick={() => onResolve(notice)}
                  className="mt-2 px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-black rounded-lg uppercase hover:bg-emerald-700 transition-colors whitespace-nowrap"
                >
                  Resolvido
                </button>
              )}
            </div>
            <button onClick={() => onDismiss(notice.id)} className="p-1.5 -mt-1 -mr-1 shrink-0 text-amber-400 hover:text-amber-600" aria-label="Fechar aviso">
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
