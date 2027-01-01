import type express from 'express';
import {
  createBusinessIfNew, getCentral, getCentralState, insertCentral,
  listCentral, logCentralEvent, updateCentral, type CentralRecord,
} from './central-repositories.ts';
import {
  addPeriod, agentDefinition, buildApproach, deriveContractStatus, formatBRL,
  ownerMeetingNotification, planLabel, planPriceCents, publishReadiness,
  qualifyBusiness, shouldNotifyOwner, validatePaymentConfirmation,
  type AgentKey, type Periodicity,
} from '../lib/central-operacoes.ts';
import { normalizePlanId } from '../lib/plans.ts';
import { checkRenewals, executeTask, processPendingTasks } from './central-engine.ts';
import { normalizeAutonomy } from '../lib/central-operacoes.ts';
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

export function centralIntegrations() {
  const has = (...names: string[]) => names.some((n) => Boolean(process.env[n]?.trim()));
  return [
    { id: 'pesquisa-google', name: 'Pesquisa Google Places', status: has('GOOGLE_MAPS_API_KEY', 'VITE_GOOGLE_MAPS_API_KEY') ? 'conectada' : 'bloqueada', detail: 'Arthur pesquisa empresas na aba Buscar e qualifica na Central.', missing: has('GOOGLE_MAPS_API_KEY', 'VITE_GOOGLE_MAPS_API_KEY') ? '' : 'Chave do Google Places no backend.' },
    { id: 'gemini', name: 'Gemini (IA)', status: has('GEMINI_API_KEY') ? 'conectada' : 'bloqueada', detail: 'Criação de minisites e textos (Jocélia usa o criador atual).', missing: has('GEMINI_API_KEY') ? '' : 'GEMINI_API_KEY nos Secrets do backend.' },
    { id: 'whatsapp', name: 'WhatsApp', status: 'em_teste', detail: 'Sem WhatsApp Business Platform conectada no painel: Aurora/Monique preparam a mensagem e o envio é manual por wa.me, registrado na Central. Nenhum envio é simulado.', missing: 'WhatsApp Business Platform oficial conectada e autorizada para envio automático.' },
    { id: 'google-calendar', name: 'Google Calendar / Meet', status: has('GOOGLE_CALENDAR_ACCESS_TOKEN', 'GOOGLE_CALENDAR_ID') ? 'conectada' : 'bloqueada', detail: 'Ana Clara registra a reunião na Central com os mesmos dados; sem a integração, não cria evento nem link do Meet automaticamente.', missing: 'Conta Google Calendar conectada ao backend (OAuth) para disponibilidade, evento e Meet.' },
    { id: 'infinitepay', name: 'InfinitePay Checkout Integrado', status: has('INFINITEPAY_HANDLE') ? 'em_teste' : 'bloqueada', detail: 'A página comercial usa o handle; no painel, Priscila cria o pedido e confirma só com registro oficial (referência/valor). Sem confirmação oficial, fica pendente com o motivo.', missing: has('INFINITEPAY_HANDLE') ? 'Webhook/consulta oficial ligados ao painel para confirmação automática.' : 'INFINITEPAY_HANDLE nos Secrets do backend + webhook/consulta oficial.' },
    { id: 'publicacao', name: 'Publicação LinkFoco', status: 'conectada', detail: 'Luis publica pelo processo atual (snapshot em linkfoco.vercel.app/:slug) com aceite + versão aprovada + pagamento confirmado.', missing: '' },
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
      res.json({ ...state, integrations: centralIntegrations(), isDemo });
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
          return res.json({ ok: true, message: run.summary, taskStatus: run.status, ...fresh, integrations: centralIntegrations(), isDemo });
        }
        case 'executar-tarefa': {
          const task = await getCentral('tasks', num(body.taskId), isDemo);
          if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
          if (task.status === 'concluida') return res.json({ ok: true, message: 'Tarefa já concluída; nada foi reexecutado.' });
          await updateCentral('tasks', task.id, isDemo, { status: 'pendente' });
          const run = await executeTask({ isDemo, actorId: req.profile?.id ?? null, task: { ...task, status: 'pendente' } });
          const fresh = await getCentralState(isDemo);
          return res.json({ ok: true, message: run.summary, taskStatus: run.status, ...fresh, integrations: centralIntegrations(), isDemo });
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
            pendingReason: 'Aguardando confirmação oficial do pagamento (InfinitePay/webhook não ligados ao painel).',
          } });
          await logCentralEvent({ isDemo, businessId, agentKey: 'monique', fromAgent: 'monique', toAgent: 'alice', stage: 'aceite', action: 'Aceite registrado', result: `${business.name} aceitou ${planLabel(planId)} ${periodicity} (${formatBRL(amountCents)}). Alice registrou o contrato; Jocélia produz e Priscila cobra (pedido #${order.id}). Sem aviso ao dono (venda por mensagem).` });
          await setAgent(isDemo, 'monique', { lastResult: `Aceite: ${business.name} — ${planLabel(planId)} ${periodicity}`, nextStep: 'Jocélia produz; Priscila cobra' }, 'concluido');
          await setAgent(isDemo, 'alice', { currentTask: `Contrato ${business.name}`, businessName: business.name, nextStep: 'Aguardando primeiro pagamento', lastResult: `${planLabel(planId)} ${periodicity} · ${formatBRL(amountCents)}` }, 'aguardando_pagamento');
          await setAgent(isDemo, 'jocelia', { currentTask: `Montar página de ${business.name}`, businessName: business.name, nextStep: 'Gerar prévia privada para aprovação' }, 'executando');
          await setAgent(isDemo, 'priscila', { currentTask: `Cobrança ${business.name} (${formatBRL(amountCents)})`, businessName: business.name, nextStep: 'Confirmar com registro oficial', lastResult: `Pedido #${order.id} pendente` }, 'aguardando_pagamento');
          return res.json({ ok: true, message: `Aceite registrado. Contrato e pedido #${order.id} criados; Jocélia e Priscila acionadas.` });
        }
        case 'reuniao-criar': {
          const startsAt = str(body.startsAt, 60);
          if (!startsAt || Number.isNaN(new Date(startsAt).getTime())) return res.status(400).json({ error: 'Informe data e horário válidos.' });
          const mode = body.mode === 'presencial' ? 'presencial' : 'online';
          const conflict = state.meetings.find((m) => m.status === 'confirmada' && String(m.startsAt) === startsAt);
          if (conflict) return res.status(409).json({ error: 'Já existe reunião confirmada neste horário; confira a agenda antes de criar outra.' });
          const meeting = await insertCentral('meetings', { isDemo, businessId, agentKey: 'ana-clara', status: 'confirmada', payload: {
            businessName, reason: str(body.reason, 500), startsAt, mode,
            meetLink: str(body.meetLink, 500), address: str(body.address, 500),
            contactName: str(body.contactName, 200), requiresOwner: body.requiresOwner === true,
            calendarEventId: null, summary: str(body.summary, 1000),
            calendarNote: 'Google Calendar não conectado: evento registrado só na Central, sem Meet automático.',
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
              ? `${businessName}: versão aprovada ${str(body.version, 120) || '(minisite #' + minisiteId + ')'} registrada. Luis avisado pelo fluxo interno.`
              : `${businessName}: prévia privada /demo/${str(body.slug, 120)} pronta para aprovação.`,
            metadata: { minisiteId, approvedVersion: approved ? str(body.version, 120) || `minisite-${minisiteId}` : null } });
          if (approved) {
            const contract = state.contracts.find((c) => c.businessId === businessId && c.status !== 'cancelado');
            if (contract && !contract.minisiteId && minisiteId) await updateCentral('contracts', contract.id, isDemo, { payload: { minisiteId } });
            await setAgent(isDemo, 'jocelia', { lastResult: `Versão aprovada: ${businessName}`, nextStep: 'Luis publica quando o pagamento confirmar' }, 'concluido');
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
          if (open) return res.json({ ok: true, message: `Já existe cobrança pendente válida (pedido #${open.id}); reaproveitada sem duplicar.` });
          const order = await insertCentral('orders', { isDemo, businessId: contract.businessId, agentKey: 'priscila', status: 'pendente', payload: {
            businessName: contract.businessName, contractId: contract.id, kind: 'renovacao',
            amountCents: num(contract.amountCents), transactionRef: null, method: '', paidAt: null,
            pendingReason: 'Cobrança de renovação preparada; aguardando confirmação oficial do recebimento.',
          } });
          await logCentralEvent({ isDemo, businessId: contract.businessId, agentKey: 'priscila', fromAgent: 'alice', toAgent: 'priscila', stage: 'renovacao', action: 'Cobrança de renovação preparada', result: `${contract.businessName}: pedido #${order.id} de ${formatBRL(num(contract.amountCents))} (${contract.planLabel} ${contract.periodicity}). Sem lembrete externo ao dono.` });
          await setAgent(isDemo, 'priscila', { currentTask: `Renovação ${contract.businessName}`, businessName: String(contract.businessName), nextStep: 'Confirmar recebimento com registro oficial' }, 'aguardando_pagamento');
          return res.json({ ok: true, message: `Cobrança de renovação preparada (pedido #${order.id}) e encaminhada para Priscila.` });
        }
        case 'confirmar-pagamento': {
          const order = await getCentral('orders', num(body.orderId), isDemo);
          if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
          const existingRefs = state.orders.map((o) => String(o.transactionRef || '')).filter(Boolean);
          const check = validatePaymentConfirmation({ order: { amountCents: num(order.amountCents), status: String(order.status) }, amountCents: num(body.amountCents), transactionRef: str(body.transactionRef, 200), existingRefs });
          if (!check.ok) return res.status(422).json({ error: check.reason });
          if (check.duplicate) return res.json({ ok: true, message: check.reason });
          const paidAt = str(body.paidAt, 60) || new Date().toISOString();
          await updateCentral('orders', order.id, isDemo, { status: 'confirmado', payload: { transactionRef: str(body.transactionRef, 200), method: str(body.method, 60) || 'registro oficial', paidAt, pendingReason: '' } });
          const contract = await getCentral('contracts', num(order.contractId), isDemo);
          let contractNote = '';
          if (contract) {
            const periodicity = (contract.periodicity === 'anual' ? 'anual' : 'mensal') as Periodicity;
            const base = contract.nextDueAt && new Date(String(contract.nextDueAt)) > new Date(paidAt)
              ? new Date(String(contract.nextDueAt)) : new Date(paidAt);
            const nextDueAt = addPeriod(base, periodicity).toISOString();
            const isFirst = !contract.firstPaidAt;
            await updateCentral('contracts', contract.id, isDemo, { status: 'ativo', payload: {
              firstPaidAt: contract.firstPaidAt || paidAt, lastPaymentAt: paidAt, nextDueAt,
            } });
            contractNote = isFirst
              ? `Plano ativado; vigência até ${new Date(nextDueAt).toLocaleDateString('pt-BR')}.`
              : `Renovação registrada com histórico preservado; próximo vencimento ${new Date(nextDueAt).toLocaleDateString('pt-BR')}.`;
          }
          await logCentralEvent({ isDemo, businessId: order.businessId, agentKey: 'priscila', fromAgent: 'priscila', toAgent: 'alice', stage: 'cobranca', action: 'Pagamento confirmado', result: `${order.businessName}: ${formatBRL(num(order.amountCents))} via ${str(body.method, 60) || 'registro oficial'}, referência ${str(body.transactionRef, 200)}, em ${new Date(paidAt).toLocaleDateString('pt-BR')}. ${contractNote}` });
          await setAgent(isDemo, 'priscila', { lastResult: `Pagamento confirmado: ${order.businessName}`, nextStep: 'Alice atualizou o contrato' }, 'concluido');
          await setAgent(isDemo, 'alice', { lastResult: contractNote, nextStep: 'Acompanhar vencimento' }, 'concluido');
          if (order.kind === 'primeira_contratacao') {
            await setAgent(isDemo, 'luis', { currentTask: `Verificar publicação de ${order.businessName}`, businessName: String(order.businessName), nextStep: 'Publicar se a versão estiver aprovada' }, 'executando');
          }
          return res.json({ ok: true, message: `Pagamento confirmado. ${contractNote}` });
        }
        case 'publicar': {
          const contract = state.contracts.find((c) => c.businessId === businessId && c.status !== 'cancelado');
          const minisite = state.minisites.find((m) => m.businessId === businessId && (num(contract?.minisiteId) ? m.id === num(contract?.minisiteId) : true));
          const approved = state.events.some((e) => e.businessId === businessId && e.action === 'Versão aprovada registrada');
          const paid = state.orders.some((o) => o.businessId === businessId && o.status === 'confirmado');
          const already = state.events.some((e) => e.businessId === businessId && e.action === 'Página publicada e entregue');
          const readiness = publishReadiness({ hasAcceptance: Boolean(contract), hasApprovedVersion: approved, hasConfirmedPayment: paid, alreadyPublished: already });
          if (!minisite) return res.status(404).json({ error: 'Nenhum minisite vinculado a esta empresa. Jocélia precisa montar a página primeiro.' });
          if (already) return res.json({ ok: true, message: 'Página já publicada e entregue; nada foi duplicado.' });
          if (!readiness.ready) {
            await setAgent(isDemo, 'luis', { currentTask: `Publicação de ${businessName} aguardando`, businessName, nextStep: `Falta: ${readiness.missing.join(', ')}` }, 'bloqueado');
            return res.status(409).json({ error: `Publicação bloqueada. Falta: ${readiness.missing.join(', ')}.` });
          }
          if (!isDemo) await deps.publishMinisiteSnapshot({ minisiteId: minisite.id, actorId: req.profile!.id });
          const lookup = isDemo ? { kind: 'demonstracao' } : await deps.resolvePublicMinisiteLookup(minisite.slug, false);
          const url = `https://linkfoco.vercel.app/${minisite.slug}`;
          const business = state.businesses.find((b) => b.id === businessId);
          const digits = String(business?.whatsapp || business?.phone || '').replace(/\D/g, '');
          const deliveryText = `Olá! A página LinkFoco de vocês está no ar: ${url} — testem os botões de WhatsApp, serviços e localização e me contem o que acharam.`;
          const waLink = digits ? `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}?text=${encodeURIComponent(deliveryText)}` : '';
          await logCentralEvent({ isDemo, businessId, agentKey: 'luis', stage: 'entregue', action: 'Página publicada e entregue',
            result: `${businessName}: ${url} ${isDemo ? '(demonstração — nada publicado de verdade)' : lookup.kind === 'not_found' ? 'publicada; conferência pública ainda propagando' : 'URL conferida abrindo'}. Entrega preparada pelo canal disponível${waLink ? ' (wa.me)' : ''}; endereço registrado no CRM.`,
            metadata: { url, waLink } });
          await setAgent(isDemo, 'luis', { lastResult: `Publicado: ${url}`, nextStep: 'Entregar o link ao cliente', currentTask: '' }, 'concluido');
          return res.json({ ok: true, message: `Página publicada: ${url}`, url, waLink });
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
        default:
          return res.status(400).json({ error: 'Ação desconhecida.' });
      }
      const fresh = await getCentralState(isDemo);
      res.json({ ok: true, ...fresh, integrations: centralIntegrations(), isDemo, renewalLeadDays });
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
        const summary = `${run.processed} tarefa(s) processada(s); ${renewals.due} vencimento(s) na fila.`;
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