import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  AGENT_DEFINITIONS, addPeriod, buildApproach, dedupeKey, deriveContractStatus,
  isInRenewalQueue, ownerMeetingNotification, planPriceCents, publishReadiness,
  qualifyBusiness, shouldNotifyOwner, validatePaymentConfirmation,
} from '../src/lib/central-operacoes.ts';
import { extractPublicMinisiteSlugFromPath, isReservedSlug } from '../src/lib/slug-utils.ts';

test('oito agentes com função e permissões próprias', () => {
  assert.equal(AGENT_DEFINITIONS.length, 8);
  assert.deepEqual(AGENT_DEFINITIONS.map((a) => a.defaultName),
    ['Arthur', 'Aurora', 'Monique', 'Ana Clara', 'Jocélia', 'Priscila', 'Alice', 'Luis']);
  for (const a of AGENT_DEFINITIONS) assert.ok(a.permissions.length >= 2, a.key);
});

test('fechamento por mensagem não gera aviso ao dono; reunião com ele, sim', () => {
  // Venda por mensagem: nenhum evento de reunião => sem notificação.
  assert.equal(shouldNotifyOwner({ requiresOwner: false, status: 'confirmada' }, 'confirmada'), false);
  assert.equal(shouldNotifyOwner({ requiresOwner: true, status: 'confirmada' }, 'confirmada'), true);
  assert.equal(shouldNotifyOwner({ requiresOwner: true, status: 'confirmada' }, 'alterada'), true);
  assert.equal(shouldNotifyOwner({ requiresOwner: true, status: 'confirmada' }, 'cancelada'), true);
});

test('avisos de reunião Meet e presencial carregam empresa, motivo, data e local/link', () => {
  const online = ownerMeetingNotification({ businessName: 'Pet Shop Aurora', reason: 'Fechar plano', startsAt: '2027-01-05T14:00:00.000Z', mode: 'online', meetLink: 'https://meet.google.com/abc', event: 'confirmada' });
  assert.match(online.title, /Pet Shop Aurora/);
  assert.match(online.body, /Fechar plano/);
  assert.match(online.body, /meet\.google\.com\/abc/);
  const presencial = ownerMeetingNotification({ businessName: 'Barbearia Sul', reason: 'Visita', startsAt: '2027-01-06T14:00:00.000Z', mode: 'presencial', address: 'Rua A, 10 — Tijuca', contactName: 'Marcos', event: 'alterada' });
  assert.match(presencial.body, /Rua A, 10/);
  assert.match(presencial.body, /Marcos/);
});

test('pagamento pendente x confirmado, valor divergente e aviso repetido sem duplicar', () => {
  const order = { amountCents: 5990, status: 'pendente' };
  assert.deepEqual(validatePaymentConfirmation({ order, amountCents: 5990, transactionRef: 'tx-1', existingRefs: [] }), { ok: true, duplicate: false });
  const wrong = validatePaymentConfirmation({ order, amountCents: 100, transactionRef: 'tx-2', existingRefs: [] });
  assert.equal(wrong.ok, false);
  const repeated = validatePaymentConfirmation({ order: { amountCents: 5990, status: 'confirmado' }, amountCents: 5990, transactionRef: 'tx-1', existingRefs: ['tx-1'] });
  assert.deepEqual(repeated.ok && repeated.duplicate, true);
  const reusedRef = validatePaymentConfirmation({ order, amountCents: 5990, transactionRef: 'tx-1', existingRefs: ['tx-1'] });
  assert.deepEqual(reusedRef.ok && reusedRef.duplicate, true);
});

test('publicação só com aceite + versão aprovada + pagamento, em qualquer ordem', () => {
  assert.equal(publishReadiness({ hasAcceptance: true, hasApprovedVersion: false, hasConfirmedPayment: true, alreadyPublished: false }).ready, false);
  assert.equal(publishReadiness({ hasAcceptance: true, hasApprovedVersion: true, hasConfirmedPayment: false, alreadyPublished: false }).ready, false);
  assert.equal(publishReadiness({ hasAcceptance: true, hasApprovedVersion: true, hasConfirmedPayment: true, alreadyPublished: false }).ready, true);
  // já publicado: não duplica
  assert.equal(publishReadiness({ hasAcceptance: true, hasApprovedVersion: true, hasConfirmedPayment: true, alreadyPublished: true }).ready, false);
});

test('plano mensal e anual (10 meses) com vencimento calculado', () => {
  assert.equal(planPriceCents('essencial', 'mensal'), 3490);
  assert.equal(planPriceCents('essencial', 'anual'), 34900);
  assert.equal(planPriceCents('pro', 'anual'), 99900);
  const start = new Date('2027-01-01T12:00:00Z');
  assert.equal(addPeriod(start, 'mensal').toISOString().slice(0, 10), '2027-02-01');
  assert.equal(addPeriod(start, 'anual').toISOString().slice(0, 10), '2028-01-01');
});

test('status do contrato, fila de renovação (7 dias) e renovação atualiza vencimento', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  assert.equal(deriveContractStatus({ firstPaidAt: null }, now), 'aguardando_primeiro_pagamento');
  assert.equal(deriveContractStatus({ firstPaidAt: '2026-12-15', nextDueAt: '2027-02-15' }, now), 'ativo');
  assert.equal(deriveContractStatus({ firstPaidAt: '2026-12-15', nextDueAt: '2027-01-15' }, now), 'proximo_do_vencimento');
  assert.equal(deriveContractStatus({ firstPaidAt: '2026-12-01', nextDueAt: '2027-01-01' }, now), 'vencido');
  assert.equal(deriveContractStatus({ firstPaidAt: '2026-12-01', nextDueAt: '2027-01-01', cancelledAt: '2027-01-02' }, now), 'cancelado');
  assert.equal(isInRenewalQueue({ firstPaidAt: '2026-12-15', nextDueAt: '2027-01-15' }, now, 7), true);
  assert.equal(isInRenewalQueue({ firstPaidAt: '2026-12-15', nextDueAt: '2027-01-15' }, now, 3), false);
  // renovação paga antes do vencimento estende a partir do vencimento atual
  const next = addPeriod(new Date('2027-01-15T12:00:00Z'), 'mensal');
  assert.equal(next.toISOString().slice(0, 10), '2027-02-15');
});

test('qualificação do Arthur com evidência e dedupe', () => {
  const q = qualifyBusiness(
    { name: 'Pet Shop Aurora', category: 'pet shop', city: 'Rio de Janeiro', neighborhood: 'Tijuca', whatsapp: '21999990000' },
    { regions: ['Tijuca'], segments: ['pet'], needs: ['sem site próprio'] },
  );
  assert.equal(q.qualified, true);
  assert.ok(q.evidence.length >= 3);
  const withSite = qualifyBusiness(
    { name: 'Loja X', category: 'loja', city: 'Rio', website: 'https://lojax.com.br' },
    { regions: [], segments: [], needs: ['sem site próprio'] },
  );
  assert.equal(withSite.qualified, false);
  assert.equal(dedupeKey({ name: 'A', whatsapp: '(21) 99999-0000' }), dedupeKey({ name: 'B', phone: '21999990000' }));
});

test('abordagem da Aurora personalizada com saída (opt-out)', () => {
  const msg = buildApproach({ businessName: 'Pet Shop Aurora', need: 'sem site próprio' });
  assert.match(msg, /Pet Shop Aurora/);
  assert.match(msg, /parar/);
});

test('rotas da Central são do painel, não slug de minisite', () => {
  for (const route of ['central-operacoes', 'renovacoes']) {
    assert.equal(isReservedSlug(route), true, route);
    assert.equal(extractPublicMinisiteSlugFromPath(`/${route}`), null, route);
  }
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const sources = vercel.rewrites.map((r: { source: string }) => r.source);
  assert.ok(sources.includes('/central-operacoes'));
  assert.ok(sources.includes('/renovacoes'));
  const slugRule = sources.find((s: string) => s.startsWith('/:slug'));
  assert.match(slugRule, /central-operacoes\$/);
  assert.match(slugRule, /renovacoes\$/);
  // rewrite do painel vem antes da regra de slug
  assert.ok(sources.indexOf('/central-operacoes') < sources.findIndex((s: string) => s.startsWith('/:slug')));
});

test('tabelas da Central declaradas no schema (provisionamento)', () => {
  const schema = readFileSync(new URL('../src/db/schema.ts', import.meta.url), 'utf8');
  for (const table of ['ops_agents', 'ops_tasks', 'ops_events', 'ops_contracts', 'ops_orders', 'ops_meetings', 'ops_notifications', 'ops_settings']) {
    assert.match(schema, new RegExp(`'${table}'`), table);
  }
});

test('abas operacionais: ensure confere information_schema antes de qualquer DDL', () => {
  const repo = readFileSync(new URL('../src/db/operations-repositories.ts', import.meta.url), 'utf8');
  const ensure = repo.slice(repo.indexOf('export async function ensureOperationsTables'));
  assert.ok(ensure.indexOf('information_schema') < ensure.indexOf('OPERATIONS_DDL) {'));
  assert.match(repo, /operationsTablesBlocked/);
  assert.match(repo, /safeRows/);
  // tabelas operacionais declaradas no schema
  const schema = readFileSync(new URL('../src/db/schema.ts', import.meta.url), 'utf8');
  for (const t of ['clients', 'tasks', 'proposals', 'projects', 'financial_entries']) {
    assert.match(schema, new RegExp(`'${t}'`), t);
  }
});
