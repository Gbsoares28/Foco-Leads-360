// LinkFoco AI Sales Agent (Sprint 2): operação do agente comercial.
// Autonomia por modo, lead score dinâmico, solicitações de edição,
// follow-up contextualizado, pós-venda com dados reais e dashboard de
// desempenho. Tudo determinístico e testável; preço só do catálogo
// oficial em plans.ts e texto comercial sem travessão.
import {
  formatBRLFromCents, normalizePlanId, planDefinition, type PlanId,
} from './plans.ts';
import type { ConversationStage, SalesIntent } from './sales-agent.ts';

export const SALES_OPERATIONS_VERSION = '2027-01-02-sprint2';

const fold = (v: unknown) =>
  String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// ---------- 2. Modos de autonomia ----------
export type AutonomyMode = 'manual' | 'copiloto' | 'automatico_supervisionado' | 'autonomo';
export const AUTONOMY_MODES: AutonomyMode[] = [
  'manual', 'copiloto', 'automatico_supervisionado', 'autonomo',
];
export const AUTONOMY_LABELS: Record<AutonomyMode, string> = {
  manual: 'Manual (IA não responde)',
  copiloto: 'Copiloto (aprovar antes de enviar)',
  automatico_supervisionado: 'Automático supervisionado',
  autonomo: 'Autônomo',
};

export interface SalesAutonomyConfig {
  /** Modo global definido pelo Gabriel; null = ainda não definido. */
  globalMode: AutonomyMode | null;
  /** Modo por etapa da conversa (opcional, vence o global). */
  perStage: Partial<Record<ConversationStage, AutonomyMode>>;
  /** Confiança mínima para envio automático no modo supervisionado. */
  supervisedMinConfidence: number;
  decidedAt: string | null;
  decidedBy: string;
}

export const DEFAULT_SALES_AUTONOMY: SalesAutonomyConfig = {
  globalMode: null,
  perStage: {},
  supervisedMinConfidence: 0.7,
  decidedAt: null,
  decidedBy: '',
};

export function normalizeAutonomyMode(value: unknown): AutonomyMode | null {
  return AUTONOMY_MODES.includes(value as AutonomyMode) ? value as AutonomyMode : null;
}

export function normalizeSalesAutonomy(value: unknown): SalesAutonomyConfig {
  const raw = (value || {}) as Record<string, unknown>;
  const perStage: SalesAutonomyConfig['perStage'] = {};
  const rawPerStage = (raw.perStage || {}) as Record<string, unknown>;
  for (const [stage, mode] of Object.entries(rawPerStage)) {
    const normalized = normalizeAutonomyMode(mode);
    if (normalized) perStage[stage as ConversationStage] = normalized;
  }
  const confidence = num(raw.supervisedMinConfidence);
  return {
    globalMode: normalizeAutonomyMode(raw.globalMode),
    perStage,
    supervisedMinConfidence: confidence > 0 && confidence <= 1
      ? confidence : DEFAULT_SALES_AUTONOMY.supervisedMinConfidence,
    decidedAt: typeof raw.decidedAt === 'string' ? raw.decidedAt : null,
    decidedBy: String(raw.decidedBy || ''),
  };
}

export type AutonomyDecisionKind = 'enviar' | 'aguardar_aprovacao' | 'nao_responder';
export interface AutonomyResolution {
  mode: AutonomyMode;
  source: 'lead' | 'etapa' | 'global' | 'novo_fluxo_copiloto' | 'legado_provado';
  decision: AutonomyDecisionKind;
  reason: string;
}

/** Intenções que nunca saem sozinhas no modo supervisionado. */
export const SUPERVISED_HOLD_INTENTS: SalesIntent[] = [
  'humano', 'reclamacao', 'cancelamento', 'desconto', 'ambigua',
];

/**
 * Resolve o modo efetivo e o que fazer com a resposta gerada.
 * Prioridade: modo do lead, modo da etapa, modo global. Sem definição:
 * conversa nova (fluxo novo) começa em copiloto; conversa que já existia
 * mantém o atendimento autônomo já provado, sem desligar nada.
 * Pausa humana e opt-out vencem qualquer modo.
 */
export function resolveAutonomy(params: {
  config?: Partial<SalesAutonomyConfig> | null;
  leadMode?: unknown;
  stage?: ConversationStage | string;
  isNewConversation?: boolean;
  paused?: boolean;
  optedOut?: boolean;
  primaryIntent?: SalesIntent | string;
  confidence?: number;
  validationOk?: boolean;
}): AutonomyResolution {
  const config = normalizeSalesAutonomy(params.config);
  const leadMode = normalizeAutonomyMode(params.leadMode);
  const stageMode = params.stage
    ? normalizeAutonomyMode(config.perStage[params.stage as ConversationStage]) : null;
  let mode: AutonomyMode;
  let source: AutonomyResolution['source'];
  if (leadMode) { mode = leadMode; source = 'lead'; }
  else if (stageMode) { mode = stageMode; source = 'etapa'; }
  else if (config.globalMode) { mode = config.globalMode; source = 'global'; }
  else if (params.isNewConversation) { mode = 'copiloto'; source = 'novo_fluxo_copiloto'; }
  else { mode = 'autonomo'; source = 'legado_provado'; }

  if (params.optedOut) {
    return { mode, source, decision: 'nao_responder', reason: 'Contato em opt-out: nenhuma resposta automática.' };
  }
  if (params.paused) {
    return { mode, source, decision: 'nao_responder', reason: 'Gabriel assumiu o atendimento: respostas automáticas suspensas neste contato.' };
  }
  if (params.validationOk === false) {
    return { mode, source, decision: 'aguardar_aprovacao', reason: 'Validador reprovou a resposta: nada sai sem revisão.' };
  }
  switch (mode) {
    case 'manual':
      return { mode, source, decision: 'nao_responder', reason: 'Modo manual: a IA registra e prepara, quem responde é o Gabriel.' };
    case 'copiloto':
      return { mode, source, decision: 'aguardar_aprovacao', reason: 'Modo copiloto: resposta pronta aguardando aprovação no painel.' };
    case 'automatico_supervisionado': {
      if (SUPERVISED_HOLD_INTENTS.includes(params.primaryIntent as SalesIntent)) {
        return { mode, source, decision: 'aguardar_aprovacao', reason: `Intenção sensível (${params.primaryIntent}) no modo supervisionado: aguardando aprovação.` };
      }
      if (num(params.confidence) < config.supervisedMinConfidence) {
        return { mode, source, decision: 'aguardar_aprovacao', reason: 'Confiança abaixo do mínimo do modo supervisionado: aguardando aprovação.' };
      }
      return { mode, source, decision: 'enviar', reason: 'Modo supervisionado: validação aprovada e confiança suficiente.' };
    }
    default:
      return { mode, source, decision: 'enviar', reason: source === 'legado_provado'
        ? 'Atendimento atual já provado mantido em modo autônomo até o Gabriel definir outro modo.'
        : 'Modo autônomo: resposta validada sai direto.' };
  }
}

// ---------- 1. Ações de revisão no painel ----------
export type ReviewAction =
  | 'aprovar' | 'editar' | 'regenerar' | 'enviar' | 'assumir' | 'devolver_ia'
  | 'corrigir_informacao' | 'adicionar_aprendizado' | 'pausar_automacao' | 'encerrar';

export const REVIEW_ACTION_LABELS: Record<ReviewAction, string> = {
  aprovar: 'Aprovar resposta',
  editar: 'Editar resposta',
  regenerar: 'Regenerar resposta',
  enviar: 'Enviar agora',
  assumir: 'Assumir atendimento',
  devolver_ia: 'Devolver à IA',
  corrigir_informacao: 'Corrigir informação',
  adicionar_aprendizado: 'Adicionar aprendizado',
  pausar_automacao: 'Pausar automação',
  encerrar: 'Encerrar conversa',
};

export type DraftStatus = 'aguardando_aprovacao' | 'aprovado' | 'editado' | 'enviado' | 'descartado';

/** Transições válidas do rascunho de resposta no painel. */
export function draftTransition(
  current: DraftStatus | null | undefined,
  action: ReviewAction,
): { ok: boolean; next: DraftStatus | null; reason: string } {
  if (action === 'regenerar') {
    return { ok: true, next: 'aguardando_aprovacao', reason: 'Nova resposta gerada para revisão.' };
  }
  if (!current) return { ok: false, next: null, reason: 'Não há resposta aguardando revisão nesta conversa.' };
  if (current === 'enviado' || current === 'descartado') {
    return { ok: false, next: current, reason: 'Esta resposta já foi encerrada; regenere para criar outra.' };
  }
  switch (action) {
    case 'aprovar':
      return { ok: true, next: 'aprovado', reason: 'Resposta aprovada, pronta para enviar.' };
    case 'editar':
      return { ok: true, next: 'editado', reason: 'Texto editado pelo Gabriel; envio libera após nova validação.' };
    case 'enviar':
      return current === 'aprovado' || current === 'editado'
        ? { ok: true, next: 'enviado', reason: 'Enviando resposta revisada.' }
        : { ok: false, next: current, reason: 'Aprove ou edite a resposta antes de enviar.' };
    case 'encerrar':
      return { ok: true, next: 'descartado', reason: 'Conversa encerrada e rascunho descartado.' };
    default:
      return { ok: true, next: current, reason: 'Ação registrada sem mudar o rascunho.' };
  }
}

// ---------- 4. Lead Score dinâmico ----------
export type LeadScoreBand = 'frio' | 'interesse_inicial' | 'morno' | 'quente' | 'prioritario';
export const LEAD_SCORE_BAND_LABELS: Record<LeadScoreBand, string> = {
  frio: 'Frio',
  interesse_inicial: 'Interesse inicial',
  morno: 'Morno',
  quente: 'Quente',
  prioritario: 'Prioritário',
};

export function leadScoreBand(score: number): LeadScoreBand {
  if (score >= 80) return 'prioritario';
  if (score >= 60) return 'quente';
  if (score >= 40) return 'morno';
  if (score >= 20) return 'interesse_inicial';
  return 'frio';
}

export interface LeadScoreEvidence { code: string; label: string; points: number }
export interface LeadScoreResult {
  score: number;
  band: LeadScoreBand;
  bandLabel: string;
  evidence: LeadScoreEvidence[];
  reasons: string[];
  nextAction: string;
  disclaimer: string;
}

export interface LeadScoreSignals {
  intents?: string[];
  stage?: string;
  inboundCount?: number;
  previewSent?: boolean;
  previewViewed?: boolean;
  askedPrice?: boolean;
  askedPayment?: boolean;
  meetingScheduled?: boolean;
  checkoutSent?: boolean;
  hasContract?: boolean;
  paymentConfirmed?: boolean;
  objections?: string[];
  daysSinceLastInbound?: number | null;
  optedOut?: boolean;
  disinterest?: boolean;
  humanRequested?: boolean;
}

/**
 * Pontuação de prioridade comercial a partir de comportamento observado
 * na conversa. Sem atributo sensível e sem leitura de probabilidade:
 * é uma fila de prioridade com evidências, não uma previsão de venda.
 */
export function computeLeadScore(signals: LeadScoreSignals): LeadScoreResult {
  const evidence: LeadScoreEvidence[] = [];
  const add = (code: string, label: string, points: number) => evidence.push({ code, label, points });
  const intents = signals.intents || [];
  const has = (i: string) => intents.includes(i);

  if (num(signals.inboundCount) >= 1) add('respondeu', 'Respondeu no WhatsApp', 10);
  if (num(signals.inboundCount) >= 4) add('conversa_ativa', 'Conversa ativa, várias mensagens', 8);
  if (has('previa') || signals.previewSent) add('previa', 'Pediu ou recebeu a prévia da página', 16);
  if (signals.previewViewed) add('previa_vista', 'Abriu a prévia da página', 12);
  if (has('preco') || has('planos') || signals.askedPrice) add('preco', 'Perguntou preço ou planos', 14);
  if (has('personalizacao') || has('catalogo') || has('qr') || has('dominio')) {
    add('detalhe_produto', 'Perguntou detalhe do produto', 8);
  }
  if (has('contratacao')) add('contratacao', 'Disse que quer contratar', 26);
  if (has('pagamento') || signals.askedPayment) add('pagamento', 'Perguntou como pagar', 18);
  if (signals.checkoutSent) add('checkout', 'Link de pagamento enviado', 10);
  if (signals.meetingScheduled) add('reuniao', 'Reunião agendada', 12);
  if (signals.hasContract) add('contrato', 'Aceite registrado', 16);
  if (signals.paymentConfirmed) add('pago', 'Pagamento confirmado', 20);
  if (has('agendamento')) add('agendamento', 'Pediu para agendar conversa', 10);
  if (signals.humanRequested || has('humano')) add('humano', 'Pediu para falar com uma pessoa', 6);
  const objections = signals.objections?.length
    ? signals.objections : intents.filter((i) => i.startsWith('objecao_'));
  if (objections.length) add('objecao', `Objeção em aberto: ${objections.join(', ')}`, -8);
  if (has('desconto')) add('desconto', 'Pediu desconto', -4);
  const days = signals.daysSinceLastInbound;
  if (days != null && days >= 7) add('silencio_longo', 'Sem responder há 7 dias ou mais', -14);
  else if (days != null && days >= 3) add('silencio', 'Sem responder há 3 dias ou mais', -7);
  if (signals.disinterest || has('desinteresse')) add('desinteresse', 'Declarou desinteresse', -40);
  if (signals.optedOut || has('opt_out')) add('opt_out', 'Pediu para encerrar o contato', -100);

  const raw = evidence.reduce((sum, e) => sum + e.points, 0);
  const score = Math.max(0, Math.min(100, raw));
  const band = leadScoreBand(score);
  const nextAction = signals.optedOut || has('opt_out')
    ? 'Não abordar: contato encerrado a pedido do cliente.'
    : signals.paymentConfirmed
      ? 'Pós-venda: entregar, acompanhar e pedir indicação no momento certo.'
      : signals.hasContract || signals.checkoutSent
        ? 'Acompanhar o pagamento e confirmar assim que cair.'
        : has('contratacao') || has('pagamento')
          ? 'Enviar o link oficial de pagamento do plano escolhido.'
          : objections.length
            ? 'Tratar a objeção registrada e retomar com a prévia.'
            : signals.previewSent && !signals.askedPrice
              ? 'Perguntar o que achou da prévia e apresentar os planos.'
              : num(signals.inboundCount) >= 1
                ? 'Oferecer a prévia da página sem compromisso.'
                : 'Primeira abordagem com a prévia da página.';
  return {
    score,
    band,
    bandLabel: LEAD_SCORE_BAND_LABELS[band],
    evidence,
    reasons: evidence.map((e) => `${e.label} (${e.points > 0 ? '+' : ''}${e.points})`),
    nextAction,
    disclaimer: 'Pontuação de prioridade pela conversa, não é probabilidade de venda.',
  };
}

export interface LeadScoreHistoryEntry {
  at: string; score: number; band: LeadScoreBand; reasons: string[]; nextAction: string;
}

export function leadScoreHistoryEntry(result: LeadScoreResult, at = new Date()): LeadScoreHistoryEntry {
  return {
    at: at.toISOString(), score: result.score, band: result.band,
    reasons: result.reasons, nextAction: result.nextAction,
  };
}

// ---------- 3. Solicitações de edição ----------
export type EditClassification = 'simples' | 'estrutural' | 'personalizado';
export const EDIT_CLASSIFICATION_LABELS: Record<EditClassification, string> = {
  simples: 'Simples',
  estrutural: 'Estrutural',
  personalizado: 'Desenvolvimento personalizado',
};

export type EditRequestStatus =
  | 'recebida' | 'em_avaliacao' | 'aguardando_aprovacao' | 'aguardando_pagamento'
  | 'aprovada' | 'em_execucao' | 'concluida' | 'cancelada';
export const EDIT_REQUEST_STATUSES: EditRequestStatus[] = [
  'recebida', 'em_avaliacao', 'aguardando_aprovacao', 'aguardando_pagamento',
  'aprovada', 'em_execucao', 'concluida', 'cancelada',
];
export const EDIT_REQUEST_STATUS_LABELS: Record<EditRequestStatus, string> = {
  recebida: 'Recebida',
  em_avaliacao: 'Em avaliação',
  aguardando_aprovacao: 'Aguardando aprovação',
  aguardando_pagamento: 'Aguardando pagamento',
  aprovada: 'Aprovada',
  em_execucao: 'Em execução',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

const EDIT_TRANSITIONS: Record<EditRequestStatus, EditRequestStatus[]> = {
  recebida: ['em_avaliacao', 'aguardando_aprovacao', 'aprovada', 'cancelada'],
  em_avaliacao: ['aguardando_aprovacao', 'aguardando_pagamento', 'aprovada', 'cancelada'],
  aguardando_aprovacao: ['aprovada', 'aguardando_pagamento', 'em_avaliacao', 'cancelada'],
  aguardando_pagamento: ['aprovada', 'em_execucao', 'cancelada'],
  aprovada: ['em_execucao', 'cancelada'],
  em_execucao: ['concluida', 'cancelada'],
  concluida: [],
  cancelada: [],
};

export function canTransitionEditRequest(
  from: EditRequestStatus, to: EditRequestStatus,
): { ok: boolean; reason: string } {
  if (from === to) return { ok: true, reason: 'Sem mudança de status.' };
  if ((EDIT_TRANSITIONS[from] || []).includes(to)) {
    return { ok: true, reason: `Status avança para ${EDIT_REQUEST_STATUS_LABELS[to]}.` };
  }
  return {
    ok: false,
    reason: `Não dá para ir de ${EDIT_REQUEST_STATUS_LABELS[from]} direto para ${EDIT_REQUEST_STATUS_LABELS[to]}.`,
  };
}

export interface EditChangeItem {
  description: string;
  /** Ajuste pontual em elemento que já existe na página. */
  existingElement?: boolean;
  kind?: 'texto' | 'foto' | 'horario' | 'link' | 'preco' | 'secao_nova' | 'layout'
    | 'identidade' | 'integracao' | 'funcionalidade' | 'outro';
}

const STRUCTURAL_KINDS = ['secao_nova', 'layout', 'identidade'];
const CUSTOM_KINDS = ['integracao', 'funcionalidade'];
const STRUCTURAL_WORDS = /\b(nova secao|nova pagina|mudar o layout|reformular|identidade visual nova|nova logo|trocar o tema|reestruturar)\b/;
const CUSTOM_WORDS = /\b(integracao|integrar|sistema|api|automacao nova|funcionalidade nova|area de login|pagamento online proprio|desenvolver)\b/;

/**
 * Simples: até 5 ajustes pontuais em elementos existentes E até 15
 * minutos estimados. Estrutural mexe em estrutura ou identidade.
 * Personalizado pede desenvolvimento ou integração.
 */
export function classifyEditRequest(params: {
  items?: EditChangeItem[];
  description?: string;
  estimatedMinutes?: number;
}): { classification: EditClassification; reasons: string[]; itemCount: number } {
  const items = (params.items || []).filter((i) => String(i.description || '').trim());
  const text = fold([params.description || '', ...items.map((i) => i.description)].join(' '));
  const reasons: string[] = [];
  const itemCount = items.length || (String(params.description || '').trim() ? 1 : 0);
  const minutes = num(params.estimatedMinutes);

  if (items.some((i) => CUSTOM_KINDS.includes(String(i.kind))) || CUSTOM_WORDS.test(text)) {
    reasons.push('Pede integração ou funcionalidade nova.');
    return { classification: 'personalizado', reasons, itemCount };
  }
  if (items.some((i) => STRUCTURAL_KINDS.includes(String(i.kind))) || STRUCTURAL_WORDS.test(text)) {
    reasons.push('Mexe em estrutura, layout ou identidade da página.');
    return { classification: 'estrutural', reasons, itemCount };
  }
  const allExisting = items.length > 0 && items.every((i) => i.existingElement !== false);
  if (itemCount > 5) reasons.push(`São ${itemCount} ajustes, acima do limite de 5 da edição simples.`);
  if (minutes > 15) reasons.push(`Tempo estimado de ${minutes} min, acima dos 15 min da edição simples.`);
  if (items.length && !allExisting) reasons.push('Tem ajuste fora de elemento existente.');
  if (reasons.length) return { classification: 'estrutural', reasons, itemCount };
  reasons.push(`Até 5 ajustes pontuais em elementos existentes e até 15 min (${itemCount} item(ns), ${minutes || 'tempo a estimar'} min).`);
  return { classification: 'simples', reasons, itemCount };
}

export interface EditAllowance {
  included: boolean;
  consumesAllowance: boolean;
  amountCents: number;
  amountLabel: string;
  includedPerMonth: number;
  usedThisMonth: number;
  remainingThisMonth: number;
  monthKey: string;
  note: string;
}

export function editMonthKey(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

/**
 * Limites oficiais: Essencial sem edição incluída (avulsa pelo valor do
 * catálogo), Negócio 1 simples por mês, Pro 3 simples por mês. Não
 * acumula para o mês seguinte e pergunta não consome edição.
 */
export function evaluateEditAllowance(params: {
  planId: unknown;
  classification: EditClassification;
  usedThisMonth?: number;
  isQuestion?: boolean;
  at?: Date;
}): EditAllowance {
  const plan = planDefinition(normalizePlanId(params.planId));
  const includedPerMonth = plan.sales.includedEditsPerMonth;
  const used = Math.max(0, num(params.usedThisMonth));
  const remaining = Math.max(0, includedPerMonth - used);
  const monthKey = editMonthKey(params.at || new Date());
  if (params.isQuestion) {
    return {
      included: true, consumesAllowance: false, amountCents: 0, amountLabel: 'Sem custo',
      includedPerMonth, usedThisMonth: used, remainingThisMonth: remaining, monthKey,
      note: 'Pergunta ou dúvida não consome edição incluída.',
    };
  }
  if (params.classification === 'simples' && remaining > 0) {
    return {
      included: true, consumesAllowance: true, amountCents: 0, amountLabel: 'Incluída no plano',
      includedPerMonth, usedThisMonth: used, remainingThisMonth: remaining - 1, monthKey,
      note: `Edição simples incluída no plano ${plan.label} (${used + 1} de ${includedPerMonth} neste mês, sem acumular).`,
    };
  }
  const amountCents = plan.sales.extraEditCents;
  const note = params.classification !== 'simples'
    ? 'Edição estrutural ou personalizada é orçada à parte e só começa com aprovação.'
    : includedPerMonth === 0
      ? `Plano ${plan.label} não tem edição incluída: edição simples avulsa de ${formatBRLFromCents(amountCents)}.`
      : `Edições incluídas do mês já usadas: edição simples avulsa de ${formatBRLFromCents(amountCents)}.`;
  return {
    included: false,
    consumesAllowance: false,
    amountCents: params.classification === 'simples' ? amountCents : 0,
    amountLabel: params.classification === 'simples'
      ? formatBRLFromCents(amountCents) : 'A orçar',
    includedPerMonth, usedThisMonth: used, remainingThisMonth: remaining, monthKey, note,
  };
}

export interface EditRequestRecord {
  businessId: number | null;
  businessName: string;
  clientName: string;
  siteSlug: string;
  siteUrl: string;
  planId: PlanId;
  requestedAt: string;
  description: string;
  items: EditChangeItem[];
  itemCount: number;
  estimatedMinutes: number;
  actualMinutes: number | null;
  classification: EditClassification;
  classificationReasons: string[];
  included: boolean;
  amountCents: number;
  amountLabel: string;
  approval: 'pendente' | 'aprovada' | 'recusada';
  assignee: string;
  status: EditRequestStatus;
  completedAt: string | null;
  source: 'conversa' | 'painel';
  conversationId: number | null;
  monthKey: string;
  note: string;
}

export function buildEditRequest(params: {
  businessId?: number | null;
  businessName?: string;
  clientName?: string;
  siteSlug?: string;
  siteUrl?: string;
  planId?: unknown;
  description: string;
  items?: EditChangeItem[];
  estimatedMinutes?: number;
  usedThisMonth?: number;
  isQuestion?: boolean;
  source?: 'conversa' | 'painel';
  conversationId?: number | null;
  at?: Date;
}): EditRequestRecord {
  const at = params.at || new Date();
  const items = (params.items || []).filter((i) => String(i.description || '').trim());
  const classified = classifyEditRequest({
    items, description: params.description, estimatedMinutes: params.estimatedMinutes,
  });
  const allowance = evaluateEditAllowance({
    planId: params.planId, classification: classified.classification,
    usedThisMonth: params.usedThisMonth, isQuestion: params.isQuestion, at,
  });
  const status: EditRequestStatus = params.isQuestion
    ? 'em_avaliacao'
    : allowance.included && classified.classification === 'simples'
      ? 'aprovada'
      : classified.classification === 'simples' ? 'aguardando_pagamento' : 'aguardando_aprovacao';
  return {
    businessId: params.businessId ?? null,
    businessName: String(params.businessName || ''),
    clientName: String(params.clientName || ''),
    siteSlug: String(params.siteSlug || ''),
    siteUrl: String(params.siteUrl || ''),
    planId: normalizePlanId(params.planId),
    requestedAt: at.toISOString(),
    description: String(params.description || '').slice(0, 2000),
    items,
    itemCount: classified.itemCount,
    estimatedMinutes: Math.max(0, num(params.estimatedMinutes)),
    actualMinutes: null,
    classification: classified.classification,
    classificationReasons: classified.reasons,
    included: allowance.included,
    amountCents: allowance.amountCents,
    amountLabel: allowance.amountLabel,
    approval: status === 'aprovada' ? 'aprovada' : 'pendente',
    assignee: '',
    status,
    completedAt: null,
    source: params.source || 'painel',
    conversationId: params.conversationId ?? null,
    monthKey: allowance.monthKey,
    note: allowance.note,
  };
}

/** Texto para o cliente ao registrar a solicitação, sem prometer execução. */
export function editRequestClientText(record: EditRequestRecord): string {
  if (record.included && record.classification === 'simples') {
    return 'Registrei sua solicitação de edição aqui. Ela entra como edição simples incluída no seu plano e eu te aviso por aqui assim que estiver pronta e publicada. Se faltar alguma foto ou texto, me manda por aqui mesmo.';
  }
  if (record.classification === 'simples') {
    return `Registrei sua solicitação de edição aqui. Como edição simples avulsa, o valor é ${record.amountLabel}. Eu confirmo com você antes de executar qualquer mudança, pode ser?`;
  }
  return 'Registrei sua solicitação aqui. Como ela mexe na estrutura da página, vou avaliar com a equipe e te passar o caminho e o valor antes de executar qualquer mudança, pode ser?';
}

// ---------- 5. Follow-up contextualizado ----------
export type FollowUpContext = 'previa' | 'socio' | 'objecao_preco' | 'interesse_nao_concluido';
export const FOLLOW_UP_CONTEXT_LABELS: Record<FollowUpContext, string> = {
  previa: 'Prévia enviada sem retorno',
  socio: 'Vai falar com sócio ou família',
  objecao_preco: 'Objeção de preço',
  interesse_nao_concluido: 'Interesse não concluído',
};

export interface FollowUpConfig {
  enabled: boolean;
  /** Horas de espera antes de cada tentativa. */
  intervalHours: number[];
  maxAttempts: number;
  /** Janela de envio em horário de Brasília. */
  sendStartHour: number;
  sendEndHour: number;
  eligibleStages: string[];
  /** Template autorizado fora da janela de 24h; vazio = só pendência. */
  authorizedTemplate: string;
}

export const DEFAULT_FOLLOW_UP_CONFIG: FollowUpConfig = {
  enabled: true,
  intervalHours: [4, 24, 72],
  maxAttempts: 3,
  sendStartHour: 9,
  sendEndHour: 20,
  eligibleStages: ['previa', 'preco_fechamento', 'objecoes', 'follow_up', 'respondeu'],
  authorizedTemplate: '',
};

export function normalizeFollowUpConfig(value: unknown): FollowUpConfig {
  const raw = (value || {}) as Record<string, unknown>;
  const intervals = Array.isArray(raw.intervalHours)
    ? raw.intervalHours.map(num).filter((h) => h > 0).slice(0, 6) : [];
  return {
    enabled: raw.enabled !== false,
    intervalHours: intervals.length ? intervals : [...DEFAULT_FOLLOW_UP_CONFIG.intervalHours],
    maxAttempts: Math.max(0, Math.min(6, num(raw.maxAttempts) || DEFAULT_FOLLOW_UP_CONFIG.maxAttempts)),
    sendStartHour: Math.max(0, Math.min(23, num(raw.sendStartHour) || DEFAULT_FOLLOW_UP_CONFIG.sendStartHour)),
    sendEndHour: Math.max(1, Math.min(24, num(raw.sendEndHour) || DEFAULT_FOLLOW_UP_CONFIG.sendEndHour)),
    eligibleStages: Array.isArray(raw.eligibleStages) && raw.eligibleStages.length
      ? raw.eligibleStages.map(String) : [...DEFAULT_FOLLOW_UP_CONFIG.eligibleStages],
    authorizedTemplate: String(raw.authorizedTemplate || ''),
  };
}

export function followUpContextFor(params: {
  intents?: string[]; stage?: string; previewSent?: boolean;
}): FollowUpContext {
  const intents = params.intents || [];
  if (intents.includes('objecao_preco') || intents.includes('desconto')) return 'objecao_preco';
  if (intents.includes('objecao_momento')) return 'socio';
  if (params.previewSent || intents.includes('previa') || params.stage === 'previa') return 'previa';
  return 'interesse_nao_concluido';
}

export function followUpMessage(context: FollowUpContext, businessName = ''): string {
  const name = businessName ? ` da ${businessName}` : '';
  switch (context) {
    case 'previa':
      return `Oi! Passando só para saber se você conseguiu ver a prévia da página${name}. O que achou? Se quiser, ajusto qualquer detalhe antes de você decidir.`;
    case 'socio':
      return 'Oi! Você conseguiu conversar com seu sócio sobre a página? Se ajudar, eu resumo os planos e valores aqui para vocês decidirem com calma.';
    case 'objecao_preco':
      return 'Oi! Pensei no que você falou do valor. Quer que eu te mostre o plano que cabe melhor no momento, sem compromisso? A prévia continua valendo.';
    default:
      return 'Oi! Vi que a gente parou no meio da conversa sobre a página. Quer que eu retome de onde paramos? Sem compromisso.';
  }
}

export function saoPauloHour(date: Date): number {
  return Number(new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false,
  }).format(date)) % 24;
}

export type FollowUpAction =
  | 'enviar_agora' | 'aguardar' | 'template_autorizado' | 'pendencia_manual' | 'encerrar';

export interface FollowUpPlan {
  eligible: boolean;
  action: FollowUpAction;
  context: FollowUpContext;
  attempt: number;
  nextAt: string | null;
  reason: string;
  message: string;
}

/**
 * Decide o follow-up sem disparo indiscriminado: respeita opt-out,
 * desinteresse, atendimento humano, contratação, janela de 24h,
 * horário comercial configurado, etapas elegíveis e teto de tentativas.
 * Fora da janela só template autorizado ou pendência sinalizada.
 */
export function planFollowUp(params: {
  context: FollowUpContext;
  stage?: string;
  attemptsDone?: number;
  lastInboundAt?: string | null;
  lastOutboundAt?: string | null;
  windowExpiresAt?: string | null;
  optedOut?: boolean;
  disinterest?: boolean;
  humanAssumed?: boolean;
  contracted?: boolean;
  businessName?: string;
  config?: Partial<FollowUpConfig> | null;
  now?: Date;
}): FollowUpPlan {
  const config = normalizeFollowUpConfig(params.config);
  const now = params.now || new Date();
  const attempt = Math.max(0, num(params.attemptsDone)) + 1;
  const base = { context: params.context, attempt, message: followUpMessage(params.context, params.businessName) };
  const stop = (reason: string): FollowUpPlan => ({
    ...base, eligible: false, action: 'encerrar', nextAt: null, reason,
  });

  if (!config.enabled) return stop('Follow-up desligado nas configurações.');
  if (params.optedOut) return stop('Contato em opt-out: follow-up encerrado.');
  if (params.disinterest) return stop('Cliente declarou desinteresse: follow-up encerrado.');
  if (params.contracted) return stop('Cliente já contratou: sai do follow-up comercial e entra no pós-venda.');
  if (params.humanAssumed) return stop('Gabriel assumiu o atendimento: follow-up automático suspenso.');
  if (params.stage && !config.eligibleStages.includes(params.stage)) {
    return stop(`Etapa ${params.stage} não é elegível para follow-up.`);
  }
  if (attempt > config.maxAttempts) {
    return stop(`Teto de ${config.maxAttempts} tentativas atingido: encerrar sem insistir.`);
  }

  const reference = params.lastOutboundAt || params.lastInboundAt;
  const intervalHours = config.intervalHours[Math.min(attempt - 1, config.intervalHours.length - 1)] || 24;
  const dueAt = reference
    ? new Date(new Date(reference).getTime() + intervalHours * 3600_000) : now;
  if (dueAt.getTime() > now.getTime()) {
    return {
      ...base, eligible: true, action: 'aguardar', nextAt: dueAt.toISOString(),
      reason: `Tentativa ${attempt} agendada para depois de ${intervalHours}h da última mensagem.`,
    };
  }

  const windowOpen = params.windowExpiresAt
    ? new Date(params.windowExpiresAt).getTime() > now.getTime()
    : params.lastInboundAt
      ? now.getTime() - new Date(params.lastInboundAt).getTime() < 24 * 3600_000
      : false;
  if (!windowOpen) {
    return config.authorizedTemplate
      ? {
          ...base, eligible: true, action: 'template_autorizado', nextAt: now.toISOString(),
          reason: 'Fora da janela de 24h: só pelo template autorizado configurado.',
          message: config.authorizedTemplate,
        }
      : {
          ...base, eligible: true, action: 'pendencia_manual', nextAt: null,
          reason: 'Fora da janela de 24h e sem template autorizado: pendência sinalizada, nenhum envio irregular.',
        };
  }

  const hour = saoPauloHour(now);
  if (hour < config.sendStartHour || hour >= config.sendEndHour) {
    return {
      ...base, eligible: true, action: 'aguardar', nextAt: null,
      reason: `Fora do horário de envio configurado (${config.sendStartHour}h às ${config.sendEndHour}h, Brasília).`,
    };
  }
  return {
    ...base, eligible: true, action: 'enviar_agora', nextAt: now.toISOString(),
    reason: `Tentativa ${attempt} dentro da janela de 24h e do horário configurado.`,
  };
}

// ---------- 6. Pós-venda com dados reais ----------
export interface PostSaleData {
  businessName?: string;
  planId?: unknown;
  planLabel?: string;
  periodicity?: string;
  contractStatus?: string;
  amountCents?: number;
  nextDueAt?: string | null;
  lastPaymentAt?: string | null;
  siteSlug?: string;
  siteStatus?: string;
  siteUrl?: string;
  previewUrl?: string;
  checkoutUrl?: string;
  orderStatus?: string;
  editsUsedThisMonth?: number;
  qrCount?: number;
  catalogProducts?: number;
}

export type PostSaleTopic =
  | 'plano' | 'status' | 'link' | 'limites' | 'catalogo' | 'qr' | 'edicoes'
  | 'pagamento' | 'renovacao' | 'upgrade' | 'cancelamento' | 'entrega'
  | 'acompanhamento' | 'desconhecido';

export function postSaleTopic(text: string, intents: string[] = []): PostSaleTopic {
  const t = fold(text);
  if (intents.includes('cancelamento') || /\bcancelar\b/.test(t)) return 'cancelamento';
  if (intents.includes('upgrade') || /\bupgrade|mudar de plano|trocar de plano\b/.test(t)) return 'upgrade';
  if (/\brenovacao|renovar|vencimento|vence quando\b/.test(t)) return 'renovacao';
  if (intents.includes('edicao') || intents.includes('alteracao') || /\bedic|editar|alterar\b/.test(t)) return 'edicoes';
  if (intents.includes('qr') || /\bqr\b/.test(t)) return 'qr';
  if (intents.includes('catalogo') || /\bcatalogo|cardapio|produtos\b/.test(t)) return 'catalogo';
  if (/\blink|endereco da pagina|url\b/.test(t)) return 'link';
  if (/\blimite|quantos|quantas\b/.test(t)) return 'limites';
  if (intents.includes('pagamento') || /\bpagamento|pagar|boleto|pix\b/.test(t)) return 'pagamento';
  if (/\bplano|assinatura\b/.test(t)) return 'plano';
  if (/\bstatus|no ar|publicada|publicado\b/.test(t)) return 'status';
  if (/\bentrega|pronta|ficou pronta\b/.test(t)) return 'entrega';
  if (intents.includes('pos_venda')) return 'acompanhamento';
  return 'desconhecido';
}

const fmtDateBR = (iso?: string | null) => iso
  ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';

/**
 * Resposta de pós-venda só com dado real recebido. Sem dado, encaminha
 * para a equipe. Nunca confirma alteração ou publicação antes da
 * conclusão real e nunca inventa prazo, multa, fidelidade ou reembolso.
 */
export function buildPostSaleAnswer(topic: PostSaleTopic, data: PostSaleData): {
  text: string; needsHuman: boolean; sources: string[];
} {
  const plan = planDefinition(normalizePlanId(data.planId));
  const planLabel = data.planLabel || plan.label;
  const sources = ['contrato-e-pagina-reais', `catalogo-planos@${SALES_OPERATIONS_VERSION}`];
  const siteUrl = data.siteUrl || (data.siteSlug ? `https://linkfoco.vercel.app/site/${data.siteSlug}` : '');
  const published = ['publicado', 'publicada', 'ativo', 'ativa'].includes(fold(data.siteStatus));
  const forward = (text: string) => ({ text, needsHuman: true, sources });

  switch (topic) {
    case 'plano':
      return { needsHuman: false, sources, text: `Seu plano atual é o ${planLabel}${data.periodicity ? ` ${data.periodicity}` : ''}, ${formatBRLFromCents(num(data.amountCents) || plan.priceCents)}${data.periodicity === 'anual' ? ' no período' : ' por mês'}. Quer que eu te mostre o que muda nos outros planos?` };
    case 'status':
      return published
        ? { needsHuman: false, sources, text: `Sua página está publicada e no ar${siteUrl ? `: ${siteUrl}` : ''}. Quer ajustar alguma coisa nela?` }
        : forward('Sua página ainda não consta como publicada aqui. Vou confirmar o andamento com a equipe e te retorno por aqui, sem te passar prazo no chute.');
    case 'link':
      return siteUrl && published
        ? { needsHuman: false, sources, text: `O link da sua página é este: ${siteUrl}. É esse que você pode colocar na bio e mandar para os clientes.` }
        : data.previewUrl
          ? { needsHuman: false, sources, text: `Por enquanto o link é o da prévia: ${data.previewUrl}. O link final eu te mando assim que a página estiver publicada de verdade.` }
          : forward('Ainda não tenho o link final gerado aqui. Vou confirmar com a equipe e te mando por aqui.');
    case 'limites':
      return { needsHuman: false, sources, text: `No plano ${planLabel} você tem até ${plan.sales.blocks} blocos na página, catálogo de até ${plan.sales.catalogProducts} produtos ou serviços, ${plan.sales.dynamicQrIncluded} QR Code(s) dinâmico(s) incluído(s) e ${plan.sales.includedEditsPerMonth} edição(ões) simples incluída(s) por mês. Quer usar algum desses recursos agora?` };
    case 'catalogo':
      return { needsHuman: false, sources, text: `Seu catálogo no plano ${planLabel} aceita até ${plan.sales.catalogProducts} produtos ou serviços${data.catalogProducts != null ? ` e hoje tem ${data.catalogProducts} cadastrado(s)` : ''}, com pedido direto no seu WhatsApp. Quer adicionar ou trocar algum item?` };
    case 'qr':
      return { needsHuman: false, sources, text: `No plano ${planLabel} são ${plan.sales.dynamicQrIncluded} QR Code(s) dinâmico(s) incluído(s)${data.qrCount != null ? ` e você tem ${data.qrCount} criado(s) aqui` : ''}. QR dinâmico extra sai por ${formatBRLFromCents(plan.sales.dynamicQrAddonCents)}. Quer que eu gere um novo para você?` };
    case 'edicoes': {
      const used = Math.max(0, num(data.editsUsedThisMonth));
      const included = plan.sales.includedEditsPerMonth;
      return { needsHuman: false, sources, text: included > 0
        ? `No plano ${planLabel} você tem ${included} edição(ões) simples incluída(s) por mês e usou ${used} neste mês. Edição simples avulsa sai por ${formatBRLFromCents(plan.sales.extraEditCents)}. Me manda o que quer alterar que eu registro a solicitação aqui.`
        : `No plano ${planLabel} a edição simples é avulsa, ${formatBRLFromCents(plan.sales.extraEditCents)} por solicitação. Me manda o que quer alterar que eu registro e confirmo com você antes de executar.` };
    }
    case 'pagamento':
      return data.checkoutUrl && data.orderStatus !== 'confirmado'
        ? { needsHuman: false, sources, text: `Seu link oficial de pagamento é este: ${data.checkoutUrl}. Assim que o pagamento confirmar, eu te aviso por aqui.` }
        : data.lastPaymentAt
          ? { needsHuman: false, sources, text: `Seu último pagamento consta confirmado em ${fmtDateBR(data.lastPaymentAt)}${data.nextDueAt ? ` e o próximo vencimento é ${fmtDateBR(data.nextDueAt)}` : ''}. Precisa de mais alguma coisa?` }
          : forward('Não encontrei pagamento confirmado aqui ainda. Vou confirmar com a equipe e te retorno por aqui.');
    case 'renovacao':
      return data.nextDueAt
        ? { needsHuman: false, sources, text: `Sua renovação vence em ${fmtDateBR(data.nextDueAt)} no plano ${planLabel}. Perto do vencimento eu te mando o link oficial por aqui. Quer manter o mesmo plano?` }
        : forward('Não tenho a data de vencimento registrada aqui. Vou confirmar com a equipe e te retorno por aqui, sem inventar prazo.');
    case 'upgrade':
      return forward(`Dá para avaliar a troca de plano sim. Vou passar para a equipe confirmar as condições do seu caso e te retorno por aqui com os valores oficiais, sem prometer prazo ou condição que eu não possa garantir.`);
    case 'cancelamento':
      return forward('Entendi. Vou encaminhar seu pedido de cancelamento para a equipe confirmar as condições do seu contrato e te retornar por aqui. Não vou te passar multa, prazo ou reembolso sem essa confirmação.');
    case 'entrega':
      return published
        ? { needsHuman: false, sources, text: `Sua página já está no ar${siteUrl ? `: ${siteUrl}` : ''}. Dá uma olhada com calma e me fala o que quer ajustar primeiro.` }
        : forward('Sua página ainda não consta como publicada aqui, então não vou confirmar entrega antes da hora. Vou verificar o andamento com a equipe e te aviso assim que estiver no ar de verdade.');
    case 'acompanhamento':
      return { needsHuman: false, sources, text: `Passando para acompanhar sua página${published && siteUrl ? ` (${siteUrl})` : ''}. Como estão os contatos por ela? Se quiser, ajusto foto, texto ou horário para você.` };
    default:
      return forward('Boa pergunta. Vou confirmar isso com a equipe usando os dados da sua página e te retorno por aqui, para não te passar informação errada.');
  }
}

// ---------- 7. Dashboard de desempenho ----------
export interface DashboardInput {
  conversations?: Array<Record<string, unknown>>;
  messages?: Array<Record<string, unknown>>;
  contracts?: Array<Record<string, unknown>>;
  orders?: Array<Record<string, unknown>>;
  events?: Array<Record<string, unknown>>;
  editRequests?: Array<Record<string, unknown>>;
  followUps?: Array<Record<string, unknown>>;
}

export interface SalesDashboard {
  leads: number;
  atendidos: number;
  tempoMedioRespostaMin: number | null;
  qualificados: number;
  previasEnviadas: number;
  propostas: number;
  linksPagamento: number;
  contratacoesConfirmadas: number;
  conversao: number;
  receitaConfirmadaCents: number;
  receitaConfirmadaLabel: string;
  planos: Record<string, number>;
  objecoes: Record<string, number>;
  motivosPerda: Record<string, number>;
  followUpsEnviados: number;
  followUpsPendentes: number;
  assumidosPorHumano: number;
  respostasCorrigidas: number;
  respostasAprovadas: number;
  duvidasSemResposta: number;
  errosEvitados: number;
  edicoesAbertas: number;
  nota: string;
}

const countBy = (items: string[]) => items.reduce<Record<string, number>>((acc, item) => {
  if (item) acc[item] = (acc[item] || 0) + 1;
  return acc;
}, {});

/**
 * Métricas só de dado real registrado. Intenção de contratar não é
 * venda: contratação e receita contam apenas com pagamento confirmado.
 */
export function computeSalesDashboard(input: DashboardInput): SalesDashboard {
  const conversations = input.conversations || [];
  const messages = input.messages || [];
  const contracts = input.contracts || [];
  const orders = input.orders || [];
  const events = input.events || [];
  const editRequests = input.editRequests || [];
  const followUps = input.followUps || [];

  const inbound = messages.filter((m) => m.direction === 'in');
  const outbound = messages.filter((m) => m.direction === 'out' && m.status === 'enviada');
  const atendidos = new Set(outbound.map((m) => String(m.conversationId || ''))).size;

  const responseMinutes: number[] = [];
  for (const msg of inbound) {
    const reply = outbound
      .filter((o) => String(o.conversationId) === String(msg.conversationId)
        && new Date(String(o.at || o.createdAt)).getTime() >= new Date(String(msg.at || msg.createdAt)).getTime())
      .sort((a, b) => String(a.at || a.createdAt).localeCompare(String(b.at || b.createdAt)))[0];
    if (reply) {
      responseMinutes.push(
        (new Date(String(reply.at || reply.createdAt)).getTime()
          - new Date(String(msg.at || msg.createdAt)).getTime()) / 60000,
      );
    }
  }

  const confirmedOrders = orders.filter((o) => o.status === 'confirmado');
  const confirmedContractIds = new Set(confirmedOrders.map((o) => String(o.contractId || '')));
  const contratacoesConfirmadas = contracts.filter((c) =>
    confirmedContractIds.has(String(c.id)) || Boolean(c.firstPaidAt)).length;
  const receitaConfirmadaCents = confirmedOrders.reduce((sum, o) => sum + num(o.amountCents), 0);
  const leads = conversations.length;

  const salesOf = (m: Record<string, unknown>) =>
    (m.salesAgent || {}) as Record<string, unknown>;
  const objections: string[] = [];
  let errosEvitados = 0;
  let previasEnviadas = 0;
  let propostas = 0;
  for (const msg of messages) {
    const sales = salesOf(msg);
    for (const intent of (sales.intents as string[] || [])) {
      if (String(intent).startsWith('objecao_')) objections.push(String(intent));
    }
    const validations = (sales.validations || {}) as Record<string, { ok?: boolean }>;
    if (validations.gemini && validations.gemini.ok === false) errosEvitados++;
    if (validations.final && validations.final.ok === false) errosEvitados++;
    if (msg.direction === 'out' && msg.status === 'enviada') {
      if (String(msg.text || '').includes('/demo/')) previasEnviadas++;
      if (sales.nextAction === 'apresentar_valores' || sales.stage === 'preco_fechamento') propostas++;
    }
  }

  const lossReasons = events
    .filter((e) => /opt-out|desinteresse|perda|cancelado/i.test(String(e.action || '')))
    .map((e) => String(e.action));
  const answeredConversations = new Set(outbound.map((m) => String(m.conversationId || '')));
  const duvidasSemResposta = conversations.filter((c) =>
    !answeredConversations.has(String(c.id)) && c.optedOut !== true).length
    + messages.filter((m) => m.direction === 'out' && m.status === 'aguardando_aprovacao').length;

  return {
    leads,
    atendidos,
    tempoMedioRespostaMin: responseMinutes.length
      ? Math.round(responseMinutes.reduce((a, b) => a + b, 0) / responseMinutes.length)
      : null,
    qualificados: conversations.filter((c) => {
      const score = (c.leadScore || {}) as Record<string, unknown>;
      return num(score.score) >= 40;
    }).length,
    previasEnviadas,
    propostas,
    linksPagamento: orders.filter((o) => o.checkoutUrl).length,
    contratacoesConfirmadas,
    conversao: leads ? Number((contratacoesConfirmadas / leads).toFixed(4)) : 0,
    receitaConfirmadaCents,
    receitaConfirmadaLabel: formatBRLFromCents(receitaConfirmadaCents),
    planos: countBy(contracts.filter((c) => c.status !== 'cancelado')
      .map((c) => String(c.planLabel || c.planId || ''))),
    objecoes: countBy(objections),
    motivosPerda: countBy(lossReasons),
    followUpsEnviados: followUps.filter((f) => f.status === 'enviado').length,
    followUpsPendentes: followUps.filter((f) =>
      ['pendente', 'aguardando', 'pendencia_manual'].includes(String(f.status))).length,
    assumidosPorHumano: conversations.filter((c) => c.paused === true).length
      + events.filter((e) => /assumiu/i.test(String(e.action || ''))).length,
    respostasCorrigidas: events.filter((e) =>
      /corrig|editou a resposta/i.test(String(e.action || ''))).length,
    respostasAprovadas: events.filter((e) =>
      /aprovou a resposta/i.test(String(e.action || ''))).length,
    duvidasSemResposta,
    errosEvitados,
    edicoesAbertas: editRequests.filter((e) =>
      !['concluida', 'cancelada'].includes(String(e.status))).length,
    nota: 'Contratação e receita contam só com pagamento confirmado. Intenção não é venda.',
  };
}
