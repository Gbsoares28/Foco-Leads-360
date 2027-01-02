import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeGoogleHealth,
  buildGoogleHealthReportText,
  buildWhatsappSendUrl,
} from '../src/lib/google-health.ts';
import {
  buildDemoProspectInstagramResults,
  classifyBioLink,
  extractInstagramHandleFromUrl,
  extractInstagramHandlesFromHtml,
  isPrivateHostname,
  isPublicHttpUrl,
  isShortenerOrAggregatorUrl,
  minisiteOpportunityScore,
  parseManualHandles,
} from '../src/lib/prospeccao-instagram.ts';

test('classifica link da bio: sem link, só WhatsApp, encurtador e site próprio', () => {
  assert.equal(classifyBioLink({}).category, 'sem_link');
  assert.equal(
    classifyBioLink({ whatsappUrl: 'https://wa.me/5521965107060' }).category,
    'somente_whatsapp'
  );
  assert.equal(
    classifyBioLink({ websiteUrl: 'https://wa.me/5521965107060?text=oi' }).category,
    'somente_whatsapp'
  );
  for (const url of [
    'https://bit.ly/loja',
    'https://linktr.ee/loja',
    'https://beacons.ai/loja',
    'https://linkin.bio/loja',
    'https://wa.link/loja',
  ]) {
    assert.equal(classifyBioLink({ websiteUrl: url }).category, 'encurtador', url);
    assert.equal(isShortenerOrAggregatorUrl(url), true, url);
  }
  assert.equal(
    classifyBioLink({ websiteUrl: 'https://www.lojaexemplo.com.br' }).category,
    'site_proprio'
  );
});

test('score de oportunidade prioriza sem link e perfil ativo', () => {
  const semLink = minisiteOpportunityScore({
    category: 'sem_link', followersCount: 5000, mediaCount: 80,
    hasWhatsapp: true, googleScore: 40,
  });
  const siteProprio = minisiteOpportunityScore({
    category: 'site_proprio', followersCount: 5000, mediaCount: 80,
    hasWhatsapp: true, googleScore: 90,
  });
  assert.ok(semLink.score > siteProprio.score);
  assert.ok(semLink.score <= 100);
  assert.ok(semLink.reasons.some((r) => r.includes('Sem link')));
});

test('resolve @ de URL de perfil e rejeita post/reel', () => {
  assert.equal(
    extractInstagramHandleFromUrl('https://www.instagram.com/Loja.Exemplo/'),
    'loja.exemplo'
  );
  assert.equal(extractInstagramHandleFromUrl('https://instagram.com/p/ABC123/'), null);
  assert.equal(extractInstagramHandleFromUrl('https://instagram.com/reel/ABC123/'), null);
  assert.equal(extractInstagramHandleFromUrl('https://www.loja.com.br'), null);
});

test('extrai @ do HTML do site da empresa sem pegar posts', () => {
  const html = `
    <a href="https://www.instagram.com/barbearia.aurora/">Instagram</a>
    <a href="https://instagram.com/p/XYZ/">post</a>
    <a href='https://m.instagram.com/barbearia.aurora?hl=pt'>de novo</a>
    <a href="https://www.instagram.com/explore/">explorar</a>`;
  assert.deepEqual(extractInstagramHandlesFromHtml(html), ['barbearia.aurora']);
});

test('@ manuais aceitam lista com @, URL e duplicados', () => {
  assert.deepEqual(
    parseManualHandles('@loja1, loja2\nhttps://instagram.com/loja1/ @loja.3'),
    ['loja1', 'loja2', 'loja.3']
  );
});

test('guarda SSRF rejeita hosts privados e esquemas perigosos', () => {
  assert.equal(isPrivateHostname('localhost'), true);
  assert.equal(isPrivateHostname('192.168.0.10'), true);
  assert.equal(isPrivateHostname('10.0.0.5'), true);
  assert.equal(isPrivateHostname('172.16.1.1'), true);
  assert.equal(isPrivateHostname('169.254.169.254'), true);
  assert.equal(isPrivateHostname('www.loja.com.br'), false);
  assert.equal(isPublicHttpUrl('https://www.loja.com.br'), true);
  assert.equal(isPublicHttpUrl('http://127.0.0.1/admin'), false);
  assert.equal(isPublicHttpUrl('file:///etc/passwd'), false);
  assert.equal(isPublicHttpUrl('https://user:pass@www.loja.com.br'), false);
});

const weakPlace = {
  name: 'Barbearia Aurora', rating: 4.8, userRatingCount: 12, photosCount: 3,
  weekdayDescriptions: [], phone: '(21) 96510-0000', whatsapp: '5521965100000',
  website: '', description: '', address: 'Rua Exemplo, 100',
  businessStatus: 'OPERATIONAL', competitorName: 'Líder', competitorReviews: 210,
};

test('saúde no Google: ficha fraca pontua baixo com evidências reais', () => {
  const report = analyzeGoogleHealth(weakPlace);
  assert.ok(report.score < 60, `score ${report.score}`);
  const byId = new Map(report.items.map((i) => [i.id, i]));
  assert.equal(byId.get('site')?.status, 'critico');
  assert.equal(byId.get('horario')?.status, 'critico');
  assert.equal(byId.get('avaliacoes')?.status, 'atencao');
  assert.match(byId.get('avaliacoes')?.evidence || '', /198 atrás de Líder/);
  assert.ok(report.suggestedItemIds.includes('site'));
  assert.ok(!report.suggestedItemIds.includes('nota'));
});

test('itens não expostos pela API nunca são afirmados como ausentes', () => {
  const report = analyzeGoogleHealth(weakPlace);
  for (const id of ['postagens', 'videos', 'fotos360', 'respostas']) {
    const found = report.items.find((i) => i.id === id);
    assert.equal(found?.status, 'nao_verificavel', id);
    assert.match(found?.evidence || '', /Não deu para verificar pela API/);
    assert.equal(found?.weight, 0, id);
  }
});

test('ficha forte pontua alto', () => {
  const week = Array.from({ length: 7 }, (_, i) => `dia ${i}: 09:00–18:00`);
  const report = analyzeGoogleHealth({
    name: 'Bistrô', category: 'Restaurante', rating: 4.9, userRatingCount: 486, photosCount: 10,
    weekdayDescriptions: week, phone: '(21) 99999-0000', whatsapp: '5521999990000',
    website: 'https://bistro.example.com.br', description: 'Cozinha brasileira.',
    address: 'Rua Exemplo, 400', businessStatus: 'OPERATIONAL',
  });
  assert.equal(report.score, 100);
  assert.equal(report.grade, 'forte');
  assert.deepEqual(report.suggestedItemIds, []);
});

test('relatório contém somente os pontos selecionados', () => {
  const report = analyzeGoogleHealth(weakPlace);
  const text = buildGoogleHealthReportText({
    businessName: 'Barbearia Aurora',
    score: report.score,
    gradeLabel: report.gradeLabel,
    items: report.items,
    selectedIds: ['avaliacoes', 'fotos360'],
    googleMapsUrl: 'https://maps.example/ficha',
  });
  assert.match(text, /Número de avaliações/);
  assert.match(text, /Placa de avaliações/);
  assert.match(text, /Fotos 360º/);
  assert.doesNotMatch(text, /Horário de funcionamento/);
  assert.doesNotMatch(text, /Site na ficha/);
  assert.match(text, /https:\/\/maps\.example\/ficha/);
});

test('link de WhatsApp do relatório valida telefone', () => {
  assert.match(
    buildWhatsappSendUrl('(21) 96510-7060', 'Olá!') || '',
    /^https:\/\/wa\.me\/5521965107060\?text=/
  );
  assert.equal(buildWhatsappSendUrl('123', 'Olá'), null);
  assert.equal(buildWhatsappSendUrl('', 'Olá'), null);
});

test('demonstração cobre todas as categorias e fichas fraca/forte', () => {
  const demo = buildDemoProspectInstagramResults();
  const categories = new Set(demo.map((r) => r.bioLink.category));
  for (const cat of ['sem_link', 'somente_whatsapp', 'encurtador', 'site_proprio', 'nao_analisado']) {
    assert.ok(categories.has(cat as never), cat);
  }
  const scores = demo.map((r) => r.googleHealth?.score ?? 0);
  assert.ok(Math.min(...scores) < 40);
  assert.ok(Math.max(...scores) >= 90);
  assert.ok(demo.every((r) => r.handleSource === 'demo' || r.handleSource === null));
});
