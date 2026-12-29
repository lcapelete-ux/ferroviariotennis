import { useEffect, useState } from 'react';
import { BellRing, Check, X } from 'lucide-react';
import { disablePush, enablePush, pushState, type PushState } from '../avisos';

const SNOOZE_KEY = 'ffc_push_snooze';
const SNOOZE_DAYS = 7;

const snoozed = () => Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now();

/**
 * Convite para receber os avisos no celular. `card` aparece no topo da agenda e
 * some depois de ativado; `settings` fica no perfil, para ligar e desligar.
 * Sem servidor de avisos no ar não mostra nada.
 */
export default function PushOptIn({ variant }: { variant: 'card' | 'settings' }) {
  const [state, setState] = useState<PushState>('unavailable');
  const [hidden, setHidden] = useState(() => variant === 'card' && snoozed());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [justEnabled, setJustEnabled] = useState(false);

  useEffect(() => {
    let alive = true;
    pushState().then(s => { if (alive) setState(s); });
    return () => { alive = false; };
  }, []);

  const run = async (action: () => Promise<PushState>) => {
    setBusy(true);
    setError('');
    try {
      const next = await action();
      setState(next);
      setJustEnabled(next === 'on');
    } catch (err) {
      console.error('[avisos] falha ao mudar os avisos:', err);
      setError('Não deu certo agora. Tente de novo daqui a pouco.');
    } finally {
      setBusy(false);
    }
  };

  const snooze = () => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
    setHidden(true);
  };

  if (state === 'unavailable' || hidden) return null;
  if (variant === 'card' && ((state === 'on' && !justEnabled) || state === 'blocked') && !error) return null;

  return (
    <div className="mb-6 bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm">
      <div className="flex gap-3 items-start">
        <div className="w-10 h-10 bg-emerald-100 rounded-full flex items-center justify-center shrink-0">
          {state === 'on' ? <Check className="w-5 h-5 text-emerald-600" /> : <BellRing className="w-5 h-5 text-emerald-600" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black text-zinc-900 uppercase tracking-tight">
            {state === 'on' ? 'Avisos ativados' : 'Avisos no celular'}
          </p>
          <p className="text-xs text-zinc-600 mt-0.5 leading-relaxed">
            {state === 'on' && 'Este celular toca quando uma quadra liberar, ficar vazia, sem manutenção ou com lâmpada queimada.'}
            {state === 'off' && 'Saiba na hora quando uma quadra liberar, ficar vazia, sem manutenção ou com lâmpada queimada.'}
            {state === 'blocked' && 'Os avisos estão bloqueados neste celular. Libere nas configurações de notificações do navegador e abra o app de novo.'}
            {state === 'install-first' && 'No iPhone, os avisos só funcionam com o app na Tela de Início: toque em Compartilhar, depois em "Adicionar à Tela de Início", e abra o app por lá.'}
          </p>
          {error && <p className="text-xs text-red-600 font-medium mt-2">{error}</p>}
          <div className="flex gap-2 mt-3 empty:hidden">
            {state === 'off' && (
              <button
                onClick={() => run(enablePush)}
                disabled={busy}
                className="px-4 py-2 bg-emerald-600 text-white text-xs font-black rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-50"
              >
                {busy ? 'Ativando...' : 'Ativar avisos'}
              </button>
            )}
            {state === 'on' && variant === 'settings' && (
              <button
                onClick={() => run(disablePush)}
                disabled={busy}
                className="px-4 py-2 bg-zinc-100 text-zinc-700 text-xs font-bold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50"
              >
                Desativar neste celular
              </button>
            )}
          </div>
        </div>
        {variant === 'card' && (
          <button
            onClick={state === 'on' ? () => setHidden(true) : snooze}
            className="p-1.5 text-zinc-400 hover:text-zinc-600 shrink-0"
            aria-label={state === 'on' ? 'Fechar' : 'Agora não'}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
