import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PLANS } from '../src/lib/plans.ts';
import {
  buildEditRequest, buildPostSaleAnswer, canTransitionEditRequest,
  classifyEditRequest, computeLeadScore, computeSalesDashboard,
  draftTransition, editRequestClientText, evaluateEditAllowance,
  followUpContextFor, followUpMessage, normalizeFollowUpConfig,
  normalizeSalesAutonomy, planFollowUp, postSaleTopic, resolveAutonomy,
} from '../src/lib/sales-operations.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// ---------- Autonomia ----------
test('autonomia: fluxo novo começa em copiloto e legado provado segue autônomo', () => {
  const novo = resolveAutonomy({ isNewConversation: true });
  assert.equal(novo.mode, 'copiloto');
  assert.equal(novo.source, 'novo_fluxo_copiloto');
  assert.equal(novo.decision, 'aguardar_aprovacao');

  const legado = resolveAutonomy({ isNewConversation: false });
  assert.equal(legado.mode, 'autonomo');
  assert.equal(legado.source, 'legado_provado');
  assert.equal(legado.decision, 'enviar');
});

test('autonomia: lead vence etapa, etapa vence global', () => {
  const config = { globalMode: 'autonomo' as const, perStage: { objecoes: 'copiloto' as const } };
  assert.equal(resolveAutonomy({ config, stage: 'objecoes' }).mode, 'copiloto');
  assert.equal(resolveAutonomy({ config, stage: 'previa' }).mode, 'autonomo');
  assert.equal(resolveAutonomy({ config, stage: 'objecoes', leadMode: 'manual' }).mode, 'manual');
  assert.equal(resolveAutonomy({ config: { globalMode: 'manual' } }).decision, 'nao_responder');
});

test('autonomia: assumir e opt-out suspendem qualquer modo', () => {
  assert.equal(resolveAutonomy({ leadMode: 'autonomo', paused: true }).decision, 'nao_responder');
  assert.equal(resolveAutonomy({ leadMode: 'autonomo', optedOut: true }).decision, 'nao_responder');
  assert.match(resolveAutonomy({ paused: true }).reason, /assumiu/);
});

test('autonomia supervisionada: sensível, baixa confiança e validação seguram', () => {
  const config = { globalMode: 'automatico_supervisionado' as const };
  assert.equal(resolveAutonomy({ config, primaryIntent: 'preco', confidence: 0.9, validationOk: true }).decision, 'enviar');
  assert.equal(resolveAutonomy({ config, primaryIntent: 'cancelamento', confidence: 0.99, validationOk: true }).decision, 'aguardar_aprovacao');
  assert.equal(resolveAutonomy({ config, primaryIntent: 'preco', confidence: 0.4, validationOk: true }).decision, 'aguardar_aprovacao');
  assert.equal(resolveAutonomy({ config, primaryIntent: 'preco', confidence: 0.99, validationOk: false }).decision, 'aguardar_aprovacao');
});

test('configuração de autonomia normaliza valores inválidos', () => {
  const config = normalizeSalesAutonomy({ globalMode: 'x', perStage: { previa: 'manual', objecoes: 'y' } });
  assert.equal(config.globalMode, null);
  assert.equal(config.perStage.previa, 'manual');
  assert.equal(config.perStage.objecoes, undefined);
});

test('rascunho: aprovar e editar liberam envio, enviar direto não', () => {
  assert.equal(draftTransition('aguardando_aprovacao', 'enviar').ok, false);
  assert.equal(draftTransition('aguardando_aprovacao', 'aprovar').next, 'aprovado');
  assert.equal(draftTransition('aprovado', 'enviar').next, 'enviado');
  assert.equal(draftTransition('aguardando_aprovacao', 'editar').next, 'editado');
  assert.equal(draftTransition('enviado', 'aprovar').ok, false);
  assert.equal(draftTransition(null, 'regenerar').next, 'aguardando_aprovacao');
});

// ---------- Lead score ----------
test('lead score: faixas, evidências e próxima ação sem probabilidade', () => {
  const frio = computeLeadScore({});
  assert.equal(frio.score, 0);
  assert.equal(frio.band, 'frio');

  const quente = computeLeadScore({
    intents: ['previa', 'preco'], inboundCount: 5, previewSent: true, previewViewed: true,
  });
  assert.ok(quente.score >= 60);
  assert.ok(['quente', 'prioritario'].includes(quente.band));
  assert.ok(quente.evidence.length >= 4);
  assert.match(quente.disclaimer, /não é probabilidade/);

  const prioritario = computeLeadScore({
    intents: ['contratacao', 'pagamento'], inboundCount: 6,
    previewSent: true, checkoutSent: true, meetingScheduled: true,
  });
  assert.equal(prioritario.band, 'prioritario');
  assert.match(prioritario.nextAction, /pagamento/);
});

test('lead score: opt-out zera, desinteresse e silêncio derrubam', () => {
  assert.equal(computeLeadScore({ intents: ['contratacao'], optedOut: true }).score, 0);
  const caiu = computeLeadScore({ intents: ['preco'], inboundCount: 2, daysSinceLastInbound: 10 });
  const ativo = computeLeadScore({ intents: ['preco'], inboundCount: 2, daysSinceLastInbound: 0 });
  assert.ok(caiu.score < ativo.score);
  assert.ok(computeLeadScore({ disinterest: true, inboundCount: 3 }).score < 20);
});

// ---------- Edições ----------
test('classificação de edição: simples exige até 5 itens e até 15 min', () => {
  const simples = classifyEditRequest({
    items: Array.from({ length: 5 }, (_, i) => ({ description: `ajuste ${i}`, existingElement: true })),
    estimatedMinutes: 15,
  });
  assert.equal(simples.classification, 'simples');

  assert.equal(classifyEditRequest({
    items: Array.from({ length: 6 }, (_, i) => ({ description: `ajuste ${i}` })),
    estimatedMinutes: 10,
  }).classification, 'estrutural');

  assert.equal(classifyEditRequest({
    items: [{ description: 'trocar foto' }], estimatedMinutes: 16,
  }).classification, 'estrutural');

  assert.equal(classifyEditRequest({
    items: [{ description: 'criar nova seção de depoimentos', kind: 'secao_nova' }],
    estimatedMinutes: 10,
  }).classification, 'estrutural');

  assert.equal(classifyEditRequest({
    description: 'integrar com meu sistema de agendamento via API',
    estimatedMinutes: 10,
  }).classification, 'personalizado');
});

test('limites de edição por plano, sem acumular e pergunta não consome', () => {
  const essencial = evaluateEditAllowance({ planId: 'essencial', classification: 'simples', usedThisMonth: 0 });
  assert.equal(essencial.included, false);
  assert.equal(essencial.amountCents, PLANS[0].sales.extraEditCents);
  assert.equal(essencial.amountLabel, 'R$ 29,00');

  const negocio = evaluateEditAllowance({ planId: 'negocio', classification: 'simples', usedThisMonth: 0 });
  assert.equal(negocio.included, true);
  assert.equal(negocio.remainingThisMonth, 0);
  const negocioUsado = evaluateEditAllowance({ planId: 'negocio', classification: 'simples', usedThisMonth: 1 });
  assert.equal(negocioUsado.included, false);
  assert.equal(negocioUsado.amountCents, 2900);

  const pro = evaluateEditAllowance({ planId: 'pro', classification: 'simples', usedThisMonth: 2 });
  assert.equal(pro.included, true);
  assert.equal(evaluateEditAllowance({ planId: 'pro', classification: 'simples', usedThisMonth: 3 }).included, false);

  const pergunta = evaluateEditAllowance({ planId: 'essencial', classification: 'simples', isQuestion: true });
  assert.equal(pergunta.consumesAllowance, false);
  assert.equal(pergunta.amountCents, 0);

  const estrutural = evaluateEditAllowance({ planId: 'pro', classification: 'estrutural', usedThisMonth: 0 });
  assert.equal(estrutural.included, false);
  assert.equal(estrutural.amountLabel, 'A orçar');
});

test('solicitação de edição completa e transições de status', () => {
  const record = buildEditRequest({
    businessId: 7, businessName: 'Pet Shop Aurora', planId: 'negocio',
    description: 'Trocar a foto principal', estimatedMinutes: 10,
    items: [{ description: 'Trocar a foto principal', existingElement: true }],
    usedThisMonth: 0, source: 'conversa', conversationId: 3,
  });
  assert.equal(record.status, 'aprovada');
  assert.equal(record.included, true);
  assert.equal(record.source, 'conversa');
  assert.match(editRequestClientText(record), /Registrei/);
  assert.doesNotMatch(editRequestClientText(record), /—/);

  assert.equal(canTransitionEditRequest('recebida', 'em_avaliacao').ok, true);
  assert.equal(canTransitionEditRequest('recebida', 'concluida').ok, false);
  assert.equal(canTransitionEditRequest('em_execucao', 'concluida').ok, true);
  assert.equal(canTransitionEditRequest('concluida', 'em_execucao').ok, false);
});

// ---------- Follow-up ----------
const NOW = new Date('2027-01-05T15:00:00.000Z'); // 12h em Brasília
test('follow-up: contexto pela conversa e mensagem sem travessão', () => {
  assert.equal(followUpContextFor({ intents: ['objecao_preco'] }), 'objecao_preco');
  assert.equal(followUpContextFor({ intents: ['objecao_momento'] }), 'socio');
  assert.equal(followUpContextFor({ previewSent: true }), 'previa');
  assert.equal(followUpContextFor({ intents: ['preco'] }), 'interesse_nao_concluido');
  for (const ctx of ['previa', 'socio', 'objecao_preco', 'interesse_nao_concluido'] as const) {
    assert.doesNotMatch(followUpMessage(ctx, 'Aurora'), /—/);
  }
});

test('follow-up: travas de opt-out, desinteresse, humano, contrato e teto', () => {
  const base = { context: 'previa' as const, stage: 'previa', now: NOW };
  assert.equal(planFollowUp({ ...base, optedOut: true }).action, 'encerrar');
  assert.equal(planFollowUp({ ...base, disinterest: true }).action, 'encerrar');
  assert.equal(planFollowUp({ ...base, humanAssumed: true }).action, 'encerrar');
  assert.equal(planFollowUp({ ...base, contracted: true }).action, 'encerrar');
  assert.equal(planFollowUp({ ...base, attemptsDone: 3 }).action, 'encerrar');
  assert.equal(planFollowUp({ ...base, stage: 'pos_venda' }).action, 'encerrar');
  assert.equal(planFollowUp({ ...base, config: { enabled: false } }).action, 'encerrar');
});

test('follow-up: intervalo, janela de 24h e horário configurado', () => {
  const recente = planFollowUp({
    context: 'previa', stage: 'previa', now: NOW,
    lastInboundAt: '2027-01-05T14:00:00.000Z', lastOutboundAt: '2027-01-05T14:00:00.000Z',
    windowExpiresAt: '2027-01-06T14:00:00.000Z',
  });
  assert.equal(recente.action, 'aguardar');
  assert.ok(recente.nextAt);

  const vencido = planFollowUp({
    context: 'previa', stage: 'previa', now: NOW,
    lastInboundAt: '2027-01-05T08:00:00.000Z', lastOutboundAt: '2027-01-05T08:00:00.000Z',
    windowExpiresAt: '2027-01-06T08:00:00.000Z',
  });
  assert.equal(vencido.action, 'enviar_agora');

  const foraJanela = planFollowUp({
    context: 'previa', stage: 'previa', now: NOW,
    lastInboundAt: '2027-01-03T08:00:00.000Z', lastOutboundAt: '2027-01-03T08:00:00.000Z',
    windowExpiresAt: '2027-01-04T08:00:00.000Z',
  });
  assert.equal(foraJanela.action, 'pendencia_manual');

  const comTemplate = planFollowUp({
    context: 'previa', stage: 'previa', now: NOW,
    lastInboundAt: '2027-01-03T08:00:00.000Z', lastOutboundAt: '2027-01-03T08:00:00.000Z',
    windowExpiresAt: '2027-01-04T08:00:00.000Z',
    config: { authorizedTemplate: 'Template autorizado' },
  });
  assert.equal(comTemplate.action, 'template_autorizado');
  assert.equal(comTemplate.message, 'Template autorizado');

  const madrugada = planFollowUp({
    context: 'previa', stage: 'previa', now: new Date('2027-01-05T06:00:00.000Z'),
    lastInboundAt: '2027-01-04T20:00:00.000Z', lastOutboundAt: '2027-01-04T20:00:00.000Z',
    windowExpiresAt: '2027-01-05T20:00:00.000Z',
  });
  assert.equal(madrugada.action, 'aguardar');
  assert.match(madrugada.reason, /horário/);

  assert.equal(normalizeFollowUpConfig({ maxAttempts: 99 }).maxAttempts, 6);
});

// ---------- Pós-venda ----------
test('pós-venda responde com dado real e encaminha sem inventar', () => {
  const data = {
    planId: 'negocio', planLabel: 'Negócio', periodicity: 'mensal',
    amountCents: 5990, nextDueAt: '2027-02-01T12:00:00.000Z',
    lastPaymentAt: '2027-01-01T12:00:00.000Z',
    siteSlug: 'pet-aurora', siteStatus: 'publicado',
    siteUrl: 'https://linkfoco.vercel.app/site/pet-aurora',
    editsUsedThisMonth: 1, qrCount: 2,
  };
  assert.match(buildPostSaleAnswer('plano', data).text, /Negócio/);
  assert.match(buildPostSaleAnswer('link', data).text, /pet-aurora/);
  assert.match(buildPostSaleAnswer('edicoes', data).text, /usou 1/);
  assert.match(buildPostSaleAnswer('renovacao', data).text, /01\/02\/2027/);
  assert.match(buildPostSaleAnswer('qr', data).text, /2 criado/);
  assert.match(buildPostSaleAnswer('limites', data).text, /20 blocos/);

  const cancelamento = buildPostSaleAnswer('cancelamento', data);
  assert.equal(cancelamento.needsHuman, true);
  assert.doesNotMatch(cancelamento.text, /multa de|fidelidade de|reembolso de/);

  const naoPublicada = buildPostSaleAnswer('entrega', { ...data, siteStatus: 'rascunho' });
  assert.equal(naoPublicada.needsHuman, true);
  assert.doesNotMatch(naoPublicada.text, /já está no ar/);

  assert.equal(postSaleTopic('quero cancelar meu plano'), 'cancelamento');
  assert.equal(postSaleTopic('quantas edições tenho por mês?'), 'edicoes');
  for (const topic of ['plano', 'status', 'link', 'limites', 'catalogo', 'qr', 'edicoes', 'pagamento', 'renovacao', 'upgrade', 'cancelamento', 'entrega', 'acompanhamento'] as const) {
    assert.doesNotMatch(buildPostSaleAnswer(topic, data).text, /—/, topic);
  }
});

// ---------- Dashboard ----------
test('dashboard: intenção não é venda, receita só confirmada', () => {
  const dashboard = computeSalesDashboard({
    conversations: [
      { id: 1, leadScore: { score: 70 } },
      { id: 2, leadScore: { score: 10 }, paused: true },
      { id: 3, optedOut: true },
    ],
    messages: [
      { id: 1, conversationId: 1, direction: 'in', status: 'recebida', at: '2027-01-05T12:00:00Z', text: 'oi' },
      { id: 2, conversationId: 1, direction: 'out', status: 'enviada', at: '2027-01-05T12:05:00Z', text: 'prévia https://linkfoco.vercel.app/demo/x', salesAgent: { intents: ['previa'], stage: 'previa', validations: { gemini: { ok: false }, final: { ok: true } } } },
      { id: 3, conversationId: 2, direction: 'in', status: 'recebida', at: '2027-01-05T12:00:00Z', text: 'caro', salesAgent: { intents: ['objecao_preco'] } },
      { id: 4, conversationId: 2, direction: 'out', status: 'aguardando_aprovacao', at: '2027-01-05T12:06:00Z', text: 'rascunho' },
    ],
    contracts: [
      { id: 10, planLabel: 'Negócio', status: 'ativo', firstPaidAt: '2027-01-05T13:00:00Z' },
      { id: 11, planLabel: 'Pro', status: 'aguardando_primeiro_pagamento' },
    ],
    orders: [
      { id: 20, contractId: 10, status: 'confirmado', amountCents: 5990, checkoutUrl: 'https://pay.example/1' },
      { id: 21, contractId: 11, status: 'pendente', amountCents: 9990, checkoutUrl: 'https://pay.example/2' },
    ],
    events: [
      { action: 'Opt-out registrado' },
      { action: 'Gabriel aprovou a resposta' },
      { action: 'Gabriel editou a resposta' },
      { action: 'Gabriel assumiu o atendimento' },
    ],
    editRequests: [{ status: 'recebida' }, { status: 'concluida' }],
    followUps: [{ status: 'enviado' }, { status: 'pendente' }],
  });
  assert.equal(dashboard.leads, 3);
  assert.equal(dashboard.atendidos, 1);
  assert.equal(dashboard.tempoMedioRespostaMin, 5);
  assert.equal(dashboard.qualificados, 1);
  assert.equal(dashboard.previasEnviadas, 1);
  assert.equal(dashboard.linksPagamento, 2);
  assert.equal(dashboard.contratacoesConfirmadas, 1);
  assert.equal(dashboard.receitaConfirmadaCents, 5990);
  assert.equal(dashboard.planos['Negócio'], 1);
  assert.equal(dashboard.objecoes.objecao_preco, 1);
  assert.equal(dashboard.errosEvitados, 1);
  assert.equal(dashboard.respostasAprovadas, 1);
  assert.equal(dashboard.respostasCorrigidas, 1);
  assert.ok(dashboard.duvidasSemResposta >= 1);
  assert.equal(dashboard.edicoesAbertas, 1);
  assert.match(dashboard.nota, /Intenção não é venda/);
});

// ---------- Integração no código ----------
test('schema tem as tabelas do Sprint 2 e runtime não cria tabela', () => {
  const schema = read('src/db/schema.ts');
  for (const table of ['ops_edit_requests', 'ops_follow_ups', 'ops_sales_learnings', 'ops_lead_scores']) {
    assert.ok(schema.includes(table), table);
  }
  const runtime = [
    read('src/db/central-actions.ts'),
    read('src/db/central-pagamentos-whatsapp.ts'),
    read('src/db/central-repositories.ts'),
  ].join('\n');
  assert.doesNotMatch(runtime, /CREATE TABLE|create table/);
});

test('motor WhatsApp integra autonomia, score, follow-up e pós-venda sem quebrar travas', () => {
  const motor = read('src/db/central-pagamentos-whatsapp.ts');
  for (const trecho of [
    'resolveAutonomy', 'computeLeadScore', 'planFollowUp', 'buildPostSaleAnswer',
    'buildEditRequest', 'aguardando_aprovacao', 'sprint2Flow',
    'sendConversationText', 'processDueFollowUps', 'regenerateConversationDraft',
    'verifyZernioSignature', 'whatsappWindowOpen', 'optedOut',
  ]) {
    assert.ok(motor.includes(trecho), trecho);
  }
});

test('Central tem área do Agente Comercial com todas as ações', () => {
  const view = read('src/views/CentralOperacoesView.tsx');
  for (const trecho of [
    'Agente Comercial IA', 'Aprovar resposta', 'Editar resposta', 'Regenerar',
    'Assumir atendimento', 'Devolver à IA', 'Pausar automação', 'Encerrar',
    'Solicitações de edição', 'Follow-ups e aprendizados', 'Score',
    'sales-autonomia', 'edicao-criar', 'followup-processar',
  ]) {
    assert.ok(view.includes(trecho), trecho);
  }
  const actions = read('src/db/central-actions.ts');
  for (const action of [
    'sales-autonomia', 'sales-aprovar', 'sales-editar', 'sales-enviar',
    'sales-regenerar', 'sales-assumir', 'sales-devolver', 'sales-corrigir',
    'sales-aprendizado', 'sales-pausar-automacao', 'sales-encerrar',
    'edicao-criar', 'edicao-atualizar', 'followup-config',
    'followup-processar', 'followup-cancelar',
  ]) {
    assert.ok(actions.includes(action), action);
  }
});

test('textos comerciais do Sprint 2 sem travessão e preços do catálogo', () => {
  const lib = read('src/lib/sales-operations.ts');
  assert.doesNotMatch(lib, /—/);
  assert.match(lib, /from '.\/plans\.ts'/);
  assert.doesNotMatch(lib, /R\$ 97/);
});
