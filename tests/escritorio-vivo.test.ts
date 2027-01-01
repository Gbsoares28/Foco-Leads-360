import test from 'node:test';
import assert from 'node:assert/strict';
import { nextBehavior, behaviorDuration, IDLE_CYCLE } from '../src/lib/escritorio-vivo.ts';

test('executando trabalha conforme a função', () => {
  assert.equal(nextBehavior('jocelia', 'executando', 0), 'pc');
  assert.equal(nextBehavior('aurora', 'executando', 0), 'telefone');
  assert.equal(nextBehavior('monique', 'executando', 0), 'telefone');
  assert.equal(nextBehavior('alice', 'executando', 0), 'arquivos');
});

test('disponível alterna tarefas e circula pelo escritório', () => {
  const seen = new Set(IDLE_CYCLE.map((_, i) => nextBehavior('arthur', 'disponivel', i)));
  assert.ok(seen.has('caminhando'));
  assert.ok(seen.has('pc') && seen.has('telefone') && seen.has('smartphone') && seen.has('arquivos'));
});

test('status especiais têm comportamento próprio', () => {
  assert.equal(nextBehavior('arthur', 'aguardando_resposta', 0), 'smartphone');
  assert.equal(nextBehavior('priscila', 'aguardando_pagamento', 1), 'smartphone');
  assert.equal(nextBehavior('arthur', 'bloqueado', 3), 'bloqueado');
  assert.equal(nextBehavior('arthur', 'pausado', 3), 'pausado');
  assert.equal(nextBehavior('luis', 'concluido', 0), 'comemorando');
  assert.equal(nextBehavior('luis', 'concluido', 1), 'pc');
});

test('durações dessincronizam os agentes', () => {
  assert.notEqual(behaviorDuration('pc', 1), behaviorDuration('pc', 2));
  assert.ok(behaviorDuration('telefone', 5) > 4000);
});
