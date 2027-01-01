import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  DEMO_SERVICES, createDemoLeads, scoreLead, parseNaturalSearch, aggregateByRegion,
  dashboardStats, learningInsights, recommendContent, suggestApproach, validateWeights,
  DEFAULT_MODEL, KNOWN_REGIONS_RJ,
  type LeadInput, type ServiceProfile, type ScoringModel, type ContentItem,
} from '../lib/social-intelligence';
import {
  manualCandidate, priorityLabel, rankPeopleCandidates,
  type PeopleCandidate, type PeopleSearchInput, type RankedPerson,
} from '../lib/people-search';
import { suggestPeopleTermsLocal, type PeopleTerms } from '../lib/people-terms';

const STAGES = ['lead_encontrado','em_analise','qualificado','relacionamento_iniciado','conversa_iniciada','interesse_confirmado','atendimento_agendado','proposta_enviada','negociacao','contratado','pos_venda','perdido','nao_deseja_contato'];
const stageLabel = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const TABS = ['Dashboard','Smart Search','Lead Explorer','GEO','Campanhas','Serviços','Biblioteca','Lead Scoring','Integrações'] as const;
type Tab = (typeof TABS)[number];
const inp = 'w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white';
const btn = 'rounded-xl bg-blue-600 text-white px-4 py-2 text-sm font-semibold hover:bg-blue-700 disabled:opacity-50';
const btn2 = 'rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50';
const card = 'rounded-2xl bg-white border border-slate-200 p-4 shadow-sm';
const split = (v: string) => v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

interface Campaign { id: string; name: string; objective?: string; serviceId?: string; regions?: string[]; keywords?: string[]; minScore?: number; status?: string; frequency?: string; limit?: number }
interface SavedSearch { id: string; name: string; query?: string; filters?: Record<string, unknown> }

export function SocialSellingView({ onNavigate }: { onNavigate: (p: string) => void }) {
  const { apiFetch, showDemoData, isDemoSession } = useAuth();
  const demo = isDemoSession || showDemoData;
  const [tab, setTab] = useState<Tab>('Dashboard');
  const [leads, setLeads] = useState<LeadInput[]>([]);
  const [services, setServices] = useState<ServiceProfile[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [library, setLibrary] = useState<ContentItem[]>([]);
  const [model, setModel] = useState<ScoringModel>(DEFAULT_MODEL);
  const [notice, setNotice] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'cards'|'lista'|'tabela'|'kanban'>('cards');
  const [sortBy, setSortBy] = useState('score');
  const [filterText, setFilterText] = useState('');
  const [onlyInterested, setOnlyInterested] = useState(true);
  const [nlQuery, setNlQuery] = useState('Quero encontrar tutores de cães que tenham relatado dificuldades durante o passeio, como puxar na coleira, latir para outros cachorros ou apresentar reatividade, nos bairros Tijuca, Vila Isabel, Andaraí, Grajaú e Maracanã, priorizando manifestações recentes de interesse em adestramento.');
  const [parsed, setParsed] = useState<ReturnType<typeof parseNaturalSearch> | null>(null);
  const [regions, setRegions] = useState<string[]>(['Tijuca','Vila Isabel','Andaraí','Grajaú','Maracanã']);
  const [excluded, setExcluded] = useState('');
  const [keywords, setKeywords] = useState('');
  const [negKeywords, setNegKeywords] = useState('');
  const [importText, setImportText] = useState('');
  const [integrations, setIntegrations] = useState<Array<Record<string, unknown>>>([]);
  const [approach, setApproach] = useState('');
  const [tone, setTone] = useState<'consultivo'|'direto'|'educativo'|'empatico'>('consultivo');
  const [svcForm, setSvcForm] = useState({ name: '', description: '', url: '' });
  const [campForm, setCampForm] = useState({ name: '', objective: '', minScore: 50, frequency: 'semanal' });
  const [libForm, setLibForm] = useState({ title: '', url: '', format: 'reel', topics: '' });
  const [peopleForm, setPeopleForm] = useState({ service: 'adestramento de cães', bioKeywords: 'mãe de pet, tutor, cachorro', hashtags: '#adestramento #passeiocomcachorro #maedepet', city: 'Rio de Janeiro', neighborhood: 'Tijuca', subNeighborhood: '', manualHandles: '', limit: 20 });
  const [peopleResults, setPeopleResults] = useState<RankedPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState('');
  const [peopleSearched, setPeopleSearched] = useState(false);
  // Autopreenchimento por ramo: campos editados à mão nunca são
  // sobrescritos sem o botão explícito; sugestão pendente fica guardada.
  const [termsEdited, setTermsEdited] = useState(false);
  const [termsLoading, setTermsLoading] = useState(false);
  const [termsNotice, setTermsNotice] = useState('');
  const [pendingTerms, setPendingTerms] = useState<PeopleTerms | null>(null);
  const [lastTermsService, setLastTermsService] = useState('adestramento de cães');

  const load = useCallback(async () => {
    if (demo) {
      setLeads(createDemoLeads()); setServices(DEMO_SERVICES);
      setCampaigns([{ id: 'demo-c1', name: 'Grande Tijuca — passeio calmo (demonstração)', regions, minScore: 50, status: 'ativa', frequency: 'semanal' }]);
      setLibrary([
        { id: 'demo-l1', title: 'Como reduzir a tensão na guia (demonstração)', topics: ['passeio','coleira'], problems: ['puxa_coleira'], format: 'reel' },
        { id: 'demo-l2', title: 'Adaptação entre gatos passo a passo (demonstração)', topics: ['gatos','adaptação'], problems: ['gatos_brigando'], format: 'artigo' },
      ]);
      setNotice('Modo Demonstração: leads e serviços sintéticos identificados, sem mistura com dados reais.');
      return;
    }
    try {
      const q = '?demo=false&limit=200';
      const [l, s, c, se, li, sm, ig] = await Promise.all([
        apiFetch<{ items: LeadInput[] }>(`/api/social/leads${q}`),
        apiFetch<{ items: ServiceProfile[] }>(`/api/social/services${q}`),
        apiFetch<{ items: Campaign[] }>(`/api/social/campaigns${q}`),
        apiFetch<{ items: SavedSearch[] }>(`/api/social/searches${q}`),
        apiFetch<{ items: ContentItem[] }>(`/api/social/library${q}`),
        apiFetch<{ items: ScoringModel[] }>(`/api/social/scoring-models${q}`),
        apiFetch<{ integrations?: Array<Record<string, unknown>> }>(`/api/social/integrations`),
      ]);
      setLeads((l.items || []).map((x) => ({ ...x, evidences: x.evidences || [] })));
      setServices(s.items || []); setCampaigns(c.items || []); setSearches(se.items || []);
      setLibrary(li.items || []); if (sm.items?.[0]) setModel(sm.items[0]);
      setIntegrations(ig.integrations || []);
      setNotice('Alvo: pessoas físicas interessadas no serviço. A API oficial do Instagram não permite buscar perfis pessoais por interesse, comentário ou curtida — sem scraping. Alimente a base com quem já interage com você: comentários e respostas de story nos seus canais, DMs, formulários/landing pages, contatos do WhatsApp/CRM e importação manual/CSV de manifestações legítimas.');
    } catch (e) {
      setNotice(`Backend social ainda não respondeu (${e instanceof Error ? e.message : 'erro'}). Após o republish do backend, recarregue. Nenhum dado fictício é exibido em Produção.`);
    }
  }, [apiFetch, demo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const scored = useMemo(() => leads.map((lead) => ({ lead, result: scoreLead(lead, services, model, regions) })), [leads, services, model, regions]);
  const stats = useMemo(() => dashboardStats(leads, services, model, regions), [leads, services, model, regions]);
  const geoAgg = useMemo(() => aggregateByRegion(leads, services, model, regions), [leads, services, model, regions]);
  const selected = scored.find((x) => x.lead.id === selectedId) || scored[0];
  const visible = useMemo(() => {
    const f = filterText.toLowerCase();
    const rows = scored.filter(({ lead, result }) => (!f || JSON.stringify(lead).toLowerCase().includes(f))
      && (!onlyInterested || (lead.evidences.some((ev) => ev.text) && result.score >= 25)));
    return rows.sort((a, b) => sortBy === 'confianca' ? b.result.confidenceScore - a.result.confidenceScore
      : sortBy === 'regiao' ? String(a.lead.region).localeCompare(String(b.lead.region))
      : b.result.score - a.result.score);
  }, [scored, filterText, sortBy, onlyInterested]);

  async function persist(entity: string, payload: Record<string, unknown>) {
    if (demo) { setNotice('Demonstração: alteração mantida só nesta tela, nada gravado em Produção.'); return null; }
    return apiFetch<{ item: Record<string, unknown> }>(`/api/social/${entity}`, { method: 'POST', body: JSON.stringify({ payload }) });
  }
  async function runNl() {
    const local = parseNaturalSearch(nlQuery); setParsed(local);
    if (local.regions?.length) setRegions(local.regions);
    if (!demo) {
      try {
        const r = await apiFetch<{ parsed?: ReturnType<typeof parseNaturalSearch>; fallback?: boolean }>('/api/social/ai/parse-search', { method: 'POST', body: JSON.stringify({ query: nlQuery }) });
        if (r.parsed) setParsed(r.parsed);
        setNotice(r.fallback ? 'IA indisponível: filtros gerados pelo interpretador local. Revise antes de executar.' : 'Filtros gerados pela IA. Revise e edite antes de executar.');
      } catch { setNotice('Filtros gerados localmente. Revise antes de executar.'); }
    }
  }
  async function saveSearch(asCampaign = false) {
    const payload = { name: nlQuery.slice(0, 60), query: nlQuery, filters: { regions, excluded: split(excluded), keywords: split(keywords), negativeKeywords: split(negKeywords), parsed } };
    if (asCampaign) { const c = { id: `c-${Date.now()}`, name: payload.name, regions, keywords: split(keywords), minScore: 50, status: 'ativa', frequency: 'semanal' }; setCampaigns([c, ...campaigns]); await persist('campaigns', c as unknown as Record<string, unknown>); }
    else { setSearches([{ id: `s-${Date.now()}`, ...payload }, ...searches]); await persist('searches', payload); }
    setNotice(asCampaign ? 'Pesquisa transformada em campanha recorrente (fontes autorizadas).' : 'Pesquisa salva.');
  }
  async function importLeads() {
    const rows = importText.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [username, displayName, region, text] = l.split(/[;,\t]/).map((x) => x?.trim());
      return { username, displayName: displayName || username, region, evidences: text ? [{ id: `ev-${Date.now()}-${username}`, type: 'importado', text, dateISO: new Date().toISOString(), source: 'importacao_manual' }] : [] };
    });
    if (demo) { setLeads([...rows.map((r, i) => ({ id: `demo-imp-${i}`, ...r, synthetic: true, isDemo: true } as LeadInput)), ...leads]); return; }
    const r = await apiFetch<{ counts?: Record<string, number> }>('/api/social/leads/import', { method: 'POST', body: JSON.stringify({ items: rows, source: 'importacao_manual' }) });
    setNotice(`Importação concluída: ${JSON.stringify(r.counts || {})}. Duplicados e bloqueados foram ignorados.`); load();
  }

  function peopleInput(): PeopleSearchInput {
    return {
      service: peopleForm.service.trim(),
      bioKeywords: split(peopleForm.bioKeywords),
      hashtags: split(peopleForm.hashtags.replace(/#/g, ' #')),
      city: peopleForm.city.trim(),
      neighborhood: peopleForm.neighborhood.trim(),
      subNeighborhood: peopleForm.subNeighborhood.trim(),
      manualHandles: split(peopleForm.manualHandles),
      limit: peopleForm.limit,
    };
  }
function applyPeopleTerms(terms: PeopleTerms, service: string) {
    setPeopleForm((f) => ({
      ...f,
      bioKeywords: terms.bioKeywords.join(', '),
      hashtags: terms.hashtags.join(' '),
    }));
    setTermsEdited(false);
    setPendingTerms(null);
    setLastTermsService(service);
  }

  // Ao sair do campo de serviço (ou pelo botão): sugere palavras da bio e
  // hashtags de cliente para o ramo. Mapa local responde na hora; a IA
  // refina em seguida. Se ele já editou os campos, a sugestão NÃO
  // sobrescreve: fica pendente para aplicar com um clique.
  async function suggestTerms(explicit = false) {
    const service = peopleForm.service.trim();
    if (service.length < 2) return;
    if (!explicit && service === lastTermsService) return;
    const local = suggestPeopleTermsLocal(service);
    if (local && !termsEdited) {
      applyPeopleTerms(local, service);
      setTermsNotice(`Palavras e hashtags ajustadas para “${service}” (mapa local). Editáveis.`);
    } else if (local && termsEdited && !explicit) {
      setPendingTerms(local);
      setTermsNotice('Você editou palavras/hashtags à mão: sugestão nova guardada, sem sobrescrever. Clique em “Aplicar sugestão” para trocar.');
    }
    if (demo) return;
    setTermsLoading(true);
    try {
      const r = await apiFetch<{ bioKeywords?: string[]; hashtags?: string[]; source?: string; limitation?: string }>(
        '/api/social/ai/suggest-people-terms',
        { method: 'POST', body: JSON.stringify({ service }) },
      );
      const terms: PeopleTerms = { bioKeywords: r.bioKeywords || [], hashtags: r.hashtags || [] };
      if (terms.bioKeywords.length || terms.hashtags.length) {
        if (termsEdited && !explicit) {
          setPendingTerms(terms);
          setTermsNotice('Sugestão da IA pronta, sem sobrescrever sua edição. Clique em “Aplicar sugestão” para trocar.');
        } else {
          applyPeopleTerms(terms, service);
          setTermsNotice(
            r.source === 'ia'
              ? `Palavras e hashtags sugeridas pela IA para “${service}”. Editáveis.`
              : r.limitation || `Palavras e hashtags ajustadas para “${service}”. Editáveis.`,
          );
        }
      } else if (!local) {
        setTermsNotice(r.limitation || 'Não consegui sugerir termos para esse ramo agora. Preencha manualmente.');
      }
    } catch {
      if (!local) {
        setTermsNotice('Não consegui sugerir termos agora (IA indisponível e ramo fora do mapa local). Preencha manualmente ou tente de novo.');
      }
    } finally {
      setTermsLoading(false);
    }
  }
  async function searchPeople() {
    const input = peopleInput();
    if (!input.service) { setPeopleError('Informe o serviço procurado.'); return; }
    setPeopleLoading(true); setPeopleError(''); setPeopleSearched(true);
    try {
      if (demo) {
        // Demonstração: só leads sintéticos identificados, ranqueados localmente.
        const candidates: PeopleCandidate[] = leads
          .filter((l) => l.username)
          .map((l) => ({
            username: String(l.username).replace(/^@/, ''),
            displayName: l.displayName,
            profileUrl: l.instagramUrl || `https://www.instagram.com/${String(l.username).replace(/^@/, '')}/`,
            origin: 'base_existente' as const,
            evidenceText: l.evidences?.find((e) => e.text)?.text,
            matchedBioKeywords: [], matchedHashtags: [],
            region: l.region, personCheck: 'pessoa_provavel' as const,
          }));
        for (const h of input.manualHandles) { const c = manualCandidate(h, input); if (c) candidates.push(c); }
        setPeopleResults(rankPeopleCandidates({ candidates, input, services, model, existingLeads: leads }));
        setNotice('Demonstração: resultados sintéticos identificados, só para validar a busca e a nota. Em Produção, só perfil real com fonte.');
        return;
      }
      const r = await apiFetch<{ results: RankedPerson[]; limitation?: string; note?: string }>(
        '/api/social/people/search',
        { method: 'POST', body: JSON.stringify(input) },
      );
      setPeopleResults(r.results || []);
      setNotice([r.note, r.limitation].filter(Boolean).join(' '));
    } catch (e) {
      setPeopleResults([]);
      setPeopleError(e instanceof Error ? e.message : 'Erro ao buscar pessoas. Tente novamente.');
    } finally { setPeopleLoading(false); }
  }
  async function savePerson(person: RankedPerson) {
    if (person.alreadyInBase) { setNotice(`@${person.candidate.username} já está na sua base — sem duplicar.`); return; }
    if (demo) {
      setLeads([{ ...person.lead, synthetic: true, isDemo: true }, ...leads]);
      setNotice('Demonstração: pessoa adicionada só nesta tela.');
      return;
    }
    const r = await apiFetch<{ counts?: Record<string, number> }>('/api/social/leads/import', {
      method: 'POST',
      body: JSON.stringify({ items: [person.lead], source: 'busca_pessoas' }),
    });
    setNotice(`@${person.candidate.username} salvo no Lead Explorer/CRM: ${JSON.stringify(r.counts || {})}.`);
    load();
  }
  function engagePerson(person: RankedPerson) {
    if (!leads.some((l) => l.id === person.lead.id)) {
      setLeads([{ ...person.lead, synthetic: demo || person.lead.synthetic, isDemo: demo || person.lead.isDemo }, ...leads]);
    }
    setSelectedId(person.lead.id);
    setTab('Lead Explorer');
  }
  async function moveStage(lead: LeadInput, stage: string) {
    setLeads(leads.map((l) => l.id === lead.id ? { ...l, stage } : l));
    if (!demo && /^\d+$/.test(lead.id)) await apiFetch(`/api/social/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify({ payload: { stage } }) });
  }

  const kpi = (label: string, value: unknown) => (
    <div className={card}><div className="text-xs text-slate-500">{label}</div><div className="text-2xl font-bold">{value == null ? '—' : String(value)}</div></div>
  );

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Social Selling Intelligence</h1>
          <p className="text-sm text-slate-600">Pessoas físicas com perfil aberto que demonstram interesse no seu serviço — para você engajar, gerar aproximação e vender pelo tráfego orgânico, reduzindo o custo com tráfego pago. Não é busca de empresas nem de concorrentes. Índice de potencial comercial, não probabilidade.</p>
        </div>
        <button className={btn2} onClick={() => onNavigate('/crm')}>Abrir Painel CRM</button>
      </header>
      {notice && <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 text-sm">{notice}</div>}
      <nav className="flex flex-wrap gap-2" aria-label="Módulos Social Selling">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${tab === t ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200'}`}>{t}</button>)}
      </nav>

      {tab === 'Dashboard' && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
            {kpi('Leads', stats.totalLeads)}{kpi('Bloqueados/não contatar', stats.blocked)}
            {kpi('Muito quentes', stats.byClassification?.muito_quente)}
            {kpi('Quentes', stats.byClassification?.quente)}
            {kpi('Mornos', stats.byClassification?.morno)}
            {kpi('Score médio', stats.averageScore)}
            {kpi('Receita convertida', stats.convertedValueTotal)}
            {kpi('Convertidos', stats.convertedCount)}
            {kpi('Conversão %', stats.conversionRate)}
            {kpi('Campanhas', campaigns.length)}{kpi('Serviços', services.length)}{kpi('Biblioteca', library.length)}
          </div>
          <div className={card}>
            <h2 className="font-semibold mb-2">Aprendizado contínuo</h2>
            <pre className="text-xs whitespace-pre-wrap">{JSON.stringify(learningInsights(leads, services, model, regions), null, 2)}</pre>
            <p className="text-xs text-slate-500 mt-2">Sugestões de pesos exigem aprovação do administrador; nada é aplicado automaticamente.</p>
          </div>
        </section>
      )}

      {tab === 'Smart Search' && (
        <section className="grid lg:grid-cols-2 gap-4">
          <div className={card + ' lg:col-span-2'}>
            <h2 className="font-semibold">Buscar pessoas interessadas no serviço</h2>
            <p className="text-xs text-slate-500">Como na aba Buscar, mas o alvo são <b>pessoas físicas de perfil aberto</b> com maior potencial de contratar o serviço — análise por palavras da bio, hashtags e região. Fontes: páginas públicas indexadas com fonte, @ que você informar e sua base. Sem scraping do Instagram.</p>
            <div className="grid md:grid-cols-3 gap-3 mt-3">
              <label className="text-xs">Serviço / segmento procurado<input className={inp + ' mt-1'} placeholder="Ex: adestramento de cães" value={peopleForm.service} onChange={(e) => setPeopleForm({ ...peopleForm, service: e.target.value })} onBlur={() => suggestTerms()} /></label>
              <label className="text-xs">Palavras da bio / nome<input className={inp + ' mt-1'} placeholder="Ex: mãe de pet, tutor, cachorro" value={peopleForm.bioKeywords} onChange={(e) => { setTermsEdited(true); setPeopleForm({ ...peopleForm, bioKeywords: e.target.value }); }} /></label>
              <label className="text-xs">Hashtags de interesse<input className={inp + ' mt-1'} placeholder="#adestramento #maedepet" value={peopleForm.hashtags} onChange={(e) => { setTermsEdited(true); setPeopleForm({ ...peopleForm, hashtags: e.target.value }); }} /></label>
              <label className="text-xs">Cidade<input className={inp + ' mt-1'} placeholder="Ex: Rio de Janeiro" value={peopleForm.city} onChange={(e) => setPeopleForm({ ...peopleForm, city: e.target.value })} /></label>
              <label className="text-xs">Bairro (opcional)<input className={inp + ' mt-1'} placeholder="Ex: Tijuca" value={peopleForm.neighborhood} onChange={(e) => setPeopleForm({ ...peopleForm, neighborhood: e.target.value })} /></label>
              <label className="text-xs">Sub-bairro (opcional)<input className={inp + ' mt-1'} placeholder="Ex: Praça Saens Peña" value={peopleForm.subNeighborhood} onChange={(e) => setPeopleForm({ ...peopleForm, subNeighborhood: e.target.value })} /></label>
              <label className="text-xs md:col-span-2">@ manuais (opcional, um por linha)<textarea className={inp + ' mt-1'} rows={2} placeholder={'@pessoa1\n@pessoa2'} value={peopleForm.manualHandles} onChange={(e) => setPeopleForm({ ...peopleForm, manualHandles: e.target.value })} /></label>
              <label className="text-xs">Máximo de perfis
                <select className={inp + ' mt-1'} value={peopleForm.limit} onChange={(e) => setPeopleForm({ ...peopleForm, limit: Number(e.target.value) })}>
                  <option value={10}>10</option><option value={20}>20</option><option value={30}>30</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <button className={btn} disabled={peopleLoading} onClick={searchPeople}>{peopleLoading ? 'Buscando pessoas…' : 'Buscar pessoas'}</button>
              <button className={btn2} disabled={termsLoading} onClick={() => suggestTerms(true)}>{termsLoading ? 'Sugerindo…' : 'Sugerir palavras e hashtags'}</button>
              {pendingTerms && <button className={btn2} onClick={() => { applyPeopleTerms(pendingTerms, peopleForm.service.trim()); setTermsNotice('Sugestão aplicada. Campos editáveis.'); }}>Aplicar sugestão</button>}
              <span className="text-xs text-slate-500">Cada busca usa 1 consulta de IA com fonte (limite de 10 a cada 10 min). Nota 0–100 = potencial de fechar, por evidências.</span>
            </div>
            {termsNotice && <p className="text-xs text-slate-500 mt-2">{termsNotice}</p>}
            {peopleError && <div className="rounded-xl bg-red-50 border border-red-200 text-red-900 px-4 py-3 text-sm mt-3">{peopleError}</div>}
            {peopleSearched && !peopleLoading && !peopleError && peopleResults.length === 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm mt-3">
                Nenhum perfil com evidência pública foi encontrado para esses critérios. Tente palavras de bio/hashtags mais amplas, outra região, ou informe @ manuais de pessoas que já interagiram com você. Nada é inventado: sem fonte, sem resultado.
              </div>
            )}
            {peopleResults.length > 0 && (
              <div className="grid md:grid-cols-2 gap-3 mt-4">
                {peopleResults.map((person) => (
                  <article key={person.candidate.username} className="rounded-2xl border border-slate-200 p-4 bg-white shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <a className="font-bold text-blue-700 hover:underline" href={person.candidate.profileUrl} target="_blank" rel="noreferrer">{person.candidate.displayName}</a>
                        <div className="text-xs text-slate-600">@{person.candidate.username} · {person.candidate.region || 'região não confirmada'} · {person.candidate.origin === 'web_publica' ? 'página pública indexada' : person.candidate.origin === 'manual' ? 'informado por você' : 'já na sua base'}</div>
                      </div>
                      <div className="text-center shrink-0">
                        <div className="text-3xl font-extrabold text-blue-700">{person.priorityScore}</div>
                        <div className="text-[11px] text-slate-500">potencial de fechar<br />{priorityLabel(person.classification)} · confiança {person.confidenceScore}</div>
                      </div>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full mt-2"><div className="h-2 bg-blue-600 rounded-full" style={{ width: `${person.priorityScore}%` }} /></div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {person.candidate.matchedBioKeywords.map((k) => <span key={k} className="text-[11px] bg-blue-50 text-blue-800 rounded-full px-2 py-0.5">bio: {k}</span>)}
                      {person.candidate.matchedHashtags.map((t) => <span key={t} className="text-[11px] bg-violet-50 text-violet-800 rounded-full px-2 py-0.5">{t}</span>)}
                      {person.candidate.personCheck === 'confirmar_ao_abrir' && <span className="text-[11px] bg-amber-100 text-amber-900 rounded-full px-2 py-0.5">confirmar pessoa/perfil aberto ao abrir</span>}
                      {person.alreadyInBase && <span className="text-[11px] bg-emerald-50 text-emerald-800 rounded-full px-2 py-0.5">já na base</span>}
                      {demo && <span className="text-[11px] bg-amber-100 rounded-full px-2 py-0.5">sintético · demonstração</span>}
                    </div>
                    {(person.candidate.bioText || person.candidate.evidenceText) && (
                      <p className="text-xs text-slate-700 mt-2">“{person.candidate.bioText || person.candidate.evidenceText}”</p>
                    )}
                    <p className="text-xs text-slate-500 mt-1">Serviço compatível: {person.bestServiceName || '—'}{person.candidate.sourceUrl && <> · <a className="text-blue-700 underline" href={person.candidate.sourceUrl} target="_blank" rel="noreferrer">ver fonte</a></>}</p>
                    <details className="mt-2">
                      <summary className="text-xs font-semibold cursor-pointer">Por que esta nota</summary>
                      <ul className="text-xs space-y-1 mt-1">{person.explanation.map((x, i) => <li key={i}>• {x}</li>)}</ul>
                    </details>
                    <div className="flex flex-wrap gap-2 mt-3">
                      <a className={btn} href={person.candidate.profileUrl} target="_blank" rel="noreferrer">Abrir perfil</a>
                      <button className={btn2} onClick={() => savePerson(person)}>Salvar no Explorer/CRM</button>
                      <button className={btn2} onClick={() => engagePerson(person)}>Plano de engajamento</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
          <div className={card}>
            <h2 className="font-semibold">Busca por linguagem natural</h2>
            <textarea className={inp + ' mt-2'} rows={5} value={nlQuery} onChange={(e) => setNlQuery(e.target.value)} />
            <div className="flex flex-wrap gap-2 mt-3">
              <button className={btn} onClick={runNl}>Interpretar e preencher filtros</button>
              <button className={btn2} onClick={() => saveSearch(false)}>Salvar pesquisa</button>
              <button className={btn2} onClick={() => saveSearch(true)}>Virar campanha</button>
              <button className={btn2} onClick={() => onNavigate('/prospeccao')}>Executar na Pesquisa autorizada</button>
            </div>
            {parsed && <pre className="text-xs whitespace-pre-wrap mt-3 bg-slate-50 rounded-xl p-3">{JSON.stringify(parsed, null, 2)}</pre>}
          </div>
          <div className={card}>
            <h2 className="font-semibold">Filtros combinados</h2>
            <label className="text-xs">Regiões de atendimento</label>
            <div className="flex flex-wrap gap-1 my-2">{KNOWN_REGIONS_RJ.map((r) => (
              <button key={r} onClick={() => setRegions(regions.includes(r) ? regions.filter((x) => x !== r) : [...regions, r])}
                className={`rounded-full px-2 py-1 text-xs ${regions.includes(r) ? 'bg-blue-600 text-white' : 'bg-slate-100'}`}>{r}</button>))}</div>
            <input className={inp} placeholder="Regiões excluídas (separadas por vírgula)" value={excluded} onChange={(e) => setExcluded(e.target.value)} />
            <input className={inp + ' mt-2'} placeholder="Palavras-chave / hashtags / problemas" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
            <input className={inp + ' mt-2'} placeholder="Palavras-chave negativas" value={negKeywords} onChange={(e) => setNegKeywords(e.target.value)} />
            <p className="text-xs text-slate-500 mt-2">País/estado/cidade/bairro/sub-bairro/CEP/raio e múltiplas regiões são aplicados na Pesquisa (Google Places) e aqui na compatibilidade geográfica. Sinais sem fonte autorizada (comentários/curtidas de terceiros) só entram por importação legítima.</p>
            <h3 className="font-semibold mt-4">Importar pessoas interessadas (CSV/manual)</h3>
            <p className="text-xs text-slate-500">Uma pessoa por linha: @, nome, bairro e a manifestação de interesse dela (comentário, resposta de story, DM, formulário). É essa manifestação que a IA classifica e pontua.</p>
            <textarea className={inp + ' mt-2'} rows={4} placeholder={'@usuario;Nome;Bairro;manifestação autorizada'} value={importText} onChange={(e) => setImportText(e.target.value)} />
            <button className={btn + ' mt-2'} onClick={importLeads}>Importar com dedupe e bloqueio</button>
            {searches.length > 0 && <ul className="text-sm mt-3 space-y-1">{searches.map((s) => <li key={s.id}>• {s.name}</li>)}</ul>}
          </div>
        </section>
      )}

      {tab === 'Lead Explorer' && (
        <section className="grid xl:grid-cols-[1fr_420px] gap-4">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input className={inp + ' max-w-xs'} placeholder="Filtrar leads" value={filterText} onChange={(e) => setFilterText(e.target.value)} />
              <select className={inp + ' max-w-[180px]'} value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="score">Ordenar: score</option><option value="confianca">confiança</option><option value="regiao">região</option>
              </select>
              {(['cards','lista','tabela','kanban'] as const).map((m) => <button key={m} className={viewMode === m ? btn : btn2} onClick={() => setViewMode(m)}>{m}</button>)}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyInterested} onChange={(e) => setOnlyInterested(e.target.checked)} /> Só pessoas com interesse demonstrado</label>
            </div>
            {visible.length === 0 && <div className={card}>Nenhuma pessoa interessada aqui ainda. Importe quem interagiu com seus canais (comentário, story, DM, formulário, WhatsApp/CRM) na Smart Search, ou use a Demonstração para validar o cenário.</div>}
            {viewMode === 'kanban' ? (
              <div className="flex gap-3 overflow-x-auto pb-2">{STAGES.map((st) => (
                <div key={st} className="min-w-[220px] rounded-2xl bg-slate-100 p-2">
                  <div className="text-xs font-bold px-1 py-2">{stageLabel(st)}</div>
                  {visible.filter(({ lead }) => (lead.stage || 'lead_encontrado') === st).map(({ lead, result }) => (
                    <button key={lead.id} onClick={() => setSelectedId(lead.id)} className="block w-full text-left bg-white rounded-xl p-3 mb-2 shadow-sm">
                      <b>{lead.displayName}</b><div className="text-xs">Score {result.score} · {result.classification.replace(/_/g,' ')}</div>
                    </button>))}
                </div>))}</div>
            ) : (
              <div className={viewMode === 'cards' ? 'grid md:grid-cols-2 gap-3' : 'space-y-2'}>
                {visible.map(({ lead, result }) => (
                  <article key={lead.id} className={card + ' cursor-pointer'} onClick={() => setSelectedId(lead.id)}>
                    <div className="flex justify-between gap-2"><b>{lead.displayName}</b><span className="font-bold text-blue-700">{result.score}</span></div>
                    <div className="text-xs text-slate-600">@{lead.username || '—'} · {lead.region || 'região desconhecida'} · {result.classification.replace(/_/g,' ')} · confiança {result.confidenceScore}</div>
                    <div className="text-xs mt-1">Serviço: {result.bestService?.serviceName || 'sem compatibilidade'} · Etapa: {stageLabel(lead.stage || 'lead_encontrado')}</div>
                    <div className="h-2 bg-slate-100 rounded-full mt-2"><div className="h-2 bg-blue-600 rounded-full" style={{ width: `${result.score}%` }} /></div>
                    {lead.synthetic && <span className="text-[11px] bg-amber-100 rounded px-1">sintético · demonstração</span>}
                  </article>))}
              </div>
            )}
          </div>
          {selected && (
            <aside className={card + ' h-fit'}>
              <h2 className="font-bold">{selected.lead.displayName}</h2>
              <p className="text-xs text-slate-600">@{selected.lead.username} · {selected.lead.region || 'região desconhecida'} · Score {selected.result.score} ({selected.result.classification.replace(/_/g,' ')}) · confiança {selected.result.confidenceScore}</p>
              <label className="text-xs">Etapa do Social Selling CRM</label>
              <select className={inp} value={selected.lead.stage || 'lead_encontrado'} onChange={(e) => moveStage(selected.lead, e.target.value)}>
                {STAGES.map((s) => <option key={s} value={s}>{stageLabel(s)}</option>)}
              </select>
              <h3 className="font-semibold mt-3">Por que esta pontuação</h3>
              <ul className="text-xs space-y-1">{selected.result.explanation.map((x, i) => <li key={i}>• {x}</li>)}</ul>
              <h3 className="font-semibold mt-3">Evidências</h3>
              {selected.lead.evidences.map((ev) => <div key={ev.id} className="text-xs border-t py-2">{ev.dateISO?.slice(0,10)} · {ev.source} · {ev.text || ev.type}{ev.url && <> · <a className="text-blue-700 underline" href={ev.url} target="_blank" rel="noreferrer">fonte</a></>}</div>)}
              <h3 className="font-semibold mt-3">Serviços compatíveis</h3>
              {selected.result.serviceMatches.slice(0, 5).map((m) => <div key={m.serviceId} className="text-xs">{m.serviceName}: <b>{m.score}</b> — {m.reasons.join('; ')}</div>)}
              <h3 className="font-semibold mt-3">Plano de engajamento orgânico</h3>
              <ol className="text-xs space-y-1 list-decimal pl-4">
                <li>Seguir o perfil e interagir de forma genuína com 2–3 conteúdos recentes (curtir/comentar algo real, sem pitch).</li>
                <li>Responder a um story ou comentário dela de forma natural, ligado ao interesse que ela demonstrou — sem parecer monitoramento e sem citar dados que ela não compartilhou com você.</li>
                <li>Enviar um conteúdo educativo útil sobre a necessidade dela (recomendado abaixo) e deixar a conversa respirar.</li>
                <li>Só com resposta/interesse confirmado, abrir conversa e apresentar o serviço compatível{selected.result.bestService ? ` (${selected.result.bestService.serviceName})` : ''}.</li>
                <li>Sem resposta, não insistir: respeite o ritmo, as regras da plataforma e qualquer sinal de desinteresse ou não-contatar.</li>
              </ol>
              <p className="text-xs text-slate-500 mt-1">Você executa cada passo manualmente; nada é enviado automaticamente.</p>
              <h3 className="font-semibold mt-3">Assistente de abordagem</h3>
              <select className={inp} value={tone} onChange={(e) => setTone(e.target.value as typeof tone)}>
                <option value="consultivo">Consultiva</option><option value="direto">Objetiva</option><option value="educativo">Educativa</option><option value="empatico">Natural/conversacional</option>
              </select>
              <button className={btn + ' mt-2'} onClick={() => {
                const svc = services.find((s) => s.id === selected.result.bestService?.serviceId) || services[0];
                setApproach(svc ? JSON.stringify(suggestApproach(selected.lead, svc, tone), null, 2) : 'Cadastre um serviço primeiro.');
              }}>Sugerir abordagem (revisão humana)</button>
              {approach && <pre className="text-xs whitespace-pre-wrap mt-2 bg-slate-50 rounded-xl p-3">{approach}</pre>}
              <h3 className="font-semibold mt-3">Conteúdo recomendado</h3>
              {recommendContent(selected.lead, library, services).map((c) => <div key={c.content.id} className="text-xs">• {c.content.title} ({c.score})</div>)}
              <p className="text-xs text-slate-500 mt-3">Próxima ação: {selected.result.recommendedAction}. Sem envio automático; respeite canal, consentimento e não-contatar.</p>
            </aside>
          )}
        </section>
      )}

      {tab === 'GEO' && (
        <section className={card}>
          <h2 className="font-semibold">Mapa de oportunidades por região (agregado)</h2>
          <p className="text-xs text-slate-500">Compatibilidade geográfica por evidências autorizadas. Visita/menção a bairro não comprova residência; sem endereço residencial nem localização em tempo real.</p>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-3">
            {geoAgg.map((g) => (
              <div key={g.region} className="rounded-xl border border-slate-200 p-3">
                <b>{g.region}</b>
                <div className="text-xs">{g.leadCount} leads · {g.hotCount} quentes · score médio {g.averageScore} · oportunidade {g.opportunityScore}</div>
                <div className="h-2 bg-slate-100 rounded-full mt-2"><div className="h-2 bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, g.leadCount * 12)}%` }} /></div>
              </div>))}
          </div>
        </section>
      )}

      {tab === 'Campanhas' && (
        <section className="grid lg:grid-cols-2 gap-4">
          <div className={card}>
            <h2 className="font-semibold">Nova campanha</h2>
            <input className={inp + ' mt-2'} placeholder="Nome" value={campForm.name} onChange={(e) => setCampForm({ ...campForm, name: e.target.value })} />
            <input className={inp + ' mt-2'} placeholder="Objetivo" value={campForm.objective} onChange={(e) => setCampForm({ ...campForm, objective: e.target.value })} />
            <label className="text-xs">Score mínimo</label>
            <input className={inp} type="number" value={campForm.minScore} onChange={(e) => setCampForm({ ...campForm, minScore: Number(e.target.value) })} />
            <button className={btn + ' mt-3'} onClick={async () => { const c = { id: `c-${Date.now()}`, ...campForm, regions, status: 'ativa' }; setCampaigns([c, ...campaigns]); await persist('campaigns', c as unknown as Record<string, unknown>); }}>Criar campanha</button>
            <p className="text-xs text-slate-500 mt-2">Recorrência só em fontes autorizadas e dentro dos limites das APIs; novas oportunidades geram notificação interna, sem disparo de mensagens.</p>
          </div>
          <div className="space-y-2">{campaigns.map((c) => (
            <div key={c.id} className={card}><b>{c.name}</b><div className="text-xs">{c.status || 'ativa'} · {c.frequency || ''} · score ≥ {c.minScore ?? 0} · {(c.regions || []).join(', ')}</div>
              <div className="flex gap-2 mt-2">
                <button className={btn2} onClick={() => setCampaigns(campaigns.map((x) => x.id === c.id ? { ...x, status: x.status === 'pausada' ? 'ativa' : 'pausada' } : x))}>{c.status === 'pausada' ? 'Reativar' : 'Pausar'}</button>
                <button className={btn2} onClick={() => setCampaigns([{ ...c, id: `c-${Date.now()}`, name: c.name + ' (cópia)' }, ...campaigns])}>Duplicar</button>
                <button className={btn2} onClick={() => setCampaigns(campaigns.filter((x) => x.id !== c.id))}>Arquivar</button>
              </div></div>))}</div>
        </section>
      )}

      {tab === 'Serviços' && (
        <section className="grid lg:grid-cols-2 gap-4">
          <div className={card}>
            <h2 className="font-semibold">Cadastrar serviço</h2>
            <input className={inp + ' mt-2'} placeholder="Nome" value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} />
            <textarea className={inp + ' mt-2'} placeholder="Descrição / problemas que resolve" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} />
            <input className={inp + ' mt-2'} placeholder="URL da página comercial (opcional)" value={svcForm.url} onChange={(e) => setSvcForm({ ...svcForm, url: e.target.value })} />
            <div className="flex gap-2 mt-3">
              <button className={btn} onClick={async () => {
                let svc: ServiceProfile = { id: `svc-${Date.now()}`, name: svcForm.name, description: svcForm.description, category: '', segment: '', audience: '', problems: split(svcForm.description), needs: [], keywords: split(svcForm.name), negativeKeywords: [], regions, modality: 'presencial', salesUrl: svcForm.url, objections: [], arguments: [] };
                if (!demo) { try { const r = await apiFetch<{ service?: ServiceProfile }>('/api/social/ai/fill-service', { method: 'POST', body: JSON.stringify(svcForm) }); if (r.service) svc = { ...svc, ...r.service, id: svc.id }; } catch { /* mantém manual */ } }
                setServices([svc, ...services]); await persist('services', svc as unknown as Record<string, unknown>);
                setNotice('Serviço salvo para revisão. Preço nunca é inventado pela IA.');
              }}>Preencher com IA e salvar</button>
            </div>
          </div>
          <div className="space-y-2">{services.map((s) => (
            <div key={s.id} className={card}><b>{s.name}</b>{s.isDemo && <span className="text-[11px] bg-amber-100 rounded px-1 ml-2">demonstração</span>}
              <div className="text-xs text-slate-600">{s.description}</div>
              <div className="text-xs">Problemas: {(s.problems || []).join(', ')} · Regiões: {(s.regions || []).join(', ')}</div></div>))}</div>
        </section>
      )}

      {tab === 'Biblioteca' && (
        <section className="grid lg:grid-cols-2 gap-4">
          <div className={card}>
            <h2 className="font-semibold">Adicionar conteúdo/prova social</h2>
            <input className={inp + ' mt-2'} placeholder="Título" value={libForm.title} onChange={(e) => setLibForm({ ...libForm, title: e.target.value })} />
            <input className={inp + ' mt-2'} placeholder="URL (Reel, YouTube, avaliação, PDF, página)" value={libForm.url} onChange={(e) => setLibForm({ ...libForm, url: e.target.value })} />
            <input className={inp + ' mt-2'} placeholder="Temas/problemas separados por vírgula" value={libForm.topics} onChange={(e) => setLibForm({ ...libForm, topics: e.target.value })} />
            <button className={btn + ' mt-3'} onClick={async () => { const item = { id: `lib-${Date.now()}`, title: libForm.title, url: libForm.url, format: libForm.format, topics: split(libForm.topics) }; setLibrary([item, ...library]); await persist('library', item as unknown as Record<string, unknown>); }}>Salvar na biblioteca</button>
          </div>
          <div className="space-y-2">{library.map((c) => <div key={c.id} className={card}><b>{c.title}</b><div className="text-xs">{c.format} · {(c.topics || []).join(', ')}</div></div>)}</div>
        </section>
      )}

      {tab === 'Lead Scoring' && (
        <section className={card}>
          <h2 className="font-semibold">Modelo de pontuação — {model.name} v{model.version}</h2>
          <p className="text-xs text-slate-500">Pesos somam sempre 100. Decaimento: hoje 100% · 7d 90% · 15d 75% · 30d 55% · 60d 30% · 90d 15% · 180d 5%, aplicado aos sinais de recência.</p>
          <div className="grid md:grid-cols-4 gap-3 mt-3">
            {(Object.keys(model.weights) as Array<keyof typeof model.weights>).map((k) => (
              <label key={k} className="text-xs">{k}<input className={inp} type="number" value={model.weights[k]}
                onChange={(e) => setModel({ ...model, weights: { ...model.weights, [k]: Number(e.target.value) } })} /></label>))}
          </div>
          <div className="text-sm mt-2">{validateWeights(model.weights).valid ? 'Soma válida: 100' : `Soma inválida: ${validateWeights(model.weights).total} — ajuste para 100.`}</div>
          <div className="flex gap-2 mt-3">
            <button className={btn} disabled={!validateWeights(model.weights).valid} onClick={async () => { await persist('scoring-models', { ...model, version: model.version + 1 } as unknown as Record<string, unknown>); setNotice('Modelo salvo como nova versão.'); }}>Salvar nova versão</button>
            <button className={btn2} onClick={() => setModel(DEFAULT_MODEL)}>Restaurar original</button>
          </div>
        </section>
      )}

      {tab === 'Integrações' && (
        <section className="space-y-3">
          <div className={card}>
            <h2 className="font-semibold">Central de integrações e fontes</h2>
            {integrations.length === 0 && <p className="text-sm">Status detalhado aparece após o backend atualizado responder. Conectadas hoje no projeto: Google Places, Gemini e Meta Business Discovery (Standard Access, por @ exato). Não existe busca oficial de contas/comentários por nicho/bairro — limitação da Meta, sem scraping.</p>}
            {integrations.map((i, idx) => <div key={idx} className="text-sm border-t py-2"><b>{String(i.name || i.id)}</b>: {i.connected ? 'conectada' : 'não conectada'}{i.limitation ? ` — ${String(i.limitation)}` : ''}{i.requiredPermission ? ` Permissão: ${String(i.requiredPermission)}` : ''}</div>)}
          </div>
          <div className={card}>
            <h2 className="font-semibold">Privacidade e LGPD</h2>
            <p className="text-sm">Origem registrada por evidência, lista de bloqueio/não-contatar respeitada na importação e no score, isolamento Produção × Demonstração e por operador, sem dado sensível, sem endereço residencial/localização em tempo real.</p>
            <div className="flex gap-2 mt-3">
              <button className={btn2} onClick={() => window.open('/api/social/export?demo=' + (demo ? 'true' : 'false'), '_blank')}>Exportar dados (JSON)</button>
              <button className={btn2} onClick={() => onNavigate('/logs')}>Auditoria/logs</button>
              <button className={btn2} onClick={() => onNavigate('/integracoes')}>Integrações do projeto</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
