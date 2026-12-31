import { useEffect, useRef, useState } from 'react';
import { Loader2, Pencil, Sparkles } from 'lucide-react';

type ApiFetch = <T = unknown>(url: string, options?: RequestInit) => Promise<T>;

interface ExistingMinisite { id: number; slug: string; status: string; title: string }

/**
 * Botão único "Criar minisite" de todos os cartões da Pesquisa (Google e
 * Instagram, filtros/páginas/carregados depois): mesma regra em todo lugar,
 * sem depender de @, com anti-clique repetido, minisite vinculado abrindo o
 * existente (e criar outro quando o fluxo permite) e motivo visível quando
 * permissão/limite impede.
 */
export function CreateMinisiteButton({
  apiFetch,
  canAct,
  disabledReason,
  placeId,
  handle,
  label = 'Criar minisite',
  onCreate,
  onNavigate,
}: {
  apiFetch: ApiFetch;
  canAct: boolean;
  disabledReason?: string;
  placeId?: string;
  handle?: string;
  label?: string;
  onCreate: () => Promise<void> | void;
  onNavigate: (path: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState<ExistingMinisite | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!canAct || (!placeId && !handle)) return;
    let cancelled = false;
    const qs = new URLSearchParams();
    if (placeId) qs.set('placeId', placeId);
    if (handle) qs.set('handle', handle);
    apiFetch<{ minisite: ExistingMinisite | null }>(`/api/minisites/lookup?${qs.toString()}`)
      .then((res) => { if (!cancelled) setExisting(res.minisite); })
      .catch(() => { /* lookup é auxiliar: criar continua disponível */ });
    return () => { cancelled = true; };
  }, [apiFetch, canAct, placeId, handle]);

  const runCreate = async () => {
    if (busyRef.current || !canAct) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onCreate();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (!canAct) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
        <button
          type="button" disabled
          title={disabledReason || 'Sem permissão para criar minisite'}
          className="inline-flex min-w-0 items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-300 text-white text-xs font-semibold cursor-not-allowed break-words text-left"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" /> {label}
        </button>
        <span className="text-[11px] text-slate-500 break-words">
          {disabledReason || 'Entre com uma conta autorizada para criar.'}
        </span>
      </span>
    );
  }

  if (existing) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => onNavigate(`/minisites/${existing.id}/editar`)}
          className="inline-flex min-w-0 items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-xs font-semibold cursor-pointer break-words text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1677F2]"
        >
          <Pencil className="w-3.5 h-3.5 shrink-0" /> Abrir minisite existente
        </button>
        <button
          type="button" disabled={busy} onClick={runCreate}
          className="inline-flex min-w-0 items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#10253D] text-xs font-semibold cursor-pointer disabled:opacity-60 break-words text-left"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Sparkles className="w-3.5 h-3.5 shrink-0" />}
          {busy ? 'Criando…' : 'Criar outro minisite'}
        </button>
      </span>
    );
  }

  return (
    <button
      type="button" disabled={busy} onClick={runCreate}
      className="inline-flex min-w-0 items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 break-words text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1677F2]"
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Sparkles className="w-3.5 h-3.5 shrink-0" />}
      {busy ? 'Criando minisite…' : label}
    </button>
  );
}
