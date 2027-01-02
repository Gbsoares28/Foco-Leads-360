import type express from 'express';
import {
  createBusinessIfNew, getCentral, getCentralState, insertCentral,
  listCentral, logCentralEvent, updateCentral, type CentralRecord,
} from './central-repositories.ts';
import {
  agentDefinition, buildApproach, deriveContractStatus, formatBRL,
  ownerMeetingNotification, planLabel, planPriceCents,
  qualifyBusiness, shouldNotifyOwner,
  type AgentKey, type Periodicity,
} from '../lib/central-operacoes.ts';
import { normalizePlanId } from '../lib/plans.ts';
import { checkRenewals, executeTask, processPendingTasks } from './central-engine.ts';
import { normalizeAutonomy } from '../lib/central-operacoes.ts';
import {
  attemptPublish, checkOrderPayment, confirmOrderPayment, createOrderCheckout,
  infinitepayConfigured, processDueFollowUps, regenerateConversationDraft,
  sendConversationText, whatsappConfigured, whatsappMissing, whatsappSetup,
} from './central-pagamentos-whatsapp.ts';
import {
  AUTONOMY_LABELS, buildEditRequest, canTransitionEditRequest, draftTransition,
  editMonthKey, normalizeAutonomyMode, normalizeFollowUpConfig,
  normalizeSalesAutonomy, type EditRequestStatus,
} from '../lib/sales-operations.ts';
import { smartBusinessName, validateSalesReply } from '../lib/sales-agent.ts';
import {
  applyKnowledgeAction, applyLearningAction, buildKnowledgeEntry,
  buildLearning, compareVoiceStyle, editKnowledgeEntry,
  loadSimulatorContext, searchKnowledge, simulateSalesConversation,
  simulatorCorrectionToLearning,
  type KnowledgeEntry, type KnowledgeKind, type LearningKind,
  type SalesLearning, type VoiceExample,
} from '../lib/sales-knowledge.ts';
import {
  meetingConflicts, normalizeAgenda, validateInfinitepayAmount,
} from '../lib/central-integracoes.ts';
import crypto from 'crypto';

interface Deps {
  requireAuth: express.RequestHandler;
  optionalAuthOrDemo: express.RequestHandler;
  publishMinisiteSnapshot: (p: { minisiteId: number; actorId: number }) => Promise<unknown>;
  resolvePublicMinisiteLookup: (slug: string, inc: boolean) => Promise<{ kind: string }>;
  safeServerError: (e: unknown, fallback: string) => string;
}

type Req = express.Request & { profile?: { id: number; role?: string }; isDemoSession?: boolean };

const str = (v: unknown, max = 2000) => String(v ?? '').trim().slice(0, max);
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export function centralIntegrations(messages: Array<Record<string, unknown>> = []) {
  const has = (...names: string[]) => names.some((n) => Boolean(process.env[n]?.trim()));
  return [
    { id: 'pesquisa-google', name: 'Pesquisa Google Places', status: has('GOOGLE_MAPS_API_KEY', 'VITE_GOOGLE_MAPS_API_KEY') ? 'conectada' : 'bloqueada', detail: 'Arthur pesquisa empresas na aba Buscar e qualifica na Central.', missing: has('GOOGLE_MAPS_API_KEY', 'VITE_GOOGLE_MAPS_API_KEY') ? '' : 'Chave do Google Places no backend.' },
    { id: 'gemini', name: 'Gemini (IA)', status: has('GEMINI_API_KEY') ? 'conectada' : 'bloqueada', detail: 'Criação de minisites e textos (Jocélia usa o criador atual).', missing: has('GEMINI_API_KEY') ? '' : 'GEMINI_API_KEY nos Secrets do backend.' },
    { id: 'login-equipe', name: 'Login da equipe (painel)', status: 'conectada', detail: 'Login admin por e-mail e senha validado no backend, com sessão assinada no servidor. É o acesso que você já usa todos os dias; Firebase Auth não é necessário para o painel e não há nada para configurar.', missing: '' },
    { id: 'whatsapp', name: 'WhatsApp autônomo com IA', status: whatsappConfigured() ? 'conectada' : 'em_teste', detail: whatsappConfigured() ? 'IA conversa sozinha no WhatsApp da operação LinkFoco dentro da janela de 24h (webhook /api/webhooks/zernio): apresentação, prévia, planos, agendamento na agenda da plataforma e link de pagamento, com repasses Aurora/Monique/Ana Clara/Priscila e pausa quando você assume. Sem envio em massa nem fora da janela sem modelo aprovado.' : 'Motor pronto; ligação escolhida: coexistência do número real (21) 96691-6592 pelo Zernio, mantendo aplicativo e histórico. Siga as etapas abaixo. Nenhuma conversa é simulada; enquanto isso, a abordagem manual por wa.me continua.', missing: '', setup: whatsappSetup(messages) },
    { id: 'agenda', name: 'Agenda da plataforma (Ana Clara)', status: 'conectada', detail: 'Agenda autônoma e independente dentro do LinkFoco: disponibilidade configurável, reunião online/presencial, reagendar/cancelar e lembrete interno. Google Meet é só uma opção de videochamada — o link é colado/enviado antes do horário, sem depender de conta Google. Aviso a você só de reunião que exige sua participação.', missing: '' },
    { id: 'infinitepay', name: 'InfinitePay Checkout Integrado', status: infinitepayConfigured() ? 'conectada' : 'bloqueada', detail: infinitepayConfigured() ? 'Priscila gera o checkout oficial com preço do servidor; o webhook (/api/webhooks/infinitepay) confirma pela consulta oficial com referência e valor validados, ativa/renova o plano e libera a publicação do Luiz. Aviso repetido não duplica; divergência vai para revisão.' : 'Motor ligado (checkout, webhook /api/webhooks/infinitepay e consulta oficial com validação de referência/valor), aguardando o handle nos Secrets do backend.', missing: infinitepayConfigured() ? '' : 'INFINITEPAY_HANDLE nos Secrets do backend (handle da conta que recebe; INFINITEPAY_API_KEY é opcional).' },
    { id: 'publicacao', name: 'Publicação LinkFoco', status: 'conectada', detail: 'Luiz publica pelo processo atual (snapshot em linkfoco.vercel.app/:slug) com aceite + versão aprovada + pagamento confirmado.', missing: '' },
    { id: 'banco', name: 'Banco de dados', status: has('SQL_HOST', 'SQL_DB_NAME') ? 'conectada' : 'bloqueada', detail: 'Empresas, minisites, CRM e Central no mesmo Postgres, sem custo novo.', missing: has('SQL_HOST', 'SQL_DB_NAME') ? '' : 'Credenciais do banco no backend.' },
    { id: 'painel-fechado', name: 'Execução com painel fechado (agendador)', status: has('CENTRAL_CRON_SECRET') ? 'conectada' : 'bloqueada', detail: 'Vercel Cron chama o backend periodicamente (plano gratuito: 1x ao dia) para processar tarefas pendentes, repasses e vencimentos. Na delegação e ao abrir a Central, a execução é imediata. Não é tempo real com tudo fechado.', missing: has('CENTRAL_CRON_SECRET') ? '' : 'Criar CENTRAL_CRON_SECRET (mesmo valor) nos Secrets do AI Studio e nas variáveis de ambiente da Vercel.' },
  ];
}

export function registerCentralRoutes(app: express.Express, deps: Deps) {
  const scope = (req: Req) => req.isDemoSession ? true : (req.query.demo === 'true' || req.body?.isDemo === true);

  async function setAgent(isDemo: boolean, key: string, patch: Record<string, unknown>, status?: string) {
    const agents = await listCentral('agents', isDemo);
    const agent = agents.find((a) => a.agentKey === key);
    if (!agent) return null;
    return updateCentral('agents', agent.id, isDemo, { status: status ?? String(agent.status || 'disponivel'), payload: patch });
  }

  async function handoff(isDemo: boolean, from: AgentKey, to: AgentKey, businessId: number | null, businessName: string, action: string, result: string, stage: string) {
    await logCentralEvent({ isDemo, businessId, agentKey: to, fromAgent: from, toAgent: to, action, result, stage });
    await setAgent(isDemo, from, { lastResult: result, nextStep: `Repassado para ${agentDefinition(to)?.defaultName || to}` }, 'concluido');
    await setAgent(isDemo, to, { currentTask: action, businessName, nextStep: result }, 'executando');
  }

  app.get('/api/central', deps.optionalAuthOrDemo, async (req: Req, res) => {
    try {
      const isDemo = scope(req);
      // Abrir a Central processa tarefas pendentes antigas (ex.: delegada
      // antes do motor autônomo). Só com login ou sessão de demonstração.
      if (req.profile || req.isDemoSession) {
        await processPendingTasks({ isDemo, actorId: req.profile?.id ?? null, limit: 3 }).catch(() => undefined);
        await checkRenewals(isDemo).catch(() => undefined);
      }
      const state = await getCentralState(isDemo);
      res.json({ ...state, integrations: centralIntegrations(state.messages), isDemo });
    } catch (error) {
      res.status(500).json({ error: deps.safeServerError(error, 'Erro ao carregar a Central de Operações. Se as tabelas novas ainda não foram provisionadas, republicar o backend no AI Studio.') });
    }
  });

  app.post('/api/central/acao', deps.requireAuth, async (req: Req, res) => {
    const isDemo = scope(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const action = str(body.action, 60);
    const businessId = body.businessId ? num(body.businessId) : null;
    const businessName = str(body.businessName, 200);
    try {
      const state = await getCentralState(isDemo);
      const settings = (state.settings || {}) as CentralRecord;
      const renewalLeadDays = num(settings.renewalLeadDays) || 7;

      switch (action) {
        case 'salvar-agente': {
          const key = str(body.agentKey, 40);
          const agent = state.agents.find((a) => a.agentKey === key);
          if (!agent) return res.status(404).json({ error: 'Agente não encontrado.' });
          const paused = body.paused === true;
          await updateCentral('agents', agent.id, isDemo, {
            status: paused ? 'pausado' : (str(agent.status) === 'pausado' ? 'disponivel' : str(agent.status)),
            payload: {
              name: str(body.name, 80) || agent.name,
              instructions: str(body.instructions, 4000) || agent.instructions,
              paused,
            },
          });
          await logCentralEvent({ isDemo, agentKey: key, action: paused ? 'Agente pausado' : 'Agente atualizado', result: `Nome/instruções de ${str(body.name, 80) || agent.name} salvos; função, permissões e histórico preservados.` });
          break;
        }
        case 'delegar': {
          const key = str(body.agentKey, 40) as AgentKey;
          const def = agentDefinition(key);
          if (!def) return res.status(400).json({ error: 'Agente inválido.' });
          const title = str(body.title, 300);
          if (!title) return res.status(400).json({ error: 'Descreva a tarefa.' });
          const task = await insertCentral('tasks', { isDemo, businessId, agentKey: key, status: 'pendente', payload: { title, businessName, notes: str(body.notes, 1000) } });
          await setAgent(isDemo, key, { currentTask: title, businessName, nextStep: 'Executando agora' }, 'executando');
          await logCentralEvent({ isDemo, businessId, agentKey: key, action: 'Tarefa delegada', result: title });
          const run = await executeTask({ isDemo, actorId: req.profile?.id ?? null, task });
          const fresh = await getCentralState(isDemo);
          return res.json({ ok: true, message: run.summary, taskStatus: run.status, ...fresh, integrations: centralIntegrations(fresh.messages), isDemo });
        }
        case 'executar-tarefa': {
          const task = await getCentral('tasks', num(body.taskId), isDemo);
          if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
          if (task.status === 'concluida') return res.json({ ok: true, message: 'Tarefa já concluída; nada foi reexecutado.' });
          await updateCentral('tasks', task.id, isDemo, { status: 'pendente' });
          const run = await executeTask({ isDemo, actorId: req.profile?.id ?? null, task: { ...task, status: 'pendente' } });
          const fresh = await getCentralState(isDemo);
          return res.json({ ok: true, message: run.summary, taskStatus: run.status, ...fresh, integrations: centralIntegrations(fresh.messages), isDemo });
        }
        case 'concluir-tarefa': {
          const task = await getCentral('tasks', num(body.taskId), isDemo);
          if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
          await updateCentral('tasks', task.id, isDemo, { status: 'concluida', payload: { result: str(body.result, 1000) } });
          await setAgent(isDemo, String(task.agentKey), { lastResult: str(body.result, 1000) || String(task.title), currentTask: '', nextStep: 'Disponível para nova tarefa' }, 'concluido');
          await logCentralEvent({ isDemo, businessId: task.businessId, agentKey: String(task.agentKey), action: 'Tarefa concluída', result: str(body.result, 1000) || String(task.title) });
          break;
        }
        case 'salvar-configuracoes': {
          if (!settings.id) return res.status(404).json({ error: 'Configurações não encontradas.' });
          await updateCentral('settings', settings.id, isDemo, { payload: {
            criteria: body.criteria || settings.criteria,
            commercialSheet: body.commercialSheet || settings.commercialSheet,
            renewalLeadDays: Math.max(1, Math.min(90, num(body.renewalLeadDays) || 7)),
            autonomy: normalizeAutonomy(body.autonomy ?? settings.autonomy),
            scheduler: { ...(settings.scheduler as object || {}), enabled: body.schedulerEnabled === undefined ? (settings.scheduler as { enabled?: boolean } | undefined)?.enabled !== false : body.schedulerEnabled === true },
            agenda: normalizeAgenda(body.agenda ?? settings.agenda),
            whatsappAi: { enabled: body.whatsappAiEnabled === undefined ? ((settings.whatsappAi as { enabled?: boolean } | undefined)?.enabled !== false) : body.whatsappAiEnabled === true },
          } });
          await logCentralEvent({ isDemo, agentKey: 'alice', action: 'Configurações da Central atualizadas', result: 'Critérios de qualificação, ficha comercial e antecedência de renovação salvos.' });
          break;
        }
        case 'importar-lista': {
          const lines = str(body.text, 20000).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 100);
          if (!lines.length) return res.status(400).json({ error: 'Cole ao menos uma empresa (nome;segmento;cidade;bairro;whatsapp;instagram).' });
          const criteria = (settings.criteria || { regions: [], segments: [], needs: [] }) as never;
          let created = 0, duplicates = 0, qualified = 0;
          for (const line of lines) {
            const [name, category, city, neighborhood, whatsapp, instagram] = line.split(';').map((p) => (p || '').trim());
            if (!name) continue;
            const { business, duplicate } = await createBusinessIfNew({ isDemo, name, category, city, neighborhood, whatsapp, instagram });
            if (duplicate) duplicates++; else created++;
            const q = qualifyBusiness(business as never, criteria);
            await logCentralEvent({ isDemo, businessId: business.id, agentKey: 'arthur', stage: q.qualified ? 'qualificado' : 'pesquisa',
              action: duplicate ? 'Duplicidade detectada na importação' : 'Empresa importada e analisada',
              result: `${name}: ${q.qualified ? 'qualificada' : 'não qualificada pelos critérios'} — ${q.evidence.join('; ') || 'sem evidência suficiente'} (fonte: lista importada)` });
            if (q.qualified) { qualified++; await handoff(isDemo, 'arthur', 'aurora', business.id, name, 'Lead qualificado para abordagem', `Necessidade: ${q.need}. Evidências: ${q.evidence.join('; ')}`, 'qualificado'); }
          }
          await setAgent(isDemo, 'arthur', { lastResult: `Importação: ${created} novas, ${duplicates} duplicadas, ${qualified} qualificadas`, nextStep: qualified ? 'Aurora prepara as abordagens' : 'Ajustar critérios ou importar nova lista' }, qualified ? 'concluido' : 'disponivel');
          return res.json({ ok: true, message: `Importação concluída: ${created} novas, ${duplicates} duplicadas, ${qualified} qualificadas para Aurora.` });
        }
        case 'qualificar': {
          const business = state.businesses.find((b) => b.id === businessId);
          if (!business) return res.status(404).json({ error: 'Empresa não encontrada.' });
          const q = qualifyBusiness(business as never, (settings.criteria || { regions: [], segments: [], needs: [] }) as never);
          await logCentralEvent({ isDemo, businessId, agentKey: 'arthur', stage: q.qualified ? 'qualificado' : 'pesquisa',
            action: 'Qualificação registrada', result: `${business.name}: ${q.qualified ? 'qualificada' : 'não qualificada'} — ${q.evidence.join('; ') || 'sem evidência'} (fonte: base/Pesquisa)` });
          if (q.qualified) await handoff(isDemo, 'arthur', 'aurora', businessId, business.name, 'Lead qualificado para abordagem', `Necessidade: ${q.need}`, 'qualificado');
          return res.json({ ok: true, message: q.qualified ? `${business.name} qualificada e repassada para Aurora.` : `${business.name} não atende aos critérios atuais.` });
        }
        case 'abordagem': {
          const business = state.businesses.find((b) => b.id === businessId);
          if (!business) return res.status(404).json({ error: 'Empresa não encontrada.' });
          const optedOut = state.events.some((e) => e.businessId === businessId && e.action === 'Opt-out registrado');
          if (optedOut) return res.status(409).json({ error: 'Esta empresa pediu para encerrar o contato (opt-out). Abordagem bloqueada.' });
          const message = str(body.message, 2000) || buildApproach({ businessName: business.name, need: str(body.need, 120) });
          const digits = String(business.whatsapp || business.phone || '').replace(/\D/g, '');
          const waLink = digits ? `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}?text=${encodeURIComponent(message)}` : '';
          await insertCentral('tasks', { isDemo, businessId, agentKey: 'aurora', status: 'aguardando_resposta', payload: { title: `Abordagem para ${business.name}`, businessName: business.name, message, waLink, channel: 'WhatsApp manual (wa.me) — sem envio automático' } });
          await setAgent(isDemo, 'aurora', { currentTask: `Abordagem preparada: ${business.name}`, businessName: business.name, nextStep: 'Enviar pelo wa.me e registrar a resposta', lastResult: message.slice(0, 300) }, 'aguardando_resposta');
          await logCentralEvent({ isDemo, businessId, agentKey: 'aurora', stage: 'abordagem', action: 'Abordagem preparada (envio manual)', result: waLink ? 'Mensagem pronta com link wa.me; nenhum envio automático foi simulado.' : 'Sem WhatsApp cadastrado; mensagem pronta para o canal disponível.', metadata: { message } });
          return res.json({ ok: true, message: 'Abordagem preparada para envio manual.', waLink, approach: message });
        }
        case 'resposta': {
          const kind = str(body.kind, 40); // respondeu | optout | sem_resposta
          if (kind === 'optout') {
            await logCentralEvent({ isDemo, businessId, agentKey: 'aurora', stage: 'encerrado', action: 'Opt-out registrado', result: `${businessName} pediu para encerrar o contato. Nenhuma nova abordagem será preparada.` });
            await setAgent(isDemo, 'aurora', { lastResult: `Opt-out: ${businessName}`, nextStep: 'Contato encerrado' }, 'concluido');
          } else if (kind === 'respondeu') {
            await handoff(isDemo, 'aurora', 'monique', businessId, businessName, 'Lead respondeu — atendimento', str(body.notes, 1000) || 'Resposta registrada; Monique assume com a ficha comercial.', 'respondeu');
          } else {
            await logCentralEvent({ isDemo, businessId, agentKey: 'aurora', stage: 'abordagem', action: 'Sem resposta por enquanto', result: str(body.notes, 1000) || 'Aguardando resposta do lead.' });
            await setAgent(isDemo, 'aurora', { nextStep: `Aguardando resposta de ${businessName}` }, 'aguardando_resposta');
          }
          break;
        }
        case 'aceite': {
          const business = state.businesses.find((b) => b.id === businessId);
          if (!business) return res.status(404).json({ error: 'Empresa não encontrada.' });
          const planId = normalizePlanId(body.planId);
          const periodicity = (body.periodicity === 'anual' ? 'anual' : 'mensal') as Periodicity;
          const amountCents = planPriceCents(planId, periodicity);
          const existing = state.contracts.find((c) => c.businessId === businessId && c.status !== 'cancelado');
          if (existing) return res.status(409).json({ error: 'Já existe contratação ativa/pendente para esta empresa; nada foi duplicado.' });
          const contract = await insertCentral('contracts', { isDemo, businessId, agentKey: 'alice', status: 'aguardando_primeiro_pagamento', payload: {
            businessName: business.name, contact: business.whatsapp || business.phone || business.instagram || '',
            planId, planLabel: planLabel(planId), periodicity, amountCents,
            acceptedAt: new Date().toISOString(), firstPaidAt: null, nextDueAt: null,
            lastPaymentAt: null, cancelledAt: null, minisiteId: body.minisiteId ? num(body.minisiteId) : null,
            notes: str(body.notes, 1000),
          } });
          const order = await insertCentral('orders', { isDemo, businessId, agentKey: 'priscila', status: 'pendente', payload: {
            businessName: business.name, contractId: contract.id, kind: 'primeira_contratacao',
            amountCents, transactionRef: null, method: '', paidAt: null,
            contactPhone: String(business.whatsapp || business.phone || ''),
            pendingReason: 'Aguardando pagamento no checkout InfinitePay.',
          } });
          await logCentralEvent({ isDemo, businessId, agentKey: 'monique', fromAgent: 'monique', toAgent: 'alice', stage: 'aceite', action: 'Aceite registrado', result: `${business.name} aceitou ${planLabel(planId)} ${periodicity} (${formatBRL(amountCents)}). Alice registrou o contrato; Jocélia produz e Priscila cobra (pedido #${order.id}). Sem aviso ao dono (venda por mensagem).` });
          await setAgent(isDemo, 'monique', { lastResult: `Aceite: ${business.name} — ${planLabel(planId)} ${periodicity}`, nextStep: 'Jocélia produz; Priscila cobra' }, 'concluido');
          await setAgent(isDemo, 'alice', { currentTask: `Contrato ${business.name}`, businessName: business.name, nextStep: 'Aguardando primeiro pagamento', lastResult: `${planLabel(planId)} ${periodicity} · ${formatBRL(amountCents)}` }, 'aguardando_pagamento');
          await setAgent(isDemo, 'jocelia', { currentTask: `Montar página de ${business.name}`, businessName: business.name, nextStep: 'Gerar prévia privada para aprovação' }, 'executando');
          await setAgent(isDemo, 'priscila', { currentTask: `Cobrança ${business.name} (${formatBRL(amountCents)})`, businessName: business.name, nextStep: 'Checkout InfinitePay gerado; aguardando pagamento', lastResult: `Pedido #${order.id} pendente` }, 'aguardando_pagamento');
          const checkout = isDemo ? { ok: false, checkoutUrl: undefined, message: 'Demonstração: nenhum checkout real é gerado.' } : await createOrderCheckout(isDemo, order);
          return res.json({ ok: true, message: `Aceite registrado. Contrato e pedido #${order.id} criados; Jocélia e Priscila acionadas. ${checkout.message}`, checkoutUrl: checkout.checkoutUrl });
        }
        case 'reuniao-criar': {
          const startsAt = str(body.startsAt, 60);
          if (!startsAt || Number.isNaN(new Date(startsAt).getTime())) return res.status(400).json({ error: 'Informe data e horário válidos.' });
          const mode = body.mode === 'presencial' ? 'presencial' : 'online';
          const agenda = normalizeAgenda(settings.agenda);
          const durationMinutes = Math.max(15, Math.min(240, num(body.durationMinutes) || agenda.slotMinutes));
          if (meetingConflicts({ startsAt, durationMinutes, existing: state.meetings.map((m) => ({ startsAt: String(m.startsAt), durationMinutes: num(m.durationMinutes) || 60, status: String(m.status) })) })) {
            return res.status(409).json({ error: 'Horário ocupado na agenda da plataforma; escolha outro horário.' });
          }
          const meeting = await insertCentral('meetings', { isDemo, businessId, agentKey: 'ana-clara', status: 'confirmada', payload: {
            businessName, reason: str(body.reason, 500), startsAt, durationMinutes, mode,
            meetLink: str(body.meetLink, 500), address: str(body.address, 500),
            contactName: str(body.contactName, 200), requiresOwner: body.requiresOwner === true,
            summary: str(body.summary, 1000),
            calendarNote: 'Agenda própria da plataforma; link da videochamada (ex.: Google Meet) enviado antes do horário quando online.',
          } });
          await logCentralEvent({ isDemo, businessId, agentKey: 'ana-clara', fromAgent: 'monique', toAgent: 'ana-clara', stage: 'reuniao', action: 'Reunião agendada', result: `${businessName} — ${str(body.reason, 200)} em ${new Date(startsAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (${mode}).` });
          if (shouldNotifyOwner({ requiresOwner: body.requiresOwner === true, status: 'confirmada' }, 'confirmada')) {
            const n = ownerMeetingNotification({ businessName, reason: str(body.reason, 500), startsAt, mode, meetLink: str(body.meetLink, 500), address: str(body.address, 500), contactName: str(body.contactName, 200), event: 'confirmada' });
            await insertCentral('notifications', { isDemo, businessId, agentKey: 'ana-clara', status: 'nova', payload: { ...n, meetingId: meeting.id } });
          }
          await setAgent(isDemo, 'ana-clara', { currentTask: `Reunião ${businessName}`, businessName, nextStep: body.requiresOwner === true ? 'Dono notificado na Central' : 'Reunião sem participação do dono', lastResult: str(body.reason, 300) }, 'executando');
          return res.json({ ok: true, message: body.requiresOwner === true ? 'Reunião confirmada e dono notificado na Central.' : 'Reunião confirmada (sem aviso ao dono).' });
        }
        case 'reuniao-alterar': {
          const meeting = await getCentral('meetings', num(body.meetingId), isDemo);
          if (!meeting) return res.status(404).json({ error: 'Reunião não encontrada.' });
          const event = body.cancel === true ? 'cancelada' : 'alterada';
          const startsAt = str(body.startsAt, 60) || String(meeting.startsAt);
          await updateCentral('meetings', meeting.id, isDemo, { status: event === 'cancelada' ? 'cancelada' : 'confirmada', payload: { startsAt } });
          await logCentralEvent({ isDemo, businessId: meeting.businessId, agentKey: 'ana-clara', stage: 'reuniao', action: event === 'cancelada' ? 'Reunião cancelada' : 'Reunião reagendada', result: `${meeting.businessName} — ${new Date(startsAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` });
          if (shouldNotifyOwner({ requiresOwner: meeting.requiresOwner === true, status: String(meeting.status) }, event)) {
            const n = ownerMeetingNotification({ businessName: String(meeting.businessName), reason: String(meeting.reason || ''), startsAt, mode: meeting.mode === 'presencial' ? 'presencial' : 'online', meetLink: String(meeting.meetLink || ''), address: String(meeting.address || ''), contactName: String(meeting.contactName || ''), event });
            await insertCentral('notifications', { isDemo, businessId: meeting.businessId, agentKey: 'ana-clara', status: 'nova', payload: { ...n, meetingId: meeting.id } });
          }
          break;
        }
        case 'reuniao-resultado': {
          const meeting = await getCentral('meetings', num(body.meetingId), isDemo);
          if (!meeting) return res.status(404).json({ error: 'Reunião não encontrada.' });
          await updateCentral('meetings', meeting.id, isDemo, { status: 'realizada', payload: { result: str(body.result, 1000) } });
          await handoff(isDemo, 'ana-clara', 'monique', meeting.businessId, String(meeting.businessName), 'Retomar após a reunião', str(body.result, 1000) || 'Resultado registrado; Monique retoma o fechamento.', 'atendimento');
          break;
        }
        case 'previa-aprovacao': {
          const minisiteId = num(body.minisiteId);
          const approved = body.approved === true;
          await logCentralEvent({ isDemo, businessId, agentKey: 'jocelia', stage: approved ? 'aprovacao' : 'producao',
            action: approved ? 'Versão aprovada registrada' : 'Prévia privada gerada',
            result: approved
              ? `${businessName}: versão aprovada ${str(body.version, 120) || '(minisite #' + minisiteId + ')'} registrada. Luiz avisado pelo fluxo interno.`
              : `${businessName}: prévia privada /demo/${str(body.slug, 120)} pronta para aprovação.`,
            metadata: { minisiteId, approvedVersion: approved ? str(body.version, 120) || `minisite-${minisiteId}` : null } });
          if (approved) {
            const contract = state.contracts.find((c) => c.businessId === businessId && c.status !== 'cancelado');
            if (contract && !contract.minisiteId && minisiteId) await updateCentral('contracts', contract.id, isDemo, { payload: { minisiteId } });
            await setAgent(isDemo, 'jocelia', { lastResult: `Versão aprovada: ${businessName}`, nextStep: 'Luiz publica quando o pagamento confirmar' }, 'concluido');
            await setAgent(isDemo, 'luis', { currentTask: `Publicar ${businessName} quando liberar`, businessName, nextStep: 'Conferir aceite + versão aprovada + pagamento' }, 'aguardando_pagamento');
          } else {
            await setAgent(isDemo, 'jocelia', { currentTask: `Prévia de ${businessName}`, businessName, nextStep: 'Aguardando aprovação do cliente' }, 'aguardando_resposta');
          }
          break;
        }
        case 'preparar-cobranca': {
          const contract = await getCentral('contracts', num(body.contractId), isDemo);
          if (!contract) return res.status(404).json({ error: 'Contrato não encontrado.' });
          const open = state.orders.find((o) => num(o.contractId) === contract.id && o.status === 'pendente');
          if (open) {
            const existingCheckout = isDemo ? { checkoutUrl: undefined, message: '' } : await createOrderCheckout(isDemo, open);
            return res.json({ ok: true, message: `Já existe cobrança pendente válida (pedido #${open.id}); reaproveitada sem duplicar. ${existingCheckout.message}`, checkoutUrl: existingCheckout.checkoutUrl });
          }
          const order = await insertCentral('orders', { isDemo, businessId: contract.businessId, agentKey: 'priscila', status: 'pendente', payload: {
            businessName: contract.businessName, contractId: contract.id, kind: 'renovacao',
            amountCents: num(contract.amountCents), transactionRef: null, method: '', paidAt: null,
            contactPhone: String(contract.contact || ''),
            pendingReason: 'Cobrança de renovação preparada; aguardando pagamento no checkout InfinitePay.',
          } });
          await logCentralEvent({ isDemo, businessId: contract.businessId, agentKey: 'priscila', fromAgent: 'alice', toAgent: 'priscila', stage: 'renovacao', action: 'Cobrança de renovação preparada', result: `${contract.businessName}: pedido #${order.id} de ${formatBRL(num(contract.amountCents))} (${contract.planLabel} ${contract.periodicity}). Sem lembrete externo ao dono.` });
          await setAgent(isDemo, 'priscila', { currentTask: `Renovação ${contract.businessName}`, businessName: String(contract.businessName), nextStep: 'Checkout InfinitePay gerado; aguardando pagamento' }, 'aguardando_pagamento');
          const renewalCheckout = isDemo ? { ok: false, checkoutUrl: undefined, message: 'Demonstração: nenhum checkout real é gerado.' } : await createOrderCheckout(isDemo, order);
          return res.json({ ok: true, message: `Cobrança de renovação preparada (pedido #${order.id}) e encaminhada para Priscila. ${renewalCheckout.message}`, checkoutUrl: renewalCheckout.checkoutUrl });
        }
        case 'gerar-checkout': {
          const order = await getCentral('orders', num(body.orderId), isDemo);
          if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
          if (order.status === 'confirmado') return res.json({ ok: true, message: 'Pedido já confirmado; nenhum novo checkout é gerado.' });
          if (isDemo) return res.json({ ok: true, message: 'Demonstração: nenhum checkout real é gerado.' });
          const checkout = await createOrderCheckout(isDemo, order);
          return res.json({ ok: checkout.ok, message: checkout.message, checkoutUrl: checkout.checkoutUrl });
        }
        case 'verificar-pagamento': {
          const order = await getCentral('orders', num(body.orderId), isDemo);
          if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
          if (order.status === 'confirmado') return res.json({ ok: true, message: 'Pedido já confirmado; nada foi duplicado.' });
          if (!order.orderNsu) return res.status(409).json({ error: 'Pedido ainda sem checkout InfinitePay. Gere o link primeiro.' });
          const check = await checkOrderPayment(order, {
            transactionNsu: str(body.transactionNsu, 160) || String(order.transactionNsu || '') || undefined,
            slug: str(body.slug, 160) || String(order.invoiceSlug || '') || undefined,
          });
          const amount = validateInfinitepayAmount(num(order.amountCents), check);
          if (!amount.valid) {
            if (check.paid) {
              const divergent = await confirmOrderPayment({
                isDemo, order, amountCents: check.paidAmount ?? check.amount ?? 0,
                transactionRef: str(body.transactionNsu, 160) || String(order.orderNsu),
                method: check.captureMethod || 'InfinitePay', deps, actorId: req.profile?.id ?? null,
              });
              return res.status(422).json({ error: divergent.message });
            }
            return res.json({ ok: true, message: `Consulta oficial: ${amount.reason}` });
          }
          const confirmed = await confirmOrderPayment({
            isDemo, order, amountCents: num(order.amountCents),
            transactionRef: str(body.transactionNsu, 160) || String(order.transactionNsu || order.orderNsu),
            method: check.captureMethod ? `InfinitePay ${check.captureMethod}` : 'InfinitePay',
            deps, actorId: req.profile?.id ?? null,
          });
          return res.json({ ok: confirmed.ok, message: confirmed.message });
        }
        case 'confirmar-pagamento': {
          const order = await getCentral('orders', num(body.orderId), isDemo);
          if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
          const confirmed = await confirmOrderPayment({
            isDemo, order, amountCents: num(body.amountCents),
            transactionRef: str(body.transactionRef, 200),
            method: str(body.method, 60) || 'registro oficial',
            paidAt: str(body.paidAt, 60) || undefined,
            deps, actorId: req.profile?.id ?? null,
          });
          if (!confirmed.ok) return res.status(422).json({ error: confirmed.message });
          return res.json({ ok: true, message: confirmed.message });
        }
        case 'publicar': {
          if (!businessId) return res.status(400).json({ error: 'Informe a empresa.' });
          const message = await attemptPublish(isDemo, businessId, businessName, deps, req.profile?.id ?? null);
          const blocked = /aguardando|Falta|precisa/.test(message) && !message.startsWith('Página');
          return res.status(blocked ? 409 : 200).json({ ok: !blocked, message, ...(blocked ? { error: message } : {}) });
        }
        case 'whatsapp-conversa': {
          const conversation = await getCentral('conversations', num(body.conversationId), isDemo);
          if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });
          const pause = body.pause === true;
          await updateCentral('conversations', conversation.id, isDemo, {
            status: pause ? 'pausada' : 'ativa',
            payload: { paused: pause, optedOut: body.clearOptOut === true ? false : conversation.optedOut === true },
          });
          await logCentralEvent({
            isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento',
            action: pause ? 'IA pausada — Gabriel assumiu a conversa' : 'IA retomou a conversa',
            result: `${conversation.businessName || conversation.phone}: ${pause ? 'respostas automáticas pausadas imediatamente; mensagens novas ficam registradas sem resposta da IA.' : 'IA volta a responder dentro da janela de 24h.'}`,
          });
          return res.json({ ok: true, message: pause ? 'IA pausada nesta conversa. Você assumiu o atendimento.' : 'IA retomou esta conversa.' });
        }
        case 'cancelar-contrato': {
          const contract = await getCentral('contracts', num(body.contractId), isDemo);
          if (!contract) return res.status(404).json({ error: 'Contrato não encontrado.' });
          await updateCentral('contracts', contract.id, isDemo, { status: 'cancelado', payload: { cancelledAt: new Date().toISOString() } });
          await logCentralEvent({ isDemo, businessId: contract.businessId, agentKey: 'alice', stage: 'encerrado', action: 'Contrato cancelado', result: `${contract.businessName}: plano ${contract.planLabel} ${contract.periodicity} cancelado; histórico preservado.` });
          break;
        }
        case 'marcar-notificacoes-lidas': {
          for (const n of state.notifications.filter((x) => x.status === 'nova')) {
            await updateCentral('notifications', n.id, isDemo, { status: 'lida' });
          }
          break;
        }

        // ---- Agente Comercial IA (Sprint 2) ----
        case 'sales-autonomia': {
          const mode = normalizeAutonomyMode(body.mode);
          const scopeKind = str(body.scope, 20) || 'global';
          if (scopeKind === 'lead') {
            const conversation = await getCentral('conversations', num(body.conversationId), isDemo);
            if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });
            await updateCentral('conversations', conversation.id, isDemo, {
              payload: { autonomyMode: mode, autonomyDecidedAt: new Date().toISOString() },
            });
            await logCentralEvent({
              isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento',
              action: 'Autonomia definida para o lead',
              result: `${conversation.businessName || conversation.phone}: modo ${mode ? AUTONOMY_LABELS[mode] : 'padrão (global ou fluxo)'} definido no painel.`,
            });
            return res.json({ ok: true, message: 'Modo de autonomia do lead salvo.' });
          }
          if (!settings.id) return res.status(404).json({ error: 'Configurações não encontradas.' });
          const current = normalizeSalesAutonomy(settings.salesAutonomy);
          const next = scopeKind === 'etapa'
            ? { ...current, perStage: { ...current.perStage, [str(body.stage, 40)]: mode || undefined } }
            : { ...current, globalMode: mode };
          if (scopeKind === 'etapa' && !mode) delete (next.perStage as Record<string, unknown>)[str(body.stage, 40)];
          next.decidedAt = new Date().toISOString();
          next.decidedBy = 'painel';
          await updateCentral('settings', settings.id, isDemo, { payload: { salesAutonomy: next } });
          await logCentralEvent({
            isDemo, agentKey: 'monique', stage: 'atendimento',
            action: 'Autonomia do Agente Comercial definida',
            result: scopeKind === 'etapa'
              ? `Etapa ${str(body.stage, 40)}: modo ${mode ? AUTONOMY_LABELS[mode] : 'padrão'}.`
              : `Modo global: ${mode ? AUTONOMY_LABELS[mode] : 'padrão (copiloto em fluxos novos, autônomo no atendimento já provado)'}.`,
          });
          return res.json({ ok: true, message: 'Autonomia salva e registrada.' });
        }
        case 'sales-aprovar':
        case 'sales-editar':
        case 'sales-enviar': {
          const conversation = await getCentral('conversations', num(body.conversationId), isDemo);
          if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });
          const draft = (conversation.pendingDraft || null) as Record<string, unknown> | null;
          const reviewAction = action === 'sales-aprovar' ? 'aprovar' : action === 'sales-editar' ? 'editar' : 'enviar';
          const transition = draftTransition(draft?.status as never, reviewAction as never);
          if (!transition.ok) return res.status(409).json({ error: transition.reason });
          const text = reviewAction === 'editar' ? str(body.text, 4000) : String(draft?.text || '');
          if (!text) return res.status(400).json({ error: 'Texto da resposta vazio.' });
          if (reviewAction !== 'aprovar') {
            const minisite = state.minisites.find((m) => m.businessId === conversation.businessId);
            const openOrder = state.orders.find((o) => o.businessId === conversation.businessId && o.status === 'pendente');
            const smart = ((draft?.salesAgent as Record<string, unknown>)?.smartName as never)
              || smartBusinessName({ name: String(conversation.businessName || '') });
            const validation = validateSalesReply(text, {
              smart,
              previewUrl: minisite ? `https://linkfoco.vercel.app/demo/${minisite.slug}` : '',
              checkoutUrl: String(openOrder?.checkoutUrl || '') || undefined,
              orderAmountCents: openOrder ? num(openOrder.amountCents) : undefined,
            });
            if (!validation.ok) {
              return res.status(422).json({
                error: `Validador bloqueou o texto: ${validation.issues.map((i) => i.message).join(' ')}`,
              });
            }
          }
          if (reviewAction === 'enviar') {
            const result = await sendConversationText({
              isDemo, conversation, text, kind: String(draft?.kind || 'resposta_aprovada'),
            });
            if (!result.ok) return res.status(409).json({ error: result.message });
            if (draft?.followUpId) {
              await updateCentral('followUps', num(draft.followUpId), isDemo, {
                status: 'enviado', payload: { sentAt: new Date().toISOString() },
              }).catch(() => undefined);
            }
            await updateCentral('conversations', conversation.id, isDemo, {
              payload: { pendingDraft: null },
            });
            await logCentralEvent({
              isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento',
              action: 'Resposta aprovada e enviada pelo painel',
              result: `${conversation.businessName || conversation.phone}: resposta revisada enviada dentro da janela de 24h.`,
            });
            return res.json({ ok: true, message: 'Resposta enviada.' });
          }
          await updateCentral('conversations', conversation.id, isDemo, {
            payload: { pendingDraft: { ...draft, text, status: transition.next, reviewedAt: new Date().toISOString() } },
          });
          // Voice & Style Learning: editar a sugestão da IA registra a
          // comparação com a resposta do Gabriel como exemplo pendente
          // de aprovação, sem aplicar nada de forma automática.
          if (reviewAction === 'editar' && draft?.text && String(draft.text) !== text) {
            const comparison = compareVoiceStyle({
              aiSuggestion: String(draft.text), gabrielReply: text,
            });
            const intent = String(((draft.salesAgent || {}) as Record<string, unknown>).primaryIntent || '');
            await insertCentral('voiceExamples', {
              isDemo, businessId: conversation.businessId, agentKey: 'monique',
              status: 'pendente',
              payload: {
                aiSuggestion: String(draft.text), gabrielReply: text, intent,
                exampleStatus: 'pendente', conversationId: conversation.id,
                comparison, createdAt: new Date().toISOString(), reviewedBy: '',
              },
            }).catch(() => undefined);
            const voiceLearning = buildLearning({
              kind: 'voz_estilo', text: comparison.learningText, source: 'voz',
              businessId: conversation.businessId,
              businessName: String(conversation.businessName || ''),
              conversationId: conversation.id, intent,
              actor: { role: req.profile?.role },
            });
            await insertCentral('salesLearnings', {
              isDemo, businessId: conversation.businessId, agentKey: 'monique',
              status: voiceLearning.status, payload: { ...voiceLearning },
            }).catch(() => undefined);
          }
          await logCentralEvent({
            isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento',
            action: reviewAction === 'aprovar' ? 'Gabriel aprovou a resposta' : 'Gabriel editou a resposta',
            result: `${conversation.businessName || conversation.phone}: ${transition.reason}`,
          });
          return res.json({ ok: true, message: transition.reason });
        }
        case 'sales-regenerar': {
          const result = await regenerateConversationDraft(isDemo, num(body.conversationId));
          if (!result.ok) return res.status(409).json({ error: result.message });
          return res.json({ ok: true, message: result.message });
        }
        case 'sales-assumir':
        case 'sales-devolver':
        case 'sales-pausar-automacao':
        case 'sales-encerrar': {
          const conversation = await getCentral('conversations', num(body.conversationId), isDemo);
          if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });
          const label = String(conversation.businessName || conversation.phone);
          if (action === 'sales-assumir') {
            // Guarda a última sugestão da IA para comparar com a
            // resposta que o Gabriel enviar ao assumir (voz e estilo).
            const lastAi = [...state.messages].reverse().find((m) =>
              num(m.conversationId) === conversation.id && m.direction === 'out');
            await updateCentral('conversations', conversation.id, isDemo, {
              status: 'pausada',
              payload: {
                paused: true, humanAssumedAt: new Date().toISOString(),
                voiceCapture: {
                  aiSuggestion: String((conversation.pendingDraft as Record<string, unknown> | null)?.text || lastAi?.text || ''),
                  intent: String(((conversation.salesAgent || {}) as Record<string, unknown>).primaryIntent || ''),
                  at: new Date().toISOString(),
                },
              },
            });
            await logCentralEvent({ isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento', action: 'Gabriel assumiu o atendimento', result: `${label}: respostas automáticas suspensas neste contato.` });
            return res.json({ ok: true, message: 'Você assumiu. A IA não responde este contato.' });
          }
          if (action === 'sales-devolver') {
            await updateCentral('conversations', conversation.id, isDemo, {
              status: 'ativa', payload: { paused: false, humanAssumedAt: null },
            });
            await logCentralEvent({ isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento', action: 'Atendimento devolvido à IA', result: `${label}: IA volta a responder no modo de autonomia vigente.` });
            return res.json({ ok: true, message: 'Conversa devolvida à IA.' });
          }
          if (action === 'sales-pausar-automacao') {
            await updateCentral('conversations', conversation.id, isDemo, {
              payload: { autonomyMode: 'manual', autonomyDecidedAt: new Date().toISOString() },
            });
            await logCentralEvent({ isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'atendimento', action: 'Automação pausada para o lead', result: `${label}: modo manual até nova definição no painel.` });
            return res.json({ ok: true, message: 'Automação pausada neste contato (modo manual).' });
          }
          for (const f of (state.followUps || []).filter((x) => num(x.conversationId) === conversation.id && ['pendente', 'aguardando'].includes(String(x.status)))) {
            await updateCentral('followUps', f.id, isDemo, { status: 'cancelado', payload: { cancelReason: 'Conversa encerrada no painel.' } }).catch(() => undefined);
          }
          await updateCentral('conversations', conversation.id, isDemo, {
            status: 'encerrada', payload: { paused: true, pendingDraft: null, closedAt: new Date().toISOString() },
          });
          await logCentralEvent({ isDemo, businessId: conversation.businessId, agentKey: 'monique', stage: 'encerrado', action: 'Conversa encerrada no painel', result: `${label}: conversa encerrada e follow-ups cancelados.` });
          return res.json({ ok: true, message: 'Conversa encerrada.' });
        }
        case 'sales-corrigir':
        case 'sales-aprendizado': {
          const conversation = body.conversationId
            ? await getCentral('conversations', num(body.conversationId), isDemo) : null;
          const text = str(body.text, 2000);
          if (!text) return res.status(400).json({ error: 'Escreva a correção ou o aprendizado.' });
          const kind = action === 'sales-corrigir' ? 'correcao' : 'novo_aprendizado';
          // Sprint 3: aprendizado nasce pendente de aprovação. Tema
          // comercial sensível só aprova com papel administrativo.
          const learning = buildLearning({
            kind: kind as LearningKind, text, source: 'painel',
            businessId: conversation?.businessId ?? businessId,
            businessName: String(conversation?.businessName || businessName || ''),
            conversationId: conversation?.id ?? null,
            actor: { role: req.profile?.role },
          });
          await insertCentral('salesLearnings', {
            isDemo, businessId: conversation?.businessId ?? businessId, agentKey: 'monique',
            status: learning.status,
            payload: { ...learning, field: str(body.field, 80) },
          });
          if (kind === 'correcao' && conversation) {
            const field = str(body.field, 80);
            const memory = (conversation.salesMemory || {}) as Record<string, unknown>;
            const info = { ...((memory.info || {}) as Record<string, unknown>) };
            if (field) info[field] = text;
            const payload: Record<string, unknown> = {
              salesMemory: { ...memory, info },
            };
            if (field === 'nome_empresa') {
              payload.nameCorrection = { communicationName: text, article: str(body.article, 4) || null };
              payload.businessName = text;
            }
            await updateCentral('conversations', conversation.id, isDemo, { payload });
          }
          await logCentralEvent({
            isDemo, businessId: conversation?.businessId ?? businessId, agentKey: 'monique',
            stage: 'atendimento',
            action: kind === 'correcao' ? 'Informação corrigida no painel' : 'Aprendizado adicionado',
            result: text.slice(0, 300),
          });
          return res.json({ ok: true, message: kind === 'correcao' ? 'Correção registrada e aplicada à memória do lead.' : 'Aprendizado registrado.' });
        }
        case 'edicao-criar': {
          const business = state.businesses.find((b) => b.id === businessId);
          const contract = state.contracts.find((c) => c.businessId === businessId && c.status !== 'cancelado');
          const minisite = state.minisites.find((m) => m.businessId === businessId);
          const description = str(body.description, 2000);
          if (!description) return res.status(400).json({ error: 'Descreva a solicitação de edição.' });
          const items = Array.isArray(body.items)
            ? (body.items as Array<Record<string, unknown>>).map((i) => ({
                description: str(i.description, 300),
                existingElement: i.existingElement !== false,
                kind: str(i.kind, 30) as never,
              })).filter((i) => i.description)
            : description.split('\n').map((d) => d.trim()).filter(Boolean)
              .map((d) => ({ description: d, existingElement: true }));
          const monthKey = editMonthKey();
          const usedThisMonth = (state.editRequests || []).filter((e) =>
            e.businessId === businessId && e.monthKey === monthKey
            && e.included === true && e.classification === 'simples'
            && e.status !== 'cancelada').length;
          const record = buildEditRequest({
            businessId,
            businessName: business?.name || businessName,
            clientName: str(body.clientName, 200),
            siteSlug: String(minisite?.slug || ''),
            siteUrl: minisite ? `https://linkfoco.vercel.app/site/${minisite.slug}` : '',
            planId: body.planId || contract?.planId,
            description, items,
            estimatedMinutes: num(body.estimatedMinutes),
            usedThisMonth,
            isQuestion: body.isQuestion === true,
            source: 'painel',
            conversationId: body.conversationId ? num(body.conversationId) : null,
          });
          const saved = await insertCentral('editRequests', {
            isDemo, businessId, agentKey: 'monique', status: record.status,
            payload: { ...record, assignee: str(body.assignee, 120) },
          });
          await logCentralEvent({
            isDemo, businessId, agentKey: 'monique', stage: 'pos_venda',
            action: 'Solicitação de edição registrada',
            result: `${record.businessName}: ${record.classification}, ${record.itemCount} item(ns), ${record.amountLabel}, status ${record.status}.`,
            metadata: { editRequestId: saved.id },
          });
          return res.json({ ok: true, message: `Solicitação #${saved.id} registrada: ${record.note}` });
        }
        case 'edicao-atualizar': {
          const edit = await getCentral('editRequests', num(body.editRequestId), isDemo);
          if (!edit) return res.status(404).json({ error: 'Solicitação de edição não encontrada.' });
          const nextStatus = (str(body.status, 40) || String(edit.status)) as EditRequestStatus;
          const transition = canTransitionEditRequest(edit.status as EditRequestStatus, nextStatus);
          if (!transition.ok) return res.status(409).json({ error: transition.reason });
          await updateCentral('editRequests', edit.id, isDemo, {
            status: nextStatus,
            payload: {
              assignee: body.assignee !== undefined ? str(body.assignee, 120) : edit.assignee,
              actualMinutes: body.actualMinutes !== undefined ? num(body.actualMinutes) : edit.actualMinutes,
              estimatedMinutes: body.estimatedMinutes !== undefined ? num(body.estimatedMinutes) : edit.estimatedMinutes,
              amountCents: body.amountCents !== undefined ? num(body.amountCents) : edit.amountCents,
              approval: body.approval !== undefined ? str(body.approval, 20) : edit.approval,
              completedAt: nextStatus === 'concluida' ? new Date().toISOString() : edit.completedAt,
            },
          });
          await logCentralEvent({
            isDemo, businessId: edit.businessId, agentKey: 'monique', stage: 'pos_venda',
            action: 'Solicitação de edição atualizada',
            result: `${edit.businessName}: status ${nextStatus}${body.actualMinutes !== undefined ? `, tempo realizado ${num(body.actualMinutes)} min` : ''}.`,
            metadata: { editRequestId: edit.id },
          });
          return res.json({ ok: true, message: transition.reason });
        }
        case 'followup-config': {
          if (!settings.id) return res.status(404).json({ error: 'Configurações não encontradas.' });
          const config = normalizeFollowUpConfig(body.config || body);
          await updateCentral('settings', settings.id, isDemo, { payload: { followUp: config } });
          await logCentralEvent({
            isDemo, agentKey: 'monique', stage: 'follow_up',
            action: 'Follow-up configurado',
            result: `Intervalos ${config.intervalHours.join('/')}h, até ${config.maxAttempts} tentativas, envio das ${config.sendStartHour}h às ${config.sendEndHour}h (Brasília), etapas ${config.eligibleStages.join(', ')}.`,
          });
          return res.json({ ok: true, message: 'Configuração de follow-up salva.' });
        }
        case 'followup-processar': {
          const run = await processDueFollowUps(isDemo);
          return res.json({
            ok: true,
            message: run.processed
              ? `${run.processed} follow-up(s) vencido(s): ${run.sent} enviado(s), ${run.held} segurado(s) por trava ou aprovação.`
              : 'Nenhum follow-up vencido agora.',
          });
        }
        case 'followup-cancelar': {
          const followUp = await getCentral('followUps', num(body.followUpId), isDemo);
          if (!followUp) return res.status(404).json({ error: 'Follow-up não encontrado.' });
          await updateCentral('followUps', followUp.id, isDemo, {
            status: 'cancelado', payload: { cancelReason: 'Cancelado no painel.' },
          });
          return res.json({ ok: true, message: 'Follow-up cancelado.' });
        }
        // ---- Agente Comercial IA (Sprint 3): conhecimento, aprendizado,
        // voz e estilo e simulador. Nada aqui envia mensagem real.
        case 'kb-criar': {
          const title = str(body.title, 200);
          const entryBody = str(body.body, 6000);
          if (!title || !entryBody) return res.status(400).json({ error: 'Informe título e conteúdo da entrada.' });
          const built = buildKnowledgeEntry({
            kind: (str(body.kind, 30) || 'texto') as KnowledgeKind,
            title, body: entryBody, topic: str(body.topic, 80),
            tags: Array.isArray(body.tags) ? body.tags.map((t) => str(t, 60))
              : str(body.tags, 500).split(',').map((t) => t.trim()).filter(Boolean),
            businessId: body.businessId ? num(body.businessId) : null,
            origin: 'painel', actor: { role: req.profile?.role },
          });
          const saved = await insertCentral('salesKnowledge', {
            isDemo, businessId: built.entry.businessId, agentKey: 'monique',
            status: built.entry.status,
            payload: { ...built.entry, entryStatus: built.entry.status },
          });
          await logCentralEvent({
            isDemo, businessId: built.entry.businessId, agentKey: 'monique', stage: 'atendimento',
            action: 'Entrada da base de conhecimento criada',
            result: `${built.entry.title} (${built.entry.tier}, ${built.entry.status}). ${built.warnings.join(' ')}`,
            metadata: { knowledgeId: saved.id },
          });
          return res.json({
            ok: true,
            message: built.entry.status === 'ativo'
              ? 'Entrada ativa na base de conhecimento.'
              : `Entrada registrada aguardando aprovação administrativa. ${built.warnings.join(' ')}`,
          });
        }
        case 'kb-editar': {
          const entryId = str(body.entryId, 80);
          const stored = num(entryId)
            ? await getCentral('salesKnowledge', num(entryId), isDemo) : null;
          const patch = {
            title: body.title !== undefined ? str(body.title, 200) : undefined,
            body: body.body !== undefined ? str(body.body, 6000) : undefined,
            topic: body.topic !== undefined ? str(body.topic, 80) : undefined,
            tags: body.tags !== undefined
              ? (Array.isArray(body.tags) ? body.tags.map((t) => str(t, 60))
                : str(body.tags, 500).split(',').map((t) => t.trim()).filter(Boolean))
              : undefined,
          };
          if (!stored) {
            // Entrada semente do sistema: editar cria a entrada do
            // painel no mesmo tópico, que passa a disputar o conflito
            // pela prioridade de fontes sem apagar a semente.
            const builtinEntry = (state.salesKnowledge as KnowledgeEntry[])
              .find((e) => String(e.id) === entryId);
            if (!builtinEntry) return res.status(404).json({ error: 'Entrada não encontrada.' });
            const built = buildKnowledgeEntry({
              kind: builtinEntry.kind,
              title: patch.title ?? builtinEntry.title,
              body: patch.body ?? builtinEntry.body,
              topic: patch.topic ?? builtinEntry.topic,
              tags: patch.tags ?? builtinEntry.tags,
              businessId: builtinEntry.businessId,
              origin: 'painel', actor: { role: req.profile?.role },
            });
            await insertCentral('salesKnowledge', {
              isDemo, businessId: built.entry.businessId, agentKey: 'monique',
              status: built.entry.status,
              payload: { ...built.entry, entryStatus: built.entry.status, overridesBuiltin: entryId },
            });
            return res.json({
              ok: true,
              message: built.entry.status === 'ativo'
                ? 'Entrada do painel criada e ativa no lugar da semente neste tópico.'
                : `Entrada do painel registrada aguardando aprovação administrativa. ${built.warnings.join(' ')}`,
            });
          }
          const current = {
            ...(stored as Record<string, unknown>),
            id: String(stored.id),
            status: String(stored.entryStatus || stored.status || 'ativo'),
          } as unknown as KnowledgeEntry;
          const edited = editKnowledgeEntry(current, patch, { role: req.profile?.role });
          await updateCentral('salesKnowledge', stored.id, isDemo, {
            status: edited.entry.status,
            payload: { ...edited.entry, entryStatus: edited.entry.status },
          });
          await logCentralEvent({
            isDemo, businessId: stored.businessId, agentKey: 'monique', stage: 'atendimento',
            action: 'Entrada da base de conhecimento editada',
            result: `${edited.entry.title}: nova versão ${edited.entry.version}, status ${edited.entry.status}. ${edited.warnings.join(' ')}`,
            metadata: { knowledgeId: stored.id },
          });
          return res.json({
            ok: true,
            message: `Entrada atualizada para a versão ${edited.entry.version} (${edited.entry.status}). ${edited.warnings.join(' ')}`,
          });
        }
        case 'kb-acao': {
          const stored = await getCentral('salesKnowledge', num(body.entryId), isDemo);
          if (!stored) return res.status(404).json({ error: 'Entrada do painel não encontrada. Entrada semente se edita criando a versão do painel.' });
          const current = {
            ...(stored as Record<string, unknown>),
            id: String(stored.id),
            status: String(stored.entryStatus || stored.status || 'ativo'),
          } as unknown as KnowledgeEntry;
          const result = applyKnowledgeAction(
            current, str(body.knowledgeAction, 30) as never,
            { role: req.profile?.role },
            { version: body.version ? num(body.version) : undefined },
          );
          if (!result.ok) return res.status(403).json({ error: result.reason });
          await updateCentral('salesKnowledge', stored.id, isDemo, {
            status: result.entry.status,
            payload: { ...result.entry, entryStatus: result.entry.status },
          });
          await logCentralEvent({
            isDemo, businessId: stored.businessId, agentKey: 'monique', stage: 'atendimento',
            action: 'Base de conhecimento atualizada',
            result: `${result.entry.title}: ${result.reason}`,
            metadata: { knowledgeId: stored.id },
          });
          return res.json({ ok: true, message: result.reason });
        }
        case 'kb-buscar': {
          const hits = searchKnowledge(str(body.query, 500),
            state.salesKnowledge as KnowledgeEntry[], {
              businessId: body.businessId ? num(body.businessId) : null,
              limit: 10,
            });
          return res.json({
            ok: true,
            message: hits.length
              ? `${hits.filter((h) => h.authoritative).length} fonte(s) autoritativa(s) encontrada(s).`
              : 'Nenhuma fonte encontrada para essa busca. Adicione tags ou uma entrada nova.',
            knowledgeHits: hits.map((hit) => ({
              id: hit.entry.id, title: hit.entry.title, tier: hit.entry.tier,
              score: hit.score, authoritative: hit.authoritative,
              supersededBy: hit.supersededBy || null, sourceLabel: hit.sourceLabel,
            })),
          });
        }
        case 'aprendizado-criar': {
          const text = str(body.text, 4000);
          if (!text) return res.status(400).json({ error: 'Escreva o aprendizado.' });
          const conversation = body.conversationId
            ? await getCentral('conversations', num(body.conversationId), isDemo) : null;
          const learning = buildLearning({
            kind: (str(body.kind, 40) || 'novo_aprendizado') as LearningKind,
            text, source: 'painel',
            businessId: conversation?.businessId ?? businessId,
            businessName: String(conversation?.businessName || businessName || ''),
            conversationId: conversation?.id ?? null,
            intent: str(body.intent, 60),
            actor: { role: req.profile?.role },
          });
          await insertCentral('salesLearnings', {
            isDemo, businessId: learning.businessId, agentKey: 'monique',
            status: learning.status, payload: { ...learning },
          });
          return res.json({
            ok: true,
            message: learning.requiresAdminApproval
              ? `Aprendizado registrado pendente: tema sensível (${learning.sensitiveTopics.join(', ')}) só aprova com papel administrativo.`
              : 'Aprendizado registrado pendente de aprovação.',
          });
        }
        case 'aprendizado-acao': {
          const stored = await getCentral('salesLearnings', num(body.learningId), isDemo);
          if (!stored) return res.status(404).json({ error: 'Aprendizado não encontrado.' });
          const current = {
            ...(stored as Record<string, unknown>),
            id: String(stored.id),
            // Registro antigo do Sprint 2 não tinha ciclo de aprovação.
            kind: String(stored.kind) === 'aprendizado' ? 'novo_aprendizado' : stored.kind,
            status: ['pendente', 'aprovado', 'rejeitado', 'arquivado'].includes(String(stored.status))
              ? stored.status : 'pendente',
            sensitiveCommercial: Boolean(stored.sensitiveCommercial),
            sensitiveTopics: Array.isArray(stored.sensitiveTopics) ? stored.sensitiveTopics : [],
            requiresAdminApproval: Boolean(stored.requiresAdminApproval),
            version: num(stored.version) || 1,
            versions: Array.isArray(stored.versions) && stored.versions.length
              ? stored.versions
              : [{ version: 1, text: String(stored.text || ''), editedBy: 'painel', editedAt: String(stored.createdAt || '') }],
          } as unknown as SalesLearning;
          const result = applyLearningAction(
            current, str(body.learningAction, 30) as never,
            { role: req.profile?.role },
            {
              text: body.text !== undefined ? str(body.text, 4000) : undefined,
              version: body.version ? num(body.version) : undefined,
            },
          );
          if (!result.ok) return res.status(403).json({ error: result.reason });
          await updateCentral('salesLearnings', stored.id, isDemo, {
            status: result.learning.status, payload: { ...result.learning },
          });
          await logCentralEvent({
            isDemo, businessId: stored.businessId, agentKey: 'monique', stage: 'atendimento',
            action: 'Aprendizado do Agente Comercial atualizado',
            result: `${result.learning.kind}: ${result.reason}`,
            metadata: { learningId: stored.id },
          });
          return res.json({ ok: true, message: result.reason });
        }
        case 'voz-registrar': {
          const conversation = body.conversationId
            ? await getCentral('conversations', num(body.conversationId), isDemo) : null;
          const capture = (conversation?.voiceCapture || {}) as Record<string, unknown>;
          const aiSuggestion = str(body.aiSuggestion, 4000) || String(capture.aiSuggestion || '');
          const gabrielReply = str(body.gabrielReply, 4000);
          if (!aiSuggestion || !gabrielReply) {
            return res.status(400).json({ error: 'Informe a sugestão da IA e a resposta enviada pelo Gabriel.' });
          }
          const comparison = compareVoiceStyle({ aiSuggestion, gabrielReply });
          const intent = str(body.intent, 60) || String(capture.intent || '');
          const example = await insertCentral('voiceExamples', {
            isDemo, businessId: conversation?.businessId ?? businessId, agentKey: 'monique',
            status: 'pendente',
            payload: {
              aiSuggestion, gabrielReply, intent, exampleStatus: 'pendente',
              conversationId: conversation?.id ?? null, comparison,
              createdAt: new Date().toISOString(), reviewedBy: '',
            },
          });
          const voiceLearning = buildLearning({
            kind: 'voz_estilo', text: comparison.learningText, source: 'voz',
            businessId: conversation?.businessId ?? businessId,
            businessName: String(conversation?.businessName || businessName || ''),
            conversationId: conversation?.id ?? null, intent,
            actor: { role: req.profile?.role },
          });
          await insertCentral('salesLearnings', {
            isDemo, businessId: voiceLearning.businessId, agentKey: 'monique',
            status: voiceLearning.status, payload: { ...voiceLearning },
          }).catch(() => undefined);
          await logCentralEvent({
            isDemo, businessId: conversation?.businessId ?? businessId, agentKey: 'monique',
            stage: 'atendimento', action: 'Exemplo de voz registrado',
            result: `Similaridade ${Math.round(comparison.similarity * 100)}%. ${comparison.structureNotes.join(' ')} Exemplo pendente de aprovação.`,
            metadata: { voiceExampleId: example.id },
          });
          return res.json({
            ok: true,
            message: 'Exemplo de voz registrado pendente de aprovação. Aprovado, ele vira referência das próximas respostas.',
            voiceComparison: comparison,
          });
        }
        case 'voz-acao': {
          const stored = await getCentral('voiceExamples', num(body.exampleId), isDemo);
          if (!stored) return res.status(404).json({ error: 'Exemplo de voz não encontrado.' });
          const nextStatus = str(body.voiceAction, 20) === 'aprovar' ? 'aprovado'
            : str(body.voiceAction, 20) === 'arquivar' ? 'arquivado' : 'pendente';
          await updateCentral('voiceExamples', stored.id, isDemo, {
            status: nextStatus,
            payload: { exampleStatus: nextStatus, reviewedBy: req.profile?.role || 'painel' },
          });
          return res.json({
            ok: true,
            message: nextStatus === 'aprovado'
              ? 'Exemplo de voz aprovado: alimenta as próximas respostas como referência.'
              : `Exemplo de voz ${nextStatus}.`,
          });
        }
        case 'simulador-executar': {
          const message = str(body.message, 2000);
          if (!message) return res.status(400).json({ error: 'Escreva a mensagem do cliente no simulador.' });
          const business = businessId
            ? state.businesses.find((b) => b.id === businessId) || null : null;
          const minisite = business
            ? state.minisites.find((m) => m.businessId === business.id) || null : null;
          const contract = business
            ? state.contracts.find((c) => c.businessId === business.id && c.status !== 'cancelado') || null : null;
          const conversation = business
            ? state.conversations.find((c) => c.businessId === business.id) || null : null;
          const context = loadSimulatorContext({
            business: business as Record<string, unknown> | null,
            minisite: minisite as Record<string, unknown> | null,
            contract: contract as Record<string, unknown> | null,
            conversation: conversation as Record<string, unknown> | null,
            messages: state.messages as Array<Record<string, unknown>>,
            testData: (body.testData || null) as Record<string, unknown> | null,
          });
          const simulation = simulateSalesConversation({
            context, message,
            knowledge: state.salesKnowledge as KnowledgeEntry[],
            learnings: (state.salesLearnings as Array<Record<string, unknown>>)
              .map((l) => ({ ...l, id: String(l.id) })) as unknown as SalesLearning[],
            voiceExamples: (state.voiceExamples as Array<Record<string, unknown>>)
              .map((v) => ({
                ...v, id: String(v.id),
                status: String(v.exampleStatus || v.status || 'pendente'),
              })) as unknown as VoiceExample[],
          });
          await insertCentral('salesSimulations', {
            isDemo, businessId: context.businessId, agentKey: 'monique',
            status: 'simulado',
            payload: {
              businessName: context.businessName, message,
              reply: simulation.reply, intent: simulation.intent,
              stage: simulation.stage, plan: simulation.plan,
              scriptId: simulation.scriptId, sources: simulation.sources,
              nextAction: simulation.nextAction, sent: false,
              validations: simulation.validations,
              score: simulation.score.score,
              createdAt: new Date().toISOString(),
            },
          }).catch(() => undefined);
          await logCentralEvent({
            isDemo, businessId: context.businessId, agentKey: 'monique', stage: 'atendimento',
            action: 'Simulação comercial executada',
            result: `${context.businessName}: intenção ${simulation.intent}, etapa ${simulation.stageLabel}, plano ${simulation.planLabel}. Nenhum envio real.`,
          }).catch(() => undefined);
          return res.json({
            ok: true,
            message: 'Simulação pronta. Nenhum envio real foi feito.',
            simulation: {
              reply: simulation.reply, intent: simulation.intent,
              intents: simulation.intents, stage: simulation.stage,
              stageLabel: simulation.stageLabel, plan: simulation.plan,
              planLabel: simulation.planLabel, scriptId: simulation.scriptId,
              sources: simulation.sources, nextAction: simulation.nextAction,
              validations: simulation.validations, score: simulation.score,
              planOfAction: simulation.planOfAction, sent: false,
              businessName: context.businessName,
              smartName: context.smartName,
              facts: context.facts,
              knowledgeHits: simulation.knowledgeHits.map((hit) => ({
                title: hit.entry.title, tier: hit.entry.tier,
                authoritative: hit.authoritative, sourceLabel: hit.sourceLabel,
              })),
            },
          });
        }
        case 'simulador-correcao': {
          const correction = str(body.correction, 4000);
          if (!correction) return res.status(400).json({ error: 'Escreva a correção da simulação.' });
          const learning = simulatorCorrectionToLearning({
            correction,
            simulation: {
              intent: str(body.intent, 60), scriptId: str(body.scriptId, 60),
              context: { businessId, businessName },
            } as never,
            actor: { role: req.profile?.role },
          });
          await insertCentral('salesLearnings', {
            isDemo, businessId: learning.businessId, agentKey: 'monique',
            status: learning.status, payload: { ...learning },
          });
          return res.json({
            ok: true,
            message: learning.requiresAdminApproval
              ? `Correção registrada pendente: tema sensível (${learning.sensitiveTopics.join(', ')}) só aprova com papel administrativo.`
              : 'Correção enviada ao aprendizado, pendente de aprovação.',
          });
        }
        default:
          return res.status(400).json({ error: 'Ação desconhecida.' });
      }
      const fresh = await getCentralState(isDemo);
      res.json({ ok: true, ...fresh, integrations: centralIntegrations(fresh.messages), isDemo, renewalLeadDays });
    } catch (error) {
      res.status(500).json({ error: deps.safeServerError(error, 'Erro na Central de Operações.') });
    }
  });

  // Agendador (Vercel Cron → backend): processa pendentes/repasses/vencimentos
  // com tudo fechado. Autenticado por segredo só no servidor
  // (CENTRAL_CRON_SECRET nos Secrets do AI Studio e nas envs da Vercel).
  // Idempotente e com lote limitado; cada execução fica registrada.
  app.post('/api/central/cron', async (req: Req, res) => {
    const secret = process.env.CENTRAL_CRON_SECRET?.trim();
    if (!secret) return res.status(503).json({ error: 'Agendador não configurado: falta CENTRAL_CRON_SECRET no backend.' });
    const provided = String(req.headers['x-central-cron-secret'] || '');
    const a = Buffer.from(provided); const b = Buffer.from(secret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: 'Segredo do agendador inválido.' });
    }
    try {
      const results: Record<string, unknown> = {};
      for (const isDemo of [false]) {
        const state = await getCentralState(isDemo);
        const scheduler = (state.settings?.scheduler || {}) as { enabled?: boolean };
        if (scheduler.enabled === false) {
          results[String(isDemo)] = { skipped: 'Agendador desligado nas Configurações da Central.' };
          continue;
        }
        const run = await processPendingTasks({ isDemo, actorId: null, limit: 3 });
        const renewals = await checkRenewals(isDemo);
        const followUps = await processDueFollowUps(isDemo).catch(() => ({ processed: 0, sent: 0, held: 0 }));
        const summary = `${run.processed} tarefa(s) processada(s); ${renewals.due} vencimento(s) na fila; ${followUps.sent} follow-up(s) enviado(s), ${followUps.held} segurado(s).`;
        if (state.settings?.id) {
          await updateCentral('settings', state.settings.id, isDemo, { payload: {
            scheduler: { enabled: true, lastRunAt: new Date().toISOString(), lastResult: summary },
          } });
        }
        await logCentralEvent({ isDemo, agentKey: 'alice', action: 'Execução do agendador', result: summary });
        results[String(isDemo)] = { processed: run.processed, renewalsDue: renewals.due, summaries: run.summaries };
      }
      res.json({ ok: true, results });
    } catch (error) {
      res.status(500).json({ error: deps.safeServerError(error, 'Erro no agendador da Central.') });
    }
  });
}

export { deriveContractStatus };