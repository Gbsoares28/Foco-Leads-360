import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import {
  buildApproachScript,
  LEAD_SCRIPT_VARIANTS,
  type LeadDiagnosisInput,
  type LeadScriptVariantId,
} from '../lib/script-origem';

/**
 * Script de primeiro contato adaptado à origem/diagnóstico do lead.
 * Mostra qual variante foi aplicada e por quê, permite trocar a variante
 * manualmente e editar o texto antes de enviar. Envio individual e revisado
 * pelo link do WhatsApp — nada automático em massa.
 */
export function ApproachScriptPanel({
  lead,
  operatorName,
  operatorCity,
  minisiteUrl,
  whatsapp,
  onSent,
}: {
  lead: LeadDiagnosisInput;
  operatorName?: string;
  operatorCity?: string;
  minisiteUrl?: string;
  whatsapp?: string;
  onSent?: () => void;
}) {
  const [override, setOverride] = useState<LeadScriptVariantId | ''>('');
  const [editedText, setEditedText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const leadKey = `${lead.name || ''}|${lead.website || ''}|${lead.instagram || ''}`;
  useEffect(() => {
    setOverride('');
    setEditedText(null);
  }, [leadKey]);

  const script = useMemo(
    () =>
      buildApproachScript({
        ...lead,
        operatorName,
        operatorCity,
        minisiteUrl,
        variantOverride: override,
      }),
    [lead, operatorName, operatorCity, minisiteUrl, override]
  );

  const text = editedText ?? script.text;
  const digits = String(whatsapp || '').replace(/\D/g, '');
  const waDigits = digits && !digits.startsWith('55') ? `55${digits}` : digits;
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  return (
    <div className="rounded-xl border border-[#C9DEFB] bg-[#EEF5FF] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#10253D]">
          Script adaptado à origem do lead
        </p>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#C9DEFB] text-[#274B73]">
          {script.variantLabel}
        </span>
      </div>
      <p className="text-[11px] text-[#274B73] leading-relaxed">
        <span className="font-semibold">Origem:</span> {script.originLabel} ·{' '}
        <span className="font-semibold">Diagnóstico:</span> {script.diagnosisLabel}
        <br />
        {script.reason}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[11px] font-semibold text-[#10253D]">
          Variante:
        </label>
        <select
          value={override}
          onChange={(e) => {
            setOverride(e.target.value as LeadScriptVariantId | '');
            setEditedText(null);
          }}
          className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white text-[#10253D]"
        >
          <option value="">Automática (pela origem/diagnóstico)</option>
          {LEAD_SCRIPT_VARIANTS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
        {editedText !== null && editedText !== script.text && (
          <button
            type="button"
            onClick={() => setEditedText(null)}
            className="text-[11px] font-semibold text-[#1677F2] hover:underline cursor-pointer"
          >
            Voltar ao texto gerado
          </button>
        )}
      </div>
      <textarea
        rows={7}
        value={text}
        onChange={(e) => setEditedText(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-[#10253D] leading-relaxed"
        aria-label="Mensagem de abordagem adaptada (editável)"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#10253D] cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copiado' : 'Copiar mensagem'}
        </button>
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onSent}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-semibold"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          Abrir no WhatsApp
        </a>
        {!digits && (
          <span className="text-[11px] text-amber-700 self-center">
            Sem WhatsApp cadastrado — o link abre para você escolher o contato.
          </span>
        )}
      </div>
    </div>
  );
}
