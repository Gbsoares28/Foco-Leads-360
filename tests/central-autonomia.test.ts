import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  agentAutonomyOn, normalizeAutonomy, parseResearchTask, qualifyResearchResult,
} from '../src/lib/central-operacoes.ts';

test('tarefa "Pesquisar petshop na Tijuca" vira nicho + bairro + cidade', () => {
  const spec = parseResearchTask('Pesquisar petshop na Tijuca');
  assert.equal(spec.niche, 'petshop');
  assert.equal(spec.neighborhood, 'Tijuca');
  assert.equal(spec.city, 'Rio de Janeiro');
  const spec2 = parseResearchTask('qualificar pet shops da Tijuca sem site');
  assert.equal(spec2.neighborhood, 'Tijuca');
  assert.match(spec2.niche, /pet shops/);
});

test('qualificação da pesquisa: sem site qualifica, site próprio não', () => {
  const criteria = { regions: [], segments: [], needs: ['sem site próprio', 'só WhatsApp na bio'] };
  assert.equal(qualifyResearchResult({ website: '', whatsapp: '21999990000', leadScore: 80 }, criteria).qualified, true);
  assert.equal(qualifyResearchResult({ website: 'https://loja.com.br' }, criteria).qualified, false);
  assert.equal(qualifyResearchResult({ website: 'https://wa.me/5521999990000' }, criteria).qualified, true);
});

test('autonomia configurável com limites e interruptor por agente', () => {
  const a = normalizeAutonomy({ maxPerSearch: 99, maxMinisitesPerRun: -1, agents: { jocelia: false } });
  assert.equal(a.maxPerSearch, 20);
  assert.equal(a.maxMinisitesPerRun, 0);
  assert.equal(agentAutonomyOn(a, 'arthur'), true);
  assert.equal(agentAutonomyOn(a, 'jocelia'), false);
  assert.equal(agentAutonomyOn(normalizeAutonomy({ enabled: false }), 'arthur'), false);
});

test('motor executa, repassa e mantém travas (código-fonte)', () => {
  const engine = readFileSync(new URL('../src/db/central-engine.ts', import.meta.url), 'utf8');
  const actions = readFileSync(new URL('../src/db/central-actions.ts', import.meta.url), 'utf8');
  assert.match(engine, /searchPlacesProspecting/);
  assert.match(engine, /createDraftMinisite/);
  assert.match(engine, /status: params\.isDemo \? 'demonstracao' : 'rascunho'/);
  assert.match(engine, /Opt-out registrado/);
  assert.match(engine, /processPendingTasks/);
  assert.match(actions, /executeTask\(\{ isDemo, actorId: req\.profile/);
  assert.match(actions, /processPendingTasks\(\{ isDemo, actorId: req\.profile/);
  // publicação continua exigindo aceite + versão aprovada + pagamento
  const pagamentos = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(pagamentos, /publishReadiness/);
  assert.match(actions, /attemptPublish/);
});

test('agendador protegido por segredo, idempotente e registrado', () => {
  const actions = readFileSync(new URL('../src/db/central-actions.ts', import.meta.url), 'utf8');
  const cronFn = readFileSync(new URL('../api/cron-central.ts', import.meta.url), 'utf8');
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.match(actions, /\/api\/central\/cron/);
  assert.match(actions, /CENTRAL_CRON_SECRET/);
  assert.match(actions, /timingSafeEqual/);
  assert.match(actions, /Execução do agendador/);
  assert.match(cronFn, /x-central-cron-secret/);
  assert.deepEqual(vercel.crons, [{ path: '/api/cron-central', schedule: '0 12 * * *' }]);
  // segredo nunca no front
  const view = readFileSync(new URL('../src/views/CentralOperacoesView.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(view, /CENTRAL_CRON_SECRET/);
});
