import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { geoColor } from '../lib/local-intelligence';
import { REPORT_SECTIONS, buildPremiumReportHtml, defaultReportSelection, gaugeSvg, healthColor, healthLabel, type ReportSectionId } from '../lib/report-premium';
import { buildDiagnosticPdf, diagnosticPdfFilename, loadLogoJpeg } from '../lib/report-pdf';

// LinkFoco Local Intelligence dentro da aba Diagnósticos (sem aba duplicada):
// Discovery, Audit, Score, GeoGrid estimado, Spy, Reputation, Content,
// Protect, Reports/Propostas — reaproveitando Empresas/CRM existentes.
type Tab = 'geral' | 'discovery' | 'analise' | 'geogrid' | 'conteudo';
const inputCls = 'w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs';
const btnCls = 'li-btn px-3 py-1.5 rounded-lg bg-[#0B5FFF] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50';
const ghostCls = 'li-btn px-3 py-1.5 rounded-lg border border-slate-300 text-[11px] font-bold cursor-pointer disabled:opacity-50';
const cardCls = 'li-enter li-card-hover rounded-2xl border border-slate-200 bg-white p-4 space-y-3';

export function LocalIntelligencePanel({ onNavigate }: { onNavigate: (p: string) => void }) {
  const { apiFetch, showDemoData } = useAuth();
  const [tab, setTab] = useState<Tab>('geral');
  const [overview, setOverview] = useState<any>(null);
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [businessId, setBusinessId] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [discovery, setDiscovery] = useState<any>(null);
  const [filters, setFilters] = useState<any>({ segment: '', city: 'Rio de Janeiro', neighborhood: '', keyword: '', minScore: '', hasWebsite: '' });
  const [analysis, setAnalysis] = useState<any>(null);
  const [geo, setGeo] = useState<any>(null);
  const [geoForm, setGeoForm] = useState({ keyword: '', size: 5, radiusKm: 2 });
  const [contents, setContents] = useState<any[]>([]);
  const [reply, setReply] = useState('');
  const [reportSel, setReportSel] = useState(defaultReportSelection());
  const [proposalTier, setProposalTier] = useState('Intermediária');
  const [reportEdits, setReportEdits] = useState({ title: '', summary: '', contact: '' });
  const [showPreview, setShowPreview] = useState(false);

  const loadOverview = useCallback(() => {
    apiFetch<any>(`/api/intelligence/overview?demo=${showDemoData}`).then(setOverview).catch(() => setOverview(null));
    apiFetch<any>(`/api/businesses?demo=${showDemoData}`).then((r) => setBusinesses(r.items || [])).catch(() => setBusinesses([]));
  }, [apiFetch, showDemoData]);
  useEffect(loadOverview, [loadOverview]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg('');
    try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Erro inesperado.'); } finally { setBusy(false); }
  };
  const copy = async (text: string, label: string) => { await navigator.clipboard.writeText(text).catch(() => undefined); setMsg(`${label} copiado.`); };

  const doDiscovery = () => run(async () => {
    const f: any = { ...filters, minScore: filters.minScore === '' ? undefined : Number(filters.minScore), hasWebsite: filters.hasWebsite === '' ? undefined : filters.hasWebsite === 'sim' };
    setDiscovery(await apiFetch('/api/intelligence/discovery', { method: 'POST', body: JSON.stringify({ filters: f, isDemo: showDemoData }) }));
  });
  const importBiz = (b: any) => run(async () => {
    const r: any = await apiFetch('/api/intelligence/import', { method: 'POST', body: JSON.stringify({ business: b, isDemo: showDemoData }) });
    setMsg(r.message || `Empresa importada: ${r.business?.name}`); loadOverview();
  });
  const doAnalyze = (force = false) => run(async () => {
    if (!businessId) { setMsg('Escolha uma empresa cadastrada para analisar.'); return; }
    const r: any = await apiFetch('/api/intelligence/analyze', { method: 'POST', body: JSON.stringify({ businessId: Number(businessId), force, isDemo: showDemoData }) });
    setAnalysis(r); setMsg('Análise concluída e salva no histórico da empresa.');
    loadOverview();
  });
  const doGeo = () => run(async () => {
    if (!businessId) { setMsg('Escolha uma empresa com ficha do Google vinculada.'); return; }
    setGeo(await apiFetch('/api/intelligence/geogrid', { method: 'POST', body: JSON.stringify({ businessId: Number(businessId), ...geoForm, isDemo: showDemoData }) }));
    loadOverview();
  });
  const genContent = () => run(async () => {
    const r: any = await apiFetch('/api/intelligence/content', { method: 'POST', body: JSON.stringify({ businessId: businessId ? Number(businessId) : null, generate: true, isDemo: showDemoData }) });
    setContents(r.contents || []); setMsg('Rascunhos criados. Publicação manual enquanto não houver integração autorizada.');
  });
  const saveProposal = (p: any) => run(async () => {
    const r: any = await apiFetch('/api/intelligence/proposal', { method: 'POST', body: JSON.stringify({ businessId: businessId ? Number(businessId) : null, tier: p.tier, planId: p.planId, text: p.text, isDemo: showDemoData }) });
    setMsg(r.message);
  });
  const suggestReply = (review: any) => run(async () => {
    const r: any = await apiFetch('/api/intelligence/review-reply', { method: 'POST', body: JSON.stringify({ review, businessName: analysis?.businessName }) });
    setReply(r.suggestion + (r.sensitive ? '\n\n⚠️ Avaliação sensível: revise pessoalmente antes de publicar.' : ''));
  });


  const deleteHistoryItem = (h: any) => run(async () => {
    if (!window.confirm(`Excluir do histórico: ${h.kind} de ${h.businessName || 'empresa'}? A empresa continua cadastrada.`)) return;
    const r: any = await apiFetch(`/api/intelligence/history/${h.id}?demo=${showDemoData}`, { method: 'DELETE', body: JSON.stringify({ isDemo: showDemoData }) });
    setMsg(r.message || 'Registro removido do histórico.');
    loadOverview();
  });
  const clearHistory = () => run(async () => {
    if (!window.confirm('Limpar todo o histórico recente de Diagnósticos? As empresas e o CRM não são apagados.')) return;
    const r: any = await apiFetch(`/api/intelligence/history?demo=${showDemoData}`, { method: 'DELETE', body: JSON.stringify({ isDemo: showDemoData }) });
    setMsg(r.message || 'Histórico limpo.');
    loadOverview();
  });

  const reportHtml = () => buildPremiumReportHtml({
    analysis, geo, selection: reportSel, proposalTier,
    edits: { title: reportEdits.title || undefined, summary: reportEdits.summary || undefined, contact: reportEdits.contact || undefined },
    logoUrl: `${window.location.origin}/brand/foco-leads-360-logo.png`,
    dateLabel: new Date().toLocaleDateString('pt-BR'),
  });
  const buildPdfFile = async () => {
    const logoJpeg = await loadLogoJpeg(`${window.location.origin}/brand/foco-leads-360-logo.png`);
    const bytes = buildDiagnosticPdf({
      analysis, geo, selection: reportSel, proposalTier,
      edits: { title: reportEdits.title || undefined, summary: reportEdits.summary || undefined, contact: reportEdits.contact || undefined },
      dateLabel: new Date().toLocaleDateString('pt-BR'), logoJpeg,
    });
    return new File([bytes.buffer as ArrayBuffer], diagnosticPdfFilename(analysis?.businessName || 'empresa'), { type: 'application/pdf' });
  };
  const downloadPdf = () => run(async () => {
    const file = await buildPdfFile();
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url; link.download = file.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setMsg('PDF baixado com logo, telefone (21) 96691-6592 e botão de WhatsApp clicável. É só anexar na conversa com o dono da empresa.');
  });
  const shareReport = () => run(async () => {
    const file = await buildPdfFile();
    const text = `Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro. Preparei o diagnóstico da ${analysis?.businessName || 'empresa'} em PDF, com o que vale ajustar e uma proposta simples. Posso te mostrar a prévia sem compromisso?`;
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: 'Diagnóstico LinkFoco', text, files: [file] }).catch(() => undefined);
      setMsg('Compartilhamento aberto com o PDF anexado.');
    } else {
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url; link.download = file.name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      await copy(text, 'Mensagem de envio');
      setMsg('PDF baixado e mensagem copiada. Anexe o arquivo na conversa do WhatsApp ou no e-mail do dono.');
    }
  });

  const tabs: Array<[Tab, string]> = [['geral', 'Visão geral'], ['discovery', 'Discovery'], ['analise', 'Análise da empresa'], ['geogrid', 'GeoGrid'], ['conteudo', 'Conteúdo']];

  return (
    <section className="space-y-4">
      <div className={cardCls}>
        <h2 className="text-base font-extrabold text-[#10253D]">LinkFoco Local Intelligence</h2>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${tab === id ? 'bg-[#0B5FFF] text-white' : 'border border-slate-300 text-slate-700'}`}>{label}</button>
          ))}
        </div>
        {msg && <p className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-words">{msg}</p>}
        {busy && <div className="space-y-1"><div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="li-progress-bar h-full rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#F43F3F]" /></div>
          <p className="text-[11px] text-slate-500">Analisando… ficha do Google → site e redes → concorrentes → score e recomendações.</p></div>}
      </div>

      {tab === 'geral' && (
        <div className={cardCls}>
          {overview ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
                {[['Empresas', overview.indicators.businesses], ['Sem site', overview.indicators.withoutWebsite], ['Sem Instagram', overview.indicators.withoutInstagram],
                  ['Análises', overview.indicators.analyses], ['Oportunidade média', overview.indicators.avgOpportunity ?? '—'], ['Oportunidades prioritárias (80+)', overview.indicators.priorityOpportunities]]
                  .map(([l, v]) => <div key={String(l)} className="rounded-xl bg-slate-50 border border-slate-200 p-3"><div className="text-lg font-extrabold text-[#10253D]">{String(v)}</div><div className="text-[10px] text-slate-500">{String(l)}</div></div>)}
              </div>
              {overview.history?.length > 0 && <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-[#10253D]">Histórico recente</h3>
                  <button type="button" disabled={busy} onClick={clearHistory} className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer disabled:opacity-50">Limpar tudo</button>
                </div>
                {overview.history.map((h: any) => (
                  <div key={h.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-1.5">
                    <p className="text-[11px] text-slate-600 min-w-0 truncate">{new Date(h.createdAt).toLocaleString('pt-BR')} · {h.kind} · {h.businessName}</p>
                    <button type="button" disabled={busy} onClick={() => deleteHistoryItem(h)} title="Excluir do histórico" aria-label={`Excluir do histórico: ${h.businessName || h.kind}`}
                      className="shrink-0 text-[11px] font-bold text-red-600 hover:underline cursor-pointer disabled:opacity-50">Excluir</button>
                  </div>))}
              </div>}
            </>
          ) : <p className="text-xs text-slate-500">Carregando indicadores… (se persistir, o backend precisa ser republicado no AI Studio)</p>}
        </div>
      )}

      {tab === 'discovery' && (
        <div className={cardCls}>
          <h3 className="text-sm font-extrabold text-[#10253D]">Discovery — prospecção com filtros combinados</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[['segment', 'Segmento (ex.: pet shop)'], ['city', 'Cidade'], ['neighborhood', 'Bairro'], ['keyword', 'Palavra-chave'], ['minScore', 'Score mínimo (0-100)']].map(([k, label]) => (
              <label key={k} className="text-[11px] font-medium text-slate-600">{label}
                <input className={inputCls} value={filters[k]} onChange={(e) => setFilters({ ...filters, [k]: e.target.value })} /></label>
            ))}
            <label className="text-[11px] font-medium text-slate-600">Site próprio
              <select className={inputCls} value={filters.hasWebsite} onChange={(e) => setFilters({ ...filters, hasWebsite: e.target.value })}>
                <option value="">Tanto faz</option><option value="nao">Sem site</option><option value="sim">Com site</option>
              </select></label>
          </div>
          <button type="button" disabled={busy} onClick={doDiscovery} className={btnCls}>{busy ? 'Buscando…' : 'Buscar empresas'}</button>
          {discovery && <p className="text-[11px] text-slate-500">{discovery.results.length} de {discovery.totalFound} após filtros. {discovery.note}</p>}
          <div className="space-y-2">
            {(discovery?.results || []).map((b: any) => (
              <div key={b.placeId} className="rounded-xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center justify-between">
                <div className="min-w-0 text-xs">
                  <b className="text-[#10253D]">{b.name}</b> <span className="text-slate-500">{b.category} · {b.neighborhood || b.city}</span>
                  <div className="text-slate-600">{b.rating ?? '—'}★ ({b.userRatingCount ?? 0}) · site: {b.website ? 'sim' : 'não'} · contato: {b.whatsapp || b.phone || '—'} · saúde {b.healthScore} · <b>oportunidade {b.opportunityScore}</b> ({b.opportunityLabel})</div>
                  {b.duplicateOf && <div className="text-amber-700">Já está na base: {b.duplicateOf.name} — importar atualiza sem duplicar.</div>}
                </div>
                <button type="button" disabled={busy} onClick={() => importBiz(b)} className={ghostCls}>{b.duplicateOf ? 'Atualizar cadastro' : 'Importar empresa'}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(tab === 'analise' || tab === 'geogrid' || tab === 'conteudo') && (
        <div className={cardCls}>
          <label className="text-[11px] font-medium text-slate-600">Empresa (ficha única — mesma base de Empresas/CRM)
            <select className={inputCls} value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
              <option value="">Escolha a empresa…</option>
              {businesses.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.neighborhood || b.city || ''}</option>)}
            </select></label>
          <div className="flex flex-wrap gap-2">
            {tab === 'analise' && <><button type="button" disabled={busy} onClick={() => doAnalyze(false)} className={btnCls}>{busy ? 'Analisando…' : 'Analisar empresa'}</button>
              <button type="button" disabled={busy} onClick={() => doAnalyze(true)} className={ghostCls}>Reanalisar</button></>}
            {tab === 'conteudo' && <button type="button" disabled={busy} onClick={genContent} className={btnCls}>Gerar rascunhos de conteúdo</button>}
            <button type="button" onClick={() => onNavigate('/empresas')} className={ghostCls}>Abrir Empresas</button>
            <button type="button" onClick={() => onNavigate('/crm')} className={ghostCls}>Abrir CRM</button>
          </div>
        </div>
      )}

      {tab === 'analise' && analysis && (
        <div className="space-y-4">

          <div className={cardCls}>
            <div className="grid md:grid-cols-[1fr_280px] gap-4">
              <div className="space-y-3">
                <h3 className="text-sm font-extrabold text-[#10253D]">Pontuação Geral</h3>
                <div className="flex flex-col items-center" dangerouslySetInnerHTML={{ __html: gaugeSvg(analysis.audit.healthScore, 280) }} />
                <div className="text-center"><span className="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold text-white" style={{ background: healthColor(analysis.audit.healthScore) }}>{healthLabel(analysis.audit.healthScore)}</span></div>
                <h4 className="text-xs font-extrabold text-[#10253D] pt-1">Pontuação Detalhada</h4>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[[analysis.audit.problems.filter((x: any) => ['critico','alta'].includes(x.priority)).length, 'Precisam de atenção', '#F43F3F'],
                    [analysis.audit.problems.filter((x: any) => ['media','baixa','oportunidade'].includes(x.priority)).length, 'Potencial de melhoria', '#f59e0b'],
                    [analysis.audit.problems.filter((x: any) => x.priority === 'conforme').length, 'Excelente estado', '#16a34a']]
                    .map(([v, l, c]) => <div key={String(l)} className="rounded-xl border border-slate-200 p-3"><div className="text-xl font-extrabold" style={{ color: String(c) }}>{String(v)}</div><div className="text-[10px] text-slate-500">{String(l)}</div></div>)}
                </div>
                <div className="space-y-1.5">
                  {analysis.audit.problems.map((m: any) => (
                    <details key={m.id} className="rounded-xl border border-slate-200 px-3 py-2 group">
                      <summary className="cursor-pointer text-xs font-bold text-[#10253D] flex items-center gap-2 list-none">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: m.priority === 'conforme' ? '#16a34a' : ['critico','alta'].includes(m.priority) ? '#F43F3F' : '#f59e0b' }} />
                        {m.label}<span className="ml-auto text-slate-400 group-open:rotate-180 transition-transform">▾</span>
                      </summary>
                      <div className="text-[11px] text-slate-600 pt-2 space-y-1"><div>{m.evidence}</div><div><b>Recomendação:</b> {m.recommendation}</div></div>
                    </details>))}
                </div>
              </div>
              <aside className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 h-fit li-enter li-enter-2">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0B5FFF] to-[#10253D] text-white flex items-center justify-center text-xl font-extrabold">{String(analysis.businessName || '?').slice(0, 1)}</div>
                <div className="font-extrabold text-[#10253D]">{analysis.businessName}</div>
                <div className="text-xs text-slate-600">{analysis.place.rating ?? '—'}★ · {analysis.place.userRatingCount ?? 0} avaliações</div>
                <div className="text-[11px] text-slate-500">{analysis.place.category}{analysis.place.city ? ` · ${analysis.place.neighborhood ? analysis.place.neighborhood + ', ' : ''}${analysis.place.city}` : ''}</div>
                {analysis.place.address && <div className="text-[11px] text-slate-500">{analysis.place.address}</div>}
                <div className="flex flex-col gap-1.5 pt-1">
                  {analysis.place.googleMapsUrl && <a className={ghostCls + ' text-center'} href={analysis.place.googleMapsUrl} target="_blank" rel="noreferrer">Ver no Maps</a>}
                  <button type="button" onClick={() => onNavigate('/empresas')} className={ghostCls}>Ver na base de Empresas</button>
                </div>
              </aside>
            </div>
          </div>
          <div className={cardCls}>
            <h3 className="text-sm font-extrabold text-[#10253D]">{analysis.businessName} — notas separadas</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {[['Saúde digital', analysis.audit.healthScore], ['Oportunidade', analysis.opportunity.score], ['Compatibilidade', analysis.opportunity.notes.compatibilidade],
                ['Contactabilidade', analysis.opportunity.notes.contactabilidade], ['Confiança dos dados', analysis.audit.confidence]]
                .map(([l, v]) => <div key={String(l)} className="rounded-xl bg-slate-50 border border-slate-200 p-3"><div className="text-lg font-extrabold text-[#10253D]">{String(v)}</div><div className="text-[10px] text-slate-500">{String(l)}</div></div>)}
            </div>
            <p className="text-[11px] text-slate-600"><b>{analysis.opportunity.label}.</b> {analysis.opportunity.disclaimer}</p>
            <div className="space-y-1">{analysis.opportunity.criteria.map((c: any) => (
              <p key={c.id} className="text-[11px] text-slate-600">{c.label}: <b>{c.earned}/100</b> (peso {c.weight}) — {c.evidence}</p>))}</div>
            {analysis.changes?.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
              <b>Protect — alterações desde a última análise:</b>{analysis.changes.map((c: any) => <div key={c.field}>{c.field}: {c.before} → {c.after}</div>)}</div>}
          </div>

          <div className={cardCls}>
            <h3 className="text-sm font-extrabold text-[#10253D]">Problemas com evidência e recomendação</h3>
            {analysis.audit.problems.map((p: any) => (
              <div key={p.id} className="rounded-xl border border-slate-200 p-3 text-[11px] space-y-0.5">
                <b className="text-[#10253D]">[{p.priority}] {p.label}</b> <span className="text-slate-400">confiança {p.confidence}% · {p.source}</span>
                <div className="text-slate-600">Evidência: {p.evidence}</div>
                <div className="text-slate-600">Impacto: {p.impact} Recomendação: {p.recommendation} Serviço: <b>{p.service}</b></div>
              </div>))}
          </div>

          <div className={cardCls}>
            <h3 className="text-sm font-extrabold text-[#10253D]">Concorrentes (Spy) e SWOT</h3>
            {analysis.competitors?.length ? analysis.competitors.map((c: any) => (
              <p key={c.name} className="text-[11px] text-slate-600">{c.name}: {c.rating ?? '—'}★ · {c.reviews ?? 0} avaliações · site {c.hasWebsite ? 'sim' : 'não'} · contato {c.hasContact ? 'sim' : 'não'}</p>
            )) : <p className="text-[11px] text-slate-500">Nenhum concorrente retornado pela fonte nesta busca.</p>}
            {(['strengths', 'weaknesses', 'opportunities', 'threats'] as const).map((k) => (
              <p key={k} className="text-[11px] text-slate-600"><b>{{ strengths: 'Forças', weaknesses: 'Fraquezas', opportunities: 'Oportunidades', threats: 'Ameaças' }[k]}:</b> {analysis.swot[k].join('; ') || '—'}</p>))}
            <p className="text-[10px] text-slate-400">{analysis.swot.note}</p>
          </div>

          <div className={cardCls}>
            <h3 className="text-sm font-extrabold text-[#10253D]">Reputação — avaliações importadas</h3>
            {(analysis.place.reviews || []).length ? analysis.place.reviews.map((r: any, i: number) => (
              <div key={i} className="rounded-xl border border-slate-200 p-3 text-[11px] space-y-1">
                <b>{r.authorName}</b> · {r.rating}★ · {r.relativeTime}<div className="text-slate-600">{r.text}</div>
                <button type="button" disabled={busy} onClick={() => suggestReply(r)} className={ghostCls}>Sugerir resposta</button>
              </div>)) : <p className="text-[11px] text-slate-500">Sem avaliações retornadas pela ficha.</p>}
            {reply && <div className="space-y-1"><textarea className={inputCls} rows={4} value={reply} onChange={(e) => setReply(e.target.value)} />
              <button type="button" onClick={() => copy(reply, 'Resposta')} className={ghostCls}>Copiar resposta aprovada</button>
              <p className="text-[10px] text-slate-400">Publicar exige Google Business Profile API autorizada; copie e publique na ficha.</p></div>}
          </div>

          <div className={cardCls}>
            <h3 className="text-sm font-extrabold text-[#10253D]">Relatório premium — monte o que será enviado</h3>
            <p className="text-[11px] text-slate-500">Toque nos conteúdos para anexar ou retirar do PDF. Você aprova tudo antes de baixar ou enviar.</p>
            <div className="flex flex-wrap gap-1.5">
              {REPORT_SECTIONS.map((sec) => (
                <button key={sec.id} type="button" onClick={() => setReportSel({ ...reportSel, [sec.id]: !reportSel[sec.id] })}
                  className={`li-btn px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${reportSel[sec.id] ? 'bg-[#0B5FFF] text-white' : 'border border-slate-300 text-slate-500 line-through'}`}>
                  {reportSel[sec.id] ? '✓ ' : ''}{sec.label}</button>))}
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              <label className="text-[11px] font-medium text-slate-600">Título do relatório<input className={inputCls} placeholder={`Diagnóstico digital da ${analysis.businessName}`} value={reportEdits.title} onChange={(e) => setReportEdits({ ...reportEdits, title: e.target.value })} /></label>
              <label className="text-[11px] font-medium text-slate-600">Proposta anexada<select className={inputCls} value={proposalTier} onChange={(e) => setProposalTier(e.target.value)}>{analysis.proposals.map((pr: any) => <option key={pr.tier} value={pr.tier}>{pr.tier} · {pr.planLabel} · {pr.priceLabel}</option>)}</select></label>
              <label className="text-[11px] font-medium text-slate-600">Contato no rodapé<input className={inputCls} placeholder="WhatsApp / nome do responsável" value={reportEdits.contact} onChange={(e) => setReportEdits({ ...reportEdits, contact: e.target.value })} /></label>
            </div>
            <label className="text-[11px] font-medium text-slate-600">Resumo executivo (editável)<textarea className={inputCls} rows={3} placeholder="Texto de abertura do relatório…" value={reportEdits.summary} onChange={(e) => setReportEdits({ ...reportEdits, summary: e.target.value })} /></label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setShowPreview(!showPreview)} className={ghostCls}>{showPreview ? 'Ocultar prévia' : 'Ver prévia do PDF'}</button>
              <button type="button" disabled={busy} onClick={downloadPdf} className={btnCls}>{busy ? 'Gerando PDF…' : 'Baixar PDF premium'}</button>
              <button type="button" disabled={busy} onClick={shareReport} className={ghostCls}>Enviar PDF (WhatsApp/e-mail)</button>
              <button type="button" onClick={() => copy(analysis.approachText, 'Abordagem')} className={ghostCls}>Copiar abordagem</button>
              <button type="button" onClick={() => copy(analysis.reportText, 'Relatório em texto')} className={ghostCls}>Copiar texto simples</button>
            </div>
            {showPreview && <iframe title="Prévia do relatório premium" className="w-full h-[640px] rounded-2xl border border-slate-200 bg-white li-enter" srcDoc={reportHtml()} />}
            <div className="grid sm:grid-cols-3 gap-2">
              {analysis.proposals.map((p: any) => (
                <div key={p.tier} className="rounded-xl border border-slate-200 p-3 text-[11px] space-y-1.5">
                  <b className="text-[#10253D]">{p.tier} · {p.planLabel}</b><div>{p.priceLabel} · {p.annualLabel}</div>
                  <div className="text-slate-600">{p.benefits.slice(0, 3).join('; ')}</div>
                  <div className="flex gap-1.5"><button type="button" onClick={() => copy(p.text, 'Proposta')} className={ghostCls}>Copiar</button>
                    <button type="button" disabled={busy} onClick={() => saveProposal(p)} className={btnCls}>Salvar no CRM</button></div>
                </div>))}
            </div>
          </div>
        </div>
      )}

      {tab === 'geogrid' && (
        <div className={cardCls}>
          <h3 className="text-sm font-extrabold text-[#10253D]">GeoGrid — posicionamento por ponto</h3>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-[11px] font-medium text-slate-600">Palavra-chave<input className={inputCls} value={geoForm.keyword} placeholder="ex.: pet shop" onChange={(e) => setGeoForm({ ...geoForm, keyword: e.target.value })} /></label>
            <label className="text-[11px] font-medium text-slate-600">Grade<select className={inputCls} value={geoForm.size} onChange={(e) => setGeoForm({ ...geoForm, size: Number(e.target.value) })}><option value={3}>3×3</option><option value={5}>5×5</option><option value={7}>7×7</option></select></label>
            <label className="text-[11px] font-medium text-slate-600">Raio (km)<input type="number" min={0.5} max={10} step={0.5} className={inputCls} value={geoForm.radiusKm} onChange={(e) => setGeoForm({ ...geoForm, radiusKm: Number(e.target.value) })} /></label>
          </div>
          <button type="button" disabled={busy} onClick={doGeo} className={btnCls}>{busy ? 'Consultando pontos…' : 'Gerar GeoGrid'}</button>
          {geo && (
            <div className="space-y-3">
              <div className="grid gap-1 max-w-md" style={{ gridTemplateColumns: `repeat(${geo.size}, minmax(0,1fr))` }}>
                {geo.points.map((p: any) => (
                  <div key={`${p.row}-${p.col}`} title={`Concorrentes: ${(p.competitors || []).join(', ') || '—'}`}
                    className="aspect-square rounded-lg flex items-center justify-center text-white text-xs font-extrabold" style={{ background: geoColor(p.position) }}>
                    {p.position ?? '—'}</div>))}
              </div>
              <p className="text-[11px] text-slate-600">Posição média {geo.indicators.average ?? '—'} · mediana {geo.indicators.median ?? '—'} · Top 3 {geo.indicators.top3}% · Top 10 {geo.indicators.top10}% · cobertura {geo.indicators.coverage}% · SoLV {geo.indicators.solv}% · ATRP {geo.indicators.atrp} · visibilidade {geo.indicators.visibilityIndex}/100 · </p>
              <p className="text-[10px] text-slate-400">{geo.indicators.formulas}</p>
            </div>)}
        </div>
      )}

      {tab === 'conteudo' && (
        <div className={cardCls}>
          <h3 className="text-sm font-extrabold text-[#10253D]">Conteúdo — rascunhos para aprovação</h3>
          <p className="text-[11px] text-slate-500">Sem integração autorizada de publicação no Google/Instagram, o conteúdo fica pronto para copiar e publicar manualmente — nada é simulado.</p>
          {contents.map((c: any) => (
            <div key={c.id} className="rounded-xl border border-slate-200 p-3 text-[11px] space-y-1">
              <b className="text-[#10253D]">{c.payload.title}</b> <span className="text-slate-400">{c.payload.channel} · {c.status}</span>
              <div className="text-slate-600">{c.payload.body}</div>
              <button type="button" onClick={() => copy(c.payload.body, 'Conteúdo')} className={ghostCls}>Copiar</button>
            </div>))}
        </div>
      )}
    </section>
  );
}
