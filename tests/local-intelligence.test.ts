import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applyDiscoveryFilters, buildGeoGrid, buildProposals, buildReportText, diffSnapshot,
  filterReviewsByStars, findDuplicate, geoIndicators, opportunityScore, runFullAudit,
} from '../src/lib/local-intelligence.ts';
import { selectGoogleReviews, onlyFiveStars } from '../src/lib/minisite-layout.ts';
import { generateSectionTexts } from '../src/lib/section-texts.ts';

test('avaliações: padrão só 5 estrelas, negativa nunca automática', () => {
  const reviews = [
    { authorName: 'A', rating: 5, relativeTime: 'hoje', text: 'ótimo' },
    { authorName: 'B', rating: 1, relativeTime: 'ontem', text: 'ruim' },
    { authorName: 'C', rating: 4, relativeTime: 'semana', text: 'bom' },
  ];
  assert.equal(filterReviewsByStars(reviews).length, 1);
  assert.equal(filterReviewsByStars(reviews, true)[0].authorName, 'A');
  assert.equal(filterReviewsByStars(reviews, false).length, 3);
  assert.equal(selectGoogleReviews(reviews, undefined).length, 1);
  assert.equal(selectGoogleReviews(reviews, undefined, false).length, 3);
  assert.equal(onlyFiveStars({}), true);
  assert.equal(onlyFiveStars({ onlyFiveStars: false }), false);
});

test('regenerar textos: variação muda o resultado e mantém critérios', () => {
  const input = { name: 'Belay Pet Shop', category: 'Pet Shop', services: ['Banho', 'Tosa'] };
  const a = generateSectionTexts(input);
  const variants = [1, 2, 3, 4, 5].map((v) => generateSectionTexts({ ...input, variant: v }));
  assert.ok(variants.some((v) => v.tilesTitle !== a.tilesTitle || v.tilesEyebrow !== a.tilesEyebrow));
  assert.equal(generateSectionTexts({ ...input, variant: 2 }).generatedFrom, 'pet:2');
  const editor = readFileSync(new URL('../src/views/editor/PlansTypographyEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /Regenerando…/);
  assert.match(editor, /Textos regenerados/);
});

test('discovery: filtros combinados e dedupe sem duplicar filial', () => {
  const list = [
    { name: 'Pet A', category: 'Pet Shop', city: 'Rio de Janeiro', neighborhood: 'Tijuca', website: '', instagram: '@peta', whatsapp: '21999990000', rating: 4.8, userRatingCount: 50, opportunityScore: 85 },
    { name: 'Pet B', category: 'Pet Shop', city: 'Rio de Janeiro', neighborhood: 'Méier', website: 'https://petb.com.br', rating: 4.2, userRatingCount: 10, opportunityScore: 40 },
  ];
  assert.equal(applyDiscoveryFilters(list, { neighborhood: 'Tijuca', hasWebsite: false, minScore: 80 }).length, 1);
  assert.equal(applyDiscoveryFilters(list, { hasInstagram: true }).length, 1);
  const dup = findDuplicate({ name: 'Pet A', googlePlaceId: 'x1', phone: '', address: 'Rua 1' },
    [{ name: 'Outra', googlePlaceId: 'x1', address: 'Rua 9' }]);
  assert.equal(dup?.key, 'place:x1');
  const filial = findDuplicate({ name: 'Pet A', address: 'Rua 2, Tijuca', phone: '2133334444' },
    [{ name: 'Pet A', address: 'Rua 1, Méier', phone: '2122223333' }]);
  assert.equal(filial, null);
});

test('auditoria: saúde 0-100, problema com evidência, não verificável ≠ ausência', () => {
  const audit = runFullAudit({
    name: 'Pet A', category: 'Pet Shop', rating: 4.8, userRatingCount: 50, photosCount: 5,
    weekdayDescriptions: ['segunda: 09:00-18:00'], phone: '2133334444', website: '',
    address: 'Rua 1, Tijuca', websiteAudit: { url: '' }, social: { instagram: '' },
  });
  assert.ok(audit.healthScore >= 0 && audit.healthScore <= 100);
  assert.ok(audit.problems.some((p) => p.id === 'site-ausente' && p.priority === 'critico' && p.evidence));
  assert.ok(audit.problems.some((p) => p.priority === 'nao_verificavel'));
  assert.ok(audit.confidence < 100);
});

test('score explicável: critérios, pesos e notas separadas', () => {
  const s = opportunityScore({ healthScore: 40, siteScore: 20, socialScore: 30, rating: 4.1, userRatingCount: 12, competitorReviews: 300, hasWebsite: false, hasInstagram: false, hasContact: true, hasWhatsapp: true });
  assert.ok(s.score >= 70);
  assert.equal(s.criteria.length, 8);
  assert.ok(s.notes.contactabilidade === 100);
  assert.match(s.disclaimer, /não é probabilidade/);
});

test('geogrid: grade, indicadores e estimativa rotulada', () => {
  const grid = buildGeoGrid({ lat: -22.92, lng: -43.23 }, 5, 2);
  assert.equal(grid.length, 25);
  const points = grid.map((p, i) => ({ ...p, position: i < 5 ? 1 : i < 10 ? 5 : null, competitors: [] }));
  const ind = geoIndicators(points as any, 20);
  assert.equal(ind.top3, 20);
  assert.equal(ind.coverage, 40);
  assert.equal(ind.estimate, true);
  assert.match(ind.disclaimer, /não é a posição real/);
});

test('relatório/propostas/protect com dados reais e catálogo', () => {
  const audit = runFullAudit({ name: 'Pet A', rating: 4.5, userRatingCount: 20, website: '', websiteAudit: { url: '' } });
  const input = { businessName: 'Pet A', healthScore: audit.healthScore, opportunity: 80, confidence: audit.confidence, problems: audit.problems, services: [{ service: 'Minisite LinkFoco', problem: 'Sem site', evidence: 'x', priority: 'critico' as const, plan: 'Negócio', priceLabel: 'R$ 59,90/mês' }] };
  assert.match(buildReportText(input), /METODOLOGIA E LIMITAÇÕES/);
  const proposals = buildProposals(input);
  assert.equal(proposals.length, 3);
  assert.match(proposals[0].priceLabel, /R\$ 34,90/);
  assert.equal(diffSnapshot({ phone: '1' }, { phone: '2' }).length, 1);
});

test('estrutura: tabelas no schema, rotas registradas, sem DDL em runtime', () => {
  const schema = readFileSync(new URL('../src/db/schema.ts', import.meta.url), 'utf8');
  assert.match(schema, /intelligence_analyses/);
  assert.match(schema, /intelligence_contents/);
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /registerIntelligenceRoutes/);
  const actions = readFileSync(new URL('../src/db/intelligence-actions.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(actions, /CREATE TABLE|ALTER TABLE/);
  assert.match(actions, /\/api\/intelligence\/geogrid/);
  const panel = readFileSync(new URL('../src/views/LocalIntelligencePanel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /Dependências sinalizadas/);
});

import { buildPremiumReportHtml, defaultReportSelection } from '../src/lib/report-premium.ts';

test('relatório premium respeita seleções e traz logo/gauge', () => {
  const analysis = { businessName: 'Pet Shop Exemplo', place: { rating: 4.8, userRatingCount: 120, category: 'Pet shop', city: 'Rio de Janeiro', neighborhood: 'Tijuca' },
    audit: { healthScore: 62, problems: [{ id: 'a', label: 'Sem site próprio', priority: 'critico', evidence: 'Só Instagram.', recommendation: 'Publicar minisite.' }] },
    opportunity: { score: 81, label: 'Oportunidade muito alta', criteria: [] }, competitors: [], services: [],
    proposals: [{ tier: 'Intermediária', planLabel: 'Negócio', priceLabel: 'R$ 59,90/mês', annualLabel: 'R$ 599,00/ano', benefits: ['Minisite'] }] };
  const sel = defaultReportSelection(); sel.proposta = false; sel.problemas = false;
  const html = buildPremiumReportHtml({ analysis, selection: sel, proposalTier: 'Intermediária', logoUrl: 'https://linkfoco.vercel.app/brand/foco-leads-360-logo.png' });
  assert.match(html, /foco-leads-360-logo\.png/);
  assert.match(html, /Saúde digital da empresa/);
  assert.doesNotMatch(html, /PROPOSTA INTERMEDIÁRIA/);
  assert.doesNotMatch(html, /Sem site próprio/);
  const full = buildPremiumReportHtml({ analysis, selection: defaultReportSelection(), proposalTier: 'Intermediária', logoUrl: 'x.png' });
  assert.match(full, /PROPOSTA INTERMEDIÁRIA/);
});
test('sem tetos artificiais nem textos removidos na tela', () => {
  const panel = readFileSync(new URL('../src/views/LocalIntelligencePanel.tsx', import.meta.url), 'utf8');
  const actions = readFileSync(new URL('../src/db/intelligence-actions.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /Dependências sinalizadas|Consumo hoje|Estimativa pela ordem de retorno/);
  assert.doesNotMatch(actions, /dailyAnalyses|dailyGeoGrids|Limite diário/);
});
