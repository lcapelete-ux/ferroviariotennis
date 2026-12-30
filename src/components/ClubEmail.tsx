import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { clubEmail, saveClubEmail } from '../avisos';

/** Ajustes do admin: para onde vão, por e-mail, os problemas que os sócios avisam. */
export default function ClubEmail() {
  const [saved, setSaved] = useState<string | null>(); // undefined: ainda não se sabe
  const [to, setTo] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(true);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    clubEmail()
      .then(({ to }) => { setSaved(to); setTo(to ?? ''); })
      .catch(err => setResult({ ok: false, text: err.message }))
      .finally(() => setBusy(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const { to: address } = await saveClubEmail(to, key);
      setSaved(address);
      setKey('');
      setResult({ ok: true, text: `Pronto! Enviei um e-mail de teste para ${address}. Se não achar, olhe no spam.` });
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
          E-mail do Clube
        </h4>
        <p className="text-xs text-zinc-500 mt-1">
          Lâmpada queimada, quadra sem manutenção, quadra suja e outros problemas chegam também neste e-mail, sem o nome de quem avisou.
        </p>
        {saved !== undefined && (
          <p className={`text-xs font-bold mt-2 ${saved ? 'text-emerald-700' : 'text-amber-700'}`}>
            {saved ? `Ativo: ${saved}` : 'Ainda não configurado'}
          </p>
        )}
      </div>

      <label className="block text-xs font-medium text-zinc-500">
        E-mail que vai receber
        <input
          type="email"
          value={to}
          onChange={e => setTo(e.target.value)}
          placeholder="clube@gmail.com"
          autoComplete="off"
          required
          className="mt-2 w-full text-sm text-zinc-900 bg-white border border-zinc-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 px-3 py-2"
        />
      </label>

      {/* type="text": num campo de senha o navegador colocaria sozinho a senha do app. */}
      <label className="block text-xs font-medium text-zinc-500">
        Chave do Resend
        <input
          type="text"
          value={key}
          onChange={e => setKey(e.target.value)}
          placeholder={saved ? 'Já salva. Cole outra só para trocar.' : 're_...'}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required={!saved}
          className="mt-2 w-full text-sm text-zinc-900 bg-white border border-zinc-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 px-3 py-2"
        />
      </label>

      <p className="text-xs text-zinc-500">
        O Resend é o serviço que envia os e-mails, grátis até 100 por dia. Crie a conta em{' '}
        <a href="https://resend.com/signup" target="_blank" rel="noopener noreferrer" className="font-bold text-emerald-700 underline">resend.com</a>{' '}
        <strong>com este mesmo e-mail</strong>, abra <strong>API Keys</strong>, crie uma chave e cole aqui.
      </p>

      <button
        type="submit"
        disabled={busy}
        className="w-full sm:w-auto px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 transition-all shadow-sm disabled:opacity-50"
      >
        Salvar e enviar teste
      </button>

      {result && (
        <p role="status" className={`text-xs font-bold ${result.ok ? 'text-emerald-700' : 'text-red-700'}`}>{result.text}</p>
      )}
    </form>
  );
}
