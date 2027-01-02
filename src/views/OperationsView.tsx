import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Copy, Download, ExternalLink, Plus, Send, Trash2, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ApproachScriptPanel } from '../components/ApproachScriptPanel';
import { WhatsAppSetupGuide } from '../components/WhatsAppSetupGuide';
import { buildApproachScript } from '../lib/script-origem';
import { buildPublicMinisiteUrl } from '../lib/slug-utils';

export type OperationModule =
  | 'propostas' | 'whatsapp' | 'fluxos' | 'agenda' | 'projetos'
  | 'clientes' | 'cobrancas' | 'relatorios' | 'equipe' | 'integracoes';

interface OpsData { blocked?: string;
  proposals: any[]; tasks: any[]; clients: any[]; projects: any[];
  financialEntries: any[]; businesses: any[]; minisites: any[]; leads: any[]; team: any[];
}

const TITLES: Record<OperationModule, { title: string; subtitle: string }> = {
  propostas: { title: 'Propostas comerciais', subtitle: 'Propostas reais ligadas às empresas e minisites do sistema.' },
  whatsapp: { title: 'WhatsApp', subtitle: 'Abordagem individual com scripts reais e envio pelo WhatsApp do negócio.' },
  fluxos: { title: 'Fluxos comerciais', subtitle: 'Cadências de follow-up que viram tarefas com data na Agenda.' },
  agenda: { title: 'Agenda', subtitle: 'Compromissos e follow-ups com data, ligados às empresas.' },
  projetos: { title: 'Projetos', subtitle: 'Entregas contratadas por cliente, com status acompanhável.' },
  clientes: { title: 'Clientes', subtitle: 'Empresas que viraram clientes, com minisite e histórico.' },
  cobrancas: { title: 'Cobranças', subtitle: 'Lançamentos, vencimentos e baixas dos serviços vendidos.' },
  relatorios: { title: 'Relatórios', subtitle: 'Números reais de prospecção, minisites, propostas e receita.' },
  equipe: { title: 'Equipe', subtitle: 'Pessoas com acesso ao painel e carga de tarefas.' },
  integracoes: { title: 'Integrações', subtitle: 'Estado real das conexões que alimentam o sistema.' },
};

const money = (cents: number) =>
  (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateLabel = (v: string | null) =>
  v ? new Date(v).toLocaleDateString('pt-BR') : 'sem data';
const digits = (v: string) => String(v || '').replace(/\D/g, '');

export function OperationsView({ module, onNavigate }: { module: OperationModule; onNavigate: (p: string) => void }) {
  const { apiFetch, isDemoSession, showDemoData } = useAuth();
  const [data, setData] = useState<OpsData | null>(null);
  const [scripts, setScripts] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const [selectedBusiness, setSelectedBusiness] = useState('');
  const [selectedScript, setSelectedScript] = useState('');
  const [operator, setOperator] = useState({ operatorName: '', operatorCity: '' });

  const isDemo = isDemoSession || showDemoData;
  const load = useCallback(async () => {
    try {
      const [ops, scr, integ, settingsRes] = await Promise.all([
        apiFetch<OpsData>(`/api/operacoes${isDemo ? '?demo=true' : ''}`),
        apiFetch<{ scripts: any[] }>('/api/scripts').catch(() => ({ scripts: [] })),
        apiFetch<{ integrations: any[] }>('/api/integracoes/status').catch(() => ({ integrations: [] })),
        apiFetch<{ settings: { operatorName: string; operatorCity: string } }>('/api/settings')
          .catch(() => ({ settings: { operatorName: '', operatorCity: '' } })),
      ]);
      setData(ops);
      setScripts(scr.scripts || []);
      setIntegrations(integ.integrations || []);
      if (settingsRes.settings) setOperator(settingsRes.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados reais do sistema.');
    }
  }, [apiFetch, isDemo]);

  useEffect(() => { load(); }, [load]);

  const businessName = useCallback(
    (id: number | null) => data?.businesses.find((b) => b.id === id)?.name || (id ? `Empresa #${id}` : '—'),
    [data]
  );
  const minisiteUrlFor = useCallback(
    (businessId: number | null) => {
      const minisite = data?.minisites.find((m) => m.businessId === businessId);
      if (!minisite?.slug) return '';
      return minisite.status === 'publicado'
        ? buildPublicMinisiteUrl(minisite.slug)
        : `${window.location.origin}/demo/${minisite.slug}`;
    },
    [data]
  );
  const clientBusinessName = useCallback(
    (clientId: number | null) => {
      const client = data?.clients.find((c) => c.id === clientId);
      return client ? businessName(client.businessId) : '—';
    },
    [data, businessName]
  );

  const create = async (entity: string, payload: Record<string, unknown>) => {
    if (isDemoSession) { setFeedback('Sessão demonstração: criação desativada. Entre com sua conta para operar.'); return; }
    try {
      await apiFetch(`/api/operacoes/${entity}`, {
        method: 'POST',
        body: JSON.stringify({ ...payload, isDemo: showDemoData }),
      });
      setForm({});
      setFeedback('Registro criado com dados reais do sistema.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar registro.');
    }
  };
  const patch = async (entity: string, id: number, payload: Record<string, unknown>) => {
    try {
      await apiFetch(`/api/operacoes/${entity}/${id}`, { method: 'PATCH', body: JSON.stringify({ ...payload, isDemo: showDemoData }) });
      setFeedback('Registro atualizado.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar.');
    }
  };
  const remove = async (entity: string, id: number) => {
    if (!window.confirm('Excluir este registro? Essa ação não pode ser desfeita.')) return;
    try {
      await apiFetch(`/api/operacoes/${entity}/${id}?demo=${showDemoData}`, { method: 'DELETE', body: JSON.stringify({ isDemo: showDemoData }) });
      setFeedback('Registro excluído.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir.');
    }
  };

  const stats = useMemo(() => {
    if (!data) return null;
    const published = data.minisites.filter((m) => m.status === 'publicado').length;
    const won = data.proposals.filter((p) => p.status === 'ganha');
    const received = data.financialEntries.filter((f) => f.status === 'pago').reduce((a, f) => a + f.amount, 0);
    const pending = data.financialEntries.filter((f) => f.status !== 'pago').reduce((a, f) => a + f.amount, 0);
    return { published, won: won.length, wonValue: won.reduce((a, p) => a + p.totalValue, 0), received, pending };
  }, [data]);

  const inputCls = 'px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10253D] bg-white';
  const btnCls = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#10253D] text-white text-xs font-bold cursor-pointer disabled:opacity-50';
  const cardCls = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
  const { title, subtitle } = TITLES[module];

  if (!data && !error) return <div className="p-8 text-sm text-slate-600">Carregando {title.toLowerCase()}…</div>;

  const businessOptions = (
    <>
      <option value="">Selecione a empresa</option>
      {data?.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </>
  );
  const clientOptions = (
    <>
      <option value="">Selecione o cliente</option>
      {data?.clients.map((c) => <option key={c.id} value={c.id}>{businessName(c.businessId)}</option>)}
    </>
  );
  const statusSelect = (entity: string, item: any, options: string[]) => (
    <select value={item.status} onChange={(e) => patch(entity, item.id, { status: e.target.value })} className={inputCls}>
      {options.map((o) => <option key={o} value={o}>{o.replace(/_/g, ' ')}</option>)}
    </select>
  );
  const deleteBtn = (entity: string, id: number) => (
    <button type="button" aria-label="Excluir" onClick={() => remove(entity, id)} className="text-rose-600 cursor-pointer">
      <Trash2 className="w-4 h-4" />
    </button>
  );
  const empty = (text: string) => <p className="text-sm text-slate-500">{text}</p>;

  return (
    <div className="p-6 space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-extrabold text-[#10253D]">{title}</h1>
        <p className="text-sm text-slate-600 mt-1">{subtitle}</p>
        {isDemo && <p className="text-xs text-amber-700 mt-1">Você está vendo o escopo de demonstração.</p>}
      </div>
      {error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
      {feedback && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{feedback}</p>}

      {data?.blocked && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{data.blocked} As listas abaixo podem vir vazias até o provisionamento; inserir dados volta a funcionar após republicar o backend.</p>}
      {({
        propostas: 'Monique (atendimento e fechamento) e Aurora (abordagem) trabalham nesta aba — acompanhe na Central de Operações.',
        whatsapp: 'Aurora prepara a abordagem e Monique atende as respostas — acompanhe na Central de Operações. Envio manual por wa.me; API oficial não conectada.',
        fluxos: 'Aurora e Monique executam as cadências; cada passo vira tarefa com data para a Ana Clara acompanhar.',
        agenda: 'Ana Clara é a responsável pela agenda. Reuniões que exigem sua participação são registradas na Central de Operações, onde você é avisado.',
        clientes: 'Alice mantém o cadastro único por empresa; contratos, planos e vencimentos ficam em Renovações e cobranças.',
        projetos: 'Jocélia produz a página e Luiz publica e entrega — acompanhe cada empresa na Central de Operações.',
        cobrancas: 'Priscila cuida das cobranças e Alice dos planos/vencimentos. Renovações dos planos LinkFoco ficam em Renovações e cobranças.',
        relatorios: '', equipe: '', integracoes: '',
      } as Record<string, string>)[module] && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-blue-50 border border-blue-100 px-4 py-3">
          <p className="text-[13px] text-[#0B2A5B]">{({
            propostas: 'Monique (atendimento e fechamento) e Aurora (abordagem) trabalham nesta aba — acompanhe na Central de Operações.',
            whatsapp: 'Aurora prepara a abordagem e Monique atende as respostas — acompanhe na Central de Operações. Envio manual por wa.me; API oficial não conectada.',
            fluxos: 'Aurora e Monique executam as cadências; cada passo vira tarefa com data para a Ana Clara acompanhar.',
            agenda: 'Ana Clara é a responsável pela agenda. Reuniões que exigem sua participação são registradas na Central de Operações, onde você é avisado.',
            clientes: 'Alice mantém o cadastro único por empresa; contratos, planos e vencimentos ficam em Renovações e cobranças.',
            projetos: 'Jocélia produz a página e Luiz publica e entrega — acompanhe cada empresa na Central de Operações.',
            cobrancas: 'Priscila cuida das cobranças e Alice dos planos/vencimentos. Renovações dos planos LinkFoco ficam em Renovações e cobranças.',
          } as Record<string, string>)[module]}</p>
          <button type="button" className={btnCls} onClick={() => onNavigate(module === 'cobrancas' ? '/renovacoes' : '/central-operacoes')}>
            {module === 'cobrancas' ? 'Abrir Renovações e cobranças' : 'Abrir Central de Operações'}
          </button>
        </div>
      )}
      {!data ? null : module === 'propostas' ? (
        <>
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-3">Nova proposta a partir de uma empresa/minisite</h2>
            <div className="flex flex-wrap gap-2">
              <select value={form.businessId || ''} onChange={(e) => setForm({ ...form, businessId: e.target.value })} className={inputCls}>{businessOptions}</select>
              <input placeholder="Serviço (ex.: Minisite + ficha Google)" value={form.service || ''} onChange={(e) => setForm({ ...form, service: e.target.value })} className={inputCls} />
              <input placeholder="Valor (R$)" type="number" min="0" step="0.01" value={form.value || ''} onChange={(e) => setForm({ ...form, value: e.target.value })} className={inputCls} />
              <input placeholder="Prazo/entregáveis" value={form.deadline || ''} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className={inputCls} />
              <button type="button" className={btnCls} disabled={!form.businessId}
                onClick={() => create('propostas', {
                  businessId: Number(form.businessId),
                  totalValue: Math.round(Number(form.value || 0) * 100),
                  status: 'rascunho',
                  content: { service: form.service || '', deadline: form.deadline || '' },
                })}>
                <Plus className="w-4 h-4" /> Criar proposta
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {data.proposals.length === 0 && empty('Nenhuma proposta ainda. Crie a primeira acima a partir de uma empresa real.')}
            {data.proposals.map((p) => {
              const business = data.businesses.find((b) => b.id === p.businessId);
              const approach = buildApproachScript({
                name: business?.name,
                website: business?.website,
                instagram: business?.instagram,
                googleMapsUrl: business?.googleMapsUrl,
                googlePlaceId: business?.googlePlaceId,
                sourceMetadata: business?.sourceMetadata,
              });
              const minisiteUrl = minisiteUrlFor(p.businessId);
              const text = `Olá, ${business?.name || ''}! ${approach.opening} Preparei uma proposta para vocês: ${p.content?.service || 'serviços Feed em Foco 360'} — ${money(p.totalValue)}${p.content?.deadline ? ` · ${p.content.deadline}` : ''}.${minisiteUrl ? ` Olha a prévia: ${minisiteUrl}` : ''} Posso te mostrar os detalhes?`;
              const wa = digits(business?.whatsapp || business?.phone || '');
              return (
                <div key={p.id} className={`${cardCls} flex flex-wrap items-center gap-3`}>
                  <div className="flex-1 min-w-52">
                    <p className="font-bold text-[#10253D]">{businessName(p.businessId)}</p>
                    <p className="text-xs text-slate-600">{p.content?.service || 'Serviço'} · {money(p.totalValue)} · {dateLabel(p.createdAt)}</p>
                    <p className="text-[11px] text-[#274B73] mt-0.5" title={approach.reason}>
                      Script: {approach.variantLabel} — abertura adaptada à origem do lead.
                    </p>
                  </div>
                  {statusSelect('propostas', p, ['rascunho', 'enviada', 'negociando', 'ganha', 'perdida'])}
                  <button type="button" className={btnCls} onClick={() => { navigator.clipboard?.writeText(text); setFeedback('Texto da proposta copiado.'); }}>
                    <Copy className="w-4 h-4" /> Copiar texto
                  </button>
                  {wa && (
                    <a className={btnCls} target="_blank" rel="noopener noreferrer"
                      href={`https://wa.me/${wa.startsWith('55') ? wa : `55${wa}`}?text=${encodeURIComponent(text)}`}>
                      <Send className="w-4 h-4" /> Enviar no WhatsApp
                    </a>
                  )}
                  {deleteBtn('propostas', p.id)}
                </div>
              );
            })}
          </div>
        </>
      ) : module === 'whatsapp' ? (
        <div className="space-y-3">
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-2">Abordagem individual</h2>
            <p className="text-xs text-slate-600 mb-3">
              Escolha a empresa e um script real da biblioteca. O envio abre o WhatsApp com a mensagem
              pronta para você revisar — sem disparo em massa. A API oficial do WhatsApp ainda não está
              conectada (veja Integrações).
            </p>
            <div className="flex flex-wrap gap-2">
              <select value={selectedBusiness} onChange={(e) => setSelectedBusiness(e.target.value)} className={inputCls}>{businessOptions}</select>
              <select value={selectedScript} onChange={(e) => setSelectedScript(e.target.value)} className={inputCls}>
                <option value="">Selecione o script</option>
                {scripts.map((s) => <option key={s.id} value={s.id}>{s.stageTitle || s.title}</option>)}
              </select>
            </div>
            {(() => {
              const business = data.businesses.find((b) => b.id === Number(selectedBusiness));
              if (!business) return null;
              return (
                <div className="mt-3">
                  <ApproachScriptPanel
                    lead={{
                      name: business.name,
                      website: business.website,
                      instagram: business.instagram,
                      googleMapsUrl: business.googleMapsUrl,
                      googlePlaceId: business.googlePlaceId,
                      sourceMetadata: business.sourceMetadata,
                    }}
                    operatorName={operator.operatorName}
                    operatorCity={operator.operatorCity}
                    minisiteUrl={minisiteUrlFor(business.id)}
                    whatsapp={business.whatsapp || business.phone || ''}
                  />
                </div>
              );
            })()}
            {(() => {
              const business = data.businesses.find((b) => b.id === Number(selectedBusiness));
              const script = scripts.find((s) => s.id === Number(selectedScript));
              if (!business || !script) return null;
              const approach = buildApproachScript({
                name: business.name,
                website: business.website,
                instagram: business.instagram,
                googleMapsUrl: business.googleMapsUrl,
                googlePlaceId: business.googlePlaceId,
                sourceMetadata: business.sourceMetadata,
              });
              const text = String(script.body || '')
                .replaceAll('{empresa}', business.name || '')
                .replaceAll('{nome}', business.name || '')
                .replaceAll('{negocio}', business.name || '')
                .replaceAll('{cidade}', business.city || '')
                .replaceAll('{bairro}', business.neighborhood || '')
                .replaceAll('{abertura_origem}', approach.opening)
                .replaceAll('{link_site}', minisiteUrlFor(business.id) || '[Link da prévia]');
              const wa = digits(business.whatsapp || business.phone || '');
              return (
                <div className="mt-3 space-y-2">
                  <p className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 whitespace-pre-wrap">{text}</p>
                  <div className="flex gap-2">
                    {wa ? (
                      <a className={btnCls} target="_blank" rel="noopener noreferrer"
                        href={`https://wa.me/${wa.startsWith('55') ? wa : `55${wa}`}?text=${encodeURIComponent(text)}`}>
                        <Send className="w-4 h-4" /> Abrir no WhatsApp
                      </a>
                    ) : <span className="text-xs text-amber-700">Empresa sem WhatsApp/telefone cadastrado.</span>}
                    <button type="button" className={btnCls}
                      onClick={() => create('tarefas', {
                        businessId: business.id,
                        title: `Follow-up WhatsApp: ${business.name}`,
                        dueAt: new Date(Date.now() + 2 * 86400000).toISOString(),
                      })}>
                      Agendar follow-up em 2 dias
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-2">Empresas com WhatsApp ({data.businesses.filter((b) => digits(b.whatsapp || b.phone)).length})</h2>
            <div className="grid sm:grid-cols-2 gap-2">
              {data.businesses.filter((b) => digits(b.whatsapp || b.phone)).slice(0, 40).map((b) => (
                <button key={b.id} type="button" onClick={() => setSelectedBusiness(String(b.id))}
                  className="text-left text-sm border border-slate-200 rounded-lg px-3 py-2 cursor-pointer hover:bg-slate-50">
                  <span className="font-semibold text-[#10253D]">{b.name}</span>
                  <span className="block text-xs text-slate-500">{b.whatsapp || b.phone} · {b.neighborhood || b.city || ''}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : module === 'fluxos' ? (
        <div className="space-y-3">
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-2">Iniciar cadência de follow-up</h2>
            <p className="text-xs text-slate-600 mb-3">Cria tarefas reais na Agenda: abordagem hoje, follow-up em 2 dias, prova social em 5 dias e última tentativa em 10 dias.</p>
            <div className="flex flex-wrap gap-2">
              <select value={selectedBusiness} onChange={(e) => setSelectedBusiness(e.target.value)} className={inputCls}>{businessOptions}</select>
              <button type="button" className={btnCls} disabled={!selectedBusiness}
                onClick={async () => {
                  const business = data.businesses.find((b) => b.id === Number(selectedBusiness));
                  const steps = [
                    [0, 'Abordagem inicial'], [2, 'Follow-up: viu a demonstração?'],
                    [5, 'Enviar prova social/diagnóstico'], [10, 'Última tentativa de contato'],
                  ] as const;
                  for (const [days, label] of steps) {
                    await create('tarefas', {
                      businessId: Number(selectedBusiness),
                      title: `${label} — ${business?.name || ''}`,
                      dueAt: new Date(Date.now() + days * 86400000).toISOString(),
                    });
                  }
                  setFeedback('Cadência criada: 4 tarefas na Agenda.');
                }}>
                Iniciar fluxo
              </button>
            </div>
          </div>
          <TaskList data={data} businessName={businessName} patch={patch} remove={remove} inputCls={inputCls} cardCls={cardCls} />
        </div>
      ) : module === 'agenda' ? (
        <div className="space-y-3">
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-3">Novo compromisso</h2>
            <div className="flex flex-wrap gap-2">
              <input placeholder="Título do compromisso" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
              <input type="datetime-local" value={form.dueAt || ''} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} className={inputCls} />
              <select value={form.businessId || ''} onChange={(e) => setForm({ ...form, businessId: e.target.value })} className={inputCls}>{businessOptions}</select>
              <button type="button" className={btnCls} disabled={!form.title}
                onClick={() => create('tarefas', { title: form.title, dueAt: form.dueAt || null, businessId: form.businessId ? Number(form.businessId) : null })}>
                <Plus className="w-4 h-4" /> Agendar
              </button>
            </div>
          </div>
          <TaskList data={data} businessName={businessName} patch={patch} remove={remove} inputCls={inputCls} cardCls={cardCls} />
        </div>
      ) : module === 'clientes' ? (
        <div className="space-y-3">
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-3">Converter empresa em cliente</h2>
            <div className="flex flex-wrap gap-2">
              <select value={form.businessId || ''} onChange={(e) => setForm({ ...form, businessId: e.target.value })} className={inputCls}>{businessOptions}</select>
              <button type="button" className={btnCls} disabled={!form.businessId}
                onClick={() => create('clientes', { businessId: Number(form.businessId), status: 'ativo' })}>
                <Plus className="w-4 h-4" /> Tornar cliente
              </button>
            </div>
          </div>
          {data.clients.length === 0 && empty('Nenhum cliente ainda. Converta uma empresa acima quando fechar a venda.')}
          {data.clients.map((c) => {
            const business = data.businesses.find((b) => b.id === c.businessId);
            const minisite = data.minisites.find((m) => m.businessId === c.businessId);
            return (
              <div key={c.id} className={`${cardCls} flex flex-wrap items-center gap-3`}>
                <div className="flex-1 min-w-52">
                  <p className="font-bold text-[#10253D]">{businessName(c.businessId)}</p>
                  <p className="text-xs text-slate-600">
                    {business?.category || ''} · {business?.whatsapp || business?.phone || 'sem telefone'}
                    {minisite ? ` · minisite ${minisite.status} (${minisite.viewsCount} visitas)` : ' · sem minisite'}
                  </p>
                </div>
                {statusSelect('clientes', c, ['ativo', 'pausado', 'encerrado'])}
                {minisite && (
                  <button type="button" className={btnCls} onClick={() => onNavigate(`/minisites/${minisite.id}/editar`)}>
                    <ExternalLink className="w-4 h-4" /> Abrir minisite
                  </button>
                )}
                {deleteBtn('clientes', c.id)}
              </div>
            );
          })}
        </div>
      ) : module === 'projetos' ? (
        <div className="space-y-3">
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-3">Novo projeto</h2>
            <div className="flex flex-wrap gap-2">
              <select value={form.clientId || ''} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={inputCls}>{clientOptions}</select>
              <input placeholder="Nome do projeto (ex.: Minisite + placa avaliações)" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <button type="button" className={btnCls} disabled={!form.clientId || !form.name}
                onClick={() => create('projetos', { clientId: Number(form.clientId), name: form.name })}>
                <Plus className="w-4 h-4" /> Criar projeto
              </button>
            </div>
            {data.clients.length === 0 && <p className="text-xs text-amber-700 mt-2">Cadastre um cliente na aba Clientes antes de criar projetos.</p>}
          </div>
          {data.projects.length === 0 && empty('Nenhum projeto ainda.')}
          {data.projects.map((p) => (
            <div key={p.id} className={`${cardCls} flex flex-wrap items-center gap-3`}>
              <div className="flex-1 min-w-52">
                <p className="font-bold text-[#10253D]">{p.name}</p>
                <p className="text-xs text-slate-600">{clientBusinessName(p.clientId)} · desde {dateLabel(p.createdAt)}</p>
              </div>
              {statusSelect('projetos', p, ['em_andamento', 'aguardando_cliente', 'entregue', 'pausado'])}
              {deleteBtn('projetos', p.id)}
            </div>
          ))}
        </div>
      ) : module === 'cobrancas' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className={cardCls}><p className="text-xs text-slate-500">Recebido</p><p className="text-xl font-extrabold text-emerald-700">{money(stats?.received || 0)}</p></div>
            <div className={cardCls}><p className="text-xs text-slate-500">A receber</p><p className="text-xl font-extrabold text-amber-700">{money(stats?.pending || 0)}</p></div>
          </div>
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-3">Nova cobrança</h2>
            <div className="flex flex-wrap gap-2">
              <select value={form.clientId || ''} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={inputCls}>{clientOptions}</select>
              <input placeholder="Descrição" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
              <input placeholder="Valor (R$)" type="number" min="0" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
              <input type="date" value={form.dueDate || ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputCls} />
              <button type="button" className={btnCls} disabled={!form.description}
                onClick={() => create('cobrancas', {
                  clientId: form.clientId ? Number(form.clientId) : null,
                  description: form.description,
                  amount: Math.round(Number(form.amount || 0) * 100),
                  dueDate: form.dueDate || null,
                })}>
                <Plus className="w-4 h-4" /> Lançar
              </button>
            </div>
          </div>
          {data.financialEntries.length === 0 && empty('Nenhuma cobrança lançada ainda.')}
          {data.financialEntries.map((f) => (
            <div key={f.id} className={`${cardCls} flex flex-wrap items-center gap-3`}>
              <div className="flex-1 min-w-52">
                <p className="font-bold text-[#10253D]">{f.description}</p>
                <p className="text-xs text-slate-600">{clientBusinessName(f.clientId)} · vence {dateLabel(f.dueDate)}{f.paidAt ? ` · pago em ${dateLabel(f.paidAt)}` : ''}</p>
              </div>
              <span className="font-extrabold text-[#10253D]">{money(f.amount)}</span>
              {statusSelect('cobrancas', f, ['pendente', 'pago', 'atrasado', 'cancelado'])}
              {deleteBtn('cobrancas', f.id)}
            </div>
          ))}
        </div>
      ) : module === 'relatorios' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              ['Empresas no sistema', data.businesses.length],
              ['Minisites criados', data.minisites.length],
              ['Minisites publicados', stats?.published || 0],
              ['Visitas aos minisites', data.minisites.reduce((a, m) => a + (m.viewsCount || 0), 0)],
              ['Leads no CRM', data.leads.length],
              ['Propostas', data.proposals.length],
              ['Propostas ganhas', `${stats?.won || 0} · ${money(stats?.wonValue || 0)}`],
              ['Clientes ativos', data.clients.filter((c) => c.status === 'ativo').length],
              ['Projetos em andamento', data.projects.filter((p) => p.status === 'em_andamento').length],
              ['Tarefas pendentes', data.tasks.filter((t) => t.status === 'pendente').length],
              ['Recebido', money(stats?.received || 0)],
              ['A receber', money(stats?.pending || 0)],
            ].map(([label, value]) => (
              <div key={String(label)} className={cardCls}>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="text-xl font-extrabold text-[#10253D]">{value}</p>
              </div>
            ))}
          </div>
          <div className={cardCls}>
            <h2 className="font-bold text-[#10253D] mb-2">Funil comercial (CRM)</h2>
            {['novo', 'chamado', 'respondeu', 'negociando', 'fechou', 'perdido'].map((stage) => (
              <div key={stage} className="flex justify-between text-sm py-1 border-b border-slate-100 last:border-0">
                <span className="capitalize text-slate-600">{stage}</span>
                <span className="font-bold text-[#10253D]">{data.leads.filter((l) => l.stage === stage).length}</span>
              </div>
            ))}
            <button type="button" className={`${btnCls} mt-3`}
              onClick={() => {
                const rows = [['empresa', 'categoria', 'cidade', 'bairro', 'whatsapp'],
                  ...data.businesses.map((b) => [b.name, b.category, b.city, b.neighborhood, b.whatsapp || b.phone])];
                const csv = rows.map((r) => r.map((c) => `"${String(c || '').replaceAll('"', '""')}"`).join(';')).join('\n');
                const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                const a = document.createElement('a'); a.href = url; a.download = 'empresas-foco-leads.csv'; a.click();
                URL.revokeObjectURL(url);
              }}>
              <Download className="w-4 h-4" /> Exportar empresas (CSV)
            </button>
          </div>
        </div>
      ) : module === 'equipe' ? (
        <div className="space-y-2">
          {data.team.length === 0 && empty('Nenhum perfil de equipe encontrado.')}
          {data.team.map((member) => (
            <div key={member.id} className={`${cardCls} flex flex-wrap items-center gap-3`}>
              <div className="flex-1 min-w-52">
                <p className="font-bold text-[#10253D]">{member.name}</p>
                <p className="text-xs text-slate-600">{member.email} · {member.role} · {member.active ? 'ativo' : 'inativo'}</p>
              </div>
              <span className="text-xs text-slate-600">
                {data.tasks.filter((t) => t.assignedTo === member.id && t.status === 'pendente').length} tarefa(s) pendente(s)
              </span>
            </div>
          ))}
          <p className="text-xs text-slate-500">Papéis e acessos são gerenciados na tela de Equipe do painel.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {integrations.map((integration) => (
            <div key={integration.id} className={`${cardCls} flex items-start gap-3`}>
              {integration.connected
                ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                : <XCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />}
              <div>
                <p className="font-bold text-[#10253D]">
                  {integration.name} · {integration.connected ? 'conectado' : 'não conectado'}
                </p>
                <p className="text-xs text-slate-600">{integration.detail}</p>
                {!integration.connected && !integration.setup && (
                  <p className="text-xs text-slate-500 mt-1">
                    Para conectar, configure as credenciais oficiais nos Secrets do backend (AI Studio) — nunca no navegador.
                  </p>
                )}
                {integration.setup && <WhatsAppSetupGuide setup={integration.setup} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TaskList({ data, businessName, patch, remove, inputCls, cardCls }: any) {
  if (!data.tasks.length) return <p className="text-sm text-slate-500">Nenhuma tarefa/compromisso ainda.</p>;
  return (
    <div className="space-y-2">
      {data.tasks.map((t: any) => (
        <div key={t.id} className={`${cardCls} flex flex-wrap items-center gap-3`}>
          <div className="flex-1 min-w-52">
            <p className={`font-bold text-[#10253D] ${t.status === 'concluida' ? 'line-through opacity-60' : ''}`}>{t.title}</p>
            <p className="text-xs text-slate-600">
              {t.businessId ? businessName(t.businessId) : 'Sem empresa'} ·{' '}
              {t.dueAt ? new Date(t.dueAt).toLocaleString('pt-BR') : 'sem data'}
            </p>
          </div>
          <select value={t.status} onChange={(e) => patch('tarefas', t.id, { status: e.target.value })} className={inputCls}>
            {['pendente', 'concluida', 'cancelada'].map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <button type="button" aria-label="Excluir" onClick={() => remove('tarefas', t.id)} className="text-rose-600 cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
