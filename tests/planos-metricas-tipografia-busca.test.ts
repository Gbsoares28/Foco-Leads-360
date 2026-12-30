import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANS, buildContactWhatsappMessage, clampToPlan, metricsCsv, planFeatures, resolveBadge, safeTypographyStyle, sanitizeMetricEvent, summarizeMetrics } from '../src/lib/plans.ts';
import { instagramProfileToBusinessForm, mergeBusinessForm, placeToBusinessForm } from '../src/lib/business-search.ts';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`ok - ${name}`); };

test('planos e preços pedidos', () => {
  assert.deepEqual(PLANS.map((p) => [p.id, p.priceLabel]), [['essencial', 'R$ 34,90'], ['negocio', 'R$ 59,90'], ['pro', 'R$ 99,90']]);
  assert.equal(planFeatures('essencial').whatsappButtons, 1);
  assert.equal(planFeatures('negocio').whatsappButtons, 3);
  assert.equal(planFeatures('pro').whatsappButtons, 5);
  assert.equal(planFeatures('pro').whatsappSectorNumbers, true);
  assert.equal(planFeatures('negocio').faqLimit, 5);
  assert.equal(planFeatures('pro').faqLimit, 15);
  assert.equal(planFeatures('essencial').removeCredit, false);
  assert.equal(planFeatures('pro').removeCredit, true);
  assert.equal(clampToPlan([1, 2, 3, 4], 3).length, 3);
});
test('selos por plano', () => {
  assert.equal(resolveBadge('essencial', 'Novidade'), null);
  assert.equal(resolveBadge('negocio', 'Novidade')?.text, 'Novidade');
  assert.equal(resolveBadge('negocio', 'Personalizado'), null);
  assert.deepEqual(resolveBadge('pro', 'Últimas vagas', '#ff0000'), { text: 'Últimas vagas', color: '#ff0000' });
});
test('tipografia segura e limitada', () => {
  assert.equal(safeTypographyStyle({ sizeScale: 9 }).sizeScale, 2.5);
  assert.equal(safeTypographyStyle({ color: 'red;evil' }).color, '');
  assert.equal(safeTypographyStyle({ color: '#AABBCC' }).color, '#AABBCC');
});
test('formulário gera orçamento detalhado no WhatsApp', () => {
  const msg = buildContactWhatsappMessage({ businessName: 'Clínica Sorriso', name: 'Maria', phone: '21999990000', service: 'Implante', message: 'Dor no molar' });
  assert.match(msg, /orçamento/); assert.match(msg, /Implante/); assert.match(msg, /Maria/); assert.match(msg, /21999990000/); assert.match(msg, /Dor no molar/);
});
test('métricas: sanitização, resumo mensal e CSV', () => {
  assert.equal(sanitizeMetricEvent({ eventType: 'hack', target: 'x'.repeat(200) }).eventType, 'click');
  const summary = summarizeMetrics([
    { eventType: 'page_view', metadata: {}, createdAt: '2026-12-02T10:00:00Z' },
    { eventType: 'click', metadata: { target: 'whatsapp', label: 'WhatsApp' }, createdAt: '2026-12-02T11:00:00Z' },
    { eventType: 'click', metadata: { target: 'whatsapp', label: 'WhatsApp' }, createdAt: '2026-11-02T11:00:00Z' },
    { eventType: 'form_submit', metadata: { target: 'formulario' }, createdAt: '2026-12-03T11:00:00Z' },
  ], '2026-12');
  assert.equal(summary.views, 1); assert.equal(summary.clicks, 1); assert.equal(summary.forms, 1);
  assert.match(metricsCsv(summary, 'Clínica', '2026-12'), /"WhatsApp";"1"/);
});
test('busca Google/Instagram preenche formulário sem inventar', () => {
  const form = placeToBusinessForm({ name: 'Clínica Sorriso', category: 'Dentista', city: 'Rio de Janeiro', neighborhood: 'Tijuca', state: 'RJ', formattedAddress: 'Rua A, 10', phone: '(21) 3333-0000', internationalPhone: '+55 21 99999-0000', website: 'https://x.com', googleMapsUri: 'https://maps.google.com/x', placeId: 'abc' });
  assert.equal(form.whatsapp, '5521999990000'); assert.equal(form.googlePlaceId, 'abc');
  const ig = instagramProfileToBusinessForm({ displayName: 'Sorriso', username: 'sorriso', whatsappPhone: '5521988887777', websiteUrl: 'https://x.com' });
  assert.equal(ig.instagram, '@sorriso'); assert.equal(ig.city, '');
  assert.equal(mergeBusinessForm(form, ig).instagram, '@sorriso');
});
test('regressão abas operacionais: DDL separado e due_date correto', () => {
  const src = readFileSync(new URL('../src/db/operations-repositories.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes('due-date DATE'), 'coluna com hífen quebrava o SQL');
  assert.ok(src.includes('sql.raw(statement)'), 'cada CREATE TABLE roda separado');
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.ok(server.includes('safeServerError'), 'erro cru de SQL não vai para a tela');
  assert.ok(server.includes('/api/businesses/search'));
  assert.ok(server.includes('/api/public/site/:slug/events'));
  assert.ok(server.includes('/api/minisites/:id/metrics'));
});
test('editor e renderização ligam plano/tipografia/crédito', () => {
  const editor = readFileSync(new URL('../src/views/editor/PlansTypographyEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /Ocultar propaganda/); assert.match(editor, /Tipografia/); assert.match(editor, /Métricas do minisite/);
  const renderer = readFileSync(new URL('../src/components/MinisiteRenderer.tsx', import.meta.url), 'utf8');
  assert.match(renderer, /data-typo="credit"/); assert.match(renderer, /announcement/); assert.match(renderer, /catalogo/);
});
console.log(`\n${passed} testes passaram.`);
