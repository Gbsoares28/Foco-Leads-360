// Central de Operações do LinkFoco — motor puro (sem banco, sem rede).
// Oito agentes com função/permissões próprias; repasses, contratos,
// cobranças, reuniões e notificações seguem as regras do brief do Gabriel.
// Notificação ao dono: SOMENTE reunião confirmada que exija a participação
// dele (e mudanças/cancelamentos dela). Todo o resto fica na central.
import { PLANS, normalizePlanId, type PlanId } from './plans.ts';

export type AgentKey =
  | 'arthur' | 'aurora' | 'monique' | 'ana-clara'
  | 'jocelia' | 'priscila' | 'alice' | 'luis';

export type AgentStatus =
  | 'disponivel' | 'executando' | 'aguardando_resposta'
  | 'aguardando_pagamento' | 'bloqueado' | 'concluido' | 'pausado';

export const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  disponivel: 'Disponível',
  executando: 'Executando',
  aguardando_resposta: 'Aguardando resposta',
  aguardando_pagamento: 'Aguardando pagamento',
  bloqueado: 'Bloqueado',
  concluido: 'Concluído',
  pausado: 'Pausado',
};

export interface AgentDefinition {
  key: AgentKey;
  defaultName: string;
  role: string;
  desk: string;
  color: string;
  permissions: string[];
  defaultInstructions: string;
  nextAgent: AgentKey | null;
}

export const AGENT_DEFINITIONS: AgentDefinition[] = [
  {
    key: 'arthur', defaultName: 'Arthur', role: 'Pesquisa e qualificação',
    desk: 'Estação de pesquisa', color: '#0B5FFF',
    permissions: ['buscar empresas (Pesquisa)', 'importar listas', 'qualificar leads', 'encaminhar para Aurora'],
    defaultInstructions: 'Pesquisar empresas candidatas nas fontes disponíveis ou processar listas importadas, aplicar os critérios de região, segmento e necessidade, registrar fonte/evidência/contato, verificar duplicidade e encaminhar os qualificados para Aurora.',
    nextAgent: 'aurora',
  },
  {
    key: 'aurora', defaultName: 'Aurora', role: 'Prospecção e primeiro contato',
    desk: 'Estação de prospecção', color: '#E11D48',
    permissions: ['preparar abordagem personalizada', 'registrar respostas e opt-out', 'encaminhar para Monique'],
    defaultInstructions: 'Preparar abordagem personalizada a partir da pesquisa de Arthur. Usar só canal conectado e autorizado; sem canal conectado, preparar a mensagem para envio manual (wa.me) e registrar. Respeitar pedidos de encerramento. Com resposta, encaminhar para Monique.',
    nextAgent: 'monique',
  },
  {
    key: 'monique', defaultName: 'Monique', role: 'Atendimento e fechamento',
    desk: 'Estação comercial', color: '#7C3AED',
    permissions: ['atender com a ficha comercial', 'registrar aceite', 'acionar Alice, Jocélia e Priscila', 'encaminhar reunião para Ana Clara'],
    defaultInstructions: 'Atender usando a ficha comercial do LinkFoco (planos, preços, prazos, escopo e condições editáveis). Registrar dúvidas, materiais e aceite. Venda por mensagem: Alice registra, Jocélia produz, Priscila cobra. Reunião necessária: Ana Clara agenda com resumo e motivo; retomar após o resultado.',
    nextAgent: 'alice',
  },
  {
    key: 'ana-clara', defaultName: 'Ana Clara', role: 'Agenda e reuniões',
    desk: 'Estação de agenda', color: '#0891B2',
    permissions: ['agendar/remarcar/cancelar reuniões', 'notificar o dono só de reunião que exija a participação dele'],
    defaultInstructions: 'Agendar na agenda própria da plataforma (disponibilidade configurada na Central), sem depender de Google Calendar. Reunião online: enviar o link da videochamada (ex.: Google Meet) antes do horário; presencial com endereço e contato no local. Avisar o dono apenas de reunião confirmada que exija a participação dele e de mudanças/cancelamentos.',
    nextAgent: 'monique',
  },
  {
    key: 'jocelia', defaultName: 'Jocélia', role: 'Desenvolvimento da página',
    desk: 'Estação de criação', color: '#DB2777',
    permissions: ['montar página no modelo LinkFoco', 'gerar prévia privada', 'registrar versão aprovada', 'avisar Luiz'],
    defaultInstructions: 'Montar a página a partir do modelo atual do LinkFoco com dados e materiais autorizados, gerar prévia privada, encaminhar para aprovação e registrar a versão exata aprovada. Avisar Luiz pelo fluxo interno.',
    nextAgent: 'luis',
  },
  {
    key: 'priscila', defaultName: 'Priscila', role: 'Cobrança e confirmação de pagamento',
    desk: 'Estação financeira', color: '#059669',
    permissions: ['criar/vincular cobrança por pedido', 'confirmar pagamento com registro oficial', 'encaminhar para Alice e Luiz'],
    defaultInstructions: 'Uma cobrança por pedido (primeira contratação e renovações). Só confirmar pagamento após validação oficial de pedido e valor; sem confirmação disponível, manter pendente com o motivo no painel. Aviso repetido não duplica. Após confirmar, encaminhar para Alice e, na primeira contratação, para Luiz.',
    nextAgent: 'alice',
  },
  {
    key: 'alice', defaultName: 'Alice', role: 'CRM, planos e vencimentos',
    desk: 'Estação de CRM', color: '#D97706',
    permissions: ['manter cadastro único por empresa', 'registrar contratos e vigências', 'fila de renovações', 'acionar Priscila'],
    defaultInstructions: 'Manter um cadastro por empresa com contatos, oportunidades, contratações e histórico de pagamentos. Registrar plano, periodicidade, valor, aceite, vigência e próximo vencimento. Primeiro pagamento ativa o plano; renovação preserva o histórico e atualiza a vigência, sem duplicar por referência.',
    nextAgent: 'priscila',
  },
  {
    key: 'luis', defaultName: 'Luiz', role: 'Publicação e entrega',
    desk: 'Estação de publicação', color: '#334155',
    permissions: ['publicar com aceite + versão aprovada + pagamento confirmado', 'confirmar URL e botões', 'entregar link ao cliente'],
    defaultInstructions: 'Publicar pelo processo atual do LinkFoco somente com aceite registrado, versão aprovada e pagamento confirmado, reavaliando a cada chegada em qualquer ordem, sem duplicar publicação ou entrega. Confirmar que a URL abre, testar os botões principais, registrar no CRM e entregar o link.',
    nextAgent: null,
  },
];

export function agentDefinition(key: string): AgentDefinition | undefined {
  return AGENT_DEFINITIONS.find((a) => a.key === key);
}

// ---- Planos, valores e vencimentos ----
export type Periodicity = 'mensal' | 'anual';

export function planPriceCents(planId: string, periodicity: Periodicity): number {
  const plan = PLANS.find((p) => p.id === normalizePlanId(planId))!;
  // Anual = 10 meses (regra comercial vigente da LinkFoco).
  return periodicity === 'anual' ? plan.priceCents * 10 : plan.priceCents;
}

export function planLabel(planId: string): string {
  return PLANS.find((p) => p.id === normalizePlanId(planId))!.label;
}

export function addPeriod(date: Date, periodicity: Periodicity): Date {
  const next = new Date(date);
  if (periodicity === 'anual') next.setFullYear(next.getFullYear() + 1);
  else next.setMonth(next.getMonth() + 1);
  return next;
}

export type ContractStatus =
  | 'aguardando_primeiro_pagamento' | 'ativo' | 'proximo_do_vencimento'
  | 'vencido' | 'cancelado';

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  aguardando_primeiro_pagamento: 'Aguardando primeiro pagamento',
  ativo: 'Ativo',
  proximo_do_vencimento: 'Próximo do vencimento',
  vencido: 'Vencido',
  cancelado: 'Cancelado',
};

export interface ContractLike {
  status?: string;
  nextDueAt?: string | null;
  cancelledAt?: string | null;
  firstPaidAt?: string | null;
}

export function deriveContractStatus(
  contract: ContractLike,
  now: Date,
  renewalLeadDays = 7,
): ContractStatus {
  if (contract.cancelledAt || contract.status === 'cancelado') return 'cancelado';
  if (!contract.firstPaidAt) return 'aguardando_primeiro_pagamento';
  if (!contract.nextDueAt) return 'ativo';
  const due = new Date(contract.nextDueAt).getTime();
  if (due < now.getTime()) return 'vencido';
  if (due - now.getTime() <= renewalLeadDays * 24 * 60 * 60 * 1000) return 'proximo_do_vencimento';
  return 'ativo';
}

export function isInRenewalQueue(contract: ContractLike, now: Date, renewalLeadDays = 7): boolean {
  const status = deriveContractStatus(contract, now, renewalLeadDays);
  return status === 'proximo_do_vencimento' || status === 'vencido';
}

// ---- Pagamento: confirmação e deduplicação ----
export interface OrderLike {
  id?: number;
  amountCents: number;
  status: string; // pendente | confirmado | cancelado
  transactionRef?: string | null;
}

export type PaymentConfirmationResult =
  | { ok: true; duplicate: false }
  | { ok: true; duplicate: true; reason: string }
  | { ok: false; reason: string };

export function validatePaymentConfirmation(params: {
  order: OrderLike;
  amountCents: number;
  transactionRef: string;
  existingRefs: string[];
}): PaymentConfirmationResult {
  const ref = params.transactionRef.trim();
  if (!ref) return { ok: false, reason: 'Informe a referência oficial da transação.' };
  if (params.order.status === 'confirmado') {
    return { ok: true, duplicate: true, reason: 'Pedido já confirmado; aviso repetido ignorado sem duplicar.' };
  }
  if (params.existingRefs.some((r) => r.trim() === ref)) {
    return { ok: true, duplicate: true, reason: 'Referência já registrada em outro pedido; nada foi duplicado.' };
  }
  if (params.amountCents !== params.order.amountCents) {
    return { ok: false, reason: `Valor diverge do pedido (${params.amountCents} ≠ ${params.order.amountCents} centavos); pagamento mantido pendente.` };
  }
  return { ok: true, duplicate: false };
}

// ---- Publicação (Luiz): aceite + versão aprovada + pagamento ----
export interface PublishReadiness {
  ready: boolean;
  missing: string[];
}

export function publishReadiness(params: {
  hasAcceptance: boolean;
  hasApprovedVersion: boolean;
  hasConfirmedPayment: boolean;
  alreadyPublished: boolean;
}): PublishReadiness {
  const missing: string[] = [];
  if (!params.hasAcceptance) missing.push('aceite do plano');
  if (!params.hasApprovedVersion) missing.push('versão aprovada da página');
  if (!params.hasConfirmedPayment) missing.push('pagamento confirmado');
  return { ready: missing.length === 0 && !params.alreadyPublished, missing };
}

// ---- Reuniões: única fonte de notificação ao dono ----
export interface MeetingLike {
  requiresOwner: boolean;
  status: string; // confirmada | cancelada | realizada
}

export function shouldNotifyOwner(meeting: MeetingLike, event: 'confirmada' | 'alterada' | 'cancelada'): boolean {
  return meeting.requiresOwner === true && ['confirmada', 'alterada', 'cancelada'].includes(event);
}

export function ownerMeetingNotification(params: {
  businessName: string;
  reason: string;
  startsAt: string;
  mode: 'online' | 'presencial';
  meetLink?: string;
  address?: string;
  contactName?: string;
  event: 'confirmada' | 'alterada' | 'cancelada';
}): { title: string; body: string } {
  const when = new Date(params.startsAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const where = params.mode === 'online'
    ? (params.meetLink ? `Videochamada: ${params.meetLink}` : 'Online (link da videochamada será enviado antes do horário)')
    : `Local: ${params.address || 'endereço a confirmar'}${params.contactName ? ` · contato: ${params.contactName}` : ''}`;
  const verb = params.event === 'confirmada' ? 'Reunião confirmada' : params.event === 'alterada' ? 'Reunião alterada' : 'Reunião cancelada';
  return {
    title: `${verb} — ${params.businessName}`,
    body: `Motivo: ${params.reason}. Data/horário: ${when}. ${where}`,
  };
}

// ---- Qualificação (Arthur) ----
export interface QualificationCriteria {
  regions: string[];
  segments: string[];
  needs: string[];
}

export const DEFAULT_CRITERIA: QualificationCriteria = {
  regions: [],
  segments: [],
  needs: ['sem site próprio', 'só WhatsApp na bio', 'link simples na bio'],
};

function norm(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function qualifyBusiness(
  business: { name: string; category?: string; city?: string; neighborhood?: string; website?: string; instagram?: string; whatsapp?: string; phone?: string },
  criteria: QualificationCriteria,
): { qualified: boolean; evidence: string[]; need: string } {
  const evidence: string[] = [];
  const place = norm(`${business.neighborhood || ''} ${business.city || ''}`);
  if (criteria.regions.length && criteria.regions.some((r) => place.includes(norm(r)))) {
    evidence.push(`Região atendida: ${business.neighborhood || business.city}`);
  }
  const category = norm(business.category || '');
  if (criteria.segments.length && criteria.segments.some((s) => category.includes(norm(s)) || norm(s).includes(category))) {
    evidence.push(`Segmento: ${business.category}`);
  }
  let need = '';
  if (!business.website) { need = 'sem site próprio'; evidence.push('Sem site próprio localizado'); }
  else if (/wa\.me|whatsapp|linktr\.ee|beacons|bio\.link/i.test(business.website)) {
    need = 'só WhatsApp/link simples na bio'; evidence.push(`Link atual simples: ${business.website}`);
  }
  if (business.whatsapp || business.phone) evidence.push('Contato comercial disponível');
  if (business.instagram) evidence.push(`Instagram: ${business.instagram}`);
  const regionOk = !criteria.regions.length || evidence.some((e) => e.startsWith('Região'));
  const segmentOk = !criteria.segments.length || evidence.some((e) => e.startsWith('Segmento'));
  const needOk = Boolean(need) && (!criteria.needs.length || criteria.needs.some((n) => norm(n) === norm(need)));
  return { qualified: regionOk && segmentOk && needOk, evidence, need };
}

export function dedupeKey(business: { name: string; whatsapp?: string; phone?: string; googlePlaceId?: string }): string {
  if (business.googlePlaceId) return `place:${business.googlePlaceId}`;
  const digits = String(business.whatsapp || business.phone || '').replace(/\D/g, '');
  return digits ? `tel:${digits}` : `nome:${norm(business.name)}`;
}

// ---- Abordagem (Aurora) e ficha comercial (Monique) ----
export function buildApproach(params: {
  businessName: string; need?: string; evidence?: string[]; agentName?: string;
}): string {
  const needText = params.need === 'sem site próprio'
    ? 'vi que vocês ainda não têm um site próprio reunindo WhatsApp, serviços, fotos e avaliações'
    : 'vi que hoje o link de vocês leva direto para uma conversa, sem apresentar serviços, fotos e avaliações';
  return `Olá, equipe ${params.businessName}! Sou da Feed em Foco 360. Pesquisando negócios da região, ${needText}. ` +
    `Montei uma prévia gratuita de uma página LinkFoco para vocês verem como ficaria — posso te enviar aqui para avaliar sem compromisso? ` +
    `Se preferir não receber mensagens, é só responder "parar".`;
}

export interface CommercialSheet {
  plansText: string;
  deadlines: string;
  scope: string;
  conditions: string;
}

export const DEFAULT_COMMERCIAL_SHEET: CommercialSheet = {
  plansText: PLANS.map((p) => `${p.label}: R$ ${(p.priceCents / 100).toFixed(2).replace('.', ',')}/mês ou R$ ${(p.priceCents * 10 / 100).toFixed(2).replace('.', ',')}/ano (anual = 10 meses)`).join(' · '),
  deadlines: 'Prévia privada para aprovação antes da publicação; publicação após aceite, versão aprovada e pagamento confirmado.',
  scope: 'Página LinkFoco com WhatsApp, serviços, fotos/vídeos, avaliações, horários, localização e QR Code, conforme o plano.',
  conditions: 'Pix com 5% de desconto e cartão em até 12x pela InfinitePay (condições da página comercial). Renovação mensal ou anual conforme o plano aceito.',
};

export const PIPELINE_STAGES = [
  'pesquisa', 'qualificado', 'abordagem', 'respondeu', 'atendimento',
  'reuniao', 'aceite', 'producao', 'aprovacao', 'cobranca',
  'publicacao', 'entregue', 'renovacao', 'encerrado',
] as const;

export const STAGE_LABELS: Record<string, string> = {
  pesquisa: 'Pesquisa', qualificado: 'Qualificado', abordagem: 'Abordagem',
  respondeu: 'Respondeu', atendimento: 'Atendimento', reuniao: 'Reunião',
  aceite: 'Aceite', producao: 'Produção', aprovacao: 'Aprovação',
  cobranca: 'Cobrança', publicacao: 'Publicação', entregue: 'Entregue',
  renovacao: 'Renovação', encerrado: 'Encerrado',
};

export const STAGE_AGENT: Record<string, AgentKey> = {
  pesquisa: 'arthur', qualificado: 'arthur', abordagem: 'aurora',
  respondeu: 'monique', atendimento: 'monique', reuniao: 'ana-clara',
  aceite: 'alice', producao: 'jocelia', aprovacao: 'jocelia',
  cobranca: 'priscila', publicacao: 'luis', entregue: 'alice',
  renovacao: 'alice', encerrado: 'alice',
};

export function formatBRL(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

export type { PlanId };

// ---- Autonomia: interpretação de tarefa e configuração ----
export interface ResearchTaskSpec {
  niche: string; neighborhood: string; city: string; state: string; raw: string;
}

const TASK_VERBS = /^(pesquisar|pesquisa|buscar|busca|encontrar|qualificar|procurar|levantar|mapear)\s+/i;

export function parseResearchTask(title: string, defaults: { city?: string; state?: string } = {}): ResearchTaskSpec {
  const raw = String(title || '').trim();
  let text = raw.replace(TASK_VERBS, '').replace(/\bsem site( próprio)?\b/gi, '').replace(/\s+/g, ' ').trim();
  let neighborhood = '';
  // "petshop na Tijuca", "barbearias do Méier", "dentistas em Copacabana, Rio de Janeiro"
  const m = text.match(/^(.+?)\s+(?:na|no|em|da|do|de)\s+(.+)$/i);
  if (m && m[1].trim().length >= 3 && m[2].trim().length >= 3) {
    text = m[1].trim();
    neighborhood = m[2].replace(/,?\s*(rio de janeiro|rj)$/i, '').trim();
  }
  const cityMatch = raw.match(/(rio de janeiro|niterói|niteroi|são paulo|sao paulo)/i);
  return {
    niche: text || raw,
    neighborhood,
    city: cityMatch ? cityMatch[1] : (defaults.city || 'Rio de Janeiro'),
    state: defaults.state || 'RJ',
    raw,
  };
}

export interface AutonomySettings {
  enabled: boolean;
  autoApproach: boolean;
  autoCreateMinisite: boolean;
  autoProposal: boolean;
  maxPerSearch: number;
  maxMinisitesPerRun: number;
  city: string;
  state: string;
  agents: Partial<Record<AgentKey, boolean>>;
}

export const DEFAULT_AUTONOMY: AutonomySettings = {
  enabled: true,
  autoApproach: true,
  autoCreateMinisite: true,
  autoProposal: true,
  maxPerSearch: 10,
  maxMinisitesPerRun: 5,
  city: 'Rio de Janeiro',
  state: 'RJ',
  agents: {},
};

export function normalizeAutonomy(value: unknown): AutonomySettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<AutonomySettings>;
  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const num = Number(n);
    return Number.isFinite(num) ? Math.max(min, Math.min(max, Math.round(num))) : fallback;
  };
  return {
    enabled: v.enabled !== false,
    autoApproach: v.autoApproach !== false,
    autoCreateMinisite: v.autoCreateMinisite !== false,
    autoProposal: v.autoProposal !== false,
    maxPerSearch: clamp(v.maxPerSearch, 1, 20, DEFAULT_AUTONOMY.maxPerSearch),
    maxMinisitesPerRun: clamp(v.maxMinisitesPerRun, 0, 10, DEFAULT_AUTONOMY.maxMinisitesPerRun),
    city: String(v.city || DEFAULT_AUTONOMY.city).slice(0, 80),
    state: String(v.state || DEFAULT_AUTONOMY.state).slice(0, 4),
    agents: (v.agents && typeof v.agents === 'object' ? v.agents : {}) as AutonomySettings['agents'],
  };
}

export function agentAutonomyOn(autonomy: AutonomySettings, key: AgentKey): boolean {
  return autonomy.enabled && autonomy.agents[key] !== false;
}

// Qualificação de resultado de pesquisa: a empresa já veio da busca pelo
// nicho/região; o critério decisivo é a necessidade atendida pelo LinkFoco.
export function qualifyResearchResult(place: {
  website?: string; whatsapp?: string; phone?: string; instagram?: string;
  leadScore?: number; opportunityReasons?: string[];
}, criteria: QualificationCriteria): { qualified: boolean; evidence: string[]; need: string } {
  const evidence: string[] = [...(place.opportunityReasons || [])];
  let need = '';
  if (!place.website) { need = 'sem site próprio'; if (!evidence.some((e) => /sem site/i.test(e))) evidence.push('Sem site próprio localizado'); }
  else if (/wa\.me|whatsapp|linktr\.ee|beacons|bio\.link/i.test(place.website)) {
    need = 'só WhatsApp/link simples na bio'; evidence.push(`Link atual simples: ${place.website}`);
  } else {
    evidence.push(`Já tem site próprio: ${place.website}`);
  }
  if (place.whatsapp || place.phone) evidence.push('Contato comercial disponível');
  if (place.instagram) evidence.push(`Instagram: ${place.instagram}`);
  if (typeof place.leadScore === 'number') evidence.push(`Nota de oportunidade da Pesquisa: ${place.leadScore}/100`);
  const needOk = Boolean(need) && (!criteria.needs.length || criteria.needs.some((n) => norm(n) === norm(need) || norm(need).includes(norm(n).split(' ')[0])));
  return { qualified: needOk, evidence, need };
}
