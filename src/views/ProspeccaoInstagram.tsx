import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Printer,
  Search,
  Sparkles,
  Star,
  UserPlus,
} from 'lucide-react';
import { InstagramLogo } from '../components/SocialIcons';
import { CreateMinisiteButton } from '../components/CreateMinisiteButton';
import {
  buildGoogleHealthReportText,
  buildWhatsappSendUrl,
  type GoogleHealthStatus,
} from '../lib/google-health';
import {
  BIO_LINK_CATEGORY_LABEL,
  type BioLinkCategory,
  type ProspectInstagramResult,
} from '../lib/prospeccao-instagram';

type ApiFetch = <T = unknown>(url: string, options?: RequestInit) => Promise<T>;

const inputClass =
  'w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10253D] placeholder:text-slate-400 focus:outline-none focus:border-[#1677F2]';
const labelClass = 'block text-xs font-semibold text-[#10253D] mb-1';

const CATEGORY_BADGE: Record<BioLinkCategory, string> = {
  sem_link: 'bg-red-50 text-red-700 border-red-200',
  somente_whatsapp: 'bg-amber-50 text-amber-800 border-amber-200',
  encurtador: 'bg-orange-50 text-orange-800 border-orange-200',
  site_proprio: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  nao_analisado: 'bg-slate-100 text-slate-600 border-slate-200',
};

const STATUS_BADGE: Record<GoogleHealthStatus, { label: string; className: string }> = {
  ok: { label: 'OK', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  atencao: { label: 'Atenção', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  critico: { label: 'Crítico', className: 'bg-red-50 text-red-700 border-red-200' },
  nao_verificavel: {
    label: 'Conferir na ficha',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function ProspeccaoInstagram({
  apiFetch,
  showDemoData,
  canAct,
  onNavigate,
}: {
  apiFetch: ApiFetch;
  showDemoData: boolean;
  canAct: boolean;
  onNavigate: (path: string) => void;
}) {
  const [stateUf, setStateUf] = useState('');
  const [city, setCity] = useState('');
  const [niche, setNiche] = useState('');
  const [bairro, setBairro] = useState('');
  const [subBairro, setSubBairro] = useState('');
  const [handlesManuais, setHandlesManuais] = useState('');

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [results, setResults] = useState<ProspectInstagramResult[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [searched, setSearched] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<BioLinkCategory | 'todas'>('todas');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedItems, setSelectedItems] = useState<Record<string, string[]>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visibleResults = useMemo(
    () =>
      categoryFilter === 'todas'
        ? results
        : results.filter((r) => r.bioLink.category === categoryFilter),
    [results, categoryFilter]
  );

  const counts = useMemo(() => {
    const map = new Map<BioLinkCategory, number>();
    for (const r of results) map.set(r.bioLink.category, (map.get(r.bioLink.category) || 0) + 1);
    return map;
  }, [results]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showDemoData && !city.trim() && !handlesManuais.trim()) {
      setError('Informe cidade e nicho para descobrir empresas, ou cole @ manuais para analisar.');
      return;
    }
    if (!showDemoData && city.trim() && !niche.trim()) {
      setError('Informe o nicho / segmento da busca.');
      return;
    }
    setSearching(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        results: ProspectInstagramResult[];
        notes?: string[];
      }>('/api/prospeccao/instagram/buscar', {
        method: 'POST',
        body: JSON.stringify({
          state: stateUf.trim(),
          city: city.trim(),
          niche: niche.trim(),
          bairro: bairro.trim(),
          subBairro: subBairro.trim(),
          handlesManuais: handlesManuais.trim(),
          isDemo: showDemoData,
        }),
      });
      const found = res.results || [];
      setResults(found);
      setNotes(res.notes || []);
      setSearched(true);
      setCategoryFilter('todas');
      setExpandedId(null);
      const initial: Record<string, string[]> = {};
      for (const r of found) {
        if (r.googleHealth) initial[r.id] = [...r.googleHealth.suggestedItemIds];
      }
      setSelectedItems(initial);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro na prospecção pelo Instagram.');
    } finally {
      setSearching(false);
    }
  };

  const toggleItem = (resultId: string, itemId: string) => {
    setSelectedItems((prev) => {
      const current = prev[resultId] || [];
      return {
        ...prev,
        [resultId]: current.includes(itemId)
          ? current.filter((i) => i !== itemId)
          : [...current, itemId],
      };
    });
  };

  const reportText = (item: ProspectInstagramResult): string => {
    if (!item.googleHealth) return '';
    return buildGoogleHealthReportText({
      businessName: item.businessName,
      score: item.googleHealth.score,
      gradeLabel: item.googleHealth.gradeLabel,
      items: item.googleHealth.items,
      selectedIds: selectedItems[item.id] || [],
      googleMapsUrl: item.googleMapsUrl || undefined,
      instagramHandle: item.profile?.username,
    });
  };

  const handleCopyReport = async (item: ProspectInstagramResult) => {
    try {
      await navigator.clipboard.writeText(reportText(item));
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2500);
    } catch {
      setError('Não foi possível copiar automaticamente. Selecione o texto da prévia e copie.');
    }
  };

  const handlePrintReport = (item: ProspectInstagramResult) => {
    const win = window.open('', '_blank', 'width=820,height=1000');
    if (!win) {
      setError('O navegador bloqueou a janela de impressão. Permita pop-ups para imprimir/salvar em PDF.');
      return;
    }
    const text = escapeHtml(reportText(item));
    win.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Análise da ficha no Google — ${escapeHtml(item.businessName)}</title>
<style>body{font-family:system-ui,sans-serif;color:#10253D;margin:40px;line-height:1.55}
h1{font-size:20px;margin:0 0 4px}p.sub{color:#64748B;font-size:13px;margin:0 0 20px}
pre{white-space:pre-wrap;font:inherit;font-size:14px}</style></head>
<body><h1>Análise da ficha no Google</h1>
<p class="sub">${escapeHtml(item.businessName)}${item.profile ? ` · @${escapeHtml(item.profile.username)}` : ''}</p>
<pre>${text}</pre>
<script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  const handleCreateMinisite = (item: ProspectInstagramResult) => {
    try {
      if (item.profile) {
        // @ opcional já preenchido no mesmo formulário de criação.
        sessionStorage.setItem('foco:prefill-instagram-handle', `@${item.profile.username}`);
      } else {
        // Sem @: mesmo formulário, com os dados disponíveis da empresa.
        sessionStorage.setItem('foco:prefill-business', JSON.stringify({
          name: item.businessName,
          category: item.category || niche || '',
          city: item.city || city,
          address: item.address || '',
          phone: item.phone || '',
          whatsapp: item.whatsapp || '',
          website: item.website || '',
          googleMapsUrl: item.googleMapsUrl || '',
          googlePlaceId: item.placeId || '',
        }));
      }
    } catch {
      // storage unavailable: operator can fill the form manually
    }
    onNavigate('/criar-minisite');
  };

  const handleSendToLeads = async (item: ProspectInstagramResult) => {
    if (!canAct) {
      setError('Entre com sua conta autorizada para salvar leads no CRM.');
      return;
    }
    setBusyId(`lead-${item.id}`);
    setError(null);
    try {
      const place = (item.place || {}) as Record<string, unknown>;
      await apiFetch('/api/crm/leads', {
        method: 'POST',
        body: JSON.stringify({
          stage: 'novo',
          serviceName: 'Minisite comercial',
          estimatedValue: 9700,
          leadScore: item.opportunityScore,
          competitorName: String(place.competitorName || ''),
          competitorReviews: Number(place.competitorReviews || 0),
          gapReviews: Number(place.gapReviews || 0),
          notes: [
            item.profile ? `Instagram @${item.profile.username}` : 'Sem @ localizado',
            item.bioLink.label,
            item.googleHealth
              ? `Saúde no Google ${item.googleHealth.score}/100`
              : 'Sem ficha do Google analisada',
            ...item.opportunityReasons,
          ].join(' · '),
          isDemo: showDemoData,
          businessPayload: {
            name: item.businessName,
            category: item.category || niche || 'Empresa local',
            city: item.city || city,
            neighborhood: item.neighborhood || bairro,
            state: item.state || stateUf,
            address: item.address || '',
            phone: item.phone || '',
            whatsapp: item.whatsapp || '',
            website: item.website || item.profile?.websiteUrl || '',
            googleMapsUrl: item.googleMapsUrl || '',
            googlePlaceId: item.placeId || undefined,
            sourceMetadata: {
              origin: 'instagram_prospeccao',
              instagramHandle: item.profile?.username || '',
              bioLinkCategory: item.bioLink.category,
              bioLinkUrl: item.bioLink.url || '',
              googleHealthScore: item.googleHealth?.score ?? null,
              rating: item.rating,
              userRatingCount: item.userRatingCount,
            },
          },
        }),
      });
      setSentIds((prev) => ({ ...prev, [item.id]: true }));
      setFeedback(`${item.businessName} adicionado ao Painel CRM.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar lead para o CRM.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-[#EEF5FF] border border-[#C9DEFB] rounded-xl px-4 py-3 text-xs text-[#274B73]">
        A API oficial da Meta não busca contas por nicho ou bairro. Aqui as empresas são
        descobertas pelo Google Places (nicho + bairro/sub-bairro + cidade), o @ é localizado em
        fontes públicas — ficha do Google, site da empresa ou @ que você colar — e o perfil é
        analisado pela consulta oficial. Sem raspagem do Instagram.
      </div>

      <form
        onSubmit={handleSearch}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div>
            <label className={labelClass}>Nicho</label>
            <input
              type="text" value={niche} onChange={(e) => setNiche(e.target.value)}
              placeholder="Ex: Barbearia, Pet shop, Dentista" className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Cidade</label>
            <input
              type="text" value={city} onChange={(e) => setCity(e.target.value)}
              placeholder="Ex: Rio de Janeiro" className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              Estado <span className="text-slate-400 font-normal">(opcional)</span>
            </label>
            <input
              type="text" value={stateUf} onChange={(e) => setStateUf(e.target.value)}
              placeholder="Ex: RJ" className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              Bairro <span className="text-slate-400 font-normal">(opcional)</span>
            </label>
            <input
              type="text" value={bairro} onChange={(e) => setBairro(e.target.value)}
              placeholder="Ex: Tijuca" className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              Sub-bairro <span className="text-slate-400 font-normal">(opcional)</span>
            </label>
            <input
              type="text" value={subBairro} onChange={(e) => setSubBairro(e.target.value)}
              placeholder="Ex: Praça Saens Peña" className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              @ manuais <span className="text-slate-400 font-normal">(opcional, um por linha)</span>
            </label>
            <textarea
              value={handlesManuais} onChange={(e) => setHandlesManuais(e.target.value)}
              placeholder={'@empresa1\n@empresa2'} rows={2}
              className={`${inputClass} resize-y`}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            {showDemoData
              ? 'Modo Demonstração: resultados fictícios cobrindo sem link, só WhatsApp, encurtador, site próprio e fichas fraca/forte.'
              : 'Até 20 empresas por busca. A análise de cada perfil pode levar alguns segundos.'}
          </p>
          <button
            type="submit" disabled={searching}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 break-words text-left min-w-0"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>{searching ? 'Analisando perfis…' : 'Buscar no Instagram'}</span>
          </button>
        </div>
        {searching && (
          <p className="text-xs text-slate-500">
            Descobrindo empresas no Google, localizando o @ em fontes públicas e analisando cada
            perfil e a ficha do Google…
          </p>
        )}
      </form>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {feedback}
          </span>
          <button
            type="button" onClick={() => onNavigate('/crm')}
            className="font-semibold underline cursor-pointer"
          >
            Abrir Painel CRM
          </button>
        </div>
      )}
      {notes.map((note) => (
        <p key={note} className="text-xs text-slate-500">{note}</p>
      ))}

      {searched && results.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button" onClick={() => setCategoryFilter('todas')}
            className={`px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${
              categoryFilter === 'todas'
                ? 'bg-[#10253D] text-white border-[#10253D]'
                : 'bg-white text-slate-600 border-slate-300'
            }`}
          >
            Todas ({results.length})
          </button>
          {(Object.keys(BIO_LINK_CATEGORY_LABEL) as BioLinkCategory[])
            .filter((cat) => (counts.get(cat) || 0) > 0)
            .map((cat) => (
              <button
                key={cat} type="button" onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#10253D] text-white border-[#10253D]'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {BIO_LINK_CATEGORY_LABEL[cat]} ({counts.get(cat)})
              </button>
            ))}
        </div>
      )}

      {searching ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : visibleResults.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleResults.map((item) => {
            const expanded = expandedId === item.id;
            const health = item.googleHealth;
            const selected = selectedItems[item.id] || [];
            const whatsappUrl = health
              ? buildWhatsappSendUrl(item.whatsapp || item.phone, reportText(item))
              : null;
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
              >
                <div className="flex items-start gap-3">
                  {item.profile?.profileImageUrl ? (
                    <img
                      src={item.profile.profileImageUrl}
                      alt=""
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                      <InstagramLogo className="w-5 h-5 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-[#10253D] truncate">
                      {item.businessName}
                    </h3>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                      {item.profile ? (
                        <a
                          href={item.profile.profileUrl} target="_blank" rel="noopener noreferrer"
                          className="font-semibold text-[#1677F2] hover:underline"
                        >
                          @{item.profile.username}
                        </a>
                      ) : (
                        <span>Sem @ localizado</span>
                      )}
                      {item.profile?.followersCount != null && (
                        <span>
                          · {item.profile.followersCount.toLocaleString('pt-BR')} seguidores
                        </span>
                      )}
                      {item.rating != null && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          · <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          {item.rating.toFixed(1)} ({item.userRatingCount ?? 0})
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.handleSourceLabel}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-slate-500">Oportunidade</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-[#1677F2]">
                      {item.opportunityScore}/100
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${CATEGORY_BADGE[item.bioLink.category]}`}
                  >
                    {item.bioLink.label}
                  </span>
                  {health && (
                    <span className="px-2.5 py-1 rounded-full border text-[11px] font-semibold bg-slate-50 text-slate-700 border-slate-200 tabular-nums">
                      Saúde no Google {health.score}/100 · {health.gradeLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">{item.bioLink.detail}</p>
                {item.profileError && !item.profile && (
                  <p className="text-xs text-slate-500">{item.profileError}</p>
                )}
                {item.address && (
                  <div className="flex items-start gap-1.5 text-xs text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{item.address}</span>
                  </div>
                )}
                {item.phone && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400" /> {item.phone}
                  </div>
                )}
                {item.opportunityReasons.length > 0 && (
                  <div className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                    {item.opportunityReasons.join(' · ')}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <CreateMinisiteButton
                    apiFetch={apiFetch}
                    canAct={canAct}
                    disabledReason="Entre com sua conta autorizada para criar minisites."
                    placeId={item.placeId || undefined}
                    handle={item.profile?.username}
                    label={item.profile ? 'Criar minisite do @' : 'Criar minisite'}
                    onCreate={() => handleCreateMinisite(item)}
                    onNavigate={onNavigate}
                  />
                  <button
                    type="button"
                    disabled={sentIds[item.id] || busyId === `lead-${item.id}`}
                    onClick={() => handleSendToLeads(item)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer break-words text-left min-w-0 ${
                      sentIds[item.id]
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-300 bg-white hover:bg-slate-50 text-[#10253D]'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {sentIds[item.id] ? 'No CRM' : 'Enviar para Leads'}
                  </button>
                  {health && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#10253D] text-xs font-semibold cursor-pointer break-words text-left min-w-0"
                    >
                      {expanded ? 'Fechar análise' : 'Análise no Google'}
                    </button>
                  )}
                  {item.googleMapsUrl && (
                    <a
                      href={item.googleMapsUrl} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#10253D] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Ficha Google
                    </a>
                  )}
                </div>

                {expanded && health && (
                  <div className="border-t border-slate-100 pt-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#10253D]">
                        Saúde da ficha no Google: {health.score}/100
                      </h4>
                      <span className="text-xs text-slate-500">{health.gradeLabel}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Marque só os pontos que você quer enviar ao cliente. Itens “conferir na
                      ficha” não são expostos pela API do Google — confira antes de afirmar.
                    </p>
                    <ul className="space-y-2">
                      {health.items.map((healthItem) => (
                        <li
                          key={healthItem.id}
                          className="flex items-start gap-2.5 text-xs border border-slate-100 rounded-lg px-3 py-2.5"
                        >
                          <input
                            type="checkbox"
                            checked={selected.includes(healthItem.id)}
                            onChange={() => toggleItem(item.id, healthItem.id)}
                            className="mt-0.5 rounded border-slate-300 shrink-0"
                            aria-label={`Incluir ${healthItem.label} no relatório`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-[#10253D]">{healthItem.label}</strong>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATUS_BADGE[healthItem.status].className}`}
                              >
                                {STATUS_BADGE[healthItem.status].label}
                              </span>
                            </div>
                            <div className="text-slate-600 mt-0.5">{healthItem.evidence}</div>
                            <div className="text-slate-500 mt-0.5">{healthItem.impact}</div>
                            <div className="text-slate-600 mt-0.5">
                              <strong>Serviço:</strong> {healthItem.recommendation}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div>
                      <div className="text-xs font-semibold text-[#10253D] mb-1">
                        Prévia do relatório ({selected.length} ponto(s) selecionado(s))
                      </div>
                      <pre className="whitespace-pre-wrap text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-64 overflow-auto">
                        {reportText(item)}
                      </pre>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button" onClick={() => handleCopyReport(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#10253D] text-xs font-semibold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === item.id ? 'Copiado!' : 'Copiar para WhatsApp'}
                      </button>
                      {whatsappUrl ? (
                        <a
                          href={whatsappUrl} target="_blank" rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Enviar no WhatsApp da empresa
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Sem WhatsApp válido identificado para envio direto.
                        </span>
                      )}
                      <button
                        type="button" onClick={() => handlePrintReport(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#10253D] text-xs font-semibold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Imprimir / PDF
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : searched ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Nenhuma empresa encontrada para esses filtros. Tente outro nicho/bairro ou cole @ manuais.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <InstagramLogo className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-[#10253D]">
            Prospecção pelo Instagram
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Informe nicho, cidade e bairro para descobrir empresas, ver quem está sem link na bio
            (ou só com WhatsApp/encurtador) e analisar a saúde da ficha no Google para argumentar
            a venda.
          </p>
        </div>
      )}
    </div>
  );
}
