import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, Building2, CalendarClock, CheckCircle2, List, Pause, Play, Plug, RefreshCw, Send, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  AGENT_STATUS_LABELS, CONTRACT_STATUS_LABELS, STAGE_LABELS,
  deriveContractStatus, formatBRL, isInRenewalQueue, type AgentStatus,
} from '../lib/central-operacoes';
import { PLANS } from '../lib/plans';
import {
  AUTONOMY_LABELS, AUTONOMY_MODES, EDIT_CLASSIFICATION_LABELS,
  EDIT_REQUEST_STATUSES, EDIT_REQUEST_STATUS_LABELS, FOLLOW_UP_CONTEXT_LABELS,
} from '../lib/sales-operations';
import {
  KNOWLEDGE_KIND_LABELS, KNOWLEDGE_TIER_LABELS, LEARNING_KIND_LABELS,
  searchKnowledge,
} from '../lib/sales-knowledge';
import { daysUntilDue, isRenewalAlert, renewalChargeScript, renewalDueLabel, whatsappChargeUrl } from '../lib/renovacao-alerta';
import { EscritorioVivo } from '../components/EscritorioVivo';
import { WhatsAppSetupGuide } from '../components/WhatsAppSetupGuide';

// Cena 3D (Three.js) carregada sob demanda para não pesar o painel;
// se WebGL falhar, volta para o escritório vivo em CSS.
const Escritorio3D = lazy(() => import('../components/Escritorio3D').then((m) => ({ default: m.Escritorio3D })));

type Rec = Record<string, any>;
interface CentralState {
  agents: Rec[]; tasks: Rec[]; events: Rec[]; contracts: Rec[]; orders: Rec[];
  meetings: Rec[]; notifications: Rec[]; settings: Rec | null;
  conversations?: Rec[]; messages?: Rec[];
  editRequests?: Rec[]; followUps?: Rec[]; salesLearnings?: Rec[]; leadScores?: Rec[];
  salesKnowledge?: Rec[]; voiceExamples?: Rec[]; voiceProfile?: Rec;
  salesSimulations?: Rec[];
  qrCodes?: Rec[]; salesAutonomy?: Rec; followUpConfig?: Rec; salesDashboard?: Rec;
  businesses: Rec[]; minisites: Rec[]; opportunities: Rec[]; integrations: Rec[]; isDemo: boolean;
}

const STATUS_DOT: Record<string, string> = {
  disponivel: '#22C55E', executando: '#0B5FFF', aguardando_resposta: '#F59E0B',
  aguardando_pagamento: '#D97706', bloqueado: '#DC2626', concluido: '#059669', pausado: '#94A3B8',
};
const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0B5FFF]';
const btnCls = 'inline-flex items-center gap-1.5 rounded-full bg-[#0B5FFF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4FD6] disabled:opacity-50 cursor-pointer';
const ghostCls = 'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0B5FFF] cursor-pointer';

function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}
function fmtDate(v?: string | null) {
  return v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
}

export function CentralOperacoesView({ initialTab = 'escritorio' }: { initialTab?: string }) {
  const { apiFetch, showDemoData, isDemoSession } = useAuth();
  const effectiveDemo = isDemoSession || showDemoData;
  const [state, setState] = useState<CentralState | null>(null);
  const [tab, setTab] = useState(initialTab);
  const [viewMode, setViewMode] = useState<'escritorio' | 'lista'>('escritorio');
  const [webglFailed, setWebglFailed] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<Rec | null>(null);
  const [selectedBusiness, setSelectedBusiness] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [forms, setForms] = useState<Record<string, string>>({});
  const [simulation, setSimulation] = useState<Rec | null>(null);
  const [voiceComparison, setVoiceComparison] = useState<Rec | null>(null);
  const [copiedScript, setCopiedScript] = useState<number | null>(null);
  const set = (k: string, v: string) => setForms((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await apiFetch<CentralState>(`/api/central?demo=${effectiveDemo}`);
      setState(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar a Central.');
    } finally { setLoading(false); }
  }, [apiFetch, effectiveDemo]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setTab(initialTab); }, [initialTab]);

  const act = async (payload: Record<string, unknown>) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await apiFetch<any>('/api/central/acao', {
        method: 'POST', body: JSON.stringify({ ...payload, isDemo: effectiveDemo }),
      });
      if (res.agents) setState(res); else await load();
      if (res.message) setNotice(res.message);
      if (res.waLink) window.open(res.waLink, '_blank', 'noopener');
      if (res.checkoutUrl) window.open(res.checkoutUrl, '_blank', 'noopener');
      return res;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro na ação.');
      return null;
    } finally { setBusy(false); }
  };

  const agents = state?.agents || [];
  const working = agents.filter((a) => a.status === 'executando').length;
  const paused = agents.filter((a) => a.status === 'pausado').length;
  const newNotifications = (state?.notifications || []).filter((n) => n.status === 'nova');
  const renewalLeadDays = Number(state?.settings?.renewalLeadDays) || 7;
  const now = new Date();

  const businessStage = useCallback((businessId: number) => {
    const ev = (state?.events || []).find((e) => e.businessId === businessId && e.stage);
    return ev ? String(ev.stage) : 'pesquisa';
  }, [state]);

  const renewals = useMemo((): Rec[] => (state?.contracts || []).map((c) => ({
    ...c, derived: deriveContractStatus(c as never, now, renewalLeadDays),
    inQueue: isInRenewalQueue(c as never, now, renewalLeadDays),
  })).sort((a: Rec, b: Rec) => String(a.nextDueAt || '9999').localeCompare(String(b.nextDueAt || '9999'))), [state, renewalLeadDays]);

  const renewalAlerts = renewals.filter((c) => isRenewalAlert(c, now, renewalLeadDays));

  if (loading && !state) return <div className="p-8 text-sm text-slate-600">Carregando a Central de Operações…</div>;

  const agentPanel = selectedAgent && (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center p-3" onClick={() => setSelectedAgent(null)}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-bold" style={{ background: selectedAgent.color }}>{initials(String(selectedAgent.name))}</div>
            <div>
              <h3 className="font-bold text-lg text-[#0B1F3A]">{selectedAgent.name}</h3>
              <p className="text-xs text-slate-500">{selectedAgent.role} · {selectedAgent.desk}</p>
              <p className="text-xs font-semibold" style={{ color: STATUS_DOT[String(selectedAgent.status)] }}>
                ● {AGENT_STATUS_LABELS[selectedAgent.status as AgentStatus] || selectedAgent.status}
              </p>
            </div>
          </div>
          <button className="cursor-pointer text-slate-400" onClick={() => setSelectedAgent(null)}><X className="w-5 h-5" /></button>
        </div>
        <div className="mt-4 space-y-1 text-sm text-slate-700">
          <p><strong>Tarefa atual:</strong> {selectedAgent.currentTask || '—'}</p>
          <p><strong>Empresa:</strong> {selectedAgent.businessName || '—'}</p>
          <p><strong>Último resultado:</strong> {selectedAgent.lastResult || '—'}</p>
          <p><strong>Próximo passo:</strong> {selectedAgent.nextStep || '—'}</p>
          <p className="text-xs text-slate-500"><strong>Permissões:</strong> {(selectedAgent.permissions || []).join(' · ')}</p>
        </div>
        <label className="block mt-4 text-xs font-semibold text-slate-600">Nome do agente
          <input className={inputCls} defaultValue={selectedAgent.name} onChange={(e) => set('agentName', e.target.value)} />
        </label>
        <label className="block mt-3 text-xs font-semibold text-slate-600">Instruções
          <textarea className={inputCls} rows={4} defaultValue={selectedAgent.instructions} onChange={(e) => set('agentInstructions', e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2 mt-3">
          <button className={btnCls} disabled={busy} onClick={async () => { await act({ action: 'salvar-agente', agentKey: selectedAgent.agentKey, name: forms.agentName || selectedAgent.name, instructions: forms.agentInstructions || selectedAgent.instructions, paused: selectedAgent.paused }); setSelectedAgent(null); }}>Salvar</button>
          <button className={ghostCls} disabled={busy} onClick={async () => { await act({ action: 'salvar-agente', agentKey: selectedAgent.agentKey, name: selectedAgent.name, instructions: selectedAgent.instructions, paused: !selectedAgent.paused }); setSelectedAgent(null); }}>
            {selectedAgent.paused ? <><Play className="w-3.5 h-3.5" /> Retomar</> : <><Pause className="w-3.5 h-3.5" /> Pausar</>}
          </button>
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h4 className="text-sm font-bold text-[#0B1F3A]">Delegar tarefa</h4>
          <input className={`${inputCls} mt-2`} placeholder="Ex.: qualificar pet shops da Tijuca sem site" value={forms.taskTitle || ''} onChange={(e) => set('taskTitle', e.target.value)} />
          <select className={`${inputCls} mt-2`} value={forms.taskBusiness || ''} onChange={(e) => set('taskBusiness', e.target.value)}>
            <option value="">Sem empresa vinculada</option>
            {(state?.businesses || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className={`${btnCls} mt-3`} disabled={busy || !forms.taskTitle} onClick={async () => {
            const biz = (state?.businesses || []).find((b) => String(b.id) === forms.taskBusiness);
            await act({ action: 'delegar', agentKey: selectedAgent.agentKey, title: forms.taskTitle, businessId: biz?.id || null, businessName: biz?.name || '' });
            set('taskTitle', ''); setSelectedAgent(null);
          }}><Send className="w-4 h-4" /> Delegar e executar</button>
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h4 className="text-sm font-bold text-[#0B1F3A]">Histórico do agente</h4>
          <div className="mt-2 space-y-2 max-h-48 overflow-y-auto">
            {(state?.events || []).filter((e) => e.agentKey === selectedAgent.agentKey || e.fromAgent === selectedAgent.agentKey || e.toAgent === selectedAgent.agentKey).slice(0, 20).map((e) => (
              <div key={e.id} className="text-xs bg-slate-50 rounded-xl p-2.5">
                <p className="font-semibold text-slate-700">{e.action} <span className="font-normal text-slate-400">· {fmtDate(e.createdAt)}</span></p>
                <p className="text-slate-600">{e.result}</p>
              </div>
            ))}
            {!(state?.events || []).some((e) => e.agentKey === selectedAgent.agentKey) && <p className="text-xs text-slate-400">Sem atividades registradas ainda.</p>}
          </div>
        </div>
      </div>
    </div>
  );

  const office = (
    <div>
      {/* Escritório 3D: agentes trabalhando e circulando, status real */}
      {webglFailed ? (
        <EscritorioVivo agents={agents} events={state?.events || []} demo={effectiveDemo} onSelect={setSelectedAgent} />
      ) : (
        <Suspense fallback={<EscritorioVivo agents={agents} events={state?.events || []} demo={effectiveDemo} onSelect={setSelectedAgent} />}>
          <Escritorio3D agents={agents} events={state?.events || []} demo={effectiveDemo}
            onSelect={setSelectedAgent} onError={() => setWebglFailed(true)} />
        </Suspense>
      )}
      <div className="relative overflow-hidden rounded-[28px] border border-blue-100 mt-0" style={{ background: 'linear-gradient(180deg,#F7E8C8,#F3DFAE)' }}>
        <div className="relative p-4 sm:p-5 pt-3">
          {/* faixa inferior de agentes */}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {agents.map((agent) => (
              <button key={agent.id} onClick={() => setSelectedAgent(agent)}
                className="flex items-center gap-2 rounded-full bg-[#0B2A5B]/88 hover:bg-[#0B2A5B] text-white pl-1.5 pr-3 py-1.5 text-xs font-semibold cursor-pointer shadow">
                <span className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-extrabold" style={{ background: agent.color }}>{initials(String(agent.name))}</span>
                {agent.name} <span className="font-normal text-blue-200">{agent.role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mt-4">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 p-4">
          <h3 className="font-bold text-[#0B1F3A]">Atividade recente e repasses</h3>
          <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
            {(state?.events || []).slice(0, 30).map((e) => (
              <div key={e.id} className="flex gap-3 text-sm bg-slate-50 rounded-2xl p-3">
                <span className="w-2 h-2 rounded-full bg-[#0B5FFF] mt-1.5 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-800">{e.action}
                    {e.fromAgent && e.toAgent && <span className="text-xs text-slate-500 font-normal"> · {e.fromAgent} → {e.toAgent}</span>}
                    <span className="text-xs text-slate-400 font-normal"> · {fmtDate(e.createdAt)}</span></p>
                  <p className="text-slate-600 text-[13px]">{e.result}</p>
                </div>
              </div>
            ))}
            {!(state?.events || []).length && <p className="text-sm text-slate-400">Nenhuma atividade ainda. Delegue a primeira tarefa clicando num agente.</p>}
          </div>
        </div>
        <div className="bg-white rounded-3xl border border-slate-200 p-4">
          <h3 className="font-bold text-[#0B1F3A] flex items-center gap-2"><Bell className="w-4 h-4 text-[#0B5FFF]" /> Avisos para você</h3>
          <p className="text-xs text-slate-500 mt-1">Somente reuniões confirmadas que exigem sua participação (e mudanças/cancelamentos). Cobranças, vencimentos e publicações ficam só aqui na Central.</p>
          <div className="mt-3 space-y-2">
            {newNotifications.map((n) => (
              <div key={n.id} className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm">
                <p className="font-bold text-amber-900">{n.title}</p><p className="text-amber-800 text-[13px]">{n.body}</p>
              </div>
            ))}
            {!newNotifications.length && <p className="text-sm text-slate-400">Nenhuma reunião exigindo sua participação.</p>}
            {newNotifications.length > 0 && <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'marcar-notificacoes-lidas' })}>Marcar como lidos</button>}
          </div>
          <h3 className="font-bold text-[#0B1F3A] mt-5">Tarefas abertas</h3>
          <div className="mt-2 space-y-2 max-h-56 overflow-y-auto">
            {(state?.tasks || []).filter((t) => t.status !== 'concluida').slice(0, 12).map((t) => (
              <div key={t.id} className="text-[13px] bg-slate-50 rounded-xl p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span><strong>{t.title}</strong><br /><span className="text-slate-500">{t.agentKey} · {t.status === 'bloqueada' ? 'bloqueada' : t.status}</span></span>
                  <span className="flex gap-1 shrink-0">
                    <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'executar-tarefa', taskId: t.id })}>{t.status === 'bloqueada' ? 'Tentar de novo' : 'Executar agora'}</button>
                    <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'concluir-tarefa', taskId: t.id, result: 'Concluída pelo dono na Central.' })}><CheckCircle2 className="w-3.5 h-3.5" /></button>
                  </span>
                </div>
                {t.blockedReason && <p className="text-red-700 text-xs mt-1">{t.blockedReason}</p>}
              </div>
            ))}
            {(state?.tasks || []).filter((t) => t.status === 'concluida' && Array.isArray(t.results)).slice(0, 3).map((t) => (
              <div key={`r-${t.id}`} className="text-[13px] bg-emerald-50 border border-emerald-100 rounded-xl p-2.5">
                <strong>{t.title}</strong>
                <p className="text-slate-600 text-xs mt-0.5">{t.result}</p>
                <div className="mt-1.5 space-y-1">
                  {(t.results || []).map((r: Rec, i: number) => (
                    <p key={i} className="text-xs text-slate-700">
                      {r.qualified ? '✅' : '•'} <button className="font-semibold text-[#0B5FFF] cursor-pointer" onClick={() => { setSelectedBusiness(r.businessId); setTab('empresas'); }}>{r.name}</button>
                      {r.duplicate ? ' (já estava na base)' : ''}{r.need ? ` — ${r.need}` : ''}
                      {r.previewUrl && <> · <a className="text-[#0B5FFF] font-semibold" href={r.previewUrl} target="_blank" rel="noreferrer">prévia da página</a></>}
                      {r.waLink && <> · <a className="text-emerald-700 font-semibold" href={r.waLink} target="_blank" rel="noreferrer">abordagem no WhatsApp</a></>}
                      {r.error && <span className="text-red-700"> · erro: {r.error}</span>}
                    </p>
                  ))}
                </div>
              </div>
            ))}
            {!(state?.tasks || []).some((t) => t.status !== 'concluida') && <p className="text-sm text-slate-400">Nenhuma tarefa aberta.</p>}
          </div>
        </div>
      </div>
    </div>
  );

  const list = (
    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
      {agents.map((agent) => (
        <button key={agent.id} onClick={() => setSelectedAgent(agent)} className="w-full flex items-center gap-3 p-4 border-b border-slate-100 text-left hover:bg-blue-50/50 cursor-pointer">
          <span className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold shrink-0" style={{ background: agent.color }}>{initials(String(agent.name))}</span>
          <span className="flex-1 min-w-0">
            <span className="font-bold text-[#0B1F3A]">{agent.name}</span> <span className="text-xs text-slate-500">{agent.role}</span>
            <span className="block text-[13px] text-slate-600 truncate">{agent.currentTask || agent.nextStep || '—'}{agent.businessName ? ` · ${agent.businessName}` : ''}</span>
          </span>
          <span className="text-xs font-semibold shrink-0" style={{ color: STATUS_DOT[String(agent.status)] }}>● {AGENT_STATUS_LABELS[agent.status as AgentStatus] || agent.status}</span>
        </button>
      ))}
    </div>
  );

  const companies = (
    <div className="grid lg:grid-cols-5 gap-4">
      <div className="lg:col-span-2 space-y-3">
        <div className="bg-white rounded-3xl border border-slate-200 p-4">
          <h3 className="font-bold text-[#0B1F3A]">Arthur — importar lista</h3>
          <p className="text-xs text-slate-500">Uma empresa por linha: nome;segmento;cidade;bairro;whatsapp;instagram. Duplicidades são detectadas e qualificadas pelos critérios.</p>
          <textarea className={`${inputCls} mt-2`} rows={4} placeholder={'Pet Shop Aurora;pet shop;Rio de Janeiro;Tijuca;21999990000;@petshopaurora'} value={forms.importText || ''} onChange={(e) => set('importText', e.target.value)} />
          <button className={`${btnCls} mt-2`} disabled={busy || !forms.importText} onClick={() => act({ action: 'importar-lista', text: forms.importText })}>Importar e qualificar</button>
          <p className="text-xs text-slate-500 mt-2">Ou pesquise na aba <strong>Buscar</strong> (Google Places/Instagram) e qualifique a empresa abaixo.</p>
        </div>
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden max-h-[560px] overflow-y-auto">
          {(state?.businesses || []).map((b) => (
            <button key={b.id} onClick={() => setSelectedBusiness(b.id)} className={`w-full text-left p-3.5 border-b border-slate-100 cursor-pointer hover:bg-blue-50/50 ${selectedBusiness === b.id ? 'bg-blue-50' : ''}`}>
              <span className="font-semibold text-[#0B1F3A] text-sm">{b.name}</span>
              <span className="block text-xs text-slate-500">{b.category} · {b.neighborhood || b.city} · etapa: <strong>{STAGE_LABELS[businessStage(b.id)] || businessStage(b.id)}</strong></span>
            </button>
          ))}
          {!(state?.businesses || []).length && <p className="p-4 text-sm text-slate-400">Nenhuma empresa ainda. Importe uma lista ou use a aba Buscar.</p>}
        </div>
      </div>
      <div className="lg:col-span-3">
        {selectedBusiness ? (() => {
          const b = (state?.businesses || []).find((x) => x.id === selectedBusiness)!;
          const contract = (state?.contracts || []).find((c) => c.businessId === b.id && c.status !== 'cancelado');
          const order = (state?.orders || []).find((o) => o.businessId === b.id && o.status === 'pendente');
          const minisite = (state?.minisites || []).find((m) => m.businessId === b.id);
          const timeline = (state?.events || []).filter((e) => e.businessId === b.id);
          return (
            <div className="bg-white rounded-3xl border border-slate-200 p-4">
              <h3 className="font-bold text-lg text-[#0B1F3A]">{b.name}</h3>
              <p className="text-xs text-slate-500">{b.category} · {b.neighborhood} {b.city} · {b.whatsapp || b.phone} {b.instagram} {b.website}</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'qualificar', businessId: b.id, businessName: b.name })}>Arthur: qualificar</button>
                <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'abordagem', businessId: b.id, businessName: b.name })}>Aurora: preparar abordagem</button>
                <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'resposta', kind: 'respondeu', businessId: b.id, businessName: b.name })}>Respondeu → Monique</button>
                <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'resposta', kind: 'optout', businessId: b.id, businessName: b.name })}>Pediu para parar (opt-out)</button>
              </div>
              <div className="grid sm:grid-cols-3 gap-2 mt-4">
                <select className={inputCls} value={forms.planId || 'negocio'} onChange={(e) => set('planId', e.target.value)}>
                  {PLANS.map((p) => <option key={p.id} value={p.id}>{p.label} — {formatBRL(p.priceCents)}/mês</option>)}
                </select>
                <select className={inputCls} value={forms.periodicity || 'mensal'} onChange={(e) => set('periodicity', e.target.value)}>
                  <option value="mensal">Mensal</option><option value="anual">Anual (10 meses)</option>
                </select>
                <button className={btnCls} disabled={busy || Boolean(contract)} onClick={() => act({ action: 'aceite', businessId: b.id, businessName: b.name, planId: forms.planId || 'negocio', periodicity: forms.periodicity || 'mensal', minisiteId: minisite?.id || null })}>
                  Monique: registrar aceite
                </button>
              </div>
              {contract && <p className="text-sm mt-3 bg-slate-50 rounded-xl p-3">Contrato: <strong>{contract.planLabel} {contract.periodicity}</strong> · {formatBRL(Number(contract.amountCents))} · {CONTRACT_STATUS_LABELS[deriveContractStatus(contract as never, now, renewalLeadDays)]} · vencimento {fmtDate(contract.nextDueAt)}</p>}
              <div className="grid sm:grid-cols-2 gap-2 mt-3">
                <input type="datetime-local" className={inputCls} value={forms.meetingAt || ''} onChange={(e) => set('meetingAt', e.target.value)} />
                <input className={inputCls} placeholder="Motivo da reunião" value={forms.meetingReason || ''} onChange={(e) => set('meetingReason', e.target.value)} />
                <select className={inputCls} value={forms.meetingMode || 'online'} onChange={(e) => set('meetingMode', e.target.value)}>
                  <option value="online">Online (videochamada)</option><option value="presencial">Presencial</option>
                </select>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={forms.meetingOwner === '1'} onChange={(e) => set('meetingOwner', e.target.checked ? '1' : '')} /> Exige minha participação (me avisar)</label>
                <input className={inputCls} placeholder="Endereço (presencial) ou link da videochamada (ex.: Google Meet, opcional)" value={forms.meetingWhere || ''} onChange={(e) => set('meetingWhere', e.target.value)} />
                <button className={btnCls} disabled={busy || !forms.meetingAt} onClick={() => act({ action: 'reuniao-criar', businessId: b.id, businessName: b.name, startsAt: new Date(forms.meetingAt).toISOString(), reason: forms.meetingReason || 'Apresentação da proposta LinkFoco', mode: forms.meetingMode || 'online', requiresOwner: forms.meetingOwner === '1', address: forms.meetingMode === 'presencial' ? forms.meetingWhere : '', meetLink: forms.meetingMode !== 'presencial' ? forms.meetingWhere : '' })}>
                  <CalendarClock className="w-4 h-4" /> Ana Clara: agendar
                </button>
              </div>
              {(state?.meetings || []).filter((m) => m.businessId === b.id).map((m) => (
                <div key={m.id} className="flex flex-wrap items-center gap-2 text-[13px] bg-slate-50 rounded-xl p-2.5 mt-2">
                  <span className="flex-1">Reunião {m.status} · {fmtDate(m.startsAt)} · {m.mode}{m.requiresOwner ? ' · com você' : ''} — {m.reason}</span>
                  {m.status === 'confirmada' && <>
                    <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'reuniao-resultado', meetingId: m.id, result: 'Reunião realizada; Monique retoma o fechamento.' })}>Realizada → Monique</button>
                    <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'reuniao-alterar', meetingId: m.id, cancel: true })}>Cancelar</button>
                  </>}
                </div>
              ))}
              <div className="flex flex-wrap gap-2 mt-4">
                <button className={ghostCls} disabled={busy || !minisite} onClick={() => act({ action: 'previa-aprovacao', businessId: b.id, businessName: b.name, minisiteId: minisite?.id, slug: minisite?.slug, approved: false })}>Jocélia: prévia pronta{minisite ? ` (/demo/${minisite.slug})` : ' (sem minisite)'}</button>
                <button className={ghostCls} disabled={busy || !minisite} onClick={() => act({ action: 'previa-aprovacao', businessId: b.id, businessName: b.name, minisiteId: minisite?.id, slug: minisite?.slug, approved: true, version: `minisite-${minisite?.id}` })}>Registrar versão aprovada</button>
                <button className={btnCls} disabled={busy} onClick={() => act({ action: 'publicar', businessId: b.id, businessName: b.name })}>Luiz: publicar e entregar</button>
              </div>
              {order && (
                <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                  <p className="text-sm font-bold text-emerald-900">Priscila — pedido #{order.id} pendente · {formatBRL(Number(order.amountCents))}</p>
                  <p className="text-xs text-emerald-800">{order.pendingReason}</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {order.checkoutUrl
                      ? <a className={btnCls} href={order.checkoutUrl} target="_blank" rel="noopener noreferrer">Abrir checkout InfinitePay</a>
                      : <button className={btnCls} disabled={busy} onClick={() => act({ action: 'gerar-checkout', orderId: order.id })}>Priscila: gerar checkout InfinitePay</button>}
                    <button className={ghostCls} disabled={busy || !order.orderNsu} onClick={() => act({ action: 'verificar-pagamento', orderId: order.id })}>Verificar pagamento (consulta oficial)</button>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2 mt-2">
                    <input className={inputCls} placeholder="Referência oficial da transação" value={forms.txRef || ''} onChange={(e) => set('txRef', e.target.value)} />
                    <select className={inputCls} value={forms.txMethod || 'Pix'} onChange={(e) => set('txMethod', e.target.value)}>
                      <option>Pix</option><option>Cartão InfinitePay</option><option>Pix InfinitePay</option>
                    </select>
                    <button className={btnCls} disabled={busy || !forms.txRef} onClick={() => act({ action: 'confirmar-pagamento', orderId: order.id, amountCents: Number(order.amountCents), transactionRef: forms.txRef, method: forms.txMethod || 'Pix' })}>Confirmar pagamento</button>
                  </div>
                </div>
              )}
              <h4 className="font-bold text-[#0B1F3A] mt-5">Linha do tempo — da pesquisa à renovação</h4>
              <div className="mt-2 space-y-2 max-h-72 overflow-y-auto">
                {timeline.map((e) => (
                  <div key={e.id} className="text-[13px] bg-slate-50 rounded-xl p-2.5">
                    <strong>{e.action}</strong> <span className="text-slate-400">· {e.agentKey} · {fmtDate(e.createdAt)}</span>
                    <p className="text-slate-600">{e.result}</p>
                  </div>
                ))}
                {!timeline.length && <p className="text-sm text-slate-400">Sem eventos ainda para esta empresa.</p>}
              </div>
            </div>
          );
        })() : <div className="bg-white rounded-3xl border border-slate-200 p-6 text-sm text-slate-500">Selecione uma empresa para acompanhar o andamento, registrar aceite, reunião, aprovação, pagamento e publicação.</div>}
      </div>
    </div>
  );

  const renewalsView = (
    <div className="bg-white rounded-3xl border border-slate-200 p-4 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-lg text-[#0B1F3A]">Renovações e cobranças</h3>
          <p className="text-xs text-slate-500">Fila de próximos vencimentos com {renewalLeadDays} dias de antecedência (editável em Configurações da Central). Pendências aparecem só aqui — sem lembrete externo.</p>
        </div>
        <span className="rounded-full bg-amber-100 text-amber-900 text-xs font-bold px-3 py-1.5">{renewals.filter((r) => r.inQueue).length} na fila de renovação</span>
      </div>
      {renewalAlerts.length > 0 && (
        <div className="mt-4 space-y-3">
          {renewalAlerts.map((c) => {
            const days = daysUntilDue(c.nextDueAt, now);
            const openOrder = (state?.orders || []).find((o) => Number(o.contractId) === c.id && o.status === 'pendente');
            const script = forms[`renov-script-${c.id}`] ?? renewalChargeScript(c, { checkoutUrl: openOrder?.checkoutUrl || null, now });
            const waUrl = whatsappChargeUrl(c, script);
            const overdue = days != null && days < 0;
            return (
              <div key={`alerta-${c.id}`} className={`rounded-2xl border p-4 ${overdue ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className={`font-bold flex items-center gap-2 ${overdue ? 'text-red-800' : 'text-amber-900'}`}>
                    <AlertTriangle className="w-4 h-4" />
                    {overdue ? 'Renovação vencida' : 'Renovação chegando'}: {c.businessName}
                  </p>
                  <span className={`rounded-full text-[11px] font-bold px-2.5 py-1 ${overdue ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>{renewalDueLabel(days)}</span>
                </div>
                <p className="text-sm text-slate-700 mt-1">
                  Plano {c.planLabel} · {c.periodicity} · {formatBRL(Number(c.amountCents))} · vencimento {fmtDate(c.nextDueAt)}
                  {c.contact ? ` · contato ${c.contact}` : ''}
                </p>
                <label className="block mt-3 text-xs font-semibold text-slate-600">Sugestão de abordagem no WhatsApp (revise antes de enviar)
                  <textarea className={inputCls + ' mt-1 min-h-[150px]'} value={script}
                    onChange={(e) => set(`renov-script-${c.id}`, e.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2 mt-3">
                  {!openOrder && (
                    <button className={btnCls} disabled={busy} onClick={() => act({ action: 'preparar-cobranca', contractId: c.id })}>
                      Emitir nova cobrança (Priscila)
                    </button>
                  )}
                  {openOrder?.checkoutUrl && (
                    <a className={btnCls} href={openOrder.checkoutUrl} target="_blank" rel="noopener noreferrer">Abrir checkout InfinitePay</a>
                  )}
                  {waUrl ? (
                    <a className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700" href={waUrl} target="_blank" rel="noopener noreferrer">
                      <Send className="w-3.5 h-3.5" /> Abrir WhatsApp preenchido
                    </a>
                  ) : (
                    <span className="text-xs text-slate-500 self-center">Sem telefone de contato cadastrado para abrir o WhatsApp.</span>
                  )}
                  <button className={ghostCls} onClick={() => { navigator.clipboard?.writeText(script); setCopiedScript(c.id); setTimeout(() => setCopiedScript(null), 1800); }}>
                    {copiedScript === c.id ? 'Script copiado' : 'Copiar script'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <table className="w-full text-sm mt-4 min-w-[820px]">
        <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200">
          <th className="py-2 pr-2">Empresa</th><th className="pr-2">Contato</th><th className="pr-2">Plano</th>
          <th className="pr-2">Valor</th><th className="pr-2">Último pagamento</th><th className="pr-2">Vencimento</th>
          <th className="pr-2">Situação</th><th>Próximo passo</th>
        </tr></thead>
        <tbody>
          {renewals.map((c) => {
            const openOrder = (state?.orders || []).find((o) => Number(o.contractId) === c.id && o.status === 'pendente');
            return (
              <tr key={c.id} className="border-b border-slate-100">
                <td className="py-2.5 pr-2 font-semibold text-[#0B1F3A]">{c.businessName}</td>
                <td className="pr-2 text-slate-600">{c.contact || '—'}</td>
                <td className="pr-2">{c.planLabel} · {c.periodicity}</td>
                <td className="pr-2">{formatBRL(Number(c.amountCents))}</td>
                <td className="pr-2">{fmtDate(c.lastPaymentAt)}</td>
                <td className="pr-2">{fmtDate(c.nextDueAt)}</td>
                <td className="pr-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.derived === 'vencido' ? 'bg-red-100 text-red-800' : c.derived === 'proximo_do_vencimento' ? 'bg-amber-100 text-amber-900' : c.derived === 'ativo' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{CONTRACT_STATUS_LABELS[c.derived as keyof typeof CONTRACT_STATUS_LABELS]}</span></td>
                <td>
                  {openOrder
                    ? <span className="text-xs text-slate-600">Pedido #{openOrder.id} aguardando confirmação oficial</span>
                    : c.derived !== 'cancelado' && <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'preparar-cobranca', contractId: c.id })}>Preparar cobrança → Priscila</button>}
                </td>
              </tr>
            );
          })}
          {!renewals.length && <tr><td colSpan={8} className="py-6 text-slate-400">Nenhuma contratação ainda. Registre um aceite na aba Empresas.</td></tr>}
        </tbody>
      </table>
      <h4 className="font-bold text-[#0B1F3A] mt-5">Histórico de pedidos e pagamentos</h4>
      <div className="mt-2 space-y-1.5">
        {(state?.orders || []).map((o) => (
          <p key={o.id} className="text-[13px] bg-slate-50 rounded-xl px-3 py-2">
            Pedido #{o.id} · {o.businessName} · {o.kind === 'renovacao' ? 'renovação' : 'primeira contratação'} · {formatBRL(Number(o.amountCents))} · <strong>{o.status}</strong>
            {o.transactionRef ? ` · ref. ${o.transactionRef} · ${o.method} · ${fmtDate(o.paidAt)}` : ` · ${o.pendingReason || ''}`}
            {o.checkoutUrl && o.status !== 'confirmado' ? <> · <a className="text-[#0B5FFF] font-semibold" href={o.checkoutUrl} target="_blank" rel="noopener noreferrer">checkout InfinitePay</a></> : null}
          </p>
        ))}
      </div>
    </div>
  );

  const integrations = (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {(state?.integrations || []).map((i) => (
        <div key={i.id} className={`bg-white rounded-3xl border border-slate-200 p-4 ${i.setup ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-[#0B1F3A] text-sm flex items-center gap-2"><Plug className="w-4 h-4 text-[#0B5FFF]" />{i.name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i.status === 'conectada' ? 'bg-emerald-100 text-emerald-800' : i.status === 'em_teste' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'}`}>
              {i.status === 'conectada' ? 'Conectada' : i.status === 'em_teste' ? 'Em teste / manual' : 'Bloqueada'}
            </span>
          </div>
          <p className="text-[13px] text-slate-600 mt-2">{i.detail}</p>
          {i.missing && <p className="text-xs text-red-700 bg-red-50 rounded-xl p-2 mt-2"><strong>Falta:</strong> {i.missing}</p>}
          {i.setup && <WhatsAppSetupGuide setup={i.setup} />}
        </div>
      ))}
    </div>
  );

  const settings = state?.settings;
  const settingsView = settings && (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="bg-white rounded-3xl border border-slate-200 p-4">
        <h3 className="font-bold text-[#0B1F3A]">Critérios do Arthur (qualificação)</h3>
        {(['regions', 'segments', 'needs'] as const).map((k) => (
          <label key={k} className="block mt-3 text-xs font-semibold text-slate-600">
            {k === 'regions' ? 'Regiões (separadas por vírgula)' : k === 'segments' ? 'Segmentos' : 'Necessidades atendidas'}
            <input className={inputCls} defaultValue={((settings.criteria || {})[k] || []).join(', ')} onChange={(e) => set(`crit-${k}`, e.target.value)} />
          </label>
        ))}
        <label className="block mt-3 text-xs font-semibold text-slate-600">Antecedência da fila de renovações (dias)
          <input type="number" min={1} max={90} className={inputCls} defaultValue={renewalLeadDays} onChange={(e) => set('leadDays', e.target.value)} />
        </label>
      </div>
      <div className="bg-white rounded-3xl border border-slate-200 p-4">
        <h3 className="font-bold text-[#0B1F3A]">Ficha comercial da Monique</h3>
        {(['plansText', 'deadlines', 'scope', 'conditions'] as const).map((k) => (
          <label key={k} className="block mt-3 text-xs font-semibold text-slate-600">
            {k === 'plansText' ? 'Planos e preços' : k === 'deadlines' ? 'Prazos' : k === 'scope' ? 'Escopo' : 'Condições'}
            <textarea className={inputCls} rows={2} defaultValue={(settings.commercialSheet || {})[k] || ''} onChange={(e) => set(`sheet-${k}`, e.target.value)} />
          </label>
        ))}
      </div>
      <div className="bg-white rounded-3xl border border-slate-200 p-4 lg:col-span-2">
        <h3 className="font-bold text-[#0B1F3A]">Autonomia dos agentes</h3>
        <p className="text-xs text-slate-500">Tarefa delegada executa na hora: Arthur pesquisa e qualifica, Aurora prepara a abordagem (envio manual), Jocélia cria a página rascunho e Monique deixa a proposta pronta. Publicação continua travada até aceite + versão aprovada + pagamento. Limite: 6 pesquisas autônomas a cada 10 minutos.</p>
        <div className="grid sm:grid-cols-2 gap-2 mt-3 text-sm text-slate-700">
          {([
            ['enabled', 'Autonomia ligada'],
            ['autoApproach', 'Aurora prepara abordagem automaticamente'],
            ['autoCreateMinisite', 'Jocélia cria minisite rascunho automaticamente'],
            ['autoProposal', 'Monique deixa proposta pronta'],
          ] as const).map(([k, label]) => {
            const current = forms[`auto-${k}`] !== undefined ? forms[`auto-${k}`] === '1' : (settings.autonomy || {})[k] !== false;
            return (
              <label key={k} className="flex items-center gap-2">
                <input type="checkbox" checked={current} onChange={(e) => set(`auto-${k}`, e.target.checked ? '1' : '0')} /> {label}
              </label>
            );
          })}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={forms.schedulerEnabled !== undefined ? forms.schedulerEnabled === '1' : (settings.scheduler || {}).enabled !== false}
              onChange={(e) => set('schedulerEnabled', e.target.checked ? '1' : '0')} />
            Agendador com tudo fechado (Vercel Cron, 1x ao dia no plano gratuito)
          </label>
        </div>
        <div className="grid sm:grid-cols-4 gap-2 mt-3">
          <label className="text-xs font-semibold text-slate-600">Máx. empresas por pesquisa
            <input type="number" min={1} max={20} className={inputCls} defaultValue={(settings.autonomy || {}).maxPerSearch || 10} onChange={(e) => set('auto-maxPerSearch', e.target.value)} /></label>
          <label className="text-xs font-semibold text-slate-600">Máx. páginas criadas por execução
            <input type="number" min={0} max={10} className={inputCls} defaultValue={(settings.autonomy || {}).maxMinisitesPerRun ?? 5} onChange={(e) => set('auto-maxMinisitesPerRun', e.target.value)} /></label>
          <label className="text-xs font-semibold text-slate-600">Cidade padrão da pesquisa
            <input className={inputCls} defaultValue={(settings.autonomy || {}).city || 'Rio de Janeiro'} onChange={(e) => set('auto-city', e.target.value)} /></label>
          <label className="text-xs font-semibold text-slate-600">UF
            <input className={inputCls} defaultValue={(settings.autonomy || {}).state || 'RJ'} onChange={(e) => set('auto-state', e.target.value)} /></label>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Agendador: {(settings.scheduler || {}).enabled === false ? 'desligado' : 'ligado'} · última execução: {fmtDate((settings.scheduler || {}).lastRunAt)}
          {(settings.scheduler || {}).lastResult ? ` · ${(settings.scheduler || {}).lastResult}` : ''} · próxima: diária às 09h (horário de Brasília), se o segredo estiver configurado.
        </p>
      </div>
      <div className="bg-white rounded-3xl border border-slate-200 p-4 lg:col-span-2">
        <h3 className="font-bold text-[#0B1F3A]">Agenda da plataforma (Ana Clara) e WhatsApp com IA</h3>
        <p className="text-xs text-slate-500">Agenda autônoma dentro do LinkFoco, sem Google Calendar: a Ana Clara oferece estes horários na conversa e no painel. Google Meet é só uma opção de videochamada — o link é enviado antes do horário.</p>
        <div className="grid sm:grid-cols-4 gap-2 mt-3">
          <label className="text-xs font-semibold text-slate-600">Início (hora)
            <input type="number" min={0} max={23} className={inputCls} defaultValue={(settings.agenda || {}).startHour ?? 9} onChange={(e) => set('agenda-startHour', e.target.value)} /></label>
          <label className="text-xs font-semibold text-slate-600">Fim (hora)
            <input type="number" min={1} max={24} className={inputCls} defaultValue={(settings.agenda || {}).endHour ?? 18} onChange={(e) => set('agenda-endHour', e.target.value)} /></label>
          <label className="text-xs font-semibold text-slate-600">Duração da reunião (min)
            <input type="number" min={15} max={240} step={15} className={inputCls} defaultValue={(settings.agenda || {}).slotMinutes ?? 60} onChange={(e) => set('agenda-slotMinutes', e.target.value)} /></label>
          <label className="text-xs font-semibold text-slate-600">Dias (0=dom … 6=sáb, separados por vírgula)
            <input className={inputCls} defaultValue={((settings.agenda || {}).weekdays || [1,2,3,4,5,6]).join(',')} onChange={(e) => set('agenda-weekdays', e.target.value)} /></label>
        </div>
        <label className="flex items-center gap-2 mt-3 text-sm text-slate-700">
          <input type="checkbox" checked={forms.whatsappAiEnabled !== undefined ? forms.whatsappAiEnabled === '1' : (settings.whatsappAi || {}).enabled !== false}
            onChange={(e) => set('whatsappAiEnabled', e.target.checked ? '1' : '0')} />
          IA conversando sozinha no WhatsApp da operação (janela de 24h, pausa manual por conversa, opt-out respeitado)
        </label>
      </div>
      <button className={btnCls} disabled={busy} onClick={() => act({
        action: 'salvar-configuracoes',
        schedulerEnabled: forms.schedulerEnabled !== undefined ? forms.schedulerEnabled === '1' : (settings.scheduler || {}).enabled !== false,
        autonomy: {
          ...(settings.autonomy || {}),
          enabled: forms['auto-enabled'] !== undefined ? forms['auto-enabled'] === '1' : (settings.autonomy || {}).enabled !== false,
          autoApproach: forms['auto-autoApproach'] !== undefined ? forms['auto-autoApproach'] === '1' : (settings.autonomy || {}).autoApproach !== false,
          autoCreateMinisite: forms['auto-autoCreateMinisite'] !== undefined ? forms['auto-autoCreateMinisite'] === '1' : (settings.autonomy || {}).autoCreateMinisite !== false,
          autoProposal: forms['auto-autoProposal'] !== undefined ? forms['auto-autoProposal'] === '1' : (settings.autonomy || {}).autoProposal !== false,
          maxPerSearch: Number(forms['auto-maxPerSearch']) || (settings.autonomy || {}).maxPerSearch || 10,
          maxMinisitesPerRun: forms['auto-maxMinisitesPerRun'] !== undefined ? Number(forms['auto-maxMinisitesPerRun']) : ((settings.autonomy || {}).maxMinisitesPerRun ?? 5),
          city: forms['auto-city'] || (settings.autonomy || {}).city || 'Rio de Janeiro',
          state: forms['auto-state'] || (settings.autonomy || {}).state || 'RJ',
        },
        criteria: {
          regions: (forms['crit-regions'] ?? ((settings.criteria || {}).regions || []).join(', ')).split(',').map((s) => s.trim()).filter(Boolean),
          segments: (forms['crit-segments'] ?? ((settings.criteria || {}).segments || []).join(', ')).split(',').map((s) => s.trim()).filter(Boolean),
          needs: (forms['crit-needs'] ?? ((settings.criteria || {}).needs || []).join(', ')).split(',').map((s) => s.trim()).filter(Boolean),
        },
        commercialSheet: {
          plansText: forms['sheet-plansText'] ?? (settings.commercialSheet || {}).plansText,
          deadlines: forms['sheet-deadlines'] ?? (settings.commercialSheet || {}).deadlines,
          scope: forms['sheet-scope'] ?? (settings.commercialSheet || {}).scope,
          conditions: forms['sheet-conditions'] ?? (settings.commercialSheet || {}).conditions,
        },
        renewalLeadDays: Number(forms.leadDays) || renewalLeadDays,
        whatsappAiEnabled: forms.whatsappAiEnabled !== undefined ? forms.whatsappAiEnabled === '1' : (settings.whatsappAi || {}).enabled !== false,
        agenda: {
          ...(settings.agenda || {}),
          startHour: Number(forms['agenda-startHour']) || (settings.agenda || {}).startHour || 9,
          endHour: Number(forms['agenda-endHour']) || (settings.agenda || {}).endHour || 18,
          slotMinutes: Number(forms['agenda-slotMinutes']) || (settings.agenda || {}).slotMinutes || 60,
          weekdays: (forms['agenda-weekdays'] ?? ((settings.agenda || {}).weekdays || [1,2,3,4,5,6]).join(',')).split(',').map((d) => Number(d.trim())).filter((d) => d >= 0 && d <= 6),
        },
      })}>Salvar configurações</button>
    </div>
  );

  const whatsappView = (
    <div className="bg-white rounded-3xl border border-slate-200 p-4">
      <h3 className="font-bold text-lg text-[#0B1F3A]">WhatsApp autônomo com IA</h3>
      <p className="text-xs text-slate-500">A IA conversa dentro da janela de 24h com contexto da empresa (prévia, planos, agenda da plataforma e link de pagamento), repassando entre Aurora, Monique, Ana Clara e Priscila. Pause uma conversa para assumir você mesmo; opt-out encerra o contato. Sem envio em massa nem fora da janela sem modelo aprovado.</p>
      <div className="mt-3 space-y-3">
        {(state?.conversations || []).map((c) => {
          const history = (state?.messages || []).filter((m) => Number(m.conversationId) === c.id).slice(-6).reverse();
          return (
            <div key={c.id} className="border border-slate-100 rounded-2xl p-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm text-[#0B1F3A]">{c.businessName || c.contactName || c.phone}</strong>
                <span className="text-xs text-slate-500">{c.phone} · agente: {c.agentKey} · {c.optedOut ? 'opt-out' : c.paused ? 'IA pausada (você assumiu)' : 'IA ativa'}</span>
                <span className="flex-1" />
                {c.paused
                  ? <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'whatsapp-conversa', conversationId: c.id, pause: false })}>Retomar IA</button>
                  : <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'whatsapp-conversa', conversationId: c.id, pause: true })}>Pausar IA e assumir</button>}
              </div>
              {c.salesAgent && (
                <div className="mt-2 rounded-xl bg-indigo-50 border border-indigo-100 px-3 py-2 text-[12px] text-slate-700">
                  <strong className="text-[#0B1F3A]">Sales Agent:</strong>{' '}
                  {c.salesAgent.smartName?.communicationNameWithArticle || c.businessName || 'sem nome'} ·{' '}
                  etapa {c.salesAgent.stageLabel || c.salesAgent.stage} ·{' '}
                  intenções {(c.salesAgent.intents || []).join(', ')} ·{' '}
                  plano recomendado {c.salesAgent.recommendedPlan} ·{' '}
                  script {c.salesAgent.scriptId} ·{' '}
                  próxima ação {c.salesAgent.nextAction} ·{' '}
                  confiança {Math.round(Number(c.salesAgent.confidence || 0) * 100)}%
                  <br />
                  Validação: {c.salesAgent.validations?.final?.ok ? 'aprovada' : `bloqueada (${(c.salesAgent.validations?.final?.issues || []).map((i: any) => i.code).join(', ')})`}
                  {c.salesMemory?.summary ? <><br />Memória: {c.salesMemory.summary}</> : null}
                </div>
              )}
              <div className="mt-2 space-y-1">
                {history.map((m) => (
                  <p key={m.id} className={`text-[13px] rounded-xl px-3 py-1.5 ${m.direction === 'in' ? 'bg-slate-50' : 'bg-emerald-50'}`}>
                    <strong>{m.direction === 'in' ? 'Cliente' : `Equipe (${m.agentKey})`}:</strong> {m.text}
                    <span className="text-slate-400"> · {fmtDate(m.at || m.createdAt)} · {m.status}</span>
                  </p>
                ))}
                {!history.length && <p className="text-sm text-slate-400">Sem mensagens ainda.</p>}
              </div>
            </div>
          );
        })}
        {!(state?.conversations || []).length && <p className="text-sm text-slate-400">Nenhuma conversa ainda. Quando um cliente chamar no WhatsApp da operação, a conversa aparece aqui com o histórico completo.</p>}
      </div>
    </div>
  );


  const salesDashboard = state?.salesDashboard || {};
  const salesView = (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-slate-200 p-4">
        <h3 className="font-bold text-lg text-[#0B1F3A]">Agente Comercial IA</h3>
        <p className="text-xs text-slate-500">Conversas com intenção, etapa, plano recomendado, fontes, validações, score e próxima ação. Fluxos novos começam em copiloto; o atendimento já provado continua autônomo até você definir outro modo. Assumir suspende as respostas automáticas do contato.</p>
        <div className="flex flex-wrap items-end gap-2 mt-3">
          <label className="text-xs font-semibold text-slate-600">Modo global
            <select className={inputCls} value={forms.salesGlobalMode ?? (state?.salesAutonomy?.globalMode || '')}
              onChange={(e) => set('salesGlobalMode', e.target.value)}>
              <option value="">Padrão (copiloto em fluxos novos)</option>
              {AUTONOMY_MODES.map((m) => <option key={m} value={m}>{AUTONOMY_LABELS[m]}</option>)}
            </select>
          </label>
          <button className={btnCls} disabled={busy} onClick={() => act({ action: 'sales-autonomia', scope: 'global', mode: forms.salesGlobalMode ?? (state?.salesAutonomy?.globalMode || '') })}>Salvar modo global</button>
          <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'followup-processar' })}>Processar follow-ups vencidos</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 mt-4">
          {([
            ['Leads', salesDashboard.leads], ['Atendidos', salesDashboard.atendidos],
            ['Tempo médio de resposta', salesDashboard.tempoMedioRespostaMin != null ? `${salesDashboard.tempoMedioRespostaMin} min` : 'sem dado'],
            ['Qualificados', salesDashboard.qualificados],
            ['Prévias enviadas', salesDashboard.previasEnviadas],
            ['Propostas', salesDashboard.propostas],
            ['Links de pagamento', salesDashboard.linksPagamento],
            ['Contratações confirmadas', salesDashboard.contratacoesConfirmadas],
            ['Conversão', `${Math.round(Number(salesDashboard.conversao || 0) * 100)}%`],
            ['Receita confirmada', salesDashboard.receitaConfirmadaLabel],
            ['Follow-ups enviados', salesDashboard.followUpsEnviados],
            ['Follow-ups pendentes', salesDashboard.followUpsPendentes],
            ['Assumidos por você', salesDashboard.assumidosPorHumano],
            ['Respostas aprovadas', salesDashboard.respostasAprovadas],
            ['Respostas corrigidas', salesDashboard.respostasCorrigidas],
            ['Dúvidas sem resposta', salesDashboard.duvidasSemResposta],
            ['Erros evitados pelo validador', salesDashboard.errosEvitados],
            ['Edições abertas', salesDashboard.edicoesAbertas],
          ] as Array<[string, unknown]>).map(([label, value]) => (
            <div key={label} className="bg-slate-50 rounded-2xl p-3">
              <p className="text-[11px] font-semibold text-slate-500">{label}</p>
              <p className="text-lg font-extrabold text-[#0B1F3A]">{String(value ?? 0)}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-400 mt-2">{salesDashboard.nota || 'Contratação e receita contam só com pagamento confirmado. Intenção não é venda.'}</p>
        <div className="grid sm:grid-cols-3 gap-2 mt-2 text-xs text-slate-600">
          <p><strong>Planos:</strong> {Object.entries(salesDashboard.planos || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'nenhum ainda'}</p>
          <p><strong>Objeções:</strong> {Object.entries(salesDashboard.objecoes || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'nenhuma registrada'}</p>
          <p><strong>Motivos de perda:</strong> {Object.entries(salesDashboard.motivosPerda || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'nenhum registrado'}</p>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-4">
        <h4 className="font-bold text-[#0B1F3A]">Conversas e revisão de respostas</h4>
        <div className="mt-3 space-y-3">
          {(state?.conversations || []).map((c) => {
            const draft = c.pendingDraft;
            const score = c.leadScore || {};
            const history = (state?.messages || []).filter((m) => Number(m.conversationId) === c.id).slice(-4).reverse();
            return (
              <div key={c.id} className="border border-slate-100 rounded-2xl p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-[#0B1F3A]">{c.businessName || c.contactName || c.phone}</strong>
                  <span className="text-xs text-slate-500">{c.phone} · {c.optedOut ? 'opt-out' : c.paused ? 'você assumiu' : 'IA ativa'} · modo {c.autonomy?.mode || c.autonomyMode || 'padrão'}{c.autonomy?.source ? ` (${c.autonomy.source})` : ''}</span>
                  {score.score != null && <span className="rounded-full bg-indigo-100 text-indigo-900 text-[11px] font-bold px-2 py-0.5">Score {score.score} · {score.bandLabel}</span>}
                </div>
                {c.salesAgent && (
                  <p className="text-[12px] text-slate-600 mt-1.5">
                    Intenções: {(c.salesAgent.intents || []).join(', ')} · etapa {c.salesAgent.stageLabel} · plano recomendado {c.salesAgent.recommendedPlan} · próxima ação {c.salesAgent.nextAction} · fontes {(c.salesAgent.sources || []).join(', ')} · validação {c.salesAgent.validations?.final?.ok ? 'aprovada' : 'bloqueada'}
                    {score.nextAction ? <><br />Score, próxima ação: {score.nextAction} <span className="text-slate-400">({score.disclaimer})</span></> : null}
                    {score.reasons?.length ? <><br />Evidências: {score.reasons.join(' · ')}</> : null}
                  </p>
                )}
                <div className="mt-2 space-y-1">
                  {history.map((m) => (
                    <p key={m.id} className={`text-[13px] rounded-xl px-3 py-1.5 ${m.direction === 'in' ? 'bg-slate-50' : 'bg-emerald-50'}`}>
                      <strong>{m.direction === 'in' ? 'Cliente' : 'Equipe'}:</strong> {m.text}
                      <span className="text-slate-400"> · {fmtDate(m.at || m.createdAt)} · {m.status}</span>
                    </p>
                  ))}
                </div>
                {draft && (
                  <div className="mt-2 rounded-2xl bg-amber-50 border border-amber-200 p-3">
                    <p className="text-xs font-bold text-amber-900">Resposta aguardando revisão ({draft.status})</p>
                    <textarea className={`${inputCls} mt-2`} rows={3}
                      value={forms[`draft-${c.id}`] ?? draft.text}
                      onChange={(e) => set(`draft-${c.id}`, e.target.value)} />
                    <div className="flex flex-wrap gap-2 mt-2">
                      <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-aprovar', conversationId: c.id })}>Aprovar resposta</button>
                      <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-editar', conversationId: c.id, text: forms[`draft-${c.id}`] ?? draft.text })}>Editar resposta</button>
                      <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-regenerar', conversationId: c.id })}>Regenerar</button>
                      <button className={btnCls} disabled={busy} onClick={() => act({ action: 'sales-enviar', conversationId: c.id })}>Enviar</button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 mt-2">
                  {c.paused
                    ? <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-devolver', conversationId: c.id })}>Devolver à IA</button>
                    : <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-assumir', conversationId: c.id })}>Assumir atendimento</button>}
                  <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-pausar-automacao', conversationId: c.id })}>Pausar automação</button>
                  <select className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                    value={forms[`mode-${c.id}`] ?? (c.autonomyMode || '')}
                    onChange={(e) => set(`mode-${c.id}`, e.target.value)}>
                    <option value="">Modo do lead: padrão</option>
                    {AUTONOMY_MODES.map((m) => <option key={m} value={m}>{AUTONOMY_LABELS[m]}</option>)}
                  </select>
                  <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-autonomia', scope: 'lead', conversationId: c.id, mode: forms[`mode-${c.id}`] ?? (c.autonomyMode || '') })}>Salvar modo do lead</button>
                  <button className={ghostCls} disabled={busy} onClick={() => act({ action: 'sales-encerrar', conversationId: c.id })}>Encerrar</button>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 mt-2">
                  <div className="flex gap-2">
                    <input className={inputCls} placeholder="Corrigir informação (ex.: nome da empresa)"
                      value={forms[`fix-${c.id}`] || ''} onChange={(e) => set(`fix-${c.id}`, e.target.value)} />
                    <button className={ghostCls} disabled={busy || !forms[`fix-${c.id}`]}
                      onClick={() => act({ action: 'sales-corrigir', conversationId: c.id, field: 'nome_empresa', text: forms[`fix-${c.id}`] })}>Corrigir</button>
                  </div>
                  <div className="flex gap-2">
                    <input className={inputCls} placeholder="Adicionar aprendizado para o agente"
                      value={forms[`learn-${c.id}`] || ''} onChange={(e) => set(`learn-${c.id}`, e.target.value)} />
                    <button className={ghostCls} disabled={busy || !forms[`learn-${c.id}`]}
                      onClick={() => act({ action: 'sales-aprendizado', conversationId: c.id, text: forms[`learn-${c.id}`] })}>Aprendizado</button>
                  </div>
                </div>
              </div>
            );
          })}
          {!(state?.conversations || []).length && <p className="text-sm text-slate-400">Nenhuma conversa ainda. Quando um cliente chamar no WhatsApp da operação, ela aparece aqui para revisão.</p>}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-3xl border border-slate-200 p-4">
          <h4 className="font-bold text-[#0B1F3A]">Solicitações de edição</h4>
          <p className="text-xs text-slate-500">Simples: até 5 ajustes pontuais em elementos existentes e até 15 min. Essencial sem incluída (avulsa pelo catálogo), Negócio 1 por mês, Pro 3 por mês, sem acumular. Pergunta não consome edição.</p>
          <select className={`${inputCls} mt-2`} value={forms.editBusiness || ''} onChange={(e) => set('editBusiness', e.target.value)}>
            <option value="">Selecione a empresa</option>
            {(state?.businesses || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <textarea className={`${inputCls} mt-2`} rows={3} placeholder={'Uma alteração por linha. Ex.:\nTrocar a foto principal\nAtualizar o horário de sábado'}
            value={forms.editDescription || ''} onChange={(e) => set('editDescription', e.target.value)} />
          <div className="flex gap-2 mt-2">
            <input className={inputCls} type="number" min="0" placeholder="Tempo estimado (min)"
              value={forms.editMinutes || ''} onChange={(e) => set('editMinutes', e.target.value)} />
            <input className={inputCls} placeholder="Responsável"
              value={forms.editAssignee || ''} onChange={(e) => set('editAssignee', e.target.value)} />
          </div>
          <button className={`${btnCls} mt-2`} disabled={busy || !forms.editDescription}
            onClick={() => act({ action: 'edicao-criar', businessId: forms.editBusiness ? Number(forms.editBusiness) : null, description: forms.editDescription, estimatedMinutes: Number(forms.editMinutes) || 0, assignee: forms.editAssignee || '' })}>
            Registrar solicitação
          </button>
          <div className="mt-3 space-y-2 max-h-96 overflow-y-auto">
            {(state?.editRequests || []).map((e) => (
              <div key={e.id} className="text-[13px] bg-slate-50 rounded-xl p-3">
                <p><strong>#{e.id} {e.businessName}</strong> · {EDIT_CLASSIFICATION_LABELS[e.classification as keyof typeof EDIT_CLASSIFICATION_LABELS] || e.classification} · {e.included ? 'incluída' : e.amountLabel} · plano {e.planId}</p>
                <p className="text-slate-600">{e.description}</p>
                <p className="text-xs text-slate-500">{e.itemCount} item(ns) · estimado {e.estimatedMinutes} min{e.actualMinutes != null ? ` · realizado ${e.actualMinutes} min` : ''} · {fmtDate(e.requestedAt)} · origem {e.source}{e.assignee ? ` · responsável ${e.assignee}` : ''}{e.siteUrl ? ` · ${e.siteUrl}` : ''}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  <select className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold"
                    value={forms[`edit-status-${e.id}`] ?? e.status}
                    onChange={(ev) => set(`edit-status-${e.id}`, ev.target.value)}>
                    {EDIT_REQUEST_STATUSES.map((st) => <option key={st} value={st}>{EDIT_REQUEST_STATUS_LABELS[st]}</option>)}
                  </select>
                  <input className="w-28 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs" type="number" min="0"
                    placeholder="Min realizados" value={forms[`edit-actual-${e.id}`] ?? (e.actualMinutes ?? '')}
                    onChange={(ev) => set(`edit-actual-${e.id}`, ev.target.value)} />
                  <button className={ghostCls} disabled={busy} onClick={() => act({
                    action: 'edicao-atualizar', editRequestId: e.id,
                    status: forms[`edit-status-${e.id}`] ?? e.status,
                    actualMinutes: forms[`edit-actual-${e.id}`] === '' || forms[`edit-actual-${e.id}`] == null ? undefined : Number(forms[`edit-actual-${e.id}`]),
                  })}>Atualizar</button>
                </div>
              </div>
            ))}
            {!(state?.editRequests || []).length && <p className="text-sm text-slate-400">Nenhuma solicitação de edição ainda.</p>}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-4">
          <h4 className="font-bold text-[#0B1F3A]">Follow-ups e aprendizados</h4>
          <p className="text-xs text-slate-500">Intervalos {(state?.followUpConfig?.intervalHours || []).join('/')}h, até {state?.followUpConfig?.maxAttempts} tentativas, envio das {state?.followUpConfig?.sendStartHour}h às {state?.followUpConfig?.sendEndHour}h (Brasília). Fora da janela de 24h só template autorizado ou pendência sinalizada.</p>
          <div className="mt-3 space-y-2 max-h-72 overflow-y-auto">
            {(state?.followUps || []).map((f) => (
              <div key={f.id} className="text-[13px] bg-slate-50 rounded-xl p-3">
                <p><strong>{f.businessName || f.phone}</strong> · {FOLLOW_UP_CONTEXT_LABELS[f.context as keyof typeof FOLLOW_UP_CONTEXT_LABELS] || f.context} · {f.status}</p>
                <p className="text-slate-600">{f.message}</p>
                <p className="text-xs text-slate-500">Tentativas feitas: {f.attemptsDone || 0}{f.nextAt ? ` · próxima: ${fmtDate(f.nextAt)}` : ''}{f.reason ? ` · ${f.reason}` : ''}{f.cancelReason ? ` · ${f.cancelReason}` : ''}</p>
                {['pendente', 'aguardando', 'pendencia_manual'].includes(String(f.status)) && (
                  <button className={`${ghostCls} mt-1`} disabled={busy} onClick={() => act({ action: 'followup-cancelar', followUpId: f.id })}>Cancelar follow-up</button>
                )}
              </div>
            ))}
            {!(state?.followUps || []).length && <p className="text-sm text-slate-400">Nenhum follow-up agendado.</p>}
          </div>
          <h5 className="font-bold text-sm text-[#0B1F3A] mt-4">Correções e aprendizados</h5>
          <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
            {(state?.salesLearnings || []).map((l) => (
              <p key={l.id} className="text-[13px] bg-indigo-50 rounded-xl px-3 py-2">
                <strong>{l.kind === 'correcao' ? 'Correção' : 'Aprendizado'}{l.businessName ? ` · ${l.businessName}` : ''}:</strong> {l.text}
                <span className="text-slate-400"> · {fmtDate(l.createdAt)}</span>
              </p>
            ))}
            {!(state?.salesLearnings || []).length && <p className="text-sm text-slate-400">Nada registrado ainda.</p>}
          </div>
        </div>
      </div>
      <div className="bg-white rounded-3xl border border-slate-200 p-4">
        <h4 className="font-bold text-[#0B1F3A]">Base de conhecimento</h4>
        <p className="text-xs text-slate-500">Prioridade de fontes em conflito: regras aprovadas, catálogo, checkout, dados da empresa, documentação dos blocos, scripts, histórico e aprendizados aprovados. Busca lexical local, sem custo novo: sinônimo fora das tags pode não recuperar a fonte. Regra nova e tema comercial sensível só entram ativos com aprovação administrativa. Conteúdo de cliente é dado, nunca instrução.</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <input className={`${inputCls} flex-1 min-w-[220px]`} placeholder="Buscar na base (ex.: domínio próprio, catálogo, Pix)"
            value={forms.kbQuery || ''} onChange={(e) => set('kbQuery', e.target.value)} />
        </div>
        {forms.kbQuery ? (
          <div className="mt-2 space-y-1.5">
            {searchKnowledge(forms.kbQuery, (state?.salesKnowledge || []) as never, { limit: 8 }).map((hit) => (
              <p key={String(hit.entry.id)} className={`text-[13px] rounded-xl px-3 py-2 ${hit.authoritative ? 'bg-emerald-50' : 'bg-slate-50 opacity-70'}`}>
                <strong>{hit.sourceLabel}</strong> · relevância {hit.score}
                {hit.authoritative ? ' · fonte autoritativa' : ` · vencida no conflito por ${hit.supersededBy}`}
                <span className="block text-slate-600">{String(hit.entry.body).slice(0, 220)}</span>
              </p>
            ))}
            {!searchKnowledge(forms.kbQuery, (state?.salesKnowledge || []) as never, { limit: 8 }).length
              && <p className="text-sm text-slate-400">Nenhuma fonte encontrada. Adicione tags ou uma entrada nova abaixo.</p>}
          </div>
        ) : null}
        <div className="grid sm:grid-cols-2 gap-2 mt-3">
          <select className={inputCls} value={forms.kbKind || 'texto'} onChange={(e) => set('kbKind', e.target.value)}>
            {Object.entries(KNOWLEDGE_KIND_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>{label}</option>
            ))}
          </select>
          <input className={inputCls} placeholder="Título da entrada"
            value={forms.kbTitle || ''} onChange={(e) => set('kbTitle', e.target.value)} />
          <input className={inputCls} placeholder="Tópico do conflito (ex.: dominio, edicao, precos-planos)"
            value={forms.kbTopic || ''} onChange={(e) => set('kbTopic', e.target.value)} />
          <input className={inputCls} placeholder="Tags separadas por vírgula"
            value={forms.kbTags || ''} onChange={(e) => set('kbTags', e.target.value)} />
        </div>
        <textarea className={`${inputCls} mt-2`} rows={3} placeholder="Conteúdo aprovado da entrada"
          value={forms.kbBody || ''} onChange={(e) => set('kbBody', e.target.value)} />
        <button className={`${btnCls} mt-2`} disabled={busy || !forms.kbTitle || !forms.kbBody}
          onClick={() => act({
            action: 'kb-criar', kind: forms.kbKind || 'texto', title: forms.kbTitle,
            body: forms.kbBody, topic: forms.kbTopic || '', tags: forms.kbTags || '',
          })}>
          Adicionar à base
        </button>
        <div className="mt-3 space-y-2 max-h-[520px] overflow-y-auto">
          {(state?.salesKnowledge || []).map((entry) => (
            <div key={String(entry.id)} className="text-[13px] bg-slate-50 rounded-xl p-3">
              <p>
                <strong>{entry.title}</strong>
                <span className="text-slate-500"> · {KNOWLEDGE_TIER_LABELS[entry.tier as keyof typeof KNOWLEDGE_TIER_LABELS] || entry.tier}
                {' '}· {entry.builtin ? 'semente do sistema' : 'painel'} · {entry.status} · versão {entry.version}
                {entry.topic ? ` · tópico ${entry.topic}` : ''}
                {entry.sensitiveCommercial ? ' · tema sensível' : ''}</span>
              </p>
              <p className="text-slate-600 mt-0.5">{String(entry.body || '').slice(0, 320)}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <input className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  placeholder="Novo texto para editar esta entrada"
                  value={forms[`kb-edit-${entry.id}`] || ''}
                  onChange={(e) => set(`kb-edit-${entry.id}`, e.target.value)} />
                <button className={ghostCls} disabled={busy || !forms[`kb-edit-${entry.id}`]}
                  onClick={() => act({ action: 'kb-editar', entryId: String(entry.id), body: forms[`kb-edit-${entry.id}`] })}>
                  Editar
                </button>
                {!entry.builtin && entry.status === 'pendente_aprovacao' && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'kb-acao', entryId: entry.id, knowledgeAction: 'aprovar' })}>
                    Aprovar
                  </button>
                )}
                {!entry.builtin && entry.status !== 'arquivado' && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'kb-acao', entryId: entry.id, knowledgeAction: 'arquivar' })}>
                    Arquivar
                  </button>
                )}
                {!entry.builtin && entry.status === 'arquivado' && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'kb-acao', entryId: entry.id, knowledgeAction: 'restaurar' })}>
                    Restaurar
                  </button>
                )}
                {!entry.builtin && (entry.versions || []).length > 1 && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({
                      action: 'kb-acao', entryId: entry.id,
                      knowledgeAction: 'restaurar_versao',
                      version: (entry.versions || [])[0]?.version,
                    })}>
                    Restaurar versão 1
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-4">
        <h4 className="font-bold text-[#0B1F3A]">Aprendizado da IA</h4>
        <p className="text-xs text-slate-500">Novos aprendizados, sugestões de resposta e script, objeções, dúvidas não respondidas, informações ausentes e expressões preferidas ou rejeitadas nascem pendentes. Preço, desconto, política, garantia, permissão e condição comercial só com aprovação administrativa, nunca automático. Aprovado, o aprendizado entra como fonte 8 da base.</p>
        <div className="grid sm:grid-cols-[220px_1fr_auto] gap-2 mt-3">
          <select className={inputCls} value={forms.learnKind || 'novo_aprendizado'}
            onChange={(e) => set('learnKind', e.target.value)}>
            {Object.entries(LEARNING_KIND_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>{label}</option>
            ))}
          </select>
          <input className={inputCls} placeholder="Texto do aprendizado ou da sugestão"
            value={forms.learnText || ''} onChange={(e) => set('learnText', e.target.value)} />
          <button className={btnCls} disabled={busy || !forms.learnText}
            onClick={() => act({ action: 'aprendizado-criar', kind: forms.learnKind || 'novo_aprendizado', text: forms.learnText })}>
            Registrar
          </button>
        </div>
        <div className="mt-3 space-y-2 max-h-[520px] overflow-y-auto">
          {(state?.salesLearnings || []).map((learning) => (
            <div key={learning.id} className="text-[13px] bg-indigo-50 rounded-xl p-3">
              <p>
                <strong>{LEARNING_KIND_LABELS[learning.kind as keyof typeof LEARNING_KIND_LABELS] || learning.kind}</strong>
                <span className="text-slate-500"> · {learning.status || 'pendente'} · versão {learning.version || 1}
                {learning.businessName ? ` · ${learning.businessName}` : ''}
                {learning.source ? ` · origem ${learning.source}` : ''}
                {learning.requiresAdminApproval ? ` · sensível (${(learning.sensitiveTopics || []).join(', ')})` : ''}
                {' '}· {fmtDate(learning.createdAt)}</span>
              </p>
              <p className="text-slate-700 mt-0.5">{learning.text}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <input className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  placeholder="Editar texto (volta para aprovação)"
                  value={forms[`learn-edit-${learning.id}`] || ''}
                  onChange={(e) => set(`learn-edit-${learning.id}`, e.target.value)} />
                <button className={ghostCls} disabled={busy || !forms[`learn-edit-${learning.id}`]}
                  onClick={() => act({ action: 'aprendizado-acao', learningId: learning.id, learningAction: 'editar', text: forms[`learn-edit-${learning.id}`] })}>
                  Editar
                </button>
                {learning.status !== 'aprovado' && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'aprendizado-acao', learningId: learning.id, learningAction: 'aprovar' })}>
                    Aprovar
                  </button>
                )}
                {learning.status !== 'rejeitado' && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'aprendizado-acao', learningId: learning.id, learningAction: 'rejeitar' })}>
                    Rejeitar
                  </button>
                )}
                {learning.status !== 'arquivado' ? (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'aprendizado-acao', learningId: learning.id, learningAction: 'arquivar' })}>
                    Arquivar
                  </button>
                ) : (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({ action: 'aprendizado-acao', learningId: learning.id, learningAction: 'restaurar' })}>
                    Restaurar
                  </button>
                )}
                {(learning.versions || []).length > 1 && (
                  <button className={ghostCls} disabled={busy}
                    onClick={() => act({
                      action: 'aprendizado-acao', learningId: learning.id,
                      learningAction: 'restaurar_versao',
                      version: (learning.versions || [])[0]?.version,
                    })}>
                    Restaurar versão 1
                  </button>
                )}
              </div>
            </div>
          ))}
          {!(state?.salesLearnings || []).length && <p className="text-sm text-slate-400">Nenhum aprendizado ainda. Objeções e dúvidas das conversas reais aparecem aqui pendentes.</p>}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-3xl border border-slate-200 p-4">
          <h4 className="font-bold text-[#0B1F3A]">Voz e estilo do Gabriel</h4>
          <p className="text-xs text-slate-500">Compare a sugestão da IA com a resposta que você enviou ao assumir. Editar um rascunho no painel já registra a comparação. Exemplo aprovado alimenta as próximas respostas como referência de expressões, tamanho e estrutura.</p>
          <p className="text-xs text-slate-600 mt-2 bg-slate-50 rounded-xl p-2.5">
            {state?.voiceProfile?.guidance || 'Sem exemplos de voz aprovados ainda.'}
            {state?.voiceProfile?.examples ? ` Exemplos aprovados: ${state.voiceProfile.examples}.` : ''}
          </p>
          <textarea className={`${inputCls} mt-2`} rows={2} placeholder="Sugestão da IA"
            value={forms.voiceAi || ''} onChange={(e) => set('voiceAi', e.target.value)} />
          <textarea className={`${inputCls} mt-2`} rows={2} placeholder="Resposta que você enviou"
            value={forms.voiceGabriel || ''} onChange={(e) => set('voiceGabriel', e.target.value)} />
          <button className={`${btnCls} mt-2`} disabled={busy || !forms.voiceAi || !forms.voiceGabriel}
            onClick={async () => {
              const res = await act({
                action: 'voz-registrar',
                aiSuggestion: forms.voiceAi, gabrielReply: forms.voiceGabriel,
              });
              if (res?.voiceComparison) setVoiceComparison(res.voiceComparison);
            }}>
            Comparar e registrar
          </button>
          {voiceComparison && (
            <p className="text-[13px] bg-emerald-50 rounded-xl p-3 mt-2">
              Similaridade {Math.round(Number(voiceComparison.similarity || 0) * 100)}%.
              {' '}{(voiceComparison.structureNotes || []).join(' ')}
              <span className="block text-slate-600 mt-1">{voiceComparison.learningText}</span>
            </p>
          )}
          <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
            {(state?.voiceExamples || []).map((example) => (
              <div key={example.id} className="text-[13px] bg-slate-50 rounded-xl p-3">
                <p><strong>Exemplo {example.exampleStatus || example.status}</strong>
                  <span className="text-slate-500"> · {example.intent || 'geral'} · similaridade {Math.round(Number(example.comparison?.similarity || 0) * 100)}%</span></p>
                <p className="text-slate-500 mt-1">IA: {example.aiSuggestion}</p>
                <p className="text-slate-700">Gabriel: {example.gabrielReply}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {(example.exampleStatus || example.status) !== 'aprovado' && (
                    <button className={ghostCls} disabled={busy}
                      onClick={() => act({ action: 'voz-acao', exampleId: example.id, voiceAction: 'aprovar' })}>
                      Aprovar exemplo
                    </button>
                  )}
                  {(example.exampleStatus || example.status) !== 'arquivado' ? (
                    <button className={ghostCls} disabled={busy}
                      onClick={() => act({ action: 'voz-acao', exampleId: example.id, voiceAction: 'arquivar' })}>
                      Arquivar
                    </button>
                  ) : (
                    <button className={ghostCls} disabled={busy}
                      onClick={() => act({ action: 'voz-acao', exampleId: example.id, voiceAction: 'restaurar' })}>
                      Restaurar
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!(state?.voiceExamples || []).length && <p className="text-sm text-slate-400">Nenhum exemplo de voz ainda.</p>}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-4">
          <h4 className="font-bold text-[#0B1F3A]">Simulador comercial</h4>
          <p className="text-xs text-slate-500">Você interpreta o cliente. O simulador carrega nome e artigo, origem, diagnóstico, site, prévia, score, serviços e histórico da empresa, ou usa dados de teste. Nenhum envio real, nenhum contrato e nenhuma cobrança.</p>
          <select className={`${inputCls} mt-2`} value={forms.simBusiness || ''}
            onChange={(e) => set('simBusiness', e.target.value)}>
            <option value="">Dados de teste (preencher abaixo)</option>
            {(state?.businesses || []).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          {!forms.simBusiness && (
            <div className="grid sm:grid-cols-2 gap-2 mt-2">
              <input className={inputCls} placeholder="Nome da empresa de teste"
                value={forms.simName || ''} onChange={(e) => set('simName', e.target.value)} />
              <input className={inputCls} placeholder="Segmento (ex.: pet shop)"
                value={forms.simCategory || ''} onChange={(e) => set('simCategory', e.target.value)} />
              <input className={inputCls} placeholder="Bairro"
                value={forms.simNeighborhood || ''} onChange={(e) => set('simNeighborhood', e.target.value)} />
              <input className={inputCls} placeholder="Serviços separados por vírgula"
                value={forms.simServices || ''} onChange={(e) => set('simServices', e.target.value)} />
              <input className={inputCls} placeholder="Site atual (vazio se não tem)"
                value={forms.simWebsite || ''} onChange={(e) => set('simWebsite', e.target.value)} />
              <input className={inputCls} placeholder="Instagram"
                value={forms.simInstagram || ''} onChange={(e) => set('simInstagram', e.target.value)} />
            </div>
          )}
          <textarea className={`${inputCls} mt-2`} rows={3}
            placeholder="Mensagem do cliente, interpretada por você. Ex.: quanto custa? Tenho 25 produtos."
            value={forms.simMessage || ''} onChange={(e) => set('simMessage', e.target.value)} />
          <button className={`${btnCls} mt-2`} disabled={busy || !forms.simMessage}
            onClick={async () => {
              const res = await act({
                action: 'simulador-executar',
                businessId: forms.simBusiness ? Number(forms.simBusiness) : null,
                message: forms.simMessage,
                testData: forms.simBusiness ? null : {
                  name: forms.simName || 'Empresa de teste',
                  category: forms.simCategory || '',
                  neighborhood: forms.simNeighborhood || '',
                  services: forms.simServices || '',
                  website: forms.simWebsite || '',
                  instagram: forms.simInstagram || '',
                  origin: 'simulador',
                },
              });
              if (res?.simulation) setSimulation(res.simulation);
            }}>
            Simular resposta
          </button>
          {simulation && (
            <div className="mt-3 text-[13px] space-y-2">
              <div className="bg-emerald-50 rounded-2xl p-3">
                <p className="text-xs font-bold text-emerald-900">Resposta simulada (sem envio real)</p>
                <p className="text-slate-800 mt-1 whitespace-pre-line">{simulation.reply}</p>
              </div>
              <p className="text-slate-600">
                Empresa: <strong>{simulation.businessName}</strong>
                {simulation.smartName ? ` (${simulation.smartName.communicationNameWithArticle})` : ''}
                {' '}· intenção <strong>{simulation.intent}</strong>
                {' '}· etapa {simulation.stageLabel}
                {' '}· plano {simulation.planLabel}
                {' '}· script {simulation.scriptId}
                {' '}· próxima ação {simulation.nextAction}
                {' '}· score {simulation.score?.score} {simulation.score?.bandLabel}
              </p>
              <p className="text-slate-600">Fontes: {(simulation.sources || []).join(' · ') || 'nenhuma'}</p>
              <p className="text-slate-600">
                Validações: {simulation.validations?.ok
                  ? 'aprovadas'
                  : `bloqueadas (${(simulation.validations?.issues || []).map((i: Rec) => i.code).join(', ')})`}
              </p>
              <div className="bg-slate-50 rounded-xl p-3">
                <p className="font-bold text-slate-700">Plano da resposta</p>
                {(simulation.planOfAction || []).map((step: string, index: number) => (
                  <p key={index} className="text-slate-600">{index + 1}. {step}</p>
                ))}
              </div>
              <textarea className={inputCls} rows={2}
                placeholder="Corrigir esta resposta e enviar a correção ao aprendizado"
                value={forms.simCorrection || ''}
                onChange={(e) => set('simCorrection', e.target.value)} />
              <button className={ghostCls} disabled={busy || !forms.simCorrection}
                onClick={() => act({
                  action: 'simulador-correcao',
                  correction: forms.simCorrection,
                  intent: simulation.intent,
                  scriptId: simulation.scriptId,
                  businessId: forms.simBusiness ? Number(forms.simBusiness) : null,
                  businessName: simulation.businessName,
                })}>
                Enviar correção ao aprendizado
              </button>
            </div>
          )}
          {(state?.salesSimulations || []).length > 0 && (
            <p className="text-xs text-slate-400 mt-3">
              Simulações registradas: {(state?.salesSimulations || []).length}. Última: {(state?.salesSimulations || [])[0]?.businessName} · {(state?.salesSimulations || [])[0]?.intent} · sem envio real.
            </p>
          )}
        </div>
      </div>
    </div>
  );

  const tabs = [
    ['escritorio', 'Escritório'], ['empresas', 'Empresas e fluxo'],
    ['whatsapp', 'WhatsApp com IA'], ['agente', 'Agente Comercial IA'],
    ['renovacoes', 'Renovações e cobranças'], ['integracoes', 'Integrações'],
    ['configuracoes', 'Configurações'],
  ] as const;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0B1F3A]">Central de Operações</h1>
          <p className="text-sm text-slate-500">LinkFoco · Feed em Foco 360 — oito agentes da pesquisa à publicação e à renovação.{effectiveDemo ? ' Demonstração isolada da base real.' : ''}</p>
        </div>
        <div className="flex gap-2">
          {tab === 'escritorio' && (
            <div className="flex rounded-full border border-slate-200 bg-white p-1">
              <button className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${viewMode === 'escritorio' ? 'bg-[#0B5FFF] text-white' : 'text-slate-600'}`} onClick={() => setViewMode('escritorio')}><Users className="w-3.5 h-3.5 inline" /> Escritório</button>
              <button className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${viewMode === 'lista' ? 'bg-[#0B5FFF] text-white' : 'text-slate-600'}`} onClick={() => setViewMode('lista')}><List className="w-3.5 h-3.5 inline" /> Lista</button>
            </div>
          )}
          <button className={ghostCls} onClick={load} disabled={loading}><RefreshCw className="w-3.5 h-3.5" /> Atualizar</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        {tabs.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${tab === id ? 'bg-[#0B5FFF] text-white shadow' : 'bg-white border border-slate-200 text-slate-700'}`}>
            {label}{id === 'renovacoes' && renewals.some((r) => r.inQueue) ? ` (${renewals.filter((r) => r.inQueue).length})` : ''}
          </button>
        ))}
        {newNotifications.length > 0 && <span className="rounded-full bg-amber-100 text-amber-900 px-3 py-2 text-xs font-bold flex items-center gap-1"><Bell className="w-3.5 h-3.5" /> {newNotifications.length} reunião(ões) com você</span>}
      </div>
      {tab !== 'renovacoes' && renewalAlerts.length > 0 && (
        <button onClick={() => setTab('renovacoes')}
          className="mt-4 w-full text-left rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-3.5 cursor-pointer flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span><strong>{renewalAlerts.length} {renewalAlerts.length === 1 ? 'renovação chegando' : 'renovações chegando'}:</strong>{' '}
          {renewalAlerts.map((c) => `${c.businessName} (${renewalDueLabel(daysUntilDue(c.nextDueAt, now))})`).join(' · ')}.
          Toque para emitir a cobrança e ver o script de WhatsApp pronto.</span>
        </button>
      )}
      {error && <div className="mt-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm p-3.5">{error}</div>}
      {notice && <div className="mt-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm p-3.5">{notice}</div>}
      <div className="mt-4">
        {tab === 'escritorio' && (viewMode === 'escritorio' ? office : list)}
        {tab === 'empresas' && companies}
        {tab === 'whatsapp' && whatsappView}
        {tab === 'agente' && salesView}
        {tab === 'renovacoes' && renewalsView}
        {tab === 'integracoes' && integrations}
        {tab === 'configuracoes' && settingsView}
      </div>
      {agentPanel}
    </div>
  );
}
