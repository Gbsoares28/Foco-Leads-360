import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_MODEL,
  DEFAULT_WEIGHTS,
  DEMO_LEADS,
  DEMO_SERVICES,
  aggregateByRegion,
  classifyManifestation,
  classifyScore,
  dashboardStats,
  decayFactor,
  dedupeLeads,
  geoScore,
  isBlocked,
  learningInsights,
  matchServices,
  normalizeText,
  parseNaturalSearch,
  recommendContent,
  restoreDefaultModel,
  scoreLead,
  simulateWeights,
  suggestApproach,
  validateWeights,
  type LeadInput,
} from '../src/lib/social-intelligence.ts';

const NOW = new Date('2027-01-01T12:00:00-03:00');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

function lead(partial: Partial<LeadInput>): LeadInput {
  return { id: 'lead-1', displayName: 'Pessoa Teste', evidences: [], ...partial };
}

describe('classifyManifestation', () => {
  it('curtida genérica tem relevância muito baixa', () => {
    const like = classifyManifestation('', 'like');
    assert.equal(like.category, 'interesse_generico');
    assert.ok(like.relevance <= 10);
    assert.equal(classifyManifestation('Que fofo! 😍').category, 'interesse_generico');
  });

  it('escada de relevância é crescente até a solicitação explícita', () => {
    const cases: Array<[string, string]> = [
      ['Que lindo!', 'interesse_generico'],
      ['Sempre acompanho seu conteúdo, salvo todos os posts', 'interesse_recorrente'],
      ['Preciso melhorar o comportamento dele', 'necessidade_declarada'],
      ['Meu cachorro puxa na coleira no passeio', 'problema_relatado'],
      ['Alguma dica pra ele parar de pular nas visitas?', 'busca_orientacao'],
      ['Como resolvo isso? Ele destrói tudo quando fica sozinho', 'busca_solucao'],
      ['Alguém conhece um adestrador na Tijuca?', 'pedido_recomendacao'],
      ['Qto custa o adestramento?', 'intencao_compra'],
      ['Quero contratar um adestrador, tem horário essa semana?', 'intencao_contratacao'],
      ['Quero contratar seu adestramento domiciliar, como começo?', 'interesse_explicito_servico'],
    ];
    let previous = -1;
    for (const [text, category] of cases) {
      const result = classifyManifestation(text);
      assert.equal(result.category, category, text);
      assert.ok(result.relevance > previous, `${text}: ${result.relevance} deveria ser > ${previous}`);
      previous = result.relevance;
    }
    assert.equal(previous, 100);
  });

  it('normaliza acentos, abreviações e sinônimos populares', () => {
    assert.equal(normalizeText('Qto custa p/ vc?'), 'quanto custa para voce?');
    const reativo = classifyManifestation('ele late p/ outros cães na rua');
    assert.ok(reativo.problems.includes('reatividade_caes'));
    assert.ok(classifyManifestation('meus gatos brigando toda noite').problems.includes('gatos_brigando'));
    assert.ok(classifyManifestation('faz xixi fora do lugar direto').problems.includes('xixi_fora_lugar'));
    assert.ok(classifyManifestation('destrói a casa quando fica sozinho').problems.includes('destruicao_sozinho'));
    assert.ok(classifyManifestation('puxa na guia demais').problems.includes('puxa_coleira'));
    assert.equal(classifyManifestation('procuro adestrdor na Tijuca').category, 'intencao_contratacao');
  });

  it('desinteresse é negativo', () => {
    const result = classifyManifestation('Não tenho interesse, pare de mandar mensagem');
    assert.equal(result.category, 'desinteresse');
    assert.equal(result.isNegative, true);
    assert.equal(result.relevance, 0);
  });
});

describe('geoScore', () => {
  it('residência declarada na área-alvo pontua máximo', () => {
    const result = geoScore([{ region: 'Tijuca', confidence: 'declarada' }], ['Grande Tijuca']);
    assert.equal(result.score, 100);
    assert.equal(result.confidence, 'declarada');
  });

  it('visita não é residência: menção fraca tem confiança baixa', () => {
    const result = geoScore([{ region: 'Tijuca', text: 'Fui passear na Tijuca no fim de semana' }], ['Tijuca']);
    assert.equal(result.confidence, 'baixa');
    assert.ok(result.score <= 35);
    assert.match(result.explanation, /não comprova residência/);
  });

  it('sem região é desconhecida, não incompatível', () => {
    const result = geoScore([], ['Tijuca']);
    assert.equal(result.confidence, 'desconhecida');
    assert.ok(result.score > 0 && result.score < 50);
  });

  it('região excluída zera e Barra da Tijuca não é Tijuca', () => {
    assert.equal(geoScore(['Recreio dos Bandeirantes'], ['Tijuca'], ['Recreio dos Bandeirantes']).score, 0);
    const barra = geoScore([{ region: 'Barra da Tijuca', confidence: 'declarada' }], ['Tijuca']);
    assert.ok(barra.score <= 15);
    assert.equal(barra.matchedRegions.length, 0);
  });

  it('menções repetidas elevam a confiança', () => {
    const result = geoScore(['Vila Isabel', 'Vila Isabel'], ['Grande Tijuca']);
    assert.equal(result.confidence, 'alta');
    assert.equal(result.score, 90);
  });
});

describe('decayFactor', () => {
  it('segue a curva padrão nos pontos de controle', () => {
    assert.equal(decayFactor(0), 1);
    assert.equal(decayFactor(7), 0.9);
    assert.equal(decayFactor(15), 0.75);
    assert.equal(decayFactor(30), 0.55);
    assert.equal(decayFactor(60), 0.3);
    assert.equal(decayFactor(90), 0.15);
    assert.equal(decayFactor(180), 0.05);
  });

  it('interpola entre pontos e nunca fica negativo', () => {
    const mid = decayFactor(11);
    assert.ok(mid < 0.9 && mid > 0.75);
    assert.equal(decayFactor(10000), 0);
    assert.equal(decayFactor(-3), 1);
  });
});

describe('pesos e modelo', () => {
  it('pesos padrão somam 100 com a distribuição do brief', () => {
    assert.deepEqual(DEFAULT_WEIGHTS, {
      intencao: 25, servico: 20, geo: 20, recencia: 10,
      engajamento: 10, necessidade: 5, relacionamento: 5, evidencias: 5,
    });
    assert.equal(validateWeights(DEFAULT_WEIGHTS).valid, true);
    assert.equal(validateWeights({ ...DEFAULT_WEIGHTS, intencao: 30 }).valid, false);
    assert.match(validateWeights({ ...DEFAULT_WEIGHTS, intencao: -5 }).errors.join(' '), /negativo|soma/);
  });

  it('restore devolve cópia independente do padrão', () => {
    const restored = restoreDefaultModel();
    restored.weights.intencao = 99;
    assert.equal(DEFAULT_MODEL.weights.intencao, 25);
    assert.equal(restoreDefaultModel().weights.intencao, 25);
  });

  it('simulateWeights compara sem aplicar', () => {
    const hot = lead({
      region: 'Tijuca',
      evidences: [{ id: 'e1', type: 'dm', text: 'Quero contratar seu adestramento domiciliar, moro na Tijuca', dateISO: daysAgo(1), source: 'teste', region: 'Tijuca', geoConfidence: 'declarada' }],
    });
    const simulation = simulateWeights([hot], DEMO_SERVICES, { ...DEFAULT_WEIGHTS, intencao: 45, servico: 10, geo: 10 }, DEFAULT_MODEL, undefined, { now: NOW });
    assert.equal(simulation.valid, true);
    assert.equal(simulation.results.length, 1);
    assert.ok(simulation.results[0].after >= simulation.results[0].before);
    assert.equal(DEFAULT_MODEL.weights.intencao, 25);
  });
});

describe('matchServices', () => {
  it('problema + região compatíveis pontuam alto com motivos', () => {
    const matches = matchServices(
      lead({
        region: 'Tijuca',
        evidences: [{ id: 'e1', type: 'comment', text: 'Meu cachorro puxa na coleira e late pra outros cães', dateISO: daysAgo(1), source: 'teste' }],
      }),
      DEMO_SERVICES,
    );
    assert.ok(matches[0].score >= 60);
    assert.ok(matches[0].reasons.length > 0);
    assert.ok(matches[0].matchedProblems.length > 0);
  });

  it('palavra negativa rebaixa e marca incompatível', () => {
    const matches = matchServices(
      lead({
        evidences: [{ id: 'e1', type: 'comment', text: 'Quero comprar filhote, filhote para vender?', dateISO: daysAgo(1), source: 'teste' }],
      }),
      DEMO_SERVICES,
    );
    const filhote = matches.find((m) => m.serviceId === 'filhote-bem-educado');
    assert.ok(filhote);
    assert.ok(filhote.negativeHits.length > 0);
    assert.equal(filhote.compatible, false);
    assert.ok(filhote.score <= 15);
  });
});

describe('scoreLead', () => {
  it('lead quente explícito, recente e na área passa de 85', () => {
    const hot = lead({
      region: 'Tijuca', relationship: 'seguidor', stage: 'conversa_iniciada',
      evidences: [
        { id: 'e1', type: 'comment', text: 'Meu cachorro puxa na coleira e late pra outros cães, moro na Tijuca. Quero contratar seu adestramento domiciliar, como começo?', dateISO: daysAgo(2), source: 'teste', region: 'Tijuca', geoConfidence: 'declarada' },
        { id: 'e2', type: 'save', dateISO: daysAgo(3), source: 'teste', region: 'Tijuca', geoConfidence: 'moderada' },
        { id: 'e3', type: 'dm', text: 'Quanto custa e tem horário essa semana?', dateISO: daysAgo(1), source: 'teste', region: 'Tijuca', geoConfidence: 'declarada' },
      ],
    });
    const result = scoreLead(hot, DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW });
    assert.ok(result.score >= 85, `score ${result.score}`);
    assert.equal(result.classification, 'muito_quente');
    assert.equal(result.breakdown.intencao.weight, 25);
    assert.ok(result.explanation.length >= 8);
    assert.ok(result.bestService);
  });

  it('classificações seguem os cortes 85/70/50/25', () => {
    assert.equal(classifyScore(85), 'muito_quente');
    assert.equal(classifyScore(70), 'quente');
    assert.equal(classifyScore(50), 'morno');
    assert.equal(classifyScore(25), 'frio');
    assert.equal(classifyScore(24), 'baixa_prioridade');
  });

  it('negative scoring: opt-out zera, já cliente tem teto, sinal antigo penaliza', () => {
    const base = lead({
      region: 'Tijuca',
      evidences: [{ id: 'e1', type: 'dm', text: 'Quero contratar seu adestramento domiciliar', dateISO: daysAgo(1), source: 'teste', region: 'Tijuca', geoConfidence: 'declarada' }],
    });
    assert.equal(scoreLead({ ...base, doNotContact: true }, DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW }).score, 0);
    const client = scoreLead({ ...base, alreadyClient: true }, DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW });
    assert.ok(client.score <= 20);
    assert.ok(client.penalties.some((p) => p.code === 'ja_cliente'));

    const old = scoreLead(
      { ...base, evidences: [{ ...base.evidences[0], dateISO: daysAgo(200) }] },
      DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW },
    );
    assert.ok(old.penalties.some((p) => p.code === 'sinal_antigo'));
    assert.ok(old.score < scoreLead(base, DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW }).score);
  });

  it('desinteresse bloqueia e região excluída penaliza', () => {
    const disinterested = lead({
      evidences: [{ id: 'e1', type: 'dm', text: 'Não tenho interesse, pare de mandar', dateISO: daysAgo(1), source: 'teste' }],
    });
    const result = scoreLead(disinterested, DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW });
    assert.equal(result.blocked, true);
    assert.ok(result.penalties.some((p) => p.code === 'desinteresse'));
    assert.equal(isBlocked(disinterested).blocked, true);

    const excluded = scoreLead(
      lead({
        region: 'Recreio dos Bandeirantes',
        evidences: [{ id: 'e1', type: 'dm', text: 'Quero contratar um adestrador', dateISO: daysAgo(1), source: 'teste', region: 'Recreio dos Bandeirantes', geoConfidence: 'declarada' }],
      }),
      DEMO_SERVICES, DEFAULT_MODEL, ['Grande Tijuca'], { now: NOW, excludedRegions: ['Recreio dos Bandeirantes'] },
    );
    assert.ok(excluded.penalties.some((p) => p.code === 'regiao_excluida'));
  });

  it('insuficiência é sinalizada sem inventar dado', () => {
    const weak = scoreLead(
      lead({ evidences: [{ id: 'e1', type: 'like', dateISO: daysAgo(1), source: 'teste' }] }),
      DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW },
    );
    assert.equal(weak.insufficientData, true);
    assert.ok(weak.insufficiencyReasons.some((r) => /Região desconhecida/.test(r)));
    assert.equal(weak.confidence, 'baixa');
    assert.ok(weak.score < 25);
    assert.match(weak.explanation.join(' '), /desconhecida/);
  });

  it('sinais de velocity/frequency/fadiga são calculados das evidências', () => {
    const busy = lead({
      contactCount: 6, lastContactAt: daysAgo(2),
      evidences: [0, 1, 2].map((i) => ({
        id: `e${i}`, type: 'comment' as const, text: 'Adorei seu conteúdo, sempre acompanho',
        dateISO: daysAgo(i), source: 'teste',
      })),
    });
    const result = scoreLead(busy, DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW });
    assert.equal(result.signals.frequency30d, 3);
    assert.equal(result.signals.velocityPerWeek, 3);
    assert.equal(result.signals.contactFatigue, 'alta');
    assert.ok(result.signals.brandAffinity > 0);
  });
});

describe('dedupeLeads e isBlocked', () => {
  it('deduplica por username, telefone e nome+região', () => {
    const leads: LeadInput[] = [
      lead({ id: 'a', username: '@Maria.Silva', evidences: [{ id: 'e1', type: 'like', dateISO: daysAgo(1), source: 't' }] }),
      lead({ id: 'b', displayName: 'Maria Silva', instagramUrl: 'https://instagram.com/maria.silva/', phone: '+55 21 99999-0000', evidences: [] }),
      lead({ id: 'c', displayName: 'Outra Pessoa', phone: '21999990000', evidences: [] }),
      lead({ id: 'd', displayName: 'João Souza', region: 'Tijuca', evidences: [] }),
      lead({ id: 'e', displayName: 'joao souza', region: 'tijuca', evidences: [] }),
      lead({ id: 'f', displayName: 'Única', region: 'Grajaú', evidences: [] }),
    ];
    const result = dedupeLeads(leads);
    assert.equal(result.unique.length, 3);
    assert.equal(result.removedCount, 3);
    assert.ok(result.duplicates.length >= 2);
  });

  it('opt-out de qualquer duplicata é preservado na fusão', () => {
    const result = dedupeLeads([
      lead({ id: 'a', username: 'x.demo', evidences: [{ id: 'e1', type: 'like', dateISO: daysAgo(1), source: 't' }] }),
      lead({ id: 'b', username: 'x.demo', doNotContact: true, evidences: [] }),
    ]);
    assert.equal(result.unique.length, 1);
    assert.equal(result.unique[0].doNotContact, true);
    assert.equal(isBlocked(result.unique[0]).blocked, true);
  });
});

describe('parseNaturalSearch', () => {
  it('interpreta o exemplo do Gabriel de forma determinística', () => {
    const result = parseNaturalSearch(
      'Pessoas na Tijuca e em Vila Isabel com cachorro que puxa na guia e late para outros cães procurando adestrador domiciliar',
    );
    assert.ok(result.regions.includes('Tijuca'));
    assert.ok(result.regions.includes('Vila Isabel'));
    assert.ok(result.problems.includes('puxa_coleira'));
    assert.ok(result.problems.includes('reatividade_caes'));
    assert.ok(result.services.includes('adestramento-domiciliar-caes'));
    assert.equal(result.modality, 'presencial');
    assert.ok(result.variations.length > 0);
    assert.ok(result.suggestedNegativeKeywords.includes('emprego'));
  });

  it('Grande Tijuca expande e Barra da Tijuca não vira Tijuca', () => {
    const grande = parseNaturalSearch('tutores na Grande Tijuca com gatos brigando');
    assert.ok(grande.expandedRegions.includes('Vila Isabel'));
    assert.ok(grande.problems.includes('gatos_brigando'));
    const barra = parseNaturalSearch('adestrador na Barra da Tijuca');
    assert.deepEqual(barra.regions, ['Barra da Tijuca']);
    const niteroi = parseNaturalSearch('consultoria online para quem mora em Niterói');
    assert.ok(niteroi.regions.includes('Niterói'));
    assert.equal(niteroi.modality, 'online');
  });
});

describe('demonstração identificada', () => {
  it('13 serviços de demonstração', () => {
    assert.equal(DEMO_SERVICES.length, 13);
    assert.ok(DEMO_SERVICES.every((s) => s.isDemo === true));
    assert.equal(new Set(DEMO_SERVICES.map((s) => s.id)).size, 13);
  });

  it('leads sintéticos marcados, com usernames fictícios .demo', () => {
    assert.ok(DEMO_LEADS.length >= 6);
    for (const demoLead of DEMO_LEADS) {
      assert.equal(demoLead.isDemo, true);
      assert.equal(demoLead.synthetic, true);
      assert.match(demoLead.username ?? '', /\.demo$/);
      assert.ok(demoLead.evidences.every((e) => e.source === 'demo_sintetico'));
    }
    const scored = DEMO_LEADS.map((l) => scoreLead(l, DEMO_SERVICES));
    assert.ok(scored.some((s) => s.classification === 'muito_quente'));
    assert.ok(scored.some((s) => s.blocked));
  });
});

describe('agregações sem números fictícios', () => {
  it('dashboard só usa os dados passados; sem serviços, score é null', () => {
    const stats = dashboardStats(DEMO_LEADS);
    assert.equal(stats.totalLeads, DEMO_LEADS.length);
    assert.equal(stats.demoLeads, DEMO_LEADS.length);
    assert.equal(stats.averageScore, null);
    assert.equal(stats.byClassification, null);
    assert.equal(stats.convertedValueTotal, null);
    assert.equal(stats.pipelineValueTotal, null);

    const withServices = dashboardStats(DEMO_LEADS, DEMO_SERVICES);
    assert.ok(typeof withServices.averageScore === 'number');
    const classified = Object.values(withServices.byClassification ?? {}).reduce((a, b) => a + b, 0);
    assert.equal(classified, DEMO_LEADS.length);
  });

  it('aggregateByRegion agrupa e ordena por oportunidade', () => {
    const regions = aggregateByRegion(DEMO_LEADS, DEMO_SERVICES);
    assert.ok(regions.length >= 4);
    assert.ok(regions[0].opportunityScore >= regions[regions.length - 1].opportunityScore);
    assert.equal(regions.reduce((a, r) => a + r.leadCount, 0), DEMO_LEADS.length);
  });

  it('learningInsights exige amostra e nunca aplica sozinho', () => {
    const small = learningInsights(DEMO_LEADS, DEMO_SERVICES);
    assert.equal(small.sufficient, false);
    assert.equal(small.suggestedWeights, null);
    assert.equal(small.requiresAdminApproval, true);
    assert.equal(small.applied, false);

    const converted: LeadInput[] = Array.from({ length: 6 }, (_, i) =>
      lead({
        id: `conv-${i}`, region: 'Tijuca', convertedValue: 500, stage: 'convertido',
        evidences: [{ id: `ce-${i}`, type: 'dm', text: 'Quero contratar seu adestramento domiciliar, meu cachorro puxa na coleira', dateISO: daysAgo(1), source: 't', region: 'Tijuca', geoConfidence: 'declarada' }],
      }),
    );
    const others: LeadInput[] = Array.from({ length: 6 }, (_, i) =>
      lead({ id: `other-${i}`, evidences: [{ id: `oe-${i}`, type: 'like', dateISO: daysAgo(60), source: 't' }] }),
    );
    const insights = learningInsights([...converted, ...others], DEMO_SERVICES, DEFAULT_MODEL, undefined, { now: NOW });
    assert.equal(insights.sufficient, true);
    assert.ok(insights.suggestedWeights);
    assert.equal(validateWeights(insights.suggestedWeights).valid, true);
    assert.equal(insights.applied, false);
  });
});

describe('conteúdo e abordagem', () => {
  it('recommendContent ranqueia pelo problema relatado', () => {
    const recommendations = recommendContent(
      lead({ evidences: [{ id: 'e1', type: 'comment', text: 'Meu cachorro puxa na coleira demais', dateISO: daysAgo(1), source: 't' }] }),
      [
        { id: 'c1', title: 'Passeio sem puxar', topics: ['passeio'], problems: ['puxa_coleira'] },
        { id: 'c2', title: 'Gatos em casa', topics: ['gatos'], problems: ['gatos_brigando'] },
      ],
      DEMO_SERVICES,
    );
    assert.equal(recommendations.length, 1);
    assert.equal(recommendations[0].content.id, 'c1');
  });

  it('suggestApproach não simula monitoramento e exige revisão humana', () => {
    const approach = suggestApproach(
      lead({
        displayName: 'Maria Silva', region: 'Tijuca',
        evidences: [{ id: 'e1', type: 'comment', text: 'Meu cachorro puxa na coleira', dateISO: daysAgo(1), source: 't' }],
      }),
      DEMO_SERVICES[0],
      'consultivo',
    );
    assert.equal(approach.requiresHumanReview, true);
    assert.doesNotMatch(approach.message, /vi que você|notei que você comentou|monitorando/i);
    assert.match(approach.message, /Maria/);
    assert.ok(approach.basedOn.length > 0);
  });
});
