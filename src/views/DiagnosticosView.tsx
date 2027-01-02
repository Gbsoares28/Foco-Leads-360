import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  ExternalLink,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { LocalIntelligencePanel } from './LocalIntelligencePanel';
import {
  buildGoogleHealthReportText,
  buildWhatsappSendUrl,
  type GoogleHealthItem,
  type GoogleHealthReport,
  type GoogleHealthStatus,
} from '../lib/google-health';
import { buildProposals } from '../lib/local-intelligence';
import { buildDiagnosticPdf, diagnosticPdfFilename, loadLogoJpeg } from '../lib/report-pdf';
import { defaultReportSelection } from '../lib/report-premium';

interface BusinessOption {
  id: number;
  name: string;
  category: string;
  city: string;
  neighborhood: string;
  phone: string;
  whatsapp: string;
  googlePlaceId?: string | null;
}

interface DiagnosticPlace {
  placeId: string;
  name: string;
  category: string;
  address: string;
  phone: string;
  whatsappCandidate: string;
  website: string;
  googleMapsUrl: string;
  rating: number | null;
  userRatingCount: number | null;
  photosCount: number;
  weekdayDescriptions: string[];
}

interface DiagnosticCandidate {
  placeId: string;
  name: string;
  category: string;
  address: string;
  rating: number | null;
  userRatingCount: number | null;
}

interface DiagnosticResponse {
  business: { id: number; name: string; phone: string; whatsapp: string } | null;
  place: DiagnosticPlace;
  candidates: DiagnosticCandidate[];
  report: GoogleHealthReport;
}

const STATUS_STYLE: Record<GoogleHealthStatus, { label: string; classes: string }> = {
  ok: { label: 'OK', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  atencao: { label: 'Atenção', classes: 'bg-amber-50 text-amber-700 border-amber-200' },
  critico: { label: 'Crítico', classes: 'bg-red-50 text-red-700 border-red-200' },
  nao_verificavel: {
    label: 'Verificar na ficha',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export function DiagnosticosView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { apiFetch, showDemoData, isDemoSession } = useAuth();
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [businessId, setBusinessId] = useState<string>('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosticResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState('');

  useEffect(() => {
    apiFetch<{ items: BusinessOption[] }>(`/api/businesses?demo=${showDemoData}`)
      .then((res) => setBusinesses(res.items || []))
      .catch(() => setBusinesses([]));
  }, [apiFetch, showDemoData]);

  const runDiagnostic = useCallback(
    async (params: { businessId?: number; placeId?: string; query?: string }) => {
      setLoading(true);
      setError(null);
      setCopied(false);
      try {
        const res = await apiFetch<DiagnosticResponse>('/api/diagnosticos/google', {
          method: 'POST',
          body: JSON.stringify({ ...params, isDemo: showDemoData }),
        });
        setResult(res);
        setSelectedIds(res.report.suggestedItemIds);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao diagnosticar a ficha.');
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, showDemoData]
  );

  const reportText = useMemo(() => {
    if (!result) return '';
    return buildGoogleHealthReportText({
      businessName: result.place.name,
      score: result.report.score,
      gradeLabel: result.report.gradeLabel,
      items: result.report.items,
      selectedIds,
      googleMapsUrl: result.place.googleMapsUrl,
    });
  }, [result, selectedIds]);

  const clientPhone =
    result?.business?.whatsapp ||
    result?.place.whatsappCandidate ||
    result?.business?.phone ||
    result?.place.phone ||
    '';
  const whatsappUrl = result ? buildWhatsappSendUrl(clientPhone, reportText) : null;

  const downloadDiagnosticPdf = async () => {
    if (!result) return;
    setPdfBusy(true); setPdfMsg('');
    try {
      const selected = result.report.items.filter((i) => selectedIds.includes(i.id));
      const problems = selected.map((i) => ({
        id: i.id, label: i.label,
        priority: i.status === 'critico' ? 'critico' : i.status === 'atencao' ? 'alta' : i.status === 'ok' ? 'conforme' : 'media',
        evidence: i.evidence, recommendation: i.recommendation,
      }));
      const reportInput = {
        businessName: result.place.name, category: result.place.category,
        healthScore: result.report.score, opportunity: 0, confidence: 0,
        problems: problems as any, services: [],
      };
      const logoJpeg = await loadLogoJpeg(`${window.location.origin}/brand/foco-leads-360-logo.png`);
      const bytes = buildDiagnosticPdf({
        analysis: {
          businessName: result.place.name,
          place: { ...result.place, city: '', neighborhood: '' },
          audit: { healthScore: result.report.score, problems },
          proposals: buildProposals(reportInput as any),
          services: [],
        },
        selection: { ...defaultReportSelection(), oportunidade: false, concorrentes: false, geogrid: false, reputacao: false, servicos: false, metodologia: false },
        proposalTier: 'Intermediária',
        dateLabel: new Date().toLocaleDateString('pt-BR'),
        logoJpeg,
      });
      const file = new File([bytes.buffer as ArrayBuffer], diagnosticPdfFilename(result.place.name), { type: 'application/pdf' });
      const text = `Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro. Preparei o diagnóstico da ${result.place.name} em PDF. Posso te mostrar a prévia sem compromisso?`;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'Diagnóstico LinkFoco', text, files: [file] }).catch(() => undefined);
        setPdfMsg('Compartilhamento aberto com o PDF anexado. O botão de WhatsApp dentro do PDF já identifica a empresa no retorno.');
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url; link.download = file.name; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setPdfMsg('PDF baixado com logo, telefone (21) 96691-6592 e botão de WhatsApp clicável. Anexe o arquivo na conversa com o dono da empresa.');
      }
    } catch {
      setPdfMsg('Não consegui gerar o PDF agora. Tente de novo em instantes.');
    } finally { setPdfBusy(false); }
  };

  const toggleItem = (id: string) =>
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const itemRow = (item: GoogleHealthItem) => {
    const style = STATUS_STYLE[item.status];
    const checked = selectedIds.includes(item.id);
    return (
      <label
        key={item.id}
        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer ${
          checked ? 'border-[#1677F2] bg-blue-50/50' : 'border-slate-200 bg-white'
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleItem(item.id)}
          className="mt-1 rounded border-slate-300 shrink-0"
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[#10253D]">{item.label}</span>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${style.classes}`}
            >
              {style.label}
            </span>
          </span>
          <span className="block text-xs text-slate-600 mt-1">{item.evidence}</span>
          <span className="block text-xs text-slate-500 mt-0.5">{item.impact}</span>
          <span className="block text-xs font-medium text-[#10253D] mt-1">
            Como resolvemos: {item.recommendation}
          </span>
        </span>
      </label>
    );
  };

  return (
    <div className="space-y-6">
      <LocalIntelligencePanel onNavigate={onNavigate} />
      <div>
        <div className="text-xs font-semibold text-[#1677F2]">Diagnósticos</div>
        <h1 className="mt-1 text-2xl font-bold text-[#10253D] tracking-tight">
          Saúde da empresa no Google
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-3xl">
          Análise prévia da ficha do Google para argumentação de venda: score de 0 a 100 e os
          pontos que podem ser melhorados para a empresa aparecer mais nas buscas. Selecione só
          os itens que quer mostrar ao cliente e envie o relatório pelo WhatsApp.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#10253D] mb-1">
              Empresa cadastrada
            </label>
            <select
              value={businessId}
              onChange={(e) => setBusinessId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-[#10253D]"
            >
              <option value="">Selecione uma empresa…</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.city ? ` · ${b.city}` : ''}
                  {b.googlePlaceId ? '' : ' (sem ficha vinculada)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#10253D] mb-1">
              Ou buscar pelo nome + cidade/bairro
            </label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ex: Animal Ville Pet Shop Vila Isabel Rio de Janeiro"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10253D] focus:outline-none focus:border-[#1677F2]"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || (!businessId && !query.trim())}
            onClick={() =>
              runDiagnostic(
                businessId ? { businessId: Number(businessId) } : { query: query.trim() }
              )
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <Activity className="w-4 h-4" />
            <span>{loading ? 'Analisando a ficha…' : 'Analisar ficha do Google'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/empresas')}
            className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#10253D] cursor-pointer"
          >
            Cadastrar empresa
          </button>
          {isDemoSession && (
            <span className="text-xs text-slate-500">
              Sessão de demonstração: empresas de demonstração.
            </span>
          )}
        </div>
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      {result && (
        <>
          {result.candidates.length > 1 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="text-sm font-bold text-[#10253D]">
                Ficha analisada: {result.place.name}
              </div>
              <p className="text-xs text-slate-500">
                Não é essa empresa? Escolha outra ficha encontrada:
              </p>
              <div className="flex flex-wrap gap-2">
                {result.candidates.map((c) => (
                  <button
                    key={c.placeId}
                    type="button"
                    disabled={loading || c.placeId === result.place.placeId}
                    onClick={() => runDiagnostic({ placeId: c.placeId })}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#10253D] cursor-pointer disabled:opacity-50 text-left"
                  >
                    {c.name}
                    {c.rating != null ? ` · ${c.rating.toFixed(1)}★ (${c.userRatingCount ?? 0})` : ''}
                    <span className="block font-normal text-slate-500">{c.address}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Score de saúde
              </div>
              <div className="flex items-end gap-2">
                <span className="text-5xl font-extrabold text-[#10253D] tabular-nums">
                  {result.report.score}
                </span>
                <span className="text-sm font-semibold text-slate-500 pb-1.5">/ 100</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    result.report.score >= 80
                      ? 'bg-emerald-500'
                      : result.report.score >= 60
                        ? 'bg-amber-400'
                        : result.report.score >= 40
                          ? 'bg-orange-500'
                          : 'bg-red-500'
                  }`}
                  style={{ width: `${result.report.score}%` }}
                />
              </div>
              <div className="text-sm font-bold text-[#10253D]">{result.report.gradeLabel}</div>
              <dl className="text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
                <div>
                  <dt className="font-semibold text-[#10253D]">{result.place.name}</dt>
                  <dd>{result.place.category}</dd>
                  <dd>{result.place.address}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Nota / avaliações</dt>
                  <dd className="font-semibold tabular-nums">
                    {result.place.rating != null
                      ? `${result.place.rating.toFixed(1)}★ · ${result.place.userRatingCount ?? 0}`
                      : 'Sem nota'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>Fotos retornadas</dt>
                  <dd className="font-semibold tabular-nums">{result.place.photosCount}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Horário</dt>
                  <dd className="font-semibold">
                    {result.place.weekdayDescriptions.length > 0
                      ? `${result.place.weekdayDescriptions.length} dia(s)`
                      : 'Não informado'}
                  </dd>
                </div>
              </dl>
              {result.place.googleMapsUrl && (
                <a
                  href={result.place.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1677F2] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir a ficha no Google para conferir postagens, vídeos, 360º e respostas
                </a>
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Postagens, vídeos, fotos 360º e respostas às avaliações não são expostos pela
                API do Google: aparecem como “verificar na ficha”, nunca como ausência
                confirmada. Confira antes de afirmar ao cliente.
              </p>
            </div>

            <div className="lg:col-span-2 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#10253D]">
                  Pontos da análise, selecione o que vai no relatório ({selectedIds.length}{' '}
                  selecionado(s))
                </h2>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(result.report.suggestedItemIds)}
                    className="font-semibold text-[#1677F2] hover:underline cursor-pointer"
                  >
                    Só problemas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(result.report.items.map((i) => i.id))}
                    className="font-semibold text-[#1677F2] hover:underline cursor-pointer"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="font-semibold text-slate-500 hover:underline cursor-pointer"
                  >
                    Nenhum
                  </button>
                </div>
              </div>
              {result.report.items.map(itemRow)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#10253D]">
                Relatório para o cliente (só os itens selecionados)
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(reportText);
                    setCopied(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#10253D] cursor-pointer"
                >
                  {copied ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copiado' : 'Copiar texto'}</span>
                </button>
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={downloadDiagnosticPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B5FFF] hover:bg-[#0a4fd6] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{pdfBusy ? 'Gerando PDF…' : 'Enviar diagnóstico em PDF'}</span>
                </button>
                {whatsappUrl ? (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Enviar no WhatsApp do cliente</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 text-slate-500 text-xs font-semibold">
                    <Search className="w-3.5 h-3.5" />
                    Sem telefone/WhatsApp identificado, copie o texto
                  </span>
                )}
              </div>
            </div>
            {pdfMsg && <p className="text-xs bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 text-[#10253D]">{pdfMsg}</p>}
            <pre className="whitespace-pre-wrap text-sm text-slate-700 bg-slate-50 border border-slate-100 rounded-xl p-4 font-sans leading-relaxed">
              {reportText}
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
