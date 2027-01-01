import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Building2, CalendarClock, CheckCircle2, List, Pause, Play, Plug, RefreshCw, Send, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  AGENT_STATUS_LABELS, CONTRACT_STATUS_LABELS, STAGE_LABELS,
  deriveContractStatus, formatBRL, isInRenewalQueue, type AgentStatus,
} from '../lib/central-operacoes';
import { PLANS } from '../lib/plans';

type Rec = Record<string, any>;
interface CentralState {
  agents: Rec[]; tasks: Rec[]; events: Rec[]; contracts: Rec[]; orders: Rec[];
  meetings: Rec[]; notifications: Rec[]; settings: Rec | null;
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
  const [selectedAgent, setSelectedAgent] = useState<Rec | null>(null);
  const [selectedBusiness, setSelectedBusiness] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [forms, setForms] = useState<Record<string, string>>({});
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
      {/* Cena do escritório — referência visual do vídeo, identidade LinkFoco */}
      <div className="relative overflow-hidden rounded-[28px] border border-blue-100 shadow-[0_24px_60px_rgba(11,95,255,.14)]"
        style={{ background: 'linear-gradient(180deg,#BFE3FF 0%,#E8F4FF 34%,#F7E8C8 34.2%,#F3DFAE 100%)' }}>
        {/* janelas com cidade */}
        <div className="absolute top-4 right-4 left-4 sm:left-auto flex gap-2 opacity-90 pointer-events-none">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="hidden md:block w-24 h-28 rounded-lg border-4 border-white/90 bg-gradient-to-b from-sky-200 to-sky-50 relative overflow-hidden">
              <div className="absolute bottom-0 left-1 w-4 h-12 bg-sky-300/70 rounded-t" />
              <div className="absolute bottom-0 left-7 w-5 h-16 bg-sky-400/50 rounded-t" />
              <div className="absolute bottom-0 right-1 w-4 h-10 bg-sky-300/70 rounded-t" />
              <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-amber-200" />
            </div>
          ))}
        </div>
        <div className="relative p-4 sm:p-6">
          <div className="inline-block rounded-2xl bg-[#0B2A5B]/92 text-white px-4 py-3 shadow-lg max-w-md">
            <h2 className="font-extrabold text-lg leading-tight">Escritório dos agentes</h2>
            <p className="text-xs text-blue-100 mt-0.5">
              <span className="text-emerald-300">●</span> {agents.length} agentes no escritório · {working} trabalhando · {paused} em pausa · toque num agente para ver a função dele
            </p>
            {effectiveDemo && <p className="text-[11px] mt-1 text-amber-200 font-semibold">Demonstração — dados isolados da base real</p>}
          </div>

          {/* tapete + estações */}
          <div className="mt-8 mx-auto max-w-4xl rounded-[36px] border-4 border-amber-300/80 bg-[#1D6FE0]/90 p-4 sm:p-6 shadow-inner"
            style={{ transform: 'perspective(900px) rotateX(6deg)' }}>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {agents.map((agent) => (
                <button key={agent.id} onClick={() => setSelectedAgent(agent)}
                  className="group relative rounded-2xl bg-white/95 p-3 pt-7 text-left shadow hover:-translate-y-0.5 transition cursor-pointer">
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#0B1F3A] text-white text-[11px] font-bold px-2.5 py-1 shadow">
                    {agent.name} <span className="font-normal text-blue-200">· {agent.role.split(' e ')[0]}</span>
                  </span>
                  <div className="flex items-end justify-center gap-2">
                    <div className="relative">
                      <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-extrabold shadow" style={{ background: agent.color }}>
                        {initials(String(agent.name))}
                      </div>
                      <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white" style={{ background: STATUS_DOT[String(agent.status)] || '#94A3B8' }} />
                    </div>
                    {/* mesa + monitor */}
                    <div className="flex flex-col items-center">
                      <div className="w-12 h-8 rounded-md bg-slate-800 border-2 border-slate-600 flex items-center justify-center">
                        <div className="w-9 h-5 rounded-sm" style={{ background: `linear-gradient(135deg, ${agent.color}, #7DD3FC)` }} />
                      </div>
                      <div className="w-16 h-2 rounded bg-amber-100 border border-amber-200 mt-0.5" />
                    </div>
                  </div>
                  <p className="mt-2 text-center text-[11px] font-semibold" style={{ color: STATUS_DOT[String(agent.status)] }}>
                    {AGENT_STATUS_LABELS[agent.status as AgentStatus] || agent.status}
                  </p>
                  <p className="text-center text-[11px] text-slate-500 line-clamp-2 min-h-7">{agent.currentTask || agent.nextStep || agent.desk}</p>
                </button>
              ))}
            </div>
          </div>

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
                  <option value="online">Online (Meet quando conectado)</option><option value="presencial">Presencial</option>
                </select>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={forms.meetingOwner === '1'} onChange={(e) => set('meetingOwner', e.target.checked ? '1' : '')} /> Exige minha participação (me avisar)</label>
                <input className={inputCls} placeholder="Endereço (presencial) ou link do Meet" value={forms.meetingWhere || ''} onChange={(e) => set('meetingWhere', e.target.value)} />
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
                <button className={btnCls} disabled={busy} onClick={() => act({ action: 'publicar', businessId: b.id, businessName: b.name })}>Luis: publicar e entregar</button>
              </div>
              {order && (
                <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                  <p className="text-sm font-bold text-emerald-900">Priscila — pedido #{order.id} pendente · {formatBRL(Number(order.amountCents))}</p>
                  <p className="text-xs text-emerald-800">{order.pendingReason}</p>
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
          </p>
        ))}
      </div>
    </div>
  );

  const integrations = (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {(state?.integrations || []).map((i) => (
        <div key={i.id} className="bg-white rounded-3xl border border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-[#0B1F3A] text-sm flex items-center gap-2"><Plug className="w-4 h-4 text-[#0B5FFF]" />{i.name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i.status === 'conectada' ? 'bg-emerald-100 text-emerald-800' : i.status === 'em_teste' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'}`}>
              {i.status === 'conectada' ? 'Conectada' : i.status === 'em_teste' ? 'Em teste / manual' : 'Bloqueada'}
            </span>
          </div>
          <p className="text-[13px] text-slate-600 mt-2">{i.detail}</p>
          {i.missing && <p className="text-xs text-red-700 bg-red-50 rounded-xl p-2 mt-2"><strong>Falta:</strong> {i.missing}</p>}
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
      })}>Salvar configurações</button>
    </div>
  );

  const tabs = [
    ['escritorio', 'Escritório'], ['empresas', 'Empresas e fluxo'],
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
      {error && <div className="mt-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm p-3.5">{error}</div>}
      {notice && <div className="mt-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm p-3.5">{notice}</div>}
      <div className="mt-4">
        {tab === 'escritorio' && (viewMode === 'escritorio' ? office : list)}
        {tab === 'empresas' && companies}
        {tab === 'renovacoes' && renewalsView}
        {tab === 'integracoes' && integrations}
        {tab === 'configuracoes' && settingsView}
      </div>
      {agentPanel}
    </div>
  );
}
