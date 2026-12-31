import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildApproachScript,
  detectLeadOrigin,
  isPersonalizedShortLink,
} from '../src/lib/script-origem.ts';
import {
  DEFAULT_COMMERCIAL_SCRIPTS,
  interpolateScriptVariables,
  SCRIPT_VARIABLES,
} from '../src/lib/default-scripts.ts';

test('Marcelo: Instagram com bio só WhatsApp gera script citando o diagnóstico', () => {
  const script = buildApproachScript({
    name: 'Marcelo',
    website: 'https://wa.me/5521965107060',
    instagram: 'https://www.instagram.com/marcelo.exemplo/',
    sourceMetadata: {
      origin: 'instagram_prospeccao',
      instagramHandle: 'marcelo.exemplo',
      bioLinkCategory: 'somente_whatsapp',
      bioLinkUrl: 'https://wa.me/5521965107060',
    },
    operatorName: 'Gabriel',
    operatorCity: 'Rio de Janeiro',
    minisiteUrl: 'https://linkfoco.vercel.app/marcelo',
  });
  assert.equal(script.variant, 'instagram_so_whatsapp');
  assert.equal(script.originLabel, 'Instagram');
  assert.match(script.reason, /Só WhatsApp na bio/);
  assert.match(script.text, /Vi seu perfil no Instagram \(@marcelo\.exemplo\)/);
  assert.match(script.text, /link da bio leva direto pro WhatsApp/);
  assert.match(script.text, /https:\/\/linkfoco\.vercel\.app\/marcelo/);
  assert.doesNotMatch(script.text, /Encontrei .* no Google/);
});

test('Teleporto: Google só com link da ficha gera script de ficha sem site', () => {
  const script = buildApproachScript({
    name: 'Teleporto',
    website: '',
    googleMapsUrl: 'https://maps.app.goo.gl/exemplo',
    googlePlaceId: 'place-teleporto',
    sourceMetadata: { origin: 'google_places_prospeccao', rating: 4.7 },
    operatorName: 'Gabriel',
  });
  assert.equal(script.variant, 'google_sem_site');
  assert.equal(script.originLabel, 'Google');
  assert.match(script.text, /Encontrei Teleporto no Google/);
  assert.match(script.text, /só o link do próprio Google/);
  // Sem minisite, pede permissão em vez de inventar link.
  assert.match(script.text, /Posso montar uma prévia sem compromisso/);
  assert.doesNotMatch(script.text, /https?:\/\//);
});

test('Bruna Lobo: link curto personalizado simples é reconhecido e valorizado', () => {
  assert.equal(isPersonalizedShortLink('https://linktr.ee/brunalobo'), true);
  assert.equal(isPersonalizedShortLink('https://bit.ly/3xYz9Ab'), false);
  const script = buildApproachScript({
    name: 'Bruna Lobo',
    website: 'https://linktr.ee/brunalobo',
    instagram: '@brunalobo.exemplo',
    sourceMetadata: {
      origin: 'instagram_prospeccao',
      instagramHandle: 'brunalobo.exemplo',
      bioLinkCategory: 'encurtador',
      bioLinkUrl: 'https://linktr.ee/brunalobo',
    },
    operatorName: 'Gabriel',
    minisiteUrl: 'https://linkfoco.vercel.app/bruna-lobo',
  });
  assert.equal(script.variant, 'instagram_link_personalizado_simples');
  assert.match(script.text, /já tem um link personalizado na bio/);
  assert.match(script.text, /não valoriza seu trabalho/);
  assert.match(script.text, /bruna-lobo/);
});

test('demais variantes: sem link, encurtador, site próprio, Google com link/site', () => {
  const base = { operatorName: 'Gabriel' };
  assert.equal(
    buildApproachScript({
      ...base, name: 'Barbearia X',
      sourceMetadata: { origin: 'instagram_prospeccao', bioLinkCategory: 'sem_link' },
    }).variant,
    'instagram_sem_link'
  );
  assert.equal(
    buildApproachScript({
      ...base, name: 'Loja Y', website: 'https://bit.ly/3xYz9Ab',
      sourceMetadata: { origin: 'instagram_prospeccao', bioLinkCategory: 'encurtador', bioLinkUrl: 'https://bit.ly/3xYz9Ab' },
    }).variant,
    'instagram_link_curto'
  );
  const proprio = buildApproachScript({
    ...base, name: 'Bistrô Z', website: 'https://bistro.example.com.br',
    sourceMetadata: { origin: 'instagram_prospeccao', bioLinkCategory: 'site_proprio' },
  });
  assert.equal(proprio.variant, 'instagram_site_proprio');
  assert.match(proprio.text, /não é trocar o que vocês já têm/);
  assert.equal(
    buildApproachScript({
      ...base, name: 'Clínica W', website: 'https://wa.me/5521999999999',
      googlePlaceId: 'place-w', sourceMetadata: { origin: 'google_places_prospeccao' },
    }).variant,
    'google_link_simples'
  );
  assert.equal(
    buildApproachScript({
      ...base, name: 'Hotel V', website: 'https://hotel.example.com.br',
      googlePlaceId: 'place-v', sourceMetadata: { origin: 'google_places_api_new' },
    }).variant,
    'google_com_site'
  );
});

test('perfil social importado: diagnóstico sai do link da bio gravado', () => {
  const diagnosis = detectLeadOrigin({
    name: 'Pet Shop Exemplo',
    sourceMetadata: {
      origin: 'social',
      social: {
        origin: 'instagram',
        whatsappUrl: 'https://wa.me/5521976540000',
        profiles: [{
          platform: 'instagram', username: 'petshop.exemplo',
          websiteUrl: '', whatsappUrl: 'https://wa.me/5521976540000', links: [],
        }],
      },
    },
  });
  assert.equal(diagnosis.variant, 'instagram_so_whatsapp');
  assert.equal(diagnosis.instagramHandle, 'petshop.exemplo');
});

test('sem diagnóstico: script neutro não afirma origem nenhuma', () => {
  const script = buildApproachScript({
    name: 'Empresa Manual',
    sourceMetadata: { origin: 'manual' },
    operatorName: 'Gabriel',
  });
  assert.equal(script.variant, 'neutro');
  // Não afirma diagnóstico nenhum sobre o lead (só cita os canais como uso).
  assert.doesNotMatch(script.text, /Vi seu perfil|Encontrei .* no Google|link da bio|ficha não tem/);
  assert.match(script.reason, /script neutro/);

  // Instagram sem link analisado também não inventa diagnóstico.
  const semAnalise = buildApproachScript({
    name: 'Perfil Não Analisado',
    sourceMetadata: { origin: 'instagram_prospeccao', bioLinkCategory: 'nao_analisado' },
  });
  assert.equal(semAnalise.variant, 'neutro');
  assert.equal(semAnalise.originLabel, 'Instagram');
});

test('troca manual de variante é respeitada e sinalizada', () => {
  const script = buildApproachScript({
    name: 'Empresa Manual',
    sourceMetadata: { origin: 'manual' },
    variantOverride: 'instagram_link_personalizado_simples',
  });
  assert.equal(script.variant, 'instagram_link_personalizado_simples');
  assert.equal(script.overridden, true);
  assert.match(script.reason, /trocada manualmente/);
  assert.match(script.text, /link personalizado/);
});

test('variável {abertura_origem} entra nos scripts da biblioteca', () => {
  assert.ok(SCRIPT_VARIABLES.includes('{abertura_origem}'));
  const stage2 = DEFAULT_COMMERCIAL_SCRIPTS.filter((s) => s.stageKey === 'respondeu');
  assert.ok(stage2.length >= 2);
  for (const script of stage2) assert.match(script.body, /\{abertura_origem\}/);

  const marcelo = buildApproachScript({
    name: 'Marcelo',
    sourceMetadata: { origin: 'instagram_prospeccao', bioLinkCategory: 'somente_whatsapp' },
  });
  const rendered = interpolateScriptVariables(stage2[1].body, {
    negocio: 'Marcelo',
    abertura_origem: marcelo.opening,
  });
  assert.match(rendered, /link da bio leva direto pro WhatsApp/);
  assert.doesNotMatch(rendered, /\{abertura_origem\}/);

  // Sem abertura calculada, cai na neutra (não afirma origem).
  const neutro = interpolateScriptVariables(stage2[1].body, { negocio: 'Loja X' });
  assert.match(neutro, /Conheci Loja X/);
  assert.doesNotMatch(neutro, /Vi seu perfil|Encontrei .* no Google|link da bio/);
});
