import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { clubEmail, saveClubEmail } from '../avisos';

/** Ajustes do admin: para onde vão, por e-mail, os problemas que os sócios avisam. */
export default function ClubEmail() {
  const [saved, setSaved] = useState<string[] | null>(); // undefined: ainda não se sabe
  const [to, setTo] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(true);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    clubEmail()
      .then(({ to }) => { setSaved(to); setTo(to?.join('\n') ?? ''); })
      .catch(err => setResult({ ok: false, text: err.message }))
      .finally(() => setBusy(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const { to: list } = await saveClubEmail(to, key);
      setSaved(list);
      setKey('');
      setResult({ ok: true, text: `Pronto! Enviei um e-mail de teste para ${list.join(', ')}. Quem não achar deve olhar no spam.` });
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="p-4 bg-zinc-50 rounded-xl border border-zinc-100 space-y-4">
      <div>
        <h4 className="font-bold text-zinc-900 flex items-center gap-2">
          <Mail className="w-4 h-4 text-emerald-600" />
          E-mails do Clube
        </h4>
        <p className="text-xs text-zinc-500 mt-1">
          Lâmpada queimada, quadra sem manutenção, quadra suja e outros problemas chegam também por e-mail, sem o nome de quem avisou.
        </p>
        {saved !== undefined && (
          <p className={`text-xs font-bold mt-2 break-words ${saved ? 'text-emerald-700' : 'text-amber-700'}`}>
            {saved ? `Ativo: ${saved.join(', ')}` : 'Ainda não configurado'}
          </p>
        )}
      </div>

      <label className="block text-xs font-medium text-zinc-500">
        E-mails que vão receber, um por linha
        <textarea
          rows={3}
          value={to}
          onChange={e => setTo(e.target.value)}
          placeholder={'clube@exemplo.com\ndiretoria@exemplo.com'}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          className="mt-2 w-full text-sm text-zinc-900 bg-white border border-zinc-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 px-3 py-2"
        />
      </label>

      {/* type="text": num campo de senha o navegador colocaria sozinho a senha do app. */}
      <label className="block text-xs font-medium text-zinc-500">
        Senha de app do Gmail do clube
        <input
          type="text"
          value={key}
          onChange={e => setKey(e.target.value)}
          placeholder={saved ? 'Já salva. Cole outra só para trocar.' : '16 letras'}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required={!saved}
          className="mt-2 w-full text-sm text-zinc-900 bg-white border border-zinc-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 px-3 py-2"
        />
      </label>

      <p className="text-xs text-zinc-500">
        Os avisos saem de <strong>tennisffc2@gmail.com</strong>. Entre nessa conta, abra{' '}
        <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="font-bold text-emerald-700 underline">Senhas de app</a>{' '}
        (precisa da verificação em duas etapas ligada), crie uma e cole aqui. Não use a senha normal da conta.
      </p>

      <button
        type="submit"
        disabled={busy}
        className="w-full sm:w-auto px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 transition-all shadow-sm disabled:opacity-50"
      >
        Salvar e enviar teste
      </button>

      {result && (
        <p role="status" className={`text-xs font-bold break-words ${result.ok ? 'text-emerald-700' : 'text-red-700'}`}>{result.text}</p>
      )}
    </form>
  );
}
