import { useState } from 'react';
import { CheckCircle2, Circle, Copy, Hand, PlugZap } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface SetupStep {
  id: string;
  title: string;
  status: 'concluida' | 'pendente' | 'acao_gabriel';
  detail: string;
}

interface Setup {
  configured?: boolean;
  missing?: string[];
  webhookUrl?: string;
  steps?: SetupStep[];
}

const STATUS_LABEL: Record<SetupStep['status'], string> = {
  concluida: 'Concluída',
  pendente: 'Pendente',
  acao_gabriel: 'Precisa de você',
};

// Guia de ligação do WhatsApp autônomo: status real por etapa vindo do
// backend (só nomes de Secrets, nunca valores) e teste de conexão real.
export function WhatsAppSetupGuide({ setup }: { setup?: Setup | null }) {
  const { apiFetch } = useAuth();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState('');
  const [copied, setCopied] = useState(false);
  if (!setup?.steps?.length) return null;

  const test = async () => {
    setTesting(true);
    setResult('');
    try {
      const data = await apiFetch<{ ok: boolean; message: string; displayPhoneNumber?: string; verifiedName?: string }>(
        '/api/integracoes/whatsapp/test',
        { method: 'POST', body: JSON.stringify({}) },
      );
      setResult(
        data.ok && data.displayPhoneNumber
          ? `${data.message} Número: ${data.displayPhoneNumber}${data.verifiedName ? ` (${data.verifiedName})` : ''}.`
          : data.message,
      );
    } catch (err) {
      setResult(err instanceof Error ? err.message : 'Não foi possível testar agora.');
    } finally {
      setTesting(false);
    }
  };

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(setup.webhookUrl || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard indisponível */ }
  };

  return (
    <div className="mt-3 space-y-2">
      {setup.steps.map((step) => (
        <div key={step.id} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
          <p className="flex items-center gap-2 text-[13px] font-bold text-[#10253D]">
            {step.status === 'concluida'
              ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              : step.status === 'acao_gabriel'
                ? <Hand className="w-4 h-4 text-amber-600 shrink-0" />
                : <Circle className="w-4 h-4 text-slate-400 shrink-0" />}
            {step.title}
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${step.status === 'concluida' ? 'bg-emerald-100 text-emerald-800' : step.status === 'acao_gabriel' ? 'bg-amber-100 text-amber-900' : 'bg-slate-200 text-slate-700'}`}>
              {STATUS_LABEL[step.status]}
            </span>
          </p>
          <p className="text-xs text-slate-600 mt-1">{step.detail}</p>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={test}
          disabled={testing}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0B5FFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4FD6] disabled:opacity-50 cursor-pointer"
        >
          <PlugZap className="w-4 h-4" /> {testing ? 'Testando no Zernio…' : 'Testar conexão'}
        </button>
        {setup.webhookUrl && (
          <button
            type="button"
            onClick={copyWebhook}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#0B5FFF] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> {copied ? 'URL copiada' : 'Copiar URL do webhook'}
          </button>
        )}
      </div>
      {result && <p className="text-xs text-slate-700 bg-blue-50 border border-blue-100 rounded-xl p-2">{result}</p>}
    </div>
  );
}
