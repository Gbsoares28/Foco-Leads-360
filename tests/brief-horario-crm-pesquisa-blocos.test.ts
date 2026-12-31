import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyGoogleHours, computeHoursStatus, hoursSyncDue, manualHoursConfig,
  parseWeekdayDescriptionsToPeriods, resolveBusinessHours,
} from '../src/lib/business-hours.ts';
import { generateSectionTexts, resolveSectionTexts } from '../src/lib/section-texts.ts';
import { buildCatalogOrderMessage, enforcePlanLimits, planFeatures } from '../src/lib/plans.ts';
import { applySegmentStarters, starterBlocksForSegment } from '../src/lib/segment-starters.ts';
import { buildQrArtSvg, qrDarkColor } from '../src/lib/qr-art.ts';
import { mapRawPlace } from '../src/lib/google-places.ts';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`ok - ${name}`); };
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// 2026-12-31 é quinta-feira. 01:30 UTC com offset -180 = 22:30 local de quarta.
test('horário: fecha após a meia-noite (intervalo de ontem ainda aberto)', () => {
  const config = {
    enabled: true, source: 'google' as const, utcOffsetMinutes: -180,
    periods: [{ openDay: 3, openHour: 18, openMinute: 0, closeDay: 4, closeHour: 2, closeMinute: 0 }],
    weekdayDescriptions: ['quarta-feira: 18:00 – 02:00'],
  };
  // Quinta 04:30 UTC = quinta 01:30 local: ainda aberto pelo turno de quarta.
  const status = computeHoursStatus(config, new Date('2026-12-31T04:30:00Z'));
  assert.equal(status.isOpen, true);
  assert.match(status.label, /Aberto agora · até 2h/);
  // Quinta 06:00 UTC = 03:00 local: fechado.
  assert.equal(computeHoursStatus(config, new Date('2026-12-31T06:00:00Z')).isOpen, false);
});

test('horário: intervalos no dia, 24h e fuso do estabelecimento', () => {
  const periods = parseWeekdayDescriptionsToPeriods([
    'quinta-feira: 09:00 – 12:00, 14:00 – 18:00',
    'sexta-feira: Aberto 24 horas',
    'domingo: Fechado',
  ]);
  assert.equal(periods.length, 3);
  const cfg = { enabled: true, source: 'manual' as const, periods, utcOffsetMinutes: -180 };
  // Quinta 16:00 UTC = 13:00 local (almoço): fechado, abre às 14h.
  const lunch = computeHoursStatus(cfg, new Date('2026-12-31T16:00:00Z'));
  assert.equal(lunch.isOpen, false);
  assert.match(lunch.label, /abre às 14h/);
  // Sexta 08:00 UTC = 05:00 local: 24h aberto.
  assert.equal(computeHoursStatus(cfg, new Date('2027-01-01T08:00:00Z')).label, 'Aberto 24h');
});

test('horário: desativar persiste sem apagar; existente só com dado confiável', () => {
  const off = resolveBusinessHours(
    { businessHours: { enabled: false, source: 'google', weekdayDescriptions: ['segunda-feira: 09:00 – 18:00'] } },
    []
  );
  assert.equal(off?.enabled, false);
  assert.equal(computeHoursStatus(off).isOpen, null);
  // Existente com bloco visível + descrições ganha o topo; bloco oculto, não.
  const legacy = resolveBusinessHours({}, [
    { blockType: 'horarios', visible: true, content: { weekdayDescriptions: ['segunda-feira: 09:00 – 18:00'] } },
  ]);
  assert.equal(legacy?.enabled, true);
  const hidden = resolveBusinessHours({}, [
    { blockType: 'horarios', visible: false, content: { weekdayDescriptions: ['segunda-feira: 09:00 – 18:00'] } },
  ]);
  assert.equal(hidden?.enabled, false);
  assert.equal(resolveBusinessHours({}, []), null);
});

test('horário: sync Google nunca sobrescreve edição manual ativa', () => {
  const manual = manualHoursConfig(null, ['segunda-feira: 08:00 – 17:00']);
  const attempt = applyGoogleHours(manual, {
    placeId: 'abc', weekdayDescriptions: ['segunda-feira: 09:00 – 18:00'],
  });
  assert.equal(attempt.applied, false);
  assert.deepEqual(attempt.config.weekdayDescriptions, ['segunda-feira: 08:00 – 17:00']);
  const forced = applyGoogleHours(manual, {
    placeId: 'abc', weekdayDescriptions: ['segunda-feira: 09:00 – 18:00'],
  }, { force: true });
  assert.equal(forced.applied, true);
  assert.equal(forced.config.source, 'google');
  assert.equal(hoursSyncDue(forced.config, new Date(Date.now() + 8 * 86400000)), true);
  assert.equal(hoursSyncDue(manual), false);
});

test('Google Places: períodos, especiais e fuso mapeados', () => {
  const place = mapRawPlace({
    id: 'place-1', displayName: { text: 'Bar da Esquina' }, utcOffsetMinutes: -180,
    regularOpeningHours: {
      weekdayDescriptions: ['quarta-feira: 18:00 – 02:00'],
      periods: [{ open: { day: 3, hour: 18, minute: 0 }, close: { day: 4, hour: 2, minute: 0 } }],
    },
    currentOpeningHours: {
      weekdayDescriptions: ['quinta-feira: 18:00 – 23:00'],
      specialDays: [{ date: { year: 2026, month: 12, day: 31 } }],
    },
  });
  assert.equal(place.utcOffsetMinutes, -180);
  assert.equal(place.openingPeriods[0].closeDay, 4);
  assert.deepEqual(place.specialDays, ['2026-12-31']);
});

test('textos por negócio: segmentos e mesmo segmento variam e persistem', () => {
  const vet = generateSectionTexts({ name: 'Clínica AuAu', category: 'Clínica veterinária', services: ['Consulta', 'Vacinas'] });
  const rest = generateSectionTexts({ name: 'Sabor Caseiro', category: 'Restaurante', services: ['Almoço executivo'] });
  assert.notEqual(vet.tilesTitle, rest.tilesTitle);
  assert.doesNotMatch(`${vet.tilesEyebrow} ${vet.tilesTitle}`, /Acesso rápido|Tudo num toque/);
  const salaoA = generateSectionTexts({ name: 'Studio Bella', category: 'Salão de beleza', services: ['Corte', 'Coloração'] });
  const salaoB = generateSectionTexts({ name: 'Espaço Diva Hair', category: 'Salão de beleza', services: ['Manicure', 'Sobrancelha'] });
  assert.notEqual(
    `${salaoA.tilesEyebrow}|${salaoA.tilesTitle}|${salaoA.tilesSubtitle}`,
    `${salaoB.tilesEyebrow}|${salaoB.tilesTitle}|${salaoB.tilesSubtitle}`
  );
  // Manual preservado; poucos dados = factual sem subtítulo inventado.
  const manual = resolveSectionTexts(
    { tilesTitle: 'Título do operador', tilesSubtitle: '', manual: true },
    { name: 'Loja X', category: 'Loja' }
  );
  assert.equal(manual.tilesTitle, 'Título do operador');
  assert.equal(manual.tilesSubtitle, '');
  const few = generateSectionTexts({ name: 'Loja X' });
  assert.match(few.tilesTitle, /Loja X/);
  assert.equal(few.tilesSubtitle, '');
});

test('planos: limites novos e validação ao gravar', () => {
  assert.equal(planFeatures('negocio').catalogLimit, 10);
  assert.equal(planFeatures('pro').catalogLimit, 30);
  assert.equal(planFeatures('essencial').qrDynamicLimit, 1);
  assert.equal(planFeatures('negocio').qrDynamicLimit, 2);
  assert.equal(planFeatures('pro').qrDynamicLimit, 5);
  const { blocks, theme, warnings } = enforcePlanLimits('essencial',
    { planId: 'essencial', announcement: { text: 'Promo' }, fixedAction: { type: 'route' } },
    [
      { blockType: 'faq', content: { items: [{ question: 'a', answer: 'b' }] } },
      { blockType: 'catalogo', content: { items: Array.from({ length: 8 }, (_, i) => ({ name: `Item ${i}` })) } },
      { blockType: 'whatsapp_botoes', content: { buttons: [{ label: 'Vendas', phone: '5521999990000', sector: 'Vendas' }] } },
    ]);
  assert.equal((blocks[0].content.items as unknown[]).length, 0);
  assert.equal((blocks[1].content.items as unknown[]).length, 5);
  assert.equal((blocks[2].content.buttons as Array<Record<string, unknown>>)[0].phone, undefined);
  assert.equal(theme.announcement, undefined);
  assert.equal(theme.fixedAction, undefined);
  assert.ok(warnings.length >= 3);
});

test('catálogo: seleção múltipla vira mensagem única com quantidades', () => {
  const msg = buildCatalogOrderMessage({
    businessName: 'Sabor Caseiro',
    items: [
      { name: 'Pizza grande', price: 'R$ 59,90', quantity: 2 },
      { name: 'Suco', quantity: 1 },
      { name: 'Ignorado', quantity: 0 },
    ],
  });
  assert.match(msg, /2x Pizza grande \(R\$ 59,90\)/);
  assert.match(msg, /1x Suco/);
  assert.doesNotMatch(msg, /Ignorado/);
});

test('estruturas iniciais por segmento sem duplicar nem inventar', () => {
  assert.ok(starterBlocksForSegment('restaurante').some((b) => b.blockType === 'catalogo'));
  assert.ok(starterBlocksForSegment('beleza').some((b) => b.blockType === 'agendamento'));
  assert.ok(starterBlocksForSegment('comercio').some((b) => b.blockType === 'catalogo'));
  const merged = applySegmentStarters(
    [{ blockType: 'catalogo', visible: true, content: { title: 'Cardápio', items: [{ name: 'Pizza' }] } }],
    'Restaurante'
  );
  assert.equal(merged.filter((b) => b.blockType === 'catalogo').length, 1);
  for (const b of starterBlocksForSegment('restaurante')) {
    assert.deepEqual((b.content.items as unknown[] | undefined) ?? [], []);
  }
});

test('arte QR: contraste, chamada e logo só no Pro', () => {
  assert.equal(qrDarkColor('essencial', '#FACC15'), '#10253D');
  assert.equal(qrDarkColor('negocio', '#FACC15'), '#10253D'); // sem contraste -> marinho
  const qrSvg = '<svg viewBox="0 0 100 100"><path fill="#000000" d="M0 0h10v10z"/></svg>';
  const essencial = buildQrArtSvg({ qrSvg, businessName: 'Sabor Caseiro', callToAction: 'Veja o cardápio', template: 'mesa', plan: 'essencial', logoUrl: 'https://x/logo.png' });
  assert.match(essencial, /Veja o cardápio/);
  assert.doesNotMatch(essencial, /<image/);
  const pro = buildQrArtSvg({ qrSvg, businessName: 'Sabor Caseiro', callToAction: 'Avalie sua visita', template: 'vitrine', plan: 'pro', brandColor: '#9F1239', logoUrl: 'https://x/logo.png' });
  assert.match(pro, /<image/);
  assert.match(pro, /Avalie sua visita/);
});

test('CRM excluir: menu, confirmação com minisite, desfazer e soft-delete', () => {
  const view = read('src/views/CrmPipelineView.tsx');
  assert.match(view, /Excluir empresa/);
  assert.match(view, /tem minisite vinculado/);
  assert.match(view, /Desfazer/);
  assert.match(view, /setLeads\(prev\); \/\/ erro restaura/);
  const repo = read('src/db/crm-repositories.ts');
  assert.match(repo, /deletedAt: new Date\(\)/);
  assert.match(repo, /isNull\(opportunities\.deletedAt\)/);
  assert.doesNotMatch(repo, /\.delete\(opportunities\)/);
  const server = read('server.ts');
  assert.match(server, /\/api\/crm\/leads\/:id\/restore/);
});

test('Pesquisa: criar minisite em todos os cartões, com e sem @', () => {
  const google = read('src/views/ProspeccaoView.tsx');
  const insta = read('src/views/ProspeccaoInstagram.tsx');
  assert.match(google, /CreateMinisiteButton/);
  assert.match(insta, /CreateMinisiteButton/);
  assert.doesNotMatch(insta, /\{item\.profile && \(\s*<button[^>]*Criar minisite/);
  assert.match(insta, /foco:prefill-business/);
  const button = read('src/components/CreateMinisiteButton.tsx');
  assert.match(button, /Abrir minisite existente/);
  assert.match(button, /Criar outro minisite/);
  assert.match(button, /busyRef/);
  assert.match(read('server.ts'), /\/api\/minisites\/lookup/);
});

test('botões não vazam: CSS responsivo 320–480 e quebra de rótulos', () => {
  const css = read('src/index.css');
  assert.match(css, /overflow-x: clip/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /max-width: 480px/);
  assert.match(css, /\.crm-table/);
});

test('horário no topo + textos específicos no renderer; sem genéricos', () => {
  const renderer = read('src/components/MinisiteRenderer.tsx');
  assert.match(renderer, /data-edit-target="business-hours"/);
  assert.match(renderer, /Ver todos os horários/);
  assert.doesNotMatch(renderer, /Acesso rápido|Tudo num toque|Os caminhos principais/);
  assert.match(renderer, /PlaceMap/);
  assert.match(read('server.ts'), /hours\/sync/);
  assert.match(read('server.ts'), /refreshGoogleHours/);
});

console.log(`\n${passed} testes do brief passaram.`);
